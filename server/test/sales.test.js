const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { install, call, docs, reset, DIST, Timestamp } = require('./fakedb');

install();
const { salesRouter, invalidateSalesCache } = require(DIST + 'routes/sales.js');
const { businessDateString, businessDayRangeUtc } = require(DIST + 'lib/businessTime.js');

const DISP = { uid: 'ud', employeeId: 'disp', role: 'dispatcher' };
const WORKER = { uid: 'uw', employeeId: 'w1', role: 'worker' };
const today = () => businessDateString(new Date());
const yesterday = () => businessDateString(new Date(Date.now() - 86_400_000));
const atOf = (day, hour) => Timestamp.fromDate(new Date(businessDayRangeUtc(day).start.getTime() + hour * 3600_000));

function ev(day, id, data) {
  docs.set(`dailyActivity/${day}/events/${id}`, {
    orderId: 'o1',
    orderNumber: 1201,
    customerName: 'Aziz',
    serviceType: 'pickup',
    at: atOf(day, 10),
    ...data,
  });
}

beforeEach(() => {
  reset();
  invalidateSalesCache();
  docs.set('employees/disp', { fullName: 'Sotuvchi', department: 'dispatcher', status: 'active' });
  docs.set('employees/w1', { fullName: 'Ali Yuvuvchi', department: 'worker', status: 'active' });
  docs.set('employees/w2', { fullName: 'Vali Upakovkachi', department: 'worker', status: 'active' });
  docs.set('employees/w3', { fullName: 'Bo\'sh Ishchi', department: 'worker', status: 'active' });
  docs.set('employees/d1', { fullName: 'Akmal Dastavchik', department: 'delivery', status: 'active' });
});

test("jamoa ishi: kim yuvdi/qadoqladi/yetkazdi — hajm birlik bo'yicha, pul tafsilotisiz", async () => {
  const d = today();
  ev(d, 'washed__i1', { type: 'washed', employeeId: 'w1', itemId: 'i1', itemNumber: 1, itemName: 'Gilam', calcType: 'sqm', qty: 6.5, price: 65000, tariff: 'express' });
  ev(d, 'washed__i2', { type: 'washed', employeeId: 'w1', itemId: 'i2', itemNumber: 2, itemName: 'Parda', calcType: 'kg', qty: 3, price: 30000 });
  ev(d, 'packed__i1', { type: 'packed', employeeId: 'w2', itemId: 'i1', itemNumber: 1, itemName: 'Gilam', calcType: 'sqm', qty: 6.5, price: 65000 });
  ev(d, 'rewashed__i3', { type: 'rewashed', employeeId: 'w2', itemId: 'i3', calcType: 'sqm', qty: 4 });
  ev(d, 'returned__i3', { type: 'returned', employeeId: 'w1', recordedBy: 'w2', itemId: 'i3', note: 'Dog' });
  ev(d, 'delivered__k1', { type: 'delivered', orderId: 'o9', orderNumber: 1100, employeeId: 'd1', itemId: 'k1', calcType: 'fixed', price: 30000, collectedAmount: 25000, cashAmount: 25000 });
  ev(d, 'delivered__k2', { type: 'delivered', orderId: 'o9', orderNumber: 1100, employeeId: 'd1', itemId: 'k2', calcType: 'count', qty: 3, price: 45000, collectedAmount: 45000 });
  ev(d, 'settled__p1', { type: 'settled', employeeId: 'd1', collectedAmount: 100000 });

  docs.set('orders/o1', { orderNumber: 1201, customerName: 'Aziz', createdBy: 'disp', createdAt: atOf(d, 9), totalPrice: 95000, itemCount: 2, serviceType: 'pickup', status: 'washing', pickedUpBy: 'd1', pickedUpAt: atOf(d, 9.5) });
  docs.set('orders/o2', { orderNumber: 1202, customerName: 'Old', createdBy: 'disp', createdAt: atOf(yesterday(), 9), totalPrice: 1, itemCount: 1 });

  const r = await call(salesRouter, '/salesTeamActivity', { from: d, to: d }, DISP);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const by = Object.fromEntries(r.body.employees.map((e) => [e.id, e]));

  assert.deepEqual(by.w1.washed, {
    count: 2,
    totals: [
      { unit: 'sqm', label: 'm²', amount: 6.5 },
      { unit: 'kg', label: 'kg', amount: 3 },
    ],
  });
  assert.equal(by.w1.returned, 1);
  assert.equal(by.w2.packed.count, 1);
  assert.equal(by.w2.rewashed.count, 1, 'qayta yuvish alohida');
  assert.equal(by.w2.washed.count, 0, "qayta yuvish 'yuvildi'ga qo'shilmaydi");
  assert.deepEqual(by.d1.delivered, { count: 2, orders: 1, value: 75000 });
  assert.deepEqual(by.d1.pickedUp, { orders: 1, items: 2 });
  assert.deepEqual(by.disp.created, { orders: 1, value: 95000 });
  assert.ok(by.w3, "ish qilmagan faol ishchi ham ro'yxatda");
  assert.equal(by.w3.washed.count, 0);
  assert.equal(r.body.employees[0].department, 'worker', 'ishchilar birinchi');

  // Hodisalar ro'yxati: settled (pul) kirmaydi, pul maydonlari umuman yo'q.
  assert.equal(r.body.events.length, 7);
  for (const e of r.body.events) {
    assert.equal(e.collectedAmount, undefined);
    assert.equal(e.cashAmount, undefined);
  }
  const k2 = r.body.events.find((e) => e.itemId === 'k2');
  assert.equal(k2.unitAmount, 3, 'donalik mahsulot — nechta dona');
  assert.equal(r.body.created.length, 1);
  assert.equal(r.body.created[0].orderNumber, 1201);
  assert.equal(r.body.pickedUp[0].employeeId, 'd1');
});

test("oraliq: bir necha kun jamlanadi; noto'g'ri oraliq va boshqa rollar rad etiladi", async () => {
  ev(yesterday(), 'washed__a', { type: 'washed', employeeId: 'w1', itemId: 'a', calcType: 'sqm', qty: 2 });
  ev(today(), 'washed__b', { type: 'washed', employeeId: 'w1', itemId: 'b', calcType: 'sqm', qty: 3 });

  const r = await call(salesRouter, '/salesTeamActivity', { from: yesterday(), to: today() }, DISP);
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.days, 2);
  const w1 = r.body.employees.find((e) => e.id === 'w1');
  assert.deepEqual(w1.washed.totals, [{ unit: 'sqm', label: 'm²', amount: 5 }]);

  const future = businessDateString(new Date(Date.now() + 2 * 86_400_000));
  assert.equal((await call(salesRouter, '/salesTeamActivity', { from: today(), to: future }, DISP)).statusCode, 400);
  assert.equal((await call(salesRouter, '/salesTeamActivity', { from: today(), to: yesterday() }, DISP)).statusCode, 400);
  assert.equal((await call(salesRouter, '/salesTeamActivity', { from: '2025-01-01', to: today() }, DISP)).statusCode, 400);
  assert.equal((await call(salesRouter, '/salesTeamActivity', {}, WORKER)).statusCode, 403);
});

test("qisqa kesh: qayta so'rov jurnalni qayta o'qimaydi, boshqa oraliq — alohida", async () => {
  ev(today(), 'washed__a', { type: 'washed', employeeId: 'w1', itemId: 'a', calcType: 'sqm', qty: 2 });
  const first = await call(salesRouter, '/salesTeamActivity', { from: today(), to: today() }, DISP);
  ev(today(), 'washed__b', { type: 'washed', employeeId: 'w1', itemId: 'b', calcType: 'sqm', qty: 3 });
  const cached = await call(salesRouter, '/salesTeamActivity', { from: today(), to: today() }, DISP);
  assert.equal(cached.body.events.length, first.body.events.length, 'keshdan');
  const other = await call(salesRouter, '/salesTeamActivity', { from: yesterday(), to: today() }, DISP);
  assert.equal(other.body.events.length, 2, 'boshqa oraliq yangidan hisoblanadi');
});
