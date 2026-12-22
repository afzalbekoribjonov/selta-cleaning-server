import { Router } from "express";
import { ApiError, sendError, withAuth, requireAdmin, type AuthedRequest } from "../lib/authz";
import { businessDateString, parseDateKey } from "../lib/businessTime";
import { loadOverview } from "../lib/overview";
import { MAX_REPORT_DAYS } from "../lib/telegram/dayReport";

/**
 * Admin bosh sahifasi uchun "Umumiy ko'rinish" — lib/overview.ts.
 * `{ from, to }` (YYYY-MM-DD, ikkala chet ham kiradi). Berilmasa — bugun.
 */
export const overviewRouter = Router();

overviewRouter.post("/adminOverview", withAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const today = businessDateString(new Date());
    const from = parseDateKey(req.body?.from);
    const to = parseDateKey(req.body?.to ?? req.body?.from);
    if (!from || !to) throw new ApiError(400, "invalid-argument", "Sana YYYY-MM-DD ko'rinishida bo'lishi kerak");
    if (from > to) throw new ApiError(400, "invalid-argument", "Boshlanish sanasi tugash sanasidan keyin bo'lishi mumkin emas");
    if (to > today) throw new ApiError(400, "invalid-argument", "Kelajakdagi kunni tanlab bo'lmaydi");
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
    if (days > MAX_REPORT_DAYS) throw new ApiError(400, "invalid-argument", `Oraliq ${MAX_REPORT_DAYS} kundan oshmasin`);

    res.json(await loadOverview(from, to, { force: req.body?.force === true }));
  } catch (err) {
    sendError(res, err);
  }
});
