import { Router } from "express";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../lib/admin";
import { ApiError, sendError, withAuth, type AuthedRequest } from "../lib/authz";
import { deleteImageKitFiles, drainPhotoTrash, getFileDetails, isInFolder, requireImageKit, uploadAuth } from "../lib/imagekit";
import { isSafeId } from "../lib/itemPhotos";
import {
  MAX_PROFILE_PHOTO_BYTES,
  birthDateError,
  isGender,
  missingProfileFields,
  nameError,
  normalizeName,
  profileOf,
  profilePhotoFolder,
  type EmployeeProfile,
} from "../lib/employeeProfile";
import { invalidateStaffDirectory } from "./staff";

/**
 * Xodimning O'Z profili (sotuv sayti → "Profil"). Har bir yo'l faqat
 * so'rov yuborgan xodimning o'z hujjatiga yozadi — boshqa xodimning
 * profilini o'zgartirib bo'lmaydi. Kirish nomi (`fullName`) va boshqa
 * maydonlar (bo'lim, vakolatlar, maosh) bu yerda umuman tegilmaydi.
 *
 * Rasm mahsulot rasmlari kabi yuklanadi: server bir martalik imzo beradi,
 * brauzer rasmni ImageKit'ga o'zi yuklaydi, so'ng server faylni tekshirib
 * profilga biriktiradi va eski rasmni o'chiradi.
 */
export const profileRouter = Router();

function selfId(req: AuthedRequest): string {
  const id = req.auth?.employeeId;
  if (!id) throw new ApiError(403, "permission-denied", "Profil faqat xodimlar uchun");
  return id;
}

function serializeProfile(p: EmployeeProfile) {
  const at = p.photo?.uploadedAt;
  return {
    ...p,
    photo: p.photo ? { ...p.photo, uploadedAt: at instanceof Timestamp ? at.toMillis() : null } : null,
    missing: missingProfileFields(p),
  };
}

/**
 * Ism, familiya, tug'ilgan sana va jins. Har bir maydon ixtiyoriy
 * (bo'sh — to'ldirilmagan), lekin berilgani to'g'ri bo'lishi shart.
 */
profileRouter.post("/updateMyProfile", withAuth, async (req: AuthedRequest, res) => {
  try {
    const employeeId = selfId(req);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const firstName = normalizeName(body.firstName);
    const lastName = normalizeName(body.lastName);
    for (const [label, value] of [
      ["Ism", firstName],
      ["Familiya", lastName],
    ] as const) {
      const error = value === null ? null : nameError(value);
      if (error) throw new ApiError(400, "invalid-argument", `${label}: ${error}`);
    }

    const birthDate = typeof body.birthDate === "string" && body.birthDate.trim() ? body.birthDate.trim() : null;
    if (birthDate !== null) {
      const error = birthDateError(birthDate);
      if (error) throw new ApiError(400, "invalid-argument", `Tug'ilgan sana: ${error}`);
    }

    const gender = body.gender === null || body.gender === undefined || body.gender === "" ? null : body.gender;
    if (gender !== null && !isGender(gender)) throw new ApiError(400, "invalid-argument", "Jins noto'g'ri tanlangan");

    const ref = db.collection("employees").doc(employeeId);
    const profile = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ApiError(404, "not-found", "Xodim topilmadi");
      const current = profileOf(snap.data());
      const next: EmployeeProfile = { ...current, firstName, lastName, birthDate, gender };
      tx.update(ref, { profile: { ...next, updatedAt: new Date() } });
      return next;
    });
    invalidateStaffDirectory();
    res.json({ ok: true, profile: serializeProfile(profile) });
  } catch (err) {
    sendError(res, err);
  }
});

/** Rasm yuklash uchun bir martalik imzo — faqat o'z papkasiga. */
profileRouter.post("/myProfilePhotoUploadAuth", withAuth, async (req: AuthedRequest, res) => {
  try {
    const employeeId = selfId(req);
    const config = requireImageKit();
    res.json({
      ...uploadAuth(config),
      folder: profilePhotoFolder(employeeId),
      fileName: "avatar.jpg",
    });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * Yuklangan rasmni profilga biriktiradi. Fayl ImageKit'da, aynan shu
 * xodim papkasida va rasm ekani tekshiriladi; eski rasm o'chiriladi.
 * Takror yuborilsa (internet uzilib qolgan bo'lsa) hech narsa buzilmaydi.
 */
profileRouter.post("/setMyProfilePhoto", withAuth, async (req: AuthedRequest, res) => {
  try {
    const employeeId = selfId(req);
    const config = requireImageKit();
    const fileId = req.body?.fileId;
    if (!isSafeId(fileId)) throw new ApiError(400, "invalid-argument", "fileId noto'g'ri");

    const file = await getFileDetails(config, fileId);
    if (!file) throw new ApiError(404, "not-found", "Yuklangan rasm topilmadi — qaytadan yuklang");
    if (!isInFolder(file.filePath, profilePhotoFolder(employeeId)) || file.fileType !== "image" || !file.url) {
      throw new ApiError(400, "invalid-argument", "Bu rasm sizning profilingizga tegishli emas");
    }
    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      await deleteImageKitFiles([fileId]);
      throw new ApiError(413, "invalid-argument", "Rasm hajmi juda katta (5 MB dan oshmasin)");
    }

    const ref = db.collection("employees").doc(employeeId);
    const { profile, replaced } = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new ApiError(404, "not-found", "Xodim topilmadi");
      const current = profileOf(snap.data());
      if (current.photo?.fileId === fileId) return { profile: current, replaced: null };
      const photo = {
        fileId,
        url: file.url,
        ...(file.width ? { width: file.width } : {}),
        ...(file.height ? { height: file.height } : {}),
        size: file.size,
        uploadedAt: Timestamp.now(),
      };
      const next: EmployeeProfile = { ...current, photo };
      tx.update(ref, { profile: { ...next, updatedAt: new Date() } });
      return { profile: next, replaced: current.photo?.fileId ?? null };
    });

    if (replaced) await deleteImageKitFiles([replaced]);
    void drainPhotoTrash();
    invalidateStaffDirectory();
    res.json({ ok: true, profile: serializeProfile(profile) });
  } catch (err) {
    sendError(res, err);
  }
});
