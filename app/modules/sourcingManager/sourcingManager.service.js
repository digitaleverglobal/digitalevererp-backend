const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const ensureUniqueName = require("../../../shared/ensureUniqueName");
const { summarize } = require("../sourcingManagerHistory/sourcingManagerHistory.balance");

const SourcingManager = db.sourcingManager;
const SourcingManagerHistory = db.sourcingManagerHistory;

const LABEL = "Sourcing Manager";

const insertIntoDB = async ({ name, phone, note }) => {
  await ensureUniqueName(SourcingManager, name, { label: LABEL });
  return SourcingManager.create({ name: String(name || "").trim(), phone, note });
};

// Every manager with their balance, for the Credit Ledger list.
const getAllFromDB = async () => {
  const [managers, rows] = await Promise.all([
    SourcingManager.findAll({ order: [["name", "ASC"]], raw: true }),
    SourcingManagerHistory.findAll({
      attributes: ["sourcingManagerId", "entryType", "amount"],
      raw: true,
    }),
  ]);
  return managers.map((manager) => ({
    ...manager,
    ...summarize(
      rows.filter((row) => Number(row.sourcingManagerId) === Number(manager.Id)),
    ),
  }));
};

const updateOneFromDB = async (id, { name, phone, note }) => {
  await ensureUniqueName(SourcingManager, name, { excludeId: id, label: LABEL });
  return SourcingManager.update(
    { name: String(name || "").trim(), phone, note },
    { where: { Id: id } },
  );
};

const deleteIdFromDB = async (id) => {
  const entries = await SourcingManagerHistory.count({
    where: { sourcingManagerId: id },
  });
  if (entries) {
    throw new ApiError(400, "This manager has entries. Delete them first.");
  }
  return SourcingManager.destroy({ where: { Id: id } });
};

module.exports = { insertIntoDB, getAllFromDB, updateOneFromDB, deleteIdFromDB };
