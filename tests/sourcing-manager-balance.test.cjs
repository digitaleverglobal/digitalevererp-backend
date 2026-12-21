const assert = require('node:assert/strict');
const test = require('node:test');
const { summarize, buildStatement } = require('../app/modules/sourcingManagerHistory/sourcingManagerHistory.balance');

const rows = [
  { Id: 1, date: '2026-10-01', entryType: 'CashOut', amount: '10000.00' },
  { Id: 2, date: '2026-11-02', entryType: 'Voucher', amount: '7000.00' },
  { Id: 3, date: '2026-11-03', entryType: 'CashIn', amount: '1000.00' },
];

test('money given raises the balance; vouchers and returns lower it', () => {
  assert.deepEqual(summarize(rows), { totalCashOut: 10000, totalVoucher: 7000, totalCashIn: 1000, balance: 2000 });
});

test('a voucher above the money given leaves a negative balance', () => {
  assert.equal(summarize([rows[0], { ...rows[1], amount: '12500' }]).balance, -2500);
});

test('statement carries the opening balance into the period', () => {
  const { data, meta } = buildStatement(rows, { startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.equal(meta.openingBalance, 10000);
  assert.deepEqual(data.map((row) => row.runningBalance), [3000, 2000]);
  assert.equal(meta.totalVoucher, 7000);
  assert.equal(meta.closingBalance, 2000);
});

test('current balance ignores the period filter', () => {
  const { meta } = buildStatement(rows, { endDate: '2026-10-31' });
  assert.equal(meta.closingBalance, 10000);
  assert.equal(meta.currentBalance, 2000);
});

// Payment mode: required on Give/Return, none on a voucher, and an account is
// kept only for a mode that has accounts.
{
  const { normalizePayment } = require("../app/modules/sourcingManagerHistory/sourcingManagerHistory.balance");
  const strict = require("node:assert/strict");
  const none = { paymentMode: null, bankName: null, bankAccount: null };
  strict.deepEqual(normalizePayment({ entryType: "Voucher", paymentMode: "Bank", bankName: "DBBL", bankAccount: "11" }), none);
  strict.deepEqual(normalizePayment({ entryType: "CashOut", paymentMode: "Cash", bankName: "DBBL", bankAccount: "11" }), { paymentMode: "Cash", bankName: null, bankAccount: null });
  strict.deepEqual(normalizePayment({ entryType: "CashIn", paymentMode: "Bank", bankName: "DBBL", bankAccount: "11" }), { paymentMode: "Bank", bankName: "DBBL", bankAccount: "11" });
  strict.throws(() => normalizePayment({ entryType: "CashOut", paymentMode: "" }), /Payment mode is required/);
  strict.throws(() => normalizePayment({ entryType: "CashIn", paymentMode: "Gold" }), /Payment mode is required/);
  strict.deepEqual(normalizePayment({ entryType: "CashOut" }, { required: false }), none);
  strict.throws(() => normalizePayment({ entryType: "CashOut", paymentMode: "Gold" }, { required: false }), /Payment mode is required/);
  console.log("sourcing manager payment mode tests passed");
}
