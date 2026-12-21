const assert = require('node:assert/strict');
const test = require('node:test');
const { computeAdvanceBalance, getAdvanceEmployeeIds } = require('../app/modules/ledgerHistory/advanceBalance');

const advance = (Id, date, amount) => ({ Id, date, unpaidAmount: amount, paidAmount: 0 });
const recovery = (Id, date, amount) => ({ Id, date, unpaidAmount: 0, paidAmount: amount });

test('advance minus recovery', () => {
  assert.equal(computeAdvanceBalance([advance(1, '2026-01-01', 500), recovery(2, '2026-02-01', 200)]), 300);
});

test('a recovery with no advance behind it does not swallow a later advance', () => {
  assert.equal(computeAdvanceBalance([
    recovery(87, '2026-10-18', 20),
    recovery(88, '2026-11-05', 50),
    advance(89, '2026-11-05', 50),
    advance(90, '2026-11-05', 500),
  ]), 550);
});

test('replays by date, then Id, whatever order the rows arrive in', () => {
  assert.equal(computeAdvanceBalance([recovery(9, '2026-02-01', 100), advance(1, '2026-01-01', 100)]), 0);
});

test('balance never goes below zero', () => {
  assert.equal(computeAdvanceBalance([recovery(1, '2026-01-01', 100)]), 0);
});

test("an employee code that is another employee's Id is not matched", () => {
  assert.deepEqual(getAdvanceEmployeeIds({ Id: 52, employee_id: 1 }, new Set([1])), [52]);
  assert.deepEqual(getAdvanceEmployeeIds({ Id: 203, employee_id: 1010 }, new Set()), [203, 1010]);
});
