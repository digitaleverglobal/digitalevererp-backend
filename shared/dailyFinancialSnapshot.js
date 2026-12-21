const round2 = (value) => Math.round(Number(value || 0) * 100) / 100;

const addDays = (ymd, days) => {
  const date = new Date(`${ymd}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

// Closed days still to save: only yesterday on the first run, otherwise every
// day after the last saved one, so a server outage leaves no gap.
const datesToSave = (lastSaved, today) => {
  const yesterday = addDays(today, -1);
  if (!lastSaved) return [yesterday];
  const dates = [];
  for (let date = addDays(lastSaved, 1); date <= yesterday; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
};

// Courier figures are usually entered after the day closes, so a saved day that
// had no entry at midnight picks up the entry once it exists.
const applyLateCourierEntry = (overview, amount) => {
  const value = round2(amount);
  const balanceTotal = round2(
    overview.balanceTotal - overview.balances.courier.amount + value,
  );
  return {
    ...overview,
    balances: {
      ...overview.balances,
      courier: { amount: value, entered: true },
    },
    balanceTotal,
    grandTotal: round2(overview.stockTotal + balanceTotal),
  };
};

const applyLateCourierProductStock = (overview, amount, details = []) => {
  const value = round2(amount);
  const previous = overview.stock.find((row) => row.key === "courierProduct");
  const stockTotal = round2(overview.stockTotal - previous.value + value);
  return {
    ...overview,
    stock: overview.stock.map((row) =>
      row.key === "courierProduct" ? { ...row, value, entered: true, details } : row,
    ),
    stockTotal,
    grandTotal: round2(stockTotal + overview.balanceTotal),
  };
};

// One party's statement: oldest first to build the running balance, returned
// newest first for reading.
const buildStatement = (entries) => {
  let balance = 0;
  let totalDue = 0;
  let totalPaid = 0;
  const rows = [...entries]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id)
    .map((entry) => {
      const due = round2(entry.due);
      const paid = round2(entry.paid);
      balance = round2(balance + due - paid);
      totalDue = round2(totalDue + due);
      totalPaid = round2(totalPaid + paid);
      return { ...entry, due, paid, balance };
    });
  return { rows: rows.reverse(), totalDue, totalPaid, balance };
};

// What moved since the previous day. A row can be on only one of the two lists:
// they leave out zero amounts, so a due just cleared or a stock just finished
// has no row on the other day. One name can have several rows (Pending Salary,
// one per payroll), so rows are added up per name first. Rows match by id; by
// name when a list has no ids (stock items, Pending Salary). Stock rows also
// compare quantity, since a quantity can move while the value stays the same.
const diffPartyAmounts = (current = [], previous = []) => {
  const all = [...current, ...previous];
  const useId = all.every((row) => row.id);
  const hasQuantity = all.some((row) => row.quantity !== undefined);
  const keyOf = (row) => (useId ? row.id : row.name);
  const parties = new Map();
  const add = (rows, amountField, quantityField) =>
    rows.forEach((row) => {
      const party = parties.get(keyOf(row)) || {
        id: useId ? row.id : null,
        name: row.name,
        previous: 0,
        amount: 0,
        ...(hasQuantity ? { previousQuantity: 0, quantity: 0 } : {}),
      };
      party[amountField] = round2(party[amountField] + row.amount);
      if (hasQuantity) {
        party[quantityField] = round2(party[quantityField] + Number(row.quantity || 0));
      }
      parties.set(keyOf(row), party);
    });
  add(previous, "previous", "previousQuantity");
  add(current, "amount", "quantity");
  return [...parties.values()]
    .map((party) => ({ ...party, change: round2(party.amount - party.previous) }))
    .filter((party) => party.change !== 0 || party.quantity !== party.previousQuantity)
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
};

// The Book rows and fund transfers behind a balance's move, one row per money
// movement: CashIn adds, CashOut takes away, and a transfer is one movement out
// of its source and one into its destination. Rows with no payment mode are
// dropped, as they are from the balance itself. Biggest movement first.
const buildBalanceEntries = (cashRows = [], transferRows = []) => {
  const joined = (...parts) =>
    parts
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" · ");
  const entry = (key, row, mode, fields) => ({
    key,
    mode: String(mode || "").trim().toLowerCase(),
    date: row.date,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    ...fields,
  });
  return [
    ...cashRows.map((row) =>
      entry(`cash-${row.Id}`, row, row.paymentMode, {
        type: row.paymentStatus === "CashIn" ? "Cash In" : "Cash Out",
        account: joined(row.bankName, row.bankAccount),
        details: joined(row.partyName, row.category, row.receiverName, row.fromParty, row.note, row.remarks),
        amount: round2(row.paymentStatus === "CashIn" ? row.amount : -Number(row.amount || 0)),
      }),
    ),
    ...transferRows.flatMap((row) => [
      entry(`transfer-${row.Id}-out`, row, row.fromPaymentMode, {
        type: "Fund Transfer",
        account: joined(row.fromBankName, row.fromBankAccount),
        details: joined(`To ${joined(row.toPaymentMode, row.toBankName, row.toBankAccount)}`, row.note, row.remarks),
        amount: round2(-Number(row.amount || 0)),
      }),
      entry(`transfer-${row.Id}-in`, row, row.toPaymentMode, {
        type: "Fund Transfer",
        account: joined(row.toBankName, row.toBankAccount),
        details: joined(`From ${joined(row.fromPaymentMode, row.fromBankName, row.fromBankAccount)}`, row.note, row.remarks),
        amount: round2(row.amount),
      }),
    ]),
  ]
    .filter((row) => row.mode)
    .sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount));
};

// The same for a balance with its own table (Petty Cash, DM Expense). Its figure
// counts every row whatever the payment mode, so none is dropped here.
const buildLedgerEntries = (rows = [], prefix) => {
  const joined = (...parts) =>
    parts
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" · ");
  return rows
    .map((row) => ({
      key: `${prefix}-${row.Id}`,
      date: row.date,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
      type: row.paymentStatus === "CashIn" ? "Cash In" : "Cash Out",
      account: joined(row.paymentMode, row.bankName, row.bankAccount),
      details: joined(
        row.partyName,
        Number(row.usdAmount) > 0 ? `$${Number(row.usdAmount)} × ${Number(row.usdRate)}` : "",
        row.category,
        row.note,
        row.remarks,
      ),
      amount: round2(row.paymentStatus === "CashIn" ? row.amount : -Number(row.amount || 0)),
    }))
    .sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount));
};

// A party's rows as they moved between the previous day's saved figure (`after`)
// and this day's (`before`; none while the day is live). A row counted then and
// not now was deleted, counted now and not then was added, counted in both but
// touched in between was edited. With no saved figure to compare against, only
// rows dated after the previous day can be told apart.
const classifyPartyChanges = (rows, { after, before, previousDate }) => {
  const at = (value) => (value ? new Date(value).getTime() : null);
  const start = at(after);
  const end = at(before);
  const atOrAfterStart = (time) => time !== null && start !== null && time >= start;
  const beforeEnd = (time) => end === null || time < end;

  return rows
    .map((row) => {
      const created = at(row.createdAt);
      const updated = at(row.updatedAt);
      const deleted = at(row.deletedAt);
      const countedThen =
        String(row.date).slice(0, 10) <= previousDate &&
        (start === null ? deleted === null : created < start && (deleted === null || deleted >= start));
      const countedNow = beforeEnd(created) && (deleted === null || !beforeEnd(deleted));

      if (countedThen && !countedNow) return { ...row, action: "Deleted", when: row.deletedAt };
      if (!countedThen && countedNow) return { ...row, action: "Added", when: row.createdAt };
      if (countedThen && countedNow && atOrAfterStart(updated) && beforeEnd(updated)) {
        return { ...row, action: "Edited", when: row.updatedAt };
      }
      return null;
    })
    .filter(Boolean)
    .map(({ createdAt, updatedAt, deletedAt, ...row }) => row)
    .sort((x, y) => at(y.when) - at(x.when));
};

// A balance's entries that moved it, biggest first. An added row moves it by its
// amount and a deleted one by the opposite; an edit's move is unknown, because
// the old amount is not kept (null).
const changedBalanceEntries = (entries, range) =>
  classifyPartyChanges(entries, range)
    .map((entry) => ({
      ...entry,
      effect:
        entry.action === "Added"
          ? entry.amount
          : entry.action === "Deleted"
            ? round2(-entry.amount)
            : null,
    }))
    .sort((x, y) => Math.abs(y.amount) - Math.abs(x.amount));

module.exports = {
  changedBalanceEntries,
  classifyPartyChanges,
  addDays,
  buildBalanceEntries,
  buildLedgerEntries,
  diffPartyAmounts,
  buildStatement,
  datesToSave,
  applyLateCourierEntry,
  applyLateCourierProductStock,
};
