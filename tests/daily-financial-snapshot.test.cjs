const assert = require("node:assert/strict");
const {
  buildStatement,
  datesToSave,
  buildBalanceEntries,
  buildLedgerEntries,
  changedBalanceEntries,
  classifyPartyChanges,
  diffPartyAmounts,
  applyLateCourierEntry,
  applyLateCourierProductStock,
} = require("../shared/dailyFinancialSnapshot");

// First run saves only the day that just closed.
assert.deepEqual(datesToSave(null, "2026-11-06"), ["2026-11-05"]);
// Normal night, and already saved.
assert.deepEqual(datesToSave("2026-11-04", "2026-11-06"), ["2026-11-05"]);
assert.deepEqual(datesToSave("2026-11-05", "2026-11-06"), []);
// Outage across a month boundary fills the gap.
assert.deepEqual(datesToSave("2026-10-30", "2026-11-02"), ["2026-10-31", "2026-11-01"]);

const late = applyLateCourierEntry(
  { stockTotal: 100, balanceTotal: 50, grandTotal: 150, balances: { bank: 50, courier: { amount: 0, entered: false } } },
  25.5,
);
assert.deepEqual(late.balances.courier, { amount: 25.5, entered: true });
assert.equal(late.balances.bank, 50);
assert.equal(late.balanceTotal, 75.5);
assert.equal(late.grandTotal, 175.5);

const lateStock = applyLateCourierProductStock(
  {
    stockTotal: 100,
    balanceTotal: 50,
    grandTotal: 150,
    stock: [
      { key: "item", value: 100 },
      { key: "courierProduct", value: 0, entered: false },
    ],
  },
  40,
  [{ name: "Pending", amount: 40 }],
);
assert.deepEqual(lateStock.stock[0], { key: "item", value: 100 });
assert.deepEqual(lateStock.stock[1], {
  key: "courierProduct",
  value: 40,
  entered: true,
  details: [{ name: "Pending", amount: 40 }],
});
assert.equal(lateStock.stockTotal, 140);
assert.equal(lateStock.grandTotal, 190);

// Applying over a row that already holds a value replaces it, never adds twice.
const replaced = applyLateCourierProductStock(
  {
    stockTotal: 100,
    balanceTotal: 50,
    grandTotal: 150,
    stock: [{ key: "courierProduct", value: 30 }],
  },
  30,
);
assert.equal(replaced.stockTotal, 100);
assert.equal(replaced.grandTotal, 150);

// Statement runs oldest to newest by date then id, whatever the input order.
const statement = buildStatement([
  { id: 3, date: "2026-11-02", due: 0, paid: 150 },
  { id: 2, date: "2026-11-01", due: 50, paid: 0 },
  { id: 1, date: "2026-11-01", due: 100, paid: 0 },
]);
assert.deepEqual(statement.rows.map((row) => [row.id, row.balance]), [[3, 0], [2, 150], [1, 100]]);
assert.equal(statement.totalDue, 150);
assert.equal(statement.totalPaid, 150);
assert.equal(statement.balance, 0);

// Only parties whose due moved are listed, biggest move first. A due just
// cleared or just started exists on one day's list only.
const changes = diffPartyAmounts(
  [
    { id: 1, name: "Same", amount: 500 },
    { id: 2, name: "Up", amount: 700 },
    { id: 3, name: "Down", amount: 100 },
    { id: 5, name: "New", amount: 50 },
  ],
  [
    { id: 1, name: "Same", amount: 500 },
    { id: 2, name: "Up", amount: 600 },
    { id: 3, name: "Down", amount: 400 },
    { id: 4, name: "Cleared", amount: 1000 },
  ],
);
assert.deepEqual(changes, [
  { id: 4, name: "Cleared", previous: 1000, amount: 0, change: -1000 },
  { id: 3, name: "Down", previous: 400, amount: 100, change: -300 },
  { id: 2, name: "Up", previous: 600, amount: 700, change: 100 },
  { id: 5, name: "New", previous: 0, amount: 50, change: 50 },
]);

// Same name, same id-less party across several rows (one per payroll).
assert.deepEqual(
  diffPartyAmounts(
    [
      { id: null, name: "Rahim", amount: 100 },
      { id: null, name: "Rahim", amount: 200 },
      { id: null, name: "Karim", amount: 50 },
    ],
    [
      { id: null, name: "Rahim", amount: 100 },
      { id: null, name: "Karim", amount: 50 },
    ],
  ),
  [{ id: null, name: "Rahim", previous: 100, amount: 300, change: 200 }],
);

// Two parties sharing a name stay apart when they have ids.
assert.equal(
  diffPartyAmounts(
    [{ id: 1, name: "Twin", amount: 10 }, { id: 2, name: "Twin", amount: 20 }],
    [{ id: 1, name: "Twin", amount: 20 }, { id: 2, name: "Twin", amount: 10 }],
  ).length,
  2,
);

// Float noise is not a change; nothing to compare against is all new.
assert.deepEqual(
  diffPartyAmounts([{ id: 1, name: "A", amount: 0.1 + 0.2 }], [{ id: 1, name: "A", amount: 0.3 }]),
  [],
);
assert.equal(diffPartyAmounts([{ id: 1, name: "A", amount: 5 }], undefined)[0].change, 5);

// Stock: a quantity move counts even when the value stays the same, and an
// item that ran out is still listed.
assert.deepEqual(
  diffPartyAmounts(
    [
      { name: "Same", quantity: 5, unitPrice: 10, amount: 50 },
      { name: "QtyOnly", quantity: 4, unitPrice: 5, amount: 20 },
      { name: "PriceOnly", quantity: 2, unitPrice: 15, amount: 30 },
    ],
    [
      { name: "Same", quantity: 5, unitPrice: 10, amount: 50 },
      { name: "QtyOnly", quantity: 2, unitPrice: 10, amount: 20 },
      { name: "PriceOnly", quantity: 2, unitPrice: 10, amount: 20 },
      { name: "RanOut", quantity: 3, unitPrice: 100, amount: 300 },
    ],
  ),
  [
    { id: null, name: "RanOut", previous: 300, amount: 0, previousQuantity: 3, quantity: 0, change: -300 },
    { id: null, name: "PriceOnly", previous: 20, amount: 30, previousQuantity: 2, quantity: 2, change: 10 },
    { id: null, name: "QtyOnly", previous: 20, amount: 20, previousQuantity: 2, quantity: 4, change: 0 },
  ],
);

// Balances: a one-figure balance has no list, so nothing to compare.
assert.deepEqual(diffPartyAmounts(undefined, undefined), []);

// Entries: CashOut is negative, a transfer moves money out of one mode and into
// another, blank mode is dropped, biggest movement first.
const entries = buildBalanceEntries(
  [
    { Id: 1, paymentMode: "Bank", paymentStatus: "CashOut", amount: "1000000", bankName: "DBBL ", bankAccount: "11", partyName: "Rihan", note: "Bill", date: "2026-11-05", createdAt: "x" },
    { Id: 2, paymentMode: "Cash", paymentStatus: "CashIn", amount: "500", date: "2026-11-07" },
    { Id: 3, paymentMode: "", paymentStatus: "CashIn", amount: "999", date: "2026-11-07" },
  ],
  [{ Id: 9, fromPaymentMode: "Bank", fromBankName: "City", toPaymentMode: "Cash", amount: "2000", date: "2026-11-07" }],
);
assert.deepEqual(entries.map((row) => [row.key, row.mode, row.amount]), [
  ["cash-1", "bank", -1000000],
  ["transfer-9-out", "bank", -2000],
  ["transfer-9-in", "cash", 2000],
  ["cash-2", "cash", 500],
]);
assert.equal(entries[0].account, "DBBL · 11");
assert.equal(entries[0].details, "Rihan · Bill");
assert.equal(entries[0].type, "Cash Out");
assert.equal(entries[1].details, "To Cash");
assert.equal(entries[2].details, "From Bank · City");

// Petty Cash / DM: a row with no payment mode still counts, as it does in the
// balance; a USD purchase shows its dollars; biggest movement first.
const ledger = buildLedgerEntries(
  [
    { Id: 1, paymentStatus: "CashOut", amount: "500", note: "Tea", date: "2026-11-07" },
    { Id: 2, paymentStatus: "CashOut", amount: "19275", usdAmount: "150.00", usdRate: "128.50", partyName: "Ad Account · SOFT IT BD", paymentMode: "Bank", date: "2026-11-05" },
    { Id: 3, paymentStatus: "CashIn", amount: "1000", date: "2026-11-07" },
  ],
  "dm",
);
assert.deepEqual(ledger.map((row) => [row.key, row.amount]), [["dm-2", -19275], ["dm-3", 1000], ["dm-1", -500]]);
assert.equal(ledger[0].details, "Ad Account · SOFT IT BD · $150 × 128.5");
assert.equal(ledger[0].account, "Bank");
assert.equal(ledger[2].details, "Tea");

// Party changes between the saved figures of two days. The Holy Gift case: a
// month-old due edited today is "Edited", though nothing is dated today.
const window = { after: "2026-11-06T18:00:00Z", before: null, previousDate: "2026-11-06" };
const old = "2026-10-09T11:00:00Z";
const today = "2026-11-07T09:00:00Z";
const row = (id, date, createdAt, updatedAt, deletedAt = null) => ({ id, date, createdAt, updatedAt, deletedAt });
const classified = classifyPartyChanges(
  [
    row(1, "2026-10-07", old, today), // edited
    row(2, "2026-10-07", old, old), // untouched
    row(3, "2026-11-05", today, today), // back-dated, entered today
    row(4, "2026-11-07", today, today), // dated today
    row(5, "2026-10-07", old, today, today), // deleted today
    row(6, "2026-10-07", today, today, today), // added and deleted today: no effect
    row(7, "2026-10-07", old, old, "2026-11-01T00:00:00Z"), // deleted before the saved figure
  ],
  window,
);
assert.deepEqual(
  classified.map((item) => [item.id, item.action]).sort((x, y) => x[0] - y[0]),
  [[1, "Edited"], [3, "Added"], [4, "Added"], [5, "Deleted"]],
);
assert.equal(classified[0].createdAt, undefined);

// A closed day stops at its own saved figure: later touches belong to later days.
assert.deepEqual(
  classifyPartyChanges(
    [row(1, "2026-10-07", old, "2026-11-08T09:00:00Z"), row(2, "2026-10-07", old, "2026-11-08T09:00:00Z", "2026-11-08T09:00:00Z")],
    { ...window, before: "2026-11-07T18:00:00Z" },
  ),
  [],
);

// Balance entries: added moves by its amount, deleted by the opposite, an edit's
// move is unknown. A row touched by nothing is left out.
const moved = changedBalanceEntries(
  buildLedgerEntries(
    [
      { Id: 1, paymentStatus: "CashOut", amount: "1000", date: "2026-11-05", createdAt: today, updatedAt: today, deletedAt: null },
      { Id: 2, paymentStatus: "CashOut", amount: "300", date: "2026-10-07", createdAt: old, updatedAt: today, deletedAt: today },
      { Id: 3, paymentStatus: "CashOut", amount: "50", date: "2026-10-07", createdAt: old, updatedAt: today, deletedAt: null },
      { Id: 4, paymentStatus: "CashOut", amount: "9", date: "2026-10-07", createdAt: old, updatedAt: old, deletedAt: null },
    ],
    "petty",
  ),
  window,
);
assert.deepEqual(moved.map((item) => [item.key, item.action, item.effect]), [
  ["petty-1", "Added", -1000],
  ["petty-2", "Deleted", 300],
  ["petty-3", "Edited", null],
]);
assert.equal(moved[0].createdAt, undefined);

// No saved figure for the previous day: only that day's own rows can be told apart.
assert.deepEqual(
  classifyPartyChanges(
    [row(1, "2026-11-07", today, today), row(2, "2026-10-07", old, today), row(3, "2026-10-07", old, today, today)],
    { after: null, before: null, previousDate: "2026-11-06" },
  ).map((item) => [item.id, item.action]),
  [[1, "Added"]],
);

console.log("daily financial snapshot tests passed");
