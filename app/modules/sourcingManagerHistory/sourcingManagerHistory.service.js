const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const {
  buildStatement,
  normalizePayment,
} = require("./sourcingManagerHistory.balance");

const SourcingManager = db.sourcingManager;
const SourcingManagerHistory = db.sourcingManagerHistory;

const ENTRY_TYPES = ["CashOut", "Voucher", "CashIn"];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const normalizeEntry = (
  { entryType, amount, date, voucherNo, note, paymentMode, bankName, bankAccount },
  { paymentRequired = true } = {},
) => {
  if (!ENTRY_TYPES.includes(entryType)) {
    throw new ApiError(400, "Entry type must be CashOut, Voucher or CashIn");
  }
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) {
    throw new ApiError(400, "Amount must be greater than 0");
  }
  if (!DATE_PATTERN.test(String(date || ""))) {
    throw new ApiError(400, "Date is required");
  }
  return {
    entryType,
    amount: value,
    date,
    voucherNo: entryType === "Voucher" ? voucherNo || null : null,
    note: note || null,
    ...normalizePayment(
      { entryType, paymentMode, bankName, bankAccount },
      { required: paymentRequired },
    ),
  };
};

const insertIntoDB = async ({ sourcingManagerId, file, ...payload }) => {
  const entry = normalizeEntry(payload);
  const manager = await SourcingManager.findByPk(sourcingManagerId);
  if (!manager) throw new ApiError(404, "Sourcing Manager not found");

  return SourcingManagerHistory.create({
    ...entry,
    sourcingManagerId: manager.Id,
    file: file || null,
  });
};

const getStatement = async ({ sourcingManagerId, startDate, endDate }) => {
  if (!sourcingManagerId) {
    throw new ApiError(400, "Sourcing Manager is required");
  }
  const rows = await SourcingManagerHistory.findAll({
    where: { sourcingManagerId },
    raw: true,
  });
  return buildStatement(rows, { startDate, endDate });
};

const updateOneFromDB = async (id, { file, ...payload }) => {
  const row = await SourcingManagerHistory.findByPk(id);
  if (!row) throw new ApiError(404, "Entry not found");

  return row.update({
    ...normalizeEntry(payload, { paymentRequired: false }),
    ...(file ? { file } : {}),
  });
};

const deleteIdFromDB = async (id) =>
  SourcingManagerHistory.destroy({ where: { Id: id } });

module.exports = { insertIntoDB, getStatement, updateOneFromDB, deleteIdFromDB };
