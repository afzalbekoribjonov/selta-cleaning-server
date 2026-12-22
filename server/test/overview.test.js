const { test } = require('node:test');
const assert = require('node:assert/strict');
const { install, DIST } = require('./fakedb');

install();
const { buildDayReport } = require(DIST + 'lib/telegram/dayReport.js');
const { buildOverview } = require(DIST + 'lib/overview.js');

const D1 = '2026-12-20';
const D2 = '2026-12-21';
const NOW = new Date('2026-12-21T09:30:00Z'); // Toshkentda 14:30

function employees() {
  return new Map([
    ['disp', { name: 'Madina Sobirova', department: 'dispatcher', status: 'active' }],
    ['w1', { name: 'Bobur Aliyev', department: 'worker', status: 'active' }],
    ['w2', { name: 'Sherzod Karimov', department: 'worker', status: 'active' }],
    ['d1', { name: 'Akmal Qodirov', department: 'delivery', status: 'active' }],
  ]);
}

function order(id, number, extra = {}) {
  return {
    id,
    orderNumber: number,
    serviceType: 'pickup',
    tariff: null,
    createdBy: 'disp',
    createdAtKey: null,
    pickedUpBy: '',
    pickedUpAtKey: null,
    intakeMethod: null,
    itemCount: 0,
    totalPrice: 0,
    itemTariffs: new Map(),
    items: [],
    customerName: '',
    phone: '',
    status: 'new',
    createdAtIso: null,
    ...extra,
  };
}

const ev = (type, orderId, orderNumber, itemId, itemName, calcType, qty, price, employeeId, dateKey, extra = {}) => ({
  type, orderId, orderNumber, itemId, itemName, calcType, qty, price, employeeId,
  collectedAmount: null, cashAmount: null, cardAmount: null, customerName: 'Aziz', dateKey, ...extra,
});

function input() {
  const orders = new Map([
    ['o1', order('o1', 1201, {
      createdAtKey: D1, pickedUpAtKey: D2, pickedUpAtIso: '2026-12-21T05:00:00.000Z', pickedUpBy: 'd1', itemCount: 3, totalPrice: 255000, customerName: 'Aziz',
      items: [
        { id: 'i1', name: 'Gilam', calcType: 'sqm', qty: 6.5, price: 195000, category: 'gilam' },
        { id: 'i2', name: 'Parda', calcType: 'sqm', qty: 4, price: 60000, category: 'parda' },
        { id: 'i3', name: 'Yostiq', calcType: 'count', qty: 2, price: 0, category: 'boshqa' },
      ],
    })],
    ['o2', order('o2', 1202, { createdAtKey: D2, totalPrice: 120000, customerName: 'Malika' })],
    ['o3', order('o3', 1203, {
      createdAtKey: D2, pickedUpAtKey: D2, pickedUpAtIso: '2026-12-21T06:00:00.000Z', pickedUpBy: 'disp', intakeMethod: 'walk_in', itemCount: 1, totalPrice: 90000,
      items: [{ id: 'k1', name: 'Gilam', calcType: 'sqm', qty: 3, price: 90000 }],
    })],
  ]);
  return {
    fromKey: D1,
    dateKey: D2,
    now: NOW,
    orders,
    events: [
      ev('washed', 'o1', 1201, 'i1', 'Gilam', 'sqm', 6.5, 195000, 'w1', D2),
      ev('washed', 'o1', 1201, 'i2', 'Parda', 'sqm', 4, 60000, 'w1', D2),
      ev('packed', 'o1', 1201, 'i1', 'Gilam', 'sqm', 6.5, 195000, 'w2', D2),
      ev('rewashed', 'o1', 1201, 'i2', 'Parda', 'sqm', 4, 60000, 'w1', D2),
      ev('delivered', 'o9', 1100, 'x1', 'Gilam', 'sqm', 5, 150000, 'd1', D1, { collectedAmount: 140000, cashAmount: 100000, cardAmount: 40000 }),
      ev('delivered', 'o9', 1100, 'x2', 'Gilam', 'sqm', 2, 60000, 'd1', D1),
      ev('prepaid', 'o2', 1202, null, null, null, null, null, 'd1', D2, { collectedAmount: 50000, cashAmount: 50000, cardAmount: 0 }),
      ev('settled', 'o7', 1050, null, null, null, null, null, 'd1', D2, { collectedAmount: 20000, cashAmount: 20000, cardAmount: 0 }),
    ],
    payments: [],
    expenses: [
      { employeeId: 'd1', name: 'Benzin', amount: 30000, fromCash: true, dateKey: D2 },
      { employeeId: '', name: 'Kukun', amount: 45000, fromCash: false, dateKey: D1 },
    ],
    employees: employees(),
  };
}

test("umumiy ko'rinish: oqim, toifalar, pul, chiqim va kunma-kun yig'indi bir-biriga mos", () => {
  const inp = input();
  const o = buildOverview(inp, buildDayReport(inp), null);

  assert.equal(o.days, 2);
  assert.equal(o.live, true);
  assert.deepEqual(o.orders.created, { count: 3, total: 465000 });
  assert.deepEqual(o.orders.broughtIn, { count: 2, items: 4, walkIn: 1 });
  assert.equal(o.orders.delivered.count, 1); // bitta buyurtma, ikki mahsulot
  assert.equal(o.orders.delivered.items, 2);
  assert.equal(o.orders.delivered.amount, 200000); // 140 000 (qo'lda) + 60 000 (narx)

  // Toifalar: tasnifsiz mahsulot "boshqa"ga emas, o'z toifasi yo'q bo'lsa — boshqa.
  const gilam = o.intake.categories.find((c) => c.key === 'gilam');
  const parda = o.intake.categories.find((c) => c.key === 'parda');
  const boshqa = o.intake.categories.find((c) => c.key === 'boshqa');
  assert.equal(gilam.units.sqm, 6.5);
  assert.equal(gilam.price, 195000);
  assert.equal(parda.units.sqm, 4);
  assert.equal(boshqa.items, 2); // yostiq + toifasiz gilam
  assert.equal(boshqa.units.sqm, 3);
  assert.equal(boshqa.units.dona, 2);
  assert.equal(o.intake.units.sqm, 13.5);
  assert.equal(o.intake.unmeasured, 1);
  assert.equal(o.intake.price, 345000);
  assert.deepEqual(o.intake.orders.map((x) => [x.orderNumber, x.walkIn, x.units.sqm]), [[1203, true, 3], [1201, false, 10.5]]);

  // Pul: tushum = yetkazish + oldindan + qarz qaytishi; sof = tushum − chiqim.
  assert.equal(o.money.fromDelivery, 200000);
  assert.equal(o.money.prepaid, 50000);
  assert.equal(o.money.settled, 20000);
  assert.equal(o.money.collected, 270000);
  assert.equal(o.money.expenses, 75000);
  assert.equal(o.money.net, 195000);
  assert.equal(o.prepayments.rows.length, 1);
  assert.equal(o.prepayments.rows[0].orderNumber, 1202);

  // Chiqimlar kim qilgani bilan.
  assert.deepEqual(o.expenses.byPerson.map((p) => [p.name, p.amount]), [['Admin', 45000], ['Akmal Qodirov', 30000]]);

  // Dastavchik: naqd − qo'lidagi naqddan chiqim.
  const d1 = o.drivers.find((d) => d.id === 'd1');
  assert.equal(d1.collected, 270000);
  assert.equal(d1.cashInHand, 100000 + 60000 + 50000 + 20000 - 30000);
  assert.equal(d1.handedOver, null); // oraliqda topshirish belgisi yo'q

  // Dispetcher ro'yxati.
  const disp = o.dispatchers.find((d) => d.id === 'disp');
  assert.equal(disp.count, 3);
  assert.deepEqual(disp.orders.map((x) => x.orderNumber), [1203, 1202, 1201]);

  // Ishchilar: mahsulot qatorlari, qayta yuvish alohida.
  const w1 = o.workers.find((w) => w.id === 'w1');
  assert.equal(w1.washed.units.sqm, 10.5);
  assert.equal(w1.rewashed, 1);
  assert.deepEqual(w1.products.washed.map((l) => [l.name, l.amount]), [['Gilam', 6.5], ['Parda', 4]]);
  const w2 = o.workers.find((w) => w.id === 'w2');
  assert.equal(w2.packed.items, 1);

  // Kunma-kun qatorlar jamiga teng.
  const sum = (k) => o.series.reduce((s, d) => s + d[k], 0);
  assert.equal(sum('collected'), o.money.collected);
  assert.equal(sum('expenses'), o.money.expenses);
  assert.equal(sum('created'), o.orders.created.count);
  assert.equal(sum('broughtIn'), o.orders.broughtIn.count);
  assert.deepEqual(o.series.map((d) => d.date), [D1, D2]);
  assert.equal(o.series[0].delivered, 1);
});

test("bitta kun: dastavchikning topshirish belgisi o'qiladi", () => {
  const inp = { ...input(), fromKey: D2 };
  const o = buildOverview(inp, buildDayReport(inp), { d1: { amount: 120000 } });
  const d1 = o.drivers.find((d) => d.id === 'd1');
  assert.equal(d1.handedOver, true);
  assert.equal(d1.handedOverAmount, 120000);
  assert.equal(o.series.length, 1);
});
