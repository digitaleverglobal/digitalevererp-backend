const paginationHelpers = require("../../../helpers/paginationHelper");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const MixerService = require("../mixer/mixer.service");
const ComboProductionService = require("../comboProduction/comboProduction.service");

// Combo Split is the reverse of a Combo Production / Mixer run:
//   Stock Product  -(quantity)->  product leaves Stock Product
//   Factory Stock  <-(recipe items with a manufacturer)  recipe comes back
//   Item Stock     <-(recipe items without a manufacturer, packaging items)
// Recipe quantities come from the latest Mixer template for the combo
// (the same one Combo Production uses), scaled to the split quantity.

const ComboSplit = db.comboSplit;
const InventoryMaster = db.inventoryMaster;
const Product = db.product;

const toNumber = (value) => {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
};

const roundQuantity = (value) => Math.round(value * 10000) / 10000;

const FACTORY = "factory";
const ITEM = "item";

// Every recipe row gets its own destination. Key: "mix:<manufactureId>" or
// "pack:<itemMasterId>". Packaging rows only ever go to Item Stock.
const componentKey = (kind, id) => `${kind}:${id}`;

const scaleComponents = (rows, idKey, kind, quantity, destinations, defaultDest) =>
  (rows || []).map((row) => {
    const key = componentKey(kind, Number(row[idKey]));
    const requested = destinations?.[key];
    const destination =
      kind === "pack"
        ? ITEM
        : requested === FACTORY || requested === ITEM
          ? requested
          : defaultDest;
    return {
      [idKey]: Number(row[idKey]),
      name: row.name || null,
      unit: row.unit || "Pcs",
      unitValue: roundQuantity(toNumber(row.perCombo) * quantity),
      destination,
    };
  });

const buildComponents = (template, quantity, destinations) => {
  const defaultDest = template.manufacturerId ? FACTORY : ITEM;
  const packagingRule =
    template.stockRule === MixerService.STOCK_RULE_PACKAGING_STOCK
      ? MixerService.STOCK_RULE_PACKAGING_STOCK
      : MixerService.LEGACY_STOCK_RULE;
  const mixItems = scaleComponents(
    template.mixItems,
    "manufactureId",
    "mix",
    quantity,
    destinations,
    defaultDest,
  );
  if (!template.manufacturerId) {
    const wantsFactory = mixItems.find((row) => row.destination === FACTORY);
    if (wantsFactory) {
      throw new ApiError(
        400,
        `${wantsFactory.name || "An item"} has no manufacturer, so it cannot go to Factory Stock`,
      );
    }
  }
  return {
    mixItems,
    stockRule: packagingRule,
    packagingItems: scaleComponents(
      template.packagingItems,
      MixerService.packagingKeyOf(packagingRule),
      "pack",
      quantity,
      destinations,
      ITEM,
    ),
  };
};

const getSplittableCombos = async () => {
  const combos = await ComboProductionService.getCombos();
  return combos.map((combo) => ({
    productId: combo.productId,
    name: combo.name,
    manufacturerId: combo.manufacturerId,
    manufacturerName: combo.manufacturerName,
    mixItems: combo.mixItems,
    packagingItems: combo.packagingItems,
  }));
};

// Payload: { productId, quantity, date?, note? }
const insertIntoDB = async (payload = {}) => {
  const productId = Number(payload.productId || 0);
  const quantity = toNumber(payload.quantity);
  if (!productId) throw new ApiError(400, "Combo is required");
  if (!(quantity > 0)) {
    throw new ApiError(400, "Quantity must be greater than 0");
  }

  const combos = await ComboProductionService.getCombos();
  const template = combos.find((combo) => combo.productId === productId);
  if (!template) {
    throw new ApiError(
      404,
      "No Mixer recipe found for this combo — make it once from Mixer first",
    );
  }

  const inventory = await InventoryMaster.findOne({ where: { productId } });
  if (!inventory) {
    throw new ApiError(404, "This product is not in Stock Product");
  }
  if (toNumber(inventory.quantity) < quantity) {
    throw new ApiError(
      400,
      `Not enough stock. Available: ${toNumber(inventory.quantity)}`,
    );
  }

  const product = await Product.findOne({
    where: { Id: productId },
    attributes: ["Id", "name"],
    paranoid: false,
  });
  const destinations =
    payload.destinations && typeof payload.destinations === "object"
      ? payload.destinations
      : {};
  const components = buildComponents(template, quantity, destinations);
  const date = payload.date || new Date().toISOString().slice(0, 10);
  const note = String(payload.note || "").trim() || "Combo Split";

  return db.sequelize.transaction(async (transaction) => {
    const record = await ComboSplit.create(
      {
        productId,
        name: product?.name || template.name,
        quantity,
        manufacturerId: template.manufacturerId || null,
        manufacturerName: template.manufacturerName || null,
        components,
        date,
        note,
      },
      { transaction },
    );

    const context = {
      sourceType: "ComboSplit",
      sourceId: record.Id,
      operation: "CREATE",
    };

    // 1. The combo leaves Stock Product (and its product FIFO layers).
    await MixerService.removeMixerOutputFromInventory(
      { productId, combo: quantity, variants: [] },
      transaction,
      { ...context, stockType: "ProductStock" },
    );

    // 2. Recipe items come back, each to the destination chosen for it.
    const factoryItems = components.mixItems.filter(
      (row) => row.destination === FACTORY,
    );
    const itemItems = components.mixItems.filter(
      (row) => row.destination === ITEM,
    );
    if (factoryItems.length) {
      await MixerService.reconcileManufactureStock(
        { mixItems: factoryItems, manufacturerId: template.manufacturerId },
        { mixItems: [], manufacturerId: null },
        transaction,
        { ...context, stockType: "FactoryStock" },
      );
    }
    if (itemItems.length) {
      await MixerService.reconcileManufactureStock(
        { mixItems: itemItems, manufacturerId: null },
        { mixItems: [], manufacturerId: null },
        transaction,
        { ...context, stockType: "ItemStock" },
      );
    }

    // 3. Packaging items return to Item Stock.
    await MixerService.reconcilePackagingStock(
      components.packagingItems,
      [],
      transaction,
      {
        ...context,
        stockType:
          components.stockRule === MixerService.STOCK_RULE_PACKAGING_STOCK
            ? "PackagingItemStock"
            : "ItemStock",
      },
      components.stockRule,
    );

    return record;
  });
};

const getAllFromDB = async (filters = {}, options = {}) => {
  const { page, limit, skip, sortBy, sortOrder } =
    paginationHelpers.calculatePagination(options);

  const { count, rows } = await ComboSplit.findAndCountAll({
    order: [[sortBy || "Id", sortOrder || "DESC"]],
    limit,
    offset: skip,
  });

  return {
    meta: { page, limit, total: count },
    data: rows,
  };
};

const ComboSplitService = {
  getSplittableCombos,
  insertIntoDB,
  getAllFromDB,
};

module.exports = ComboSplitService;
