const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { install, call, docs, reset, DIST } = require('./fakedb');

install();
process.env.IMAGEKIT_PRIVATE_KEY = 'private_test';
process.env.IMAGEKIT_PUBLIC_KEY = 'public_test';
process.env.IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/selta';

const { profileRouter } = require(DIST + 'routes/profile.js');
const { staffRouter, invalidateStaffDirectory } = require(DIST + 'routes/staff.js');
const { salesRouter } = require(DIST + 'routes/sales.js');
const { imageKitDeps } = require(DIST + 'lib/imagekit.js');
const { ageOn, birthDateError } = require(DIST + 'lib/employeeProfile.js');

const ME = { uid: 'u1', employeeId: 'disp1', role: 'dispatcher' };
const ADMIN = { uid: 'a1', role: 'admin' };

/** ImageKit javoblari: fileId -> fayl ma'lumoti; o'chirilganlar yoziladi. */
let files;
let deleted;

beforeEach(() => {
  reset();
  invalidateStaffDirectory();
  files = new Map();
  deleted = [];
  imageKitDeps.fetch = async (url, init = {}) => {
    const id = decodeURIComponent(url.split('/files/')[1].split('/')[0]);
    if (init.method === 'DELETE') {
      deleted.push(id);
      return { ok: true, status: 204, json: async () => ({}) };
    }
    const f = files.get(id);
    if (!f) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => f };
  };
  docs.set('employees/disp1', { fullName: 'Dilnoza', department: 'dispatcher', status: 'active' });
  docs.set('employees/disp2', { fullName: 'Sardor', department: 'dispatcher', status: 'active' });
});

test("profil: ism, familiya, tug'ilgan sana va jins saqlanadi; kirish nomi o'zgarmaydi", async () => {
  const r = await call(profileRouter, '/updateMyProfile', { firstName: '  Dilnoza ', lastName: "Karimova", birthDate: '1998-04-12', gender: 'female' }, ME);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const e = docs.get('employees/disp1');
  assert.equal(e.fullName, 'Dilnoza');
  assert.equal(e.profile.firstName, 'Dilnoza');
  assert.equal(e.profile.lastName, 'Karimova');
  assert.equal(e.profile.birthDate, '1998-04-12');
  assert.equal(e.profile.gender, 'female');
  assert.equal(e.profile.photo, null);
  assert.deepEqual(r.body.profile.missing, ['photo']);
  // Boshqa xodimning hujjatiga tegilmadi.
  assert.equal(docs.get('employees/disp2').profile, undefined);
});

test("profil: noto'g'ri qiymatlar rad etiladi", async () => {
  const bad = [
    { firstName: 'D', lastName: 'Karimova' },
    { firstName: 'Dilnoza1', lastName: 'Karimova' },
    { firstName: 'Dilnoza', lastName: 'Karimova', birthDate: '2030-01-01' },
    { firstName: 'Dilnoza', lastName: 'Karimova', birthDate: '1998-02-30' },
    { firstName: 'Dilnoza', lastName: 'Karimova', gender: 'other' },
  ];
  for (const body of bad) {
    const r = await call(profileRouter, '/updateMyProfile', body, ME);
    assert.equal(r.statusCode, 400, JSON.stringify(body));
  }
  // O'zbekcha tutuq belgisi va chiziqcha — to'g'ri.
  const ok = await call(profileRouter, '/updateMyProfile', { firstName: "G'ulom", lastName: "Yo'ldosheva-Ali" }, ME);
  assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
});

test('profil: xodim bo\'lmagan (admin) foydalanuvchi profil yoza olmaydi', async () => {
  const r = await call(profileRouter, '/updateMyProfile', { firstName: 'Admin', lastName: 'Admin' }, ADMIN);
  assert.equal(r.statusCode, 403);
});

test('rasm: imzo faqat o\'z papkasiga beriladi', async () => {
  const r = await call(profileRouter, '/myProfilePhotoUploadAuth', {}, ME);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(r.body.folder, '/selta/employees/disp1');
  assert.equal(r.body.publicKey, 'public_test');
  assert.ok(r.body.signature && r.body.token && r.body.expire);
});

test("rasm: biriktiriladi, eskisi o'chiriladi, boshqa papkadagi fayl qabul qilinmaydi", async () => {
  files.set('f1', { fileId: 'f1', filePath: '/selta/employees/disp1/avatar_a.jpg', url: 'https://ik.imagekit.io/selta/a.jpg', fileType: 'image', size: 90_000, width: 512, height: 512 });
  files.set('f2', { fileId: 'f2', filePath: '/selta/employees/disp1/avatar_b.jpg', url: 'https://ik.imagekit.io/selta/b.jpg', fileType: 'image', size: 80_000 });
  files.set('x', { fileId: 'x', filePath: '/selta/employees/disp2/avatar.jpg', url: 'https://ik.imagekit.io/selta/x.jpg', fileType: 'image', size: 1000 });

  const first = await call(profileRouter, '/setMyProfilePhoto', { fileId: 'f1' }, ME);
  assert.equal(first.statusCode, 200, JSON.stringify(first.body));
  assert.equal(docs.get('employees/disp1').profile.photo.url, 'https://ik.imagekit.io/selta/a.jpg');
  assert.deepEqual(deleted, []);

  // Takror yuborish — hech narsa o'zgarmaydi, o'chirilmaydi.
  await call(profileRouter, '/setMyProfilePhoto', { fileId: 'f1' }, ME);
  assert.deepEqual(deleted, []);

  const second = await call(profileRouter, '/setMyProfilePhoto', { fileId: 'f2' }, ME);
  assert.equal(second.statusCode, 200);
  assert.equal(docs.get('employees/disp1').profile.photo.fileId, 'f2');
  assert.deepEqual(deleted, ['f1']);

  const foreign = await call(profileRouter, '/setMyProfilePhoto', { fileId: 'x' }, ME);
  assert.equal(foreign.statusCode, 400);
  assert.equal(docs.get('employees/disp1').profile.photo.fileId, 'f2');

  const missing = await call(profileRouter, '/setMyProfilePhoto', { fileId: 'nope' }, ME);
  assert.equal(missing.statusCode, 404);
});

test("rasm saqlash profildagi ism-familiyani o'chirmaydi va aksincha", async () => {
  files.set('f1', { fileId: 'f1', filePath: '/selta/employees/disp1/a.jpg', url: 'https://ik.imagekit.io/selta/a.jpg', fileType: 'image', size: 1000 });
  await call(profileRouter, '/updateMyProfile', { firstName: 'Dilnoza', lastName: 'Karimova', birthDate: '1998-04-12', gender: 'female' }, ME);
  await call(profileRouter, '/setMyProfilePhoto', { fileId: 'f1' }, ME);
  let p = docs.get('employees/disp1').profile;
  assert.equal(p.firstName, 'Dilnoza');
  assert.equal(p.photo.fileId, 'f1');
  const r = await call(profileRouter, '/updateMyProfile', { firstName: 'Dilnoza', lastName: 'Karimova', birthDate: '1998-04-12', gender: 'female' }, ME);
  p = docs.get('employees/disp1').profile;
  assert.equal(p.photo.fileId, 'f1');
  assert.deepEqual(r.body.profile.missing, []);
});

test("xodimlar ro'yxati: profil ismi va rasmi beriladi, bo'lmasa kirish nomi", async () => {
  docs.set('employees/disp1', {
    fullName: 'Dilnoza',
    department: 'dispatcher',
    status: 'active',
    profile: { firstName: 'Dilnoza', lastName: 'Karimova', photo: { fileId: 'f1', url: 'https://ik.imagekit.io/selta/a.jpg' } },
  });
  const r = await call(staffRouter, '/staffDirectory', {}, ME);
  const by = Object.fromEntries(r.body.employees.map((e) => [e.id, e]));
  assert.equal(by.disp1.displayName, 'Dilnoza Karimova');
  assert.equal(by.disp1.fullName, 'Dilnoza');
  assert.equal(by.disp1.photoUrl, 'https://ik.imagekit.io/selta/a.jpg');
  assert.equal(by.disp2.displayName, 'Sardor');
  assert.equal(by.disp2.photoUrl, null);
});

test('yosh tug\'ilgan kunga qarab hisoblanadi', () => {
  assert.equal(ageOn('2000-12-22', '2026-12-21'), 25);
  assert.equal(ageOn('2000-12-21', '2026-12-21'), 26);
  assert.equal(birthDateError('2015-01-01', '2026-12-21'), "yosh kamida 16 bo'lishi kerak");
  assert.equal(birthDateError('1990-06-15', '2026-12-21'), null);
});

test('kunlik reja: admin sozlaydi, noto\'g\'ri qiymat rad etiladi', async () => {
  const ok = await call(salesRouter, '/adminUpdateSalesSettings', { dailyOrderLimit: 5 }, ADMIN);
  assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
  assert.equal(docs.get('settings/sales').dailyOrderLimit, 5);
  for (const v of [0, 101, 2.5, '6', null]) {
    const r = await call(salesRouter, '/adminUpdateSalesSettings', { dailyOrderLimit: v }, ADMIN);
    assert.equal(r.statusCode, 400, String(v));
  }
  assert.equal(docs.get('settings/sales').dailyOrderLimit, 5);
});
