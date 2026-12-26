const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const {
  isAverageCostLive,
  lastAverageByStockRow,
  scheduleAverageRecompute,
} = require("../../../shared/averageCostRunner");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const {
  businessDate,
  POOLS,
  stockQuantity,
} = require("../../../shared/stockReportBalances");
const {
  ManufactureStockSearchableFields,
} = require("./manufactureStock.constants");
const {
  buildItemUnitCostResolver,
  baseOf,
} = require("../../../shared/itemUnitCostResolver");

const ManufactureStock = db.manufactureStock;

// Factory Stock always shows quantity/unit exactly as recorded (e.g. Ml, not
// auto-converted to Liter) — formatStockForDisplay's Ml->Liter/Gram->Kg
// conversion rewrites unitValue for display but leaves cost untouched,
// which silently corrupts the Unit Cost column (cost ends up divided by the
// converted quantity instead of the one it was actually priced against).
const toPlainStockRow = (record) => (record?.toJSON ? record.toJSON() : { ...record });

// Latest purchase cost (falling back to the flat Item Stock unit cost)
// per itemId, so a Factory Stock row still shows a reference unit cost after
// its own running `cost` has gone to 0 (quantity fully consumed).
const attachLastUnitCost = async (rows) => {
  if (!rows.length) return rows;
  const unitCostOf = await buildItemUnitCostResolver();
  // After weighted-average go-live the row's own average (cost ÷ quantity) is
  // the unit cost. An empty row keeps its last average (a price never drops
  // to 0 just because the stock ran out); the last purchase price only fills
  // in when no average was ever recorded.
  const averageLive = await isAverageCostLive();
  const lastAverage = averageLive
    ? await lastAverageByStockRow("FactoryStock", rows.map((row) => row.Id))
    : new Map();
  return rows.map((row) => {
    const quantity = baseOf(row.unit, row.unitValue);
    const average = quantity > 0 ? Number(row.cost) / quantity : 0;
    const unitCost =
      averageLive && quantity > 0
        ? average
        : lastAverage.get(Number(row.Id)) || unitCostOf(row.itemId, average);
    return { ...row, unitCost, lastUnitCost: unitCost };
  });
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);
  const { searchTerm, startDate, endDate, ...otherFilters } = filters;
  const andConditions = [];

  if (searchTerm && searchTerm.trim()) {
    andConditions.push({
      [Op.or]: ManufactureStockSearchableFields.map((field) => ({
        [field]: { [Op.iLike]: `%${searchTerm.trim()}%` },
      })),
    });
  }

  if (Object.keys(otherFilters).length) {
    andConditions.push(
      ...Object.entries(otherFilters).map(([key, value]) => ({
        [key]: { [Op.eq]: value },
      })),
    );
  }

  // Filters on the "Last Updated" date the Factory Stock table shows.
  // Either end may be given alone.
  if (startDate) {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    andConditions.push({ updatedAt: { [Op.gte]: start } });
  }
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    andConditions.push({ updatedAt: { [Op.lte]: end } });
  }

  andConditions.push({ deletedAt: { [Op.is]: null } });

  const whereConditions = andConditions.length
    ? { [Op.and]: andConditions }
    : {};

  const [data, count, totalQuantity, totalBalance] = await Promise.all([
    ManufactureStock.findAll({
      where: whereConditions,
      offset: skip,
      limit,
      paranoid: true,
      order:
        options.sortBy && options.sortOrder
          ? [[options.sortBy, options.sortOrder.toUpperCase()]]
          : [["createdAt", "DESC"]],
    }),
    ManufactureStock.count({ where: whereConditions }),
    ManufactureStock.sum("unitValue", { where: whereConditions }),
    // Empty rows keep a reference cost (see averageCostRunner) — not stock value.
    ManufactureStock.sum("cost", {
      where: { [Op.and]: [whereConditions, { unitValue: { [Op.gt]: 0 } }] },
    }),
  ]);

  return {
    meta: {
      count,
      page,
      limit,
      totalQuantity: totalQuantity || 0,
      totalBalance: Number(totalBalance || 0),
    },
    data: await attachLastUnitCost(data.map(toPlainStockRow)),
  };
};

const getDataById = async (id) => {
  const data = await ManufactureStock.findAll({
    where: { productId: id },
  });

  return attachLastUnitCost(data.map(toPlainStockRow));
};

const getAllFromDBWithoutQuery = async () => {
  const data = await ManufactureStock.findAll({
    paranoid: true,
    order: [["createdAt", "DESC"]],
  });

  return attachLastUnitCost(data.map(toPlainStockRow));
};

// Unit Cost edit (admin/superAdmin): quantity stays, cost becomes quantity ×
// the entered unit cost. Logged as a zero-quantity REVALUATION movement on this
// Factory Stock row, so the average engine keeps the entered price as the new
// average. A plain `cost` edit alone is overwritten by the recompute job,
// which rebuilds the row's average from the ledger.
const updateUnitCostFromDB = async (id, payload = {}) => {
  const record = await ManufactureStock.findOne({ where: { Id: id } });
  if (!record) throw new ApiError(404, "Factory stock not found");

  const unitCost = Number(payload.unitCost);
  if (
    payload.unitCost === "" ||
    payload.unitCost === null ||
    !Number.isFinite(unitCost) ||
    unitCost < 0
  ) {
    throw new ApiError(400, "Unit cost must be a non-negative number");
  }
  const average = Math.round(unitCost * 10000) / 10000;
  const quantity = stockQuantity(toPlainStockRow(record), POOLS.FactoryStock);
  const cost = Math.round(average * Math.max(quantity, 0) * 100) / 100;

  await db.sequelize.transaction(async (transaction) => {
    await record.update({ cost }, { transaction });
    await db.stockMovement.create(
      {
        sourceType: "PriceRevaluation",
        sourceId: record.Id,
        operation: "REVALUATION",
        stockType: "FactoryStock",
        stockRowId: record.Id,
        itemId: record.itemId,
        manufacturerId: record.manufacturerId,
        name: record.name,
        direction: "NONE",
        unit: record.unit,
        date: businessDate(),
        quantityChange: 0,
        balanceBefore: quantity,
        balanceAfter: quantity,
        averageCostAfter: average,
      },
      { transaction },
    );
    transaction.afterCommit(() => scheduleAverageRecompute());
  });

  const [updated] = await attachLastUnitCost([toPlainStockRow(await record.reload())]);
  return updated;
};

const ManufactureStockService = {
  getAllFromDB,
  getDataById,
  getAllFromDBWithoutQuery,
  updateUnitCostFromDB,
};

module.exports = ManufactureStockService;
