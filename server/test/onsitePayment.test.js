const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { install, call, docs, under, reset, DIST } = require('./fakedb');

install();
const { ordersRouter } = require(DIST + 'routes/orders.js');
const { paymentsRouter } = require(DIST + 'routes/payments.js');
const { businessDateString } = require(DIST + 'lib/businessTime.js');

const DRIVER = { uid: 'u1', employeeId: 'd1', role: 'delivery' };
const ADMIN = { uid: 'ua', employeeId: 'adm', role: 'admin' };

const order = (extra = {}) =>
  docs.set('orders/s1', {
    orderNumber: 1438,
    customerName: 'Aziz',
    phone: '+998901112233',
    serviceType: 'onsite',
    status: 'in_progress',
    assignedTeam: ['d1'],
    totalPrice: 0,
    ...extra,
  });
const finish = (body = {}, auth = DRIVER) =>
  call(ordersRouter, '/changeOrderStatus', { orderId: 's1', toStatus: 'done', ...body }, auth);
const saved = () => docs.get('orders/s1');
const journal = () => under(`dailyActivity/${businessDateString(new Date())}/events/`);
const payments = () => under('payments/');

function assertUntouched() {
  assert.equal(saved().status, 'in_progress');
  assert.equal(journal().length, 0);
  assert.equal(payments().length, 0);
}

beforeEach(() => {
  reset();
  docs.set('employees/d1', { fullName: 'Dastavchik', department: 'delivery', status: 'active' });
});

test("narx ham, summa ham yo'q — yakunlanmaydi (admin uchun ham)", async () => {
  for (const auth of [DRIVER, ADMIN]) {
    for (const body of [{}, { collectedAmount: null }, { collectedAmount: 0 }]) {
      order();
      const r = await finish(body, auth);
      assert.equal(r.statusCode, 400, JSON.stringify([body, r.body]));
      assertUntouched();
    }
  }
});

test("noto'g'ri summa yoki naqd/karta taqsimoti rad etiladi", async () => {
  for (const body of [
    { collectedAmount: -5 },
    { collectedAmount: '100000' },
    { collectedAmount: Number.NaN },
    { collectedAmount: 100000, cashAmount: 60000, cardAmount: 30000 },
  ]) {
    order({ totalPrice: 100000 });
    const r = await finish(body);
    assert.equal(r.statusCode, 400, JSON.stringify([body, r.body]));
    assertUntouched();
  }
});

test("narxsiz buyurtmada kiritilgan summa kassaga naqd/karta bilan yoziladi", async () => {
  order();
  const r = await finish({ collectedAmount: 1275000, cashAmount: 1000000, cardAmount: 275000 });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().status, 'done');
  assert.equal(saved().collectedAmount, 1275000);
  assert.equal(saved().paidTotal, 1275000);
  const [e] = journal();
  assert.equal(e.type, 'onsite_done');
  assert.deepEqual([e.collectedAmount, e.cashAmount, e.cardAmount], [1275000, 1000000, 275000]);
  assert.equal(payments().length, 0, "to'liq to'lovda alohida yozuv yo'q");
});

test("eski ilova: summa kelmasa, narxi bor buyurtma butun narxda yopiladi", async () => {
  order({ totalPrice: 400000 });
  const r = await finish();
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().paidTotal, 400000);
  assert.equal(journal()[0].collectedAmount, null);
  assert.equal(journal()[0].price, 400000);
});

test("kam olingan pul sababsiz qabul qilinmaydi, qarz keyin yopiladi", async () => {
  for (const kind of [undefined, 'full', 'partial']) {
    order({ totalPrice: 500000 });
    const r = await finish({ collectedAmount: 300000, kind });
    assert.equal(r.statusCode, 400, JSON.stringify([kind, r.body]));
    assertUntouched();
  }

  order({ totalPrice: 500000 });
  let r = await finish({ collectedAmount: 300000, kind: 'debt' });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().paidTotal, 300000);
  assert.equal(saved().debtTotal, 200000);
  const [p] = payments();
  assert.deepEqual([p.kind, p.shortfall, p.paidAmount, p.dueAmount, p.settled], ['debt', 200000, 300000, 500000, false]);

  r = await call(paymentsRouter, '/settlePayment', { paymentId: p.id }, DRIVER);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().paidTotal, 500000);
  assert.equal(saved().debtTotal, 0);
});

test("chegirma: hech narsa olinmasa ham iz qoladi, 0 so'm butun narxga aylanmaydi", async () => {
  order({ totalPrice: 200000 });
  const r = await finish({ collectedAmount: 0, kind: 'discount' });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(journal()[0].collectedAmount, 0);
  assert.equal(saved().discountTotal, 200000);
  assert.equal(saved().paidTotal ?? 0, 0);
  assert.equal(payments()[0].settled, true);
});

test("oldindan to'lov narxni yopgan bo'lsa 0 so'm kiritiladi, qayta sanalmaydi", async () => {
  order({ totalPrice: 300000, prepaidAmount: 300000 });
  const r = await finish({ collectedAmount: 0, cashAmount: 0, cardAmount: 0 });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().prepaidUsed, 300000);
  assert.equal(journal()[0].collectedAmount, 0);
  assert.equal(payments().length, 0);
});

test("to'lov yig'indisini qayta to'ldirish qarzli joyida yuvishni ikki marta sanamaydi", async () => {
  order({ totalPrice: 500000 });
  await finish({ collectedAmount: 300000, kind: 'debt' });
  docs.set('orders/s2', { orderNumber: 2, serviceType: 'onsite', status: 'done', totalPrice: 90000 });
  const r = await call(paymentsRouter, '/adminBackfillPaymentSummary', { force: true }, ADMIN);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(saved().paidTotal, 300000);
  assert.equal(saved().debtTotal, 200000);
  assert.equal(docs.get('orders/s2').paidTotal, 90000);
});
