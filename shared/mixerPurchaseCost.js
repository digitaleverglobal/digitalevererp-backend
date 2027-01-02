const ApiError = require("../error/ApiError");
const { toBaseStockPayload } = require("../helpers/unitConversionHelper");

// Calculate in base units and round only the final finished-product price.
// Manufacture items are priced at the average cost of their Factory Stock row
// (when the mixer has a manufacturer) else Item Stock; packaging rows priced
// either at Packaging Item Stock (rows keyed by packagingItemId — the current
// rule) or Item Stock (legacy rows keyed by itemMasterId).
const calculateMixerPurchasePrice = async ({
  mixItems = [], packagingItems = [], combo, unitWage = 0, othersCost = 0,
  manufacturerId = null, transaction, db: suppliedDb, unitCostOf: suppliedResolver,
}) => {
  const db = suppliedDb || require("../models");
  const unitCostOf = suppliedResolver || ((itemId, average) => average);
  const averageOf = (stock) => {
    const quantity = toBaseStockPayload(stock.unit, stock.unitValue).unitValue;
    return quantity > 0 ? Number(stock.cost || 0) / quantity : null;
  };
  // A pool that has run out keeps its last recorded average — an ingredient
  // is never priced at ৳0 just because its stock is empty (e.g. editing an
  // old mixer after its material was used up). Required lazily (runner loads
  // models).
  const lastAverageOf = async (stockType, stock) => {
    if (!stock) return null;
    const { lastAverageByStockRow } = require("./averageCostRunner");
    const map = await lastAverageByStockRow(stockType, [stock.Id], transaction);
    return map.get(Number(stock.Id)) ?? null;
  };
  if (!(Number(combo) > 0)) throw new ApiError(400, "Combo quantity must be greater than 0");
  let total = Number(othersCost || 0);

  for (const row of mixItems || []) {
    const quantity = toBaseStockPayload(row.unit || "Pcs", row.unitValue).unitValue;
    if (!(quantity > 0)) continue;
    const item = await db.itemMaster.findOne({ where: { Id: Number(row.manufactureId) }, transaction });
    if (!item) throw new ApiError(400, `Item Stock ${row.manufactureId} not found for Mixer costing`);
    const stockUnit = toBaseStockPayload(item.unit, item.unitValue);
    const recipeUnit = toBaseStockPayload(row.unit || "Pcs", row.unitValue);
    if (String(stockUnit.unit).toLowerCase() !== String(recipeUnit.unit).toLowerCase()) {
      throw new ApiError(400, `Unit mismatch for Item Stock ${row.manufactureId}: recipe ${row.unit || "Pcs"}, stock ${item.unit}`);
    }
    let average = averageOf(item) ?? (await lastAverageOf("ItemStock", item)) ?? 0;
    if (manufacturerId && db.manufactureStock) {
      const factoryStock = await db.manufactureStock.findOne({
        where: { itemId: item.itemId, manufacturerId: Number(manufacturerId) },
        transaction,
      });
      const factoryAverage = factoryStock
        ? averageOf(factoryStock) ??
          (await lastAverageOf("FactoryStock", factoryStock))
        : null;
      if (factoryAverage != null) average = factoryAverage;
    }
    total += quantity * unitCostOf(item.itemId, average);
  }

  for (const row of packagingItems || []) {
    const quantity = toBaseStockPayload(row.unit || "Pcs", row.unitValue).unitValue;
    if (!(quantity > 0)) continue;

    if (row.packagingItemId !== undefined && row.packagingItemId !== null) {
      // Packaging Item Stock: weighted-average cost of that item's stock row.
      const packagingItemId = Number(row.packagingItemId);
      const stock = await db.packagingItemStock.findOne({
        where: { packagingItemId },
        order: [["createdAt", "ASC"]],
        transaction,
      });
      if (!stock) throw new ApiError(400, `Packaging Item Stock ${packagingItemId} not found for Mixer costing`);
      const stockUnit = toBaseStockPayload(stock.unit, stock.unitValue);
      const recipeUnit = toBaseStockPayload(row.unit || "Pcs", row.unitValue);
      if (String(stockUnit.unit).toLowerCase() !== String(recipeUnit.unit).toLowerCase()) {
        throw new ApiError(400, `Unit mismatch for Packaging Item Stock ${packagingItemId}: recipe ${row.unit || "Pcs"}, stock ${stock.unit}`);
      }
      const pkgFifo = require("./packagingFifoCostLayers");
      const last = (await pkgFifo.lastKnownUnitCostMap([packagingItemId])).get(packagingItemId) ?? 0;
      const average = await pkgFifo.currentUnitCost({ transaction, packagingItemId, fallback: last });
      total += quantity * Number(average || 0);
      continue;
    }

    // Legacy rows: Item Stock rows, priced the same way as manufacture items.
    const item = await db.itemMaster.findOne({ where: { Id: Number(row.itemMasterId) }, transaction });
    if (!item) throw new ApiError(400, `Item Stock ${row.itemMasterId} not found for Mixer costing`);
    const stockUnit = toBaseStockPayload(item.unit, item.unitValue);
    const recipeUnit = toBaseStockPayload(row.unit || "Pcs", row.unitValue);
    if (String(stockUnit.unit).toLowerCase() !== String(recipeUnit.unit).toLowerCase()) {
      throw new ApiError(400, `Unit mismatch for Item Stock ${row.itemMasterId}: recipe ${row.unit || "Pcs"}, stock ${item.unit}`);
    }
    const average = averageOf(item) ?? (await lastAverageOf("ItemStock", item)) ?? 0;
    total += quantity * unitCostOf(item.itemId, average);
  }

  return Math.round((total / Number(combo) + Number(unitWage || 0)) * 100) / 100;
};

module.exports = { calculateMixerPurchasePrice };
