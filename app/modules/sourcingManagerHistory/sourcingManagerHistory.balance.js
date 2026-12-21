const ApiError = require("../../../error/ApiError");

// Same choices as a Book entry. Bank and the wallets also name an account.
const PAYMENT_MODES = ["Cash", "Bkash", "Nagad", "Rocket", "Bank", "Card"];
const ACCOUNT_MODES = ["Bkash", "Nagad", "Rocket", "Bank"];

// Every entry (Give Money, Voucher, Return Money) carries a payment mode; for a
// voucher it is how the manager paid. `required` is off for edits: an older row
// from before this field has none to send, and the form asks for it anyway.
const normalizePayment = (
  { entryType, paymentMode, bankName, bankAccount },
  { required = true } = {},
) => {
  if (!required && !paymentMode) {
    return { paymentMode: null, bankName: null, bankAccount: null };
  }
  if (!PAYMENT_MODES.includes(paymentMode)) {
    throw new ApiError(400, "Payment mode is required");
  }
  const hasAccount = ACCOUNT_MODES.includes(paymentMode);
  return {
    paymentMode,
    bankName: hasAccount ? bankName || null : null,
    bankAccount: hasAccount ? bankAccount || null : null,
  };
};

const round2 = (value) => Math.round(Number(value || 0) * 100) / 100;

const signedAmount = (row) =>
  row.entryType === "CashOut" ? Number(row.amount || 0) : -Number(row.amount || 0);

const byDateThenId = (a, b) =>
  String(a.date || "").localeCompare(String(b.date || "")) ||
  Number(a.Id) - Number(b.Id);

// Positive balance: money still with the manager. Negative: the manager spent
// more than was given, so the company owes the difference.
const summarize = (rows = []) => {
  const sum = (type) =>
    round2(
      rows
        .filter((row) => row.entryType === type)
        .reduce((total, row) => total + Number(row.amount || 0), 0),
    );
  const totalCashOut = sum("CashOut");
  const totalVoucher = sum("Voucher");
  const totalCashIn = sum("CashIn");
  return {
    totalCashOut,
    totalVoucher,
    totalCashIn,
    balance: round2(totalCashOut - totalVoucher - totalCashIn),
  };
};

// What the manager still holds, split by payment mode: for each mode, money
// given minus vouchers and returns paid in that mode. A mode goes negative when
// the manager spent more through it than was given in it (e.g. Cash given
// ৳166,300, Cash vouchers ৳167,030 → Cash −৳730), while another mode stays
// positive. The parts always add up to the current balance.
const balanceByMode = (orderedRows = []) => {
  const totals = new Map();
  orderedRows.forEach((row) => {
    const amount = Number(row.amount || 0);
    if (!amount) return;
    const mode = row.paymentMode || "Not set";
    totals.set(mode, (totals.get(mode) || 0) + signedAmount(row));
  });
  return [...totals.entries()]
    .map(([mode, amount]) => ({ mode, amount: round2(amount) }))
    .filter((item) => item.amount !== 0)
    .sort((x, y) => y.amount - x.amount);
};

// A statement for [startDate, endDate]: rows oldest first with a running
// balance that starts from everything before the period.
const buildStatement = (rows = [], { startDate, endDate } = {}) => {
  const ordered = [...rows].sort(byDateThenId);
  const before = startDate
    ? ordered.filter((row) => String(row.date).slice(0, 10) < startDate)
    : [];
  const openingBalance = summarize(before).balance;

  let running = openingBalance;
  const data = ordered
    .filter((row) => {
      const date = String(row.date).slice(0, 10);
      return (!startDate || date >= startDate) && (!endDate || date <= endDate);
    })
    .map((row) => {
      running = round2(running + signedAmount(row));
      return { ...row, runningBalance: running };
    });

  // Balance as of the end of the filter: with no end date it is the live balance.
  const asOf = endDate
    ? ordered.filter((row) => String(row.date).slice(0, 10) <= endDate)
    : ordered;

  return {
    data,
    meta: {
      ...summarize(data),
      openingBalance,
      closingBalance: running,
      currentBalance: summarize(asOf).balance,
      currentBalanceByMode: balanceByMode(asOf),
      count: data.length,
    },
  };
};

module.exports = { normalizePayment, summarize, buildStatement };
