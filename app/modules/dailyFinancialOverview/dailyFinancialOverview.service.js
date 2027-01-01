const { Op } = require("sequelize");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const { businessDate } = require("../../../shared/stockReportBalances");
const {
  calculationStartDate,
} = require("../../../shared/calculationStartDate");
const {
  addDays,
  buildStatement,
  classifyPartyChanges,
  datesToSave,
  diffPartyAmounts,
} = require("../../../shared/dailyFinancialSnapshot");
const {
  computeStockMovementLedgerReport,
  computeItemFactoryStockReport,
  computePackagingStockReport,
  getCashEndingBalanceByPaymentMode,
  getCashEntriesBetween,
  getPettyCashEntriesBetween,
  getDmEntriesBetween,
  getPettyCashEndingBalance,
  getDmBalance,
} = require("../inventoryOverview/inventoryOverview.service");
const {
  getCourierBalanceReport,
} = require("../courierBalance/courierBalance.service");
const {
  getCourierProductStockReport,
} = require("../courierProductStock/courierProductStock.service");
const {
  getSupplierDueReport,
  getSupplierReceivableReport,
} = require("../supplier/supplier.service");
const {
  getDollarSupplierDueReport,
  getDollarSupplierReceivableReport,
} = require("../dollarSupplier/dollarSupplier.service");
const {
  getManufacturerDueReport,
  getManufacturerReceivableReport,
} = require("../manufacturer/manufacturer.service");
const {
  getPackagingManufacturerDueReport,
  getPackagingManufacturerReceivableReport,
} = require("../packagingManufacturer/packagingManufacturer.service");
const {
  getLenderPayableReport,
  getLenderReceivableReport,
} = require("../loan/loan.service");
const { getSalesDueReport } = require("../salesDue/salesDue.service");
const {
  getSalaryAdvanceReport,
} = require("../salaryAdvance/salaryAdvance.service");
const {
  getPendingPayrollSalaryReport,
} = require("../payrollRun/payrollRun.service");

const RECENT_ENTRIES_LIMIT = 30;

// Book (bank/cash/other modes) and Petty Cash count from the same start date
// as their own pages (Holy Gift: 2026-09-01; others: every entry).
const bookStartDate = () => calculationStartDate("BOOK_CALCULATION_START_DATE");
const pettyCashStartDate = () =>
  calculationStartDate("PETTY_CASH_CALCULATION_START_DATE");
const fromStartDate = (entries, start) =>
  start ? entries.filter((entry) => String(entry.date || "").slice(0, 10) >= start) : entries;

const n = (value) => Number(value || 0);
const round2 = (value) => Math.round(n(value) * 100) / 100;

// Only the date's own entries count: an older courier snapshot is not carried
// over. The report's rows are dated by the latest entry on or before `date`.
const courierProductStockOn = async (date) => {
  const report = await getCourierProductStockReport({ to: date });
  const rows = report.data.filter((row) => row.date === date);
  return {
    entered: rows.length > 0,
    amount: report.meta.totalEndingAmount,
    details: rows
      .map((row) => ({ name: row.status, amount: round2(row.endingAmount) }))
      .filter((row) => row.amount > 0),
  };
};

const resolveDate = (date) => {
  const today = businessDate();
  if (!date) return today;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new ApiError(400, "Date must be a valid YYYY-MM-DD value");
  }
  if (date > today) throw new ApiError(400, "Date cannot be in the future");
  return date;
};

const toPartyDetails = (rows, amountField, idField) =>
  (rows || [])
    .map((row) => ({
      id: idField ? row[idField] : null,
      name: row.name,
      amount: round2(row[amountField]),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);

// Each payable category's total, and who is owed how much within it. The
// salary report lists only its own date range, so the list starts from the
// beginning to cover every salary still pending on that date.
const computePayables = async (range) => {
  const [supplier, dollarSupplier, manufacturer, packagingManufacturer, lender, pendingSalary, salaryList] =
    await Promise.all([
      getSupplierDueReport(range),
      getDollarSupplierDueReport(range),
      getManufacturerDueReport(range),
      getPackagingManufacturerDueReport(range),
      getLenderPayableReport(range),
      getPendingPayrollSalaryReport(range),
      getPendingPayrollSalaryReport({ to: range.to }),
    ]);
  const payables = [
    { key: "supplier", report: supplier, idField: "supplierId" },
    { key: "dollarSupplier", report: dollarSupplier, idField: "dollarSupplierId" },
    { key: "manufacturer", report: manufacturer, idField: "manufacturerId" },
    { key: "packagingManufacturer", report: packagingManufacturer, idField: "manufacturerId" },
    { key: "lender", report: lender, idField: "loanId" },
    { key: "pendingSalary", report: pendingSalary, rows: salaryList.data, amountField: "salary" },
  ].map(({ key, report, rows, amountField, idField }) => ({
    key,
    value: round2(report?.meta?.totalEndingBalance),
    details: toPartyDetails(rows || report?.data, amountField || "endingBalance", idField),
  }));
  return {
    payables,
    payableTotal: round2(payables.reduce((sum, row) => sum + row.value, 0)),
  };
};

const computeReceivables = async (range) => {
  const reports = await Promise.all([
    getSalesDueReport(range),
    getSalaryAdvanceReport(range),
    getSupplierReceivableReport(range),
    getDollarSupplierReceivableReport(range),
    getManufacturerReceivableReport(range),
    getPackagingManufacturerReceivableReport(range),
    getLenderReceivableReport(range),
  ]);
  const receivables = [
    { key: "salesDue" },
    { key: "salaryAdvance" },
    { key: "supplier", idField: "supplierId" },
    { key: "dollarSupplier", idField: "dollarSupplierId" },
    { key: "manufacturer", idField: "manufacturerId" },
    { key: "packagingManufacturer", idField: "manufacturerId" },
    { key: "lender", idField: "loanId" },
  ].map(({ key, idField }, index) => ({
    key,
    value: round2(reports[index]?.meta?.totalEndingBalance),
    details: toPartyDetails(reports[index]?.data, "endingBalance", idField),
  }));
  return {
    receivables,
    receivableTotal: round2(
      receivables.reduce((sum, row) => sum + row.value, 0),
    ),
  };
};

// Each stock pool's value, and which items make it up.
const computeStock = async (asOf) => {
  const range = { from: asOf, to: asOf };
  const [productLedger, itemFactory, packaging, courierProduct] =
    await Promise.all([
      computeStockMovementLedgerReport(range),
      computeItemFactoryStockReport(range),
      computePackagingStockReport(range),
      courierProductStockOn(asOf),
    ]);

  const toItems = (rows, nameField, pool, costField) =>
    (rows || [])
      .map((row) => ({
        name: String(row[nameField] || "").trim(),
        quantity: round2(row[`${pool}Closing`]),
        unitPrice: round2(row[`${pool}PurchasePrice`]),
        amount: round2(row[`${pool}${costField}`]),
      }))
      .filter((row) => row.quantity > 0 || row.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  const productPool = (key, pool) => ({
    key,
    value: (productLedger.data || []).reduce(
      (sum, row) => sum + n(row[`${pool}ClosingPurchaseCost`]),
      0,
    ),
    details: toItems(productLedger.data, "productsName", pool, "ClosingPurchaseCost"),
  });
  const costPool = (key, report, pool) => ({
    key,
    value: report.meta?.[`${pool}PurchaseCost`],
    details: toItems(report.data, "name", pool, "ClosingCost"),
  });

  const stock = [
    costPool("item", itemFactory, "itemStock"),
    costPool("factory", itemFactory, "factoryStock"),
    productPool("product", "stockProduct"),
    productPool("damage", "damageStock"),
    productPool("repairing", "repairingStock"),
    costPool("packagingItem", packaging, "packagingItemStock"),
    costPool("packagingFactory", packaging, "packagingFactoryStock"),
    {
      key: "courierProduct",
      value: courierProduct.entered ? courierProduct.amount : 0,
      entered: courierProduct.entered,
      details: courierProduct.details,
    },
  ].map((row) => ({ ...row, value: round2(row.value) }));

  return {
    stock,
    stockTotal: round2(stock.reduce((sum, row) => sum + row.value, 0)),
  };
};

// One day's closing position, built from the same functions as the All Books
// statement so every figure here matches its closing balance for that date.
const computeOverview = async (asOf) => {
  const range = { from: asOf, to: asOf };

  const [
    stockSummary,
    courierBalance,
    modeRows,
    pettyCash,
    dollarAmount,
    dollarUsd,
    payableSummary,
    receivableSummary,
  ] = await Promise.all([
    computeStock(asOf),
    getCourierBalanceReport(range),
    getCashEndingBalanceByPaymentMode(asOf, bookStartDate()),
    getPettyCashEndingBalance(asOf, pettyCashStartDate()),
    getDmBalance(asOf, Op.lte),
    getDmBalance(asOf, Op.lte, "usdAmount"),
    computePayables(range),
    computeReceivables(range),
  ]);

  const modeAmount = (name) =>
    modeRows
      .filter(({ mode }) => mode.toLowerCase() === name)
      .reduce((sum, row) => sum + n(row.amount), 0);
  const otherModes = modeRows
    .filter(({ mode }) => !["bank", "cash"].includes(mode.toLowerCase()))
    .map(({ mode, amount }) => ({ mode, amount: round2(amount) }));

  // Only this date's own entries count: an older snapshot is not carried over.
  const courierEntered = courierBalance.meta?.balanceDate === asOf;
  const courierAmount = courierEntered
    ? round2(courierBalance.meta.totalAmount)
    : 0;
  const bank = round2(modeAmount("bank"));
  const cash = round2(modeAmount("cash"));
  const petty = round2(pettyCash);
  const dollar = round2(dollarAmount);

  const { stock, stockTotal } = stockSummary;
  const balanceTotal = round2(
    courierAmount +
      bank +
      cash +
      petty +
      dollar +
      otherModes.reduce((sum, row) => sum + row.amount, 0),
  );

  return {
    date: asOf,
    stock,
    stockTotal,
    balances: {
      courier: { amount: courierAmount, entered: courierEntered },
      bank,
      cash,
      pettyCash: petty,
      otherModes,
      dollar: { amount: dollar, usd: round2(dollarUsd) },
    },
    balanceTotal,
    grandTotal: round2(stockTotal + balanceTotal),
    ...payableSummary,
    ...receivableSummary,
  };
};

const saveSnapshot = async (date) => {
  const overview = await computeOverview(date);
  await db.dailyFinancialSnapshot.findOrCreate({
    where: { date },
    defaults: {
      stockTotal: overview.stockTotal,
      balanceTotal: overview.balanceTotal,
      payableTotal: overview.payableTotal,
      data: overview,
    },
  });
};

const saveMissingSnapshots = async (today = businessDate()) => {
  const lastSaved = await db.dailyFinancialSnapshot.max("date");
  const dates = datesToSave(lastSaved, today);
  for (const date of dates) {
    await saveSnapshot(date);
  }
  return dates;
};

// Every day is calculated from the records' own `date` field, so an entry
// made today but dated yesterday counts on yesterday, not today. The midnight
// snapshots are no longer read for figures (they stay as a saved history).
const overviewOn = async (asOf) => ({
  ...(await computeOverview(asOf)),
  savedAt: null,
});

// Balances as rows like the other sections.
const balanceRows = ({ courier, bank, cash, pettyCash, otherModes, dollar }) => [
  { key: "courier", value: courier.amount, entered: courier.entered },
  { key: "bank", value: bank },
  { key: "cash", value: cash },
  { key: "pettyCash", value: pettyCash },
  ...otherModes.map(({ mode, amount }) => ({ key: mode, value: amount })),
  { key: "dollar", value: dollar.amount },
];

// Each row with what moved since the day before.
const withChanges = (rows, previousRows, previousDate) =>
  rows.map((row) => {
    const before = previousRows.find(({ key }) => key === row.key);
    return {
      ...row,
      previousDate,
      previousValue: round2(before?.value),
      previousMissing: before?.entered === false,
      changes: diffPartyAmounts(row.details, before?.details),
    };
  });

const getOverview = async ({ date } = {}) => {
  const asOf = resolveDate(date);
  const previousDate = addDays(asOf, -1);
  const [overview, previous] = await Promise.all([
    overviewOn(asOf),
    overviewOn(previousDate),
  ]);
  // By date only: the entries are those dated on `asOf`.
  const range = { asOf, previousDate, after: null, before: null };
  const [bookEntries, pettyCashEntries, dollarEntries, dayActivity] = await Promise.all([
    getCashEntriesBetween(range),
    getPettyCashEntriesBetween(range),
    getDmEntriesBetween(range),
    getDayActivity(asOf),
  ]);
  // Courier Balance is typed in as one figure a day, so it has no entries.
  const entriesOf = (key) => {
    if (key === "courier") return undefined;
    if (key === "pettyCash") return fromStartDate(pettyCashEntries, pettyCashStartDate());
    if (key === "dollar") return dollarEntries;
    return fromStartDate(
      bookEntries.filter(({ mode }) => mode === key.toLowerCase()),
      bookStartDate(),
    );
  };
  return {
    ...overview,
    stock: withChanges(overview.stock, previous.stock, previousDate),
    receivables: withDayActivity(
      withChanges(overview.receivables, previous.receivables, previousDate),
      previous.receivables,
      dayActivity,
      { rows: overview.payables, previousRows: previous.payables, isFallback: false },
    ),
    payables: withDayActivity(
      withChanges(overview.payables, previous.payables, previousDate),
      previous.payables,
      dayActivity,
      { rows: overview.receivables, previousRows: previous.receivables, isFallback: true },
    ),
    balanceRows: withChanges(
      balanceRows(overview.balances),
      balanceRows(previous.balances),
      previousDate,
    ).map((row) => ({ ...row, entries: entriesOf(row.key) })),
  };
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;

// Saved snapshots, newest first, optionally within [startDate, endDate].
const getRecentEntries = async ({ startDate, endDate, page, limit } = {}) => {
  const pageSize = Math.min(
    Math.max(Number.parseInt(limit, 10) || RECENT_ENTRIES_LIMIT, 1),
    100,
  );
  const currentPage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const date = {};
  if (YMD.test(startDate || "")) date[Op.gte] = startDate;
  if (YMD.test(endDate || "")) date[Op.lte] = endDate;
  const where = Reflect.ownKeys(date).length ? { date } : {};

  const { count, rows } = await db.dailyFinancialSnapshot.findAndCountAll({
    where,
    order: [["date", "DESC"]],
    limit: pageSize,
    offset: (currentPage - 1) * pageSize,
    raw: true,
  });
  // Each listed day is recalculated by entry date, a few at a time.
  const overviews = [];
  const CONCURRENCY = 8;
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    overviews.push(
      ...(await Promise.all(
        rows.slice(i, i + CONCURRENCY).map(({ date }) => computeOverview(date)),
      )),
    );
  }
  return {
    data: overviews.map((overview) => ({
      date: overview.date,
      stockTotal: overview.stockTotal,
      balanceTotal: overview.balanceTotal,
      payableTotal: overview.payableTotal,
      receivableTotal: overview.receivableTotal,
    })),
    meta: {
      page: currentPage,
      limit: pageSize,
      total: count,
      totalPages: Math.max(Math.ceil(count / pageSize), 1),
    },
  };
};

const joinParts = (...parts) => parts.filter(Boolean).join(" · ");

// Each source's rows as statement entries, using the same rows and rules as its
// due report so the final balance equals that party's due.
const stamps = ({ createdAt, updatedAt, deletedAt }) => ({
  createdAt,
  updatedAt,
  deletedAt,
});

// "500 Pcs", "12.5 Kg" — what a due row was for, so the amount can be read.
const quantityLabel = (value, unit) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  const text = Number.isInteger(number) ? String(number) : String(Number(number.toFixed(3)));
  return joinParts(text, String(unit || "").trim()).replace(" · ", " ");
};

const rateOf = (amount, quantity) => {
  const qty = Number(quantity);
  const total = Number(amount);
  return qty > 0 && total > 0 ? Number((total / qty).toFixed(2)) : null;
};

// Rows by Id from a model, deleted ones included (the history row stays).
const byId = async (Model, ids, attributes) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await Model.findAll({
    where: { Id: { [Op.in]: unique } },
    attributes,
    paranoid: false,
    raw: true,
  });
  return new Map(rows.map((row) => [row.Id, row]));
};

// Mixer wage = combo × unit wage + others. combo is the produced quantity.
const mixerWork = async (rows) => {
  const mixers = await byId(
    db.mixer,
    rows.map((row) => row.mixerId),
    ["Id", "name", "combo", "unit", "unitValue", "unitWage"],
  );
  return (row) => {
    const mixer = mixers.get(row.mixerId);
    if (!mixer) return {};
    const combo = Number(mixer.combo);
    return Number.isFinite(combo) && combo > 0
      ? {
          product: mixer.name,
          quantity: quantityLabel(combo, "Pcs"),
          rate: Number(mixer.unitWage) > 0 ? Number(mixer.unitWage) : null,
        }
      : { product: mixer.name, quantity: quantityLabel(mixer.unitValue, mixer.unit) };
  };
};

const packagingMixerWork = async (rows) => {
  const mixers = await byId(
    db.packagingMixer,
    rows.map((row) => row.mixerId),
    ["Id", "name", "unit", "unitValue", "wage"],
  );
  return (row) => {
    const mixer = mixers.get(row.mixerId);
    if (!mixer) return {};
    return {
      product: mixer.name,
      quantity: quantityLabel(mixer.unitValue, mixer.unit),
      rate: Number(mixer.wage) > 0 ? Number(mixer.wage) : null,
    };
  };
};

const manufacturerEntries = (Model, workOf) => async (id, where, options) => {
  const rows = await Model.findAll({
    where: { ...where, ...(id ? { manufacturerId: id } : {}) },
    raw: true,
    ...options,
  });
  const work = await workOf(rows);
  return rows.map((row) => ({
    ...stamps(row),
    id: row.Id,
    partyId: row.manufacturerId,
    date: row.date,
    type: Number(row.credit) > 0 ? "Payment" : "Due",
    details: joinParts(row.description, row.note),
    ...work(row),
    due: row.debit,
    paid: row.credit,
  }));
};

const SUPPLIER_STATUS_LABELS = {
  Unpaid: "Due",
  Paid: "Paid",
  Discount: "Discount",
  Return: "Purchase Return",
};

const PARTY_HISTORY_SOURCES = {
  supplier: async (id, where, options) => {
    const rows = await db.supplierHistory.findAll({
      ...options,
      where: {
        ...where,
        ...(id ? { supplierId: id } : {}),
        status: { [Op.in]: Object.keys(SUPPLIER_STATUS_LABELS) },
      },
      raw: true,
    });
    // `manufactureId` points at an Item Purchase (the Manufacture model). A
    // purchase or requisition deleted later still labels the history row.
    const [purchases, requisitions] = await Promise.all([
      byId(
        db.manufacture,
        rows.map((row) => row.manufactureId),
        ["Id", "name", "variant", "unit", "unitValue", "cost"],
      ),
      byId(
        db.itemRequisition,
        rows.map((row) => row.itemRequisitionId),
        ["Id", "name", "quantity", "unit", "amount", "othersCost"],
      ),
    ]);
    const purchaseName = new Map(
      [...purchases.values()].map((row) => [row.Id, String(row.name || "").trim()]),
    );
    const workOf = (row) => {
      const requisition = requisitions.get(row.itemRequisitionId);
      if (requisition) {
        return {
          product: requisition.name,
          quantity: quantityLabel(requisition.quantity, requisition.unit),
          rate: rateOf(requisition.amount, requisition.quantity),
        };
      }
      const purchase = purchases.get(row.manufactureId);
      if (purchase) {
        return {
          product: joinParts(purchase.name, purchase.variant).replace(" · ", " - "),
          quantity: quantityLabel(purchase.unitValue, purchase.unit),
          rate: Number(purchase.cost) > 0 ? Number(purchase.cost) : null,
        };
      }
      return {};
    };
    return rows.map((row) => ({
      ...stamps(row),
      ...workOf(row),
      id: row.Id,
      partyId: row.supplierId,
      date: row.date,
      type: SUPPLIER_STATUS_LABELS[row.status],
      details: joinParts(
        row.paymentTitle,
        row.description,
        row.method,
        row.cashInOutId && "Book",
        row.itemRequisitionId && "Item Requisition",
        row.purchaseReturnProductId && "Purchase Return",
        row.damageReturnId && "Damage Return",
        row.manufactureId &&
          joinParts("Item Purchase", purchaseName.get(row.manufactureId)),
      ),
      due: row.status === "Unpaid" ? row.amount : 0,
      paid: row.status === "Unpaid" ? 0 : row.amount,
    }));
  },
  dollarSupplier: async (id, where, options) =>
    (
      await db.dollarSupplierHistory.findAll({
        ...options,
        where: {
          ...where,
          ...(id ? { dollarSupplierId: id } : {}),
          status: { [Op.in]: ["Unpaid", "Paid"] },
        },
        raw: true,
      })
    ).map((row) => ({
      ...stamps(row),
      id: row.Id,
      partyId: row.dollarSupplierId,
      date: row.date,
      type: row.status === "Unpaid" ? "Due" : "Paid",
      details:
        row.note ||
        (Number(row.usdAmount) > 0 ? `$${row.usdAmount} × ${row.usdRate}` : ""),
      due: row.status === "Unpaid" ? row.amount : 0,
      paid: row.status === "Unpaid" ? 0 : row.amount,
    })),
  manufacturer: manufacturerEntries(db.manufacturerTransaction, mixerWork),
  packagingManufacturer: manufacturerEntries(
    db.packagingManufacturerTransaction,
    packagingMixerWork,
  ),
  lender: async (id, where, options) =>
    (
      await db.lenderHistory.findAll({
        ...options,
        where: {
          ...where,
          ...(id ? { loanId: id } : {}),
          paymentStatus: { [Op.in]: ["CashIn", "CashOut"] },
        },
        raw: true,
      })
    ).map((row) => ({
      ...stamps(row),
      id: row.Id,
      partyId: row.loanId,
      date: row.date,
      type: row.paymentStatus === "CashIn" ? "Loan Taken" : "Repaid",
      details: joinParts(row.paymentMode, row.remarks || row.note),
      due: row.paymentStatus === "CashIn" ? row.amount : 0,
      paid: row.paymentStatus === "CashOut" ? row.amount : 0,
    })),
};

const PARTY_MODELS = {
  supplier: () => db.supplier,
  dollarSupplier: () => db.dollarSupplier,
  manufacturer: () => db.manufacturer,
  packagingManufacturer: () => db.packagingManufacturer,
  lender: () => db.loan,
};

// Every party's Due and Paid dated on `asOf`, per party type. A due and a
// payment on the same day can cancel out, leaving no change in the balance;
// this keeps that day's work visible.
const getDayActivity = async (asOf) => {
  const keys = Object.keys(PARTY_MODELS);
  const lists = await Promise.all(
    keys.map((key) => PARTY_HISTORY_SOURCES[key](null, { date: asOf })),
  );
  const activity = {};
  await Promise.all(
    keys.map(async (key, index) => {
      const parties = new Map();
      lists[index].forEach((entry) => {
        if (!entry.partyId) return;
        const party = parties.get(entry.partyId) || { dayDue: 0, dayPaid: 0, dayEntries: 0 };
        party.dayDue = round2(party.dayDue + n(entry.due));
        party.dayPaid = round2(party.dayPaid + n(entry.paid));
        party.dayEntries += 1;
        parties.set(entry.partyId, party);
      });
      const names = await byId(PARTY_MODELS[key](), [...parties.keys()], ["Id", "name"]);
      parties.forEach((party, id) => {
        party.name = String(names.get(id)?.name || `#${id}`).trim();
      });
      activity[key] = parties;
    }),
  );
  return activity;
};

const amountOf = (details, id) =>
  round2((details || []).filter((row) => row.id === id).reduce((sum, row) => sum + row.amount, 0));

// Adds each party's day Due/Paid to the change rows, and lists a party that had
// entries that day even when its balance did not move. A party with no balance
// on either day in either section is listed under payables.
const withDayActivity = (rows, previousRows, activity, otherSection) =>
  rows.map((row) => {
    const parties = activity[row.key];
    if (!parties) return row;
    const before = previousRows.find(({ key }) => key === row.key);
    const other = otherSection.rows.find(({ key }) => key === row.key);
    const otherBefore = otherSection.previousRows.find(({ key }) => key === row.key);
    const changes = row.changes.map((item) => {
      const day = parties.get(item.id);
      return day
        ? { ...item, dayDue: day.dayDue, dayPaid: day.dayPaid }
        : { ...item, dayDue: 0, dayPaid: 0 };
    });
    const listed = new Set(changes.map((item) => item.id));
    parties.forEach((day, id) => {
      if (listed.has(id)) return;
      const amount = amountOf(row.details, id);
      const previous = amountOf(before?.details, id);
      const here = amount || previous;
      const there = amountOf(other?.details, id) || amountOf(otherBefore?.details, id);
      if (!here && (there || !otherSection.isFallback)) return;
      changes.push({
        id,
        name: day.name,
        previous,
        amount,
        change: round2(amount - previous),
        dayDue: day.dayDue,
        dayPaid: day.dayPaid,
      });
    });
    return { ...row, changes, showDayActivity: true };
  });

// What moved this party's balance since the previous day's saved figure, deleted
// rows included: the statement alone cannot show an edit or a delete.
const getPartyChanges = async (source, partyId, asOf) => {
  const previousDate = addDays(asOf, -1);
  // By date only: the change is the rows dated on `asOf`.
  const after = null;
  const before = null;
  const rows = await source(
    partyId,
    {
      date: { [Op.lte]: asOf },
      [Op.or]: [
        { date: { [Op.gt]: previousDate } },
        ...(after
          ? ["createdAt", "updatedAt", "deletedAt"].map((field) => ({
              [field]: { [Op.gte]: after },
            }))
          : []),
      ],
    },
    { paranoid: false },
  );
  return {
    changesSince: previousDate,
    changes: classifyPartyChanges(rows, { after, before, previousDate }),
  };
};

const getPartyHistory = async ({ key, id, date } = {}) => {
  const asOf = resolveDate(date);
  const partyId = Number(id);
  const source = Object.hasOwn(PARTY_HISTORY_SOURCES, key)
    ? PARTY_HISTORY_SOURCES[key]
    : null;
  if (!source || !Number.isInteger(partyId) || partyId <= 0) {
    throw new ApiError(400, "A valid party type and id are required");
  }
  const [entries, partyChanges] = await Promise.all([
    source(partyId, { date: { [Op.lte]: asOf } }),
    getPartyChanges(source, partyId, asOf),
  ]);
  return { date: asOf, ...buildStatement(entries), ...partyChanges };
};

module.exports = {
  getOverview,
  getRecentEntries,
  getPartyHistory,
  saveMissingSnapshots,
};
