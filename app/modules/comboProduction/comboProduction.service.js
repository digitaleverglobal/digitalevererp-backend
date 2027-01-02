const ApiError = require("../../../error/ApiError");
const db = require("../../../models");
const MixerService = require("../mixer/mixer.service");

// Combo Production re-runs an existing Mixer recipe: the user picks a combo
// (a product already made on the Mixer screen), a warehouse and a quantity.
// The latest Mixer entry for that product is the template — its recipe is
// scaled per combo and saved as a regular Mixer row tagged
// `combo_production`, so Item Stock / Factory Stock / Stock Product, the
// received-product row, stock movements and costing all follow the exact
// same path as a Mixer entry. No wage or other cost is charged.

const Mixer = db.mixer;
const ItemMaster = db.itemMaster;
const InventoryMaster = db.inventoryMaster;
const Warehouse = db.warehouse;

const {
  MIXER_ENTRY_TYPE,
  COMBO_PRODUCTION_ENTRY_TYPE,
  parseMixerNote,
  STOCK_RULE_PACKAGING_STOCK,
  LEGACY_STOCK_RULE,
  packagingKeyOf,
} = MixerService;

// Name and unit of a recipe row. Packaging rows of the current rule are looked
// up in Packaging Item Stock (keyed `p:<packagingItemId>`), old ones in Item
// Stock (keyed by the ItemMaster id).
const lookupKey = (rule, id) =>
  rule === STOCK_RULE_PACKAGING_STOCK ? `p:${id}` : Number(id);

const toNumber = (value) => {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
};

const roundQuantity = (value) => Math.round(value * 10000) / 10000;

// Same rule as the Mixer form's Unit box: a recipe row keeps its own unit
// only when it belongs to the stock's weight/volume family (Gram/Kg,
// Ml/Liter); otherwise the stock's unit wins. Older recipes saved packaging
// rows as "Pcs" for Gram items — the Mixer screen shows Gram, so must this.
const UNIT_FAMILIES = [
  ["gram", "kg"],
  ["ml", "liter", "litre"],
];
const unitKey = (unit) =>
  String(unit || "")
    .trim()
    .toLowerCase();
const resolveRowUnit = (rowUnit, stockUnit) => {
  const family = UNIT_FAMILIES.find((members) =>
    members.includes(unitKey(stockUnit)),
  );
  if (family && family.includes(unitKey(rowUnit))) return rowUnit;
  return stockUnit || rowUnit || "Pcs";
};

const loadItemUnits = async (metas) => {
  const itemIds = new Set();
  const packagingIds = new Set();
  for (const meta of metas) {
    meta.mixItems.forEach((item) => itemIds.add(Number(item.manufactureId)));
    const rule = meta.stockRule === STOCK_RULE_PACKAGING_STOCK
      ? STOCK_RULE_PACKAGING_STOCK
      : LEGACY_STOCK_RULE;
    meta.packagingItems.forEach((item) =>
      rule === STOCK_RULE_PACKAGING_STOCK
        ? packagingIds.add(Number(item.packagingItemId))
        : itemIds.add(Number(item.itemMasterId)),
    );
  }
  const items = itemIds.size
    ? await ItemMaster.findAll({
        where: { Id: [...itemIds] },
        attributes: ["Id", "name", "unit"],
        paranoid: false,
      })
    : [];
  const map = new Map(items.map((item) => [Number(item.Id), item]));

  if (packagingIds.size) {
    const stocks = await db.packagingItemStock.findAll({
      where: { packagingItemId: [...packagingIds] },
      attributes: ["packagingItemId", "name", "unit"],
      order: [["createdAt", "ASC"]],
      paranoid: false,
    });
    for (const stock of stocks) {
      const key = `p:${Number(stock.packagingItemId)}`;
      if (!map.has(key)) map.set(key, { name: stock.name, unit: stock.unit });
    }
  }
  return map;
};

const perComboRows = (rows, idKey, combo, items, rule) =>
  (rows || []).map((row) => ({
    [idKey]: Number(row[idKey]),
    unit: resolveRowUnit(
      row.unit,
      items.get(lookupKey(rule, row[idKey]))?.unit,
    ),
    perCombo: roundQuantity(toNumber(row.unitValue) / combo),
  }));

const scaleRows = (rows, idKey, combo, quantity, items, rule) =>
  (rows || []).map((row) => {
    const unitValue = roundQuantity(
      (toNumber(row.unitValue) / combo) * quantity,
    );
    return {
      [idKey]: Number(row[idKey]),

      unitValue,
      value: unitValue,
      quantity: 1,
      unit: resolveRowUnit(
        row.unit,
        items.get(lookupKey(rule, row[idKey]))?.unit,
      ),
    };
  });

// Latest Mixer entry (not a Combo Production run) per product, keyed by
// productId. Variant outputs are skipped — a single quantity can't say how
// many of each size/color to make.
const loadTemplates = async () => {
  const rows = await Mixer.findAll({
    where: { entryType: MIXER_ENTRY_TYPE },
    order: [["Id", "DESC"]],
    paranoid: true,
  });

  const templates = new Map();
  for (const row of rows) {
    const productId = Number(row.productId || 0);
    if (!productId || templates.has(productId)) continue;

    const combo = toNumber(row.combo);
    const meta = parseMixerNote(row.note);
    const hasRecipe = meta.mixItems.length || meta.packagingItems.length;
    if (combo <= 0 || !hasRecipe || (meta.variants || []).length) continue;

    templates.set(productId, { row, meta, combo });
  }

  return templates;
};

const getCombos = async () => {
  const templates = [...(await loadTemplates()).values()];

  const items = await loadItemUnits(templates.map(({ meta }) => meta));
  // Show the product's current name — Mixer rows keep the name they were
  // saved with, which goes stale after the product is renamed.
  const productIds = templates.map(({ row }) => Number(row.productId));
  const products = productIds.length
    ? await db.product.findAll({
        where: { Id: productIds },
        attributes: ["Id", "name"],
        paranoid: false,
      })
    : [];
  const productNames = new Map(
    products.map((product) => [Number(product.Id), product.name]),
  );
  const withName = (row, idKey, rule) => ({
    ...row,
    name:
      items.get(lookupKey(rule, row[idKey]))?.name || `Item #${row[idKey]}`,
  });

  return templates
    .map(({ row, meta, combo }) => {
      const rule = meta.stockRule === STOCK_RULE_PACKAGING_STOCK
        ? STOCK_RULE_PACKAGING_STOCK
        : LEGACY_STOCK_RULE;
      const packagingKey = packagingKeyOf(rule);
      return {
        templateMixerId: row.Id,
        productId: Number(row.productId),
        name: productNames.get(Number(row.productId)) || row.name,
        manufacturerId: meta.manufacturerId || row.manufacturerId || null,
        manufacturerName: meta.manufacturerName || row.manufacturerName || null,
        warehouseId: meta.warehouseId || null,
        lastMixedOn: row.date,
        stockRule: rule,
        mixItems: perComboRows(meta.mixItems, "manufactureId", combo, items, LEGACY_STOCK_RULE).map(
          (item) => withName(item, "manufactureId", LEGACY_STOCK_RULE),
        ),
        packagingItems: perComboRows(
          meta.packagingItems,
          packagingKey,
          combo,
          items,
          rule,
        ).map((item) => withName(item, packagingKey, rule)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
};

// One modal submit can add several combos (each to its own Stock Product).
// Payload: { date, note, items: [{ productId, warehouseId, quantity }] } —
// a single { productId, warehouseId, quantity } is still accepted. All rows
// are saved in one transaction, so either every combo is added or none.
const normalizeItems = (payload) => {
  const rawItems = Array.isArray(payload.items) ? payload.items : [payload];
  if (!rawItems.length) throw new ApiError(400, "Add at least one combo");

  return rawItems.map((item, index) => {
    const label = rawItems.length > 1 ? `Row ${index + 1}: ` : "";
    const productId = Number(item?.productId || 0);
    const warehouseId = Number(item?.warehouseId || 0);
    const quantity = toNumber(item?.quantity);

    if (!productId) throw new ApiError(400, `${label}Combo is required`);
    if (!warehouseId) throw new ApiError(400, `${label}Warehouse is required`);
    if (!(quantity > 0)) {
      throw new ApiError(400, `${label}Quantity must be greater than 0`);
    }
    return { productId, warehouseId, quantity, label };
  });
};

const buildMixerPayload = async (
  { productId, warehouseId, quantity },
  template,
  { date, note },
) => {
  const { row, meta, combo } = template;
  const items = await loadItemUnits([meta]);
  const inventory = await InventoryMaster.findOne({
    where: { productId },
    attributes: ["sale_price"],
  });
  // Keep the product's current sale price — Mixer writes this onto Stock
  // Product, and Combo Production shouldn't change it.
  const salePrice =
    toNumber(inventory?.sale_price) || toNumber(meta.sale_price);

  return {
    productId,
    manufacturerId: meta.manufacturerId || row.manufacturerId || null,
    warehouseId,
    mixItems: scaleRows(meta.mixItems, "manufactureId", combo, quantity, items, LEGACY_STOCK_RULE),
    packagingItems: scaleRows(
      meta.packagingItems,
      packagingKeyOf(meta.stockRule === STOCK_RULE_PACKAGING_STOCK ? STOCK_RULE_PACKAGING_STOCK : LEGACY_STOCK_RULE),
      combo,
      quantity,
      items,
      meta.stockRule === STOCK_RULE_PACKAGING_STOCK ? STOCK_RULE_PACKAGING_STOCK : LEGACY_STOCK_RULE,
    ),
    date,
    note,
    combo: quantity,
    variants: [],
    purchase_price_custom: false,
    sale_price: salePrice,
    unitWage: 0,
    othersCost: 0,
  };
};

const insertIntoDB = async (payload = {}) => {
  const entries = normalizeItems(payload);
  const shared = {
    date: payload.date || new Date().toISOString().slice(0, 10),
    note: String(payload.note || "").trim() || "Combo Production",
  };

  const templates = await loadTemplates();
  const warehouseIds = [...new Set(entries.map((entry) => entry.warehouseId))];
  const warehouses = await Warehouse.findAll({
    where: { Id: warehouseIds },
    attributes: ["Id"],
  });
  const knownWarehouses = new Set(warehouses.map((w) => Number(w.Id)));

  const prepared = [];
  for (const entry of entries) {
    const template = templates.get(entry.productId);
    if (!template) {
      throw new ApiError(
        404,
        `${entry.label}No Mixer recipe found for this combo — make it once from Mixer first`,
      );
    }
    if (!knownWarehouses.has(entry.warehouseId)) {
      throw new ApiError(404, `${entry.label}Warehouse not found`);
    }
    prepared.push({
      templateMixerId: template.row.Id,
      payload: await buildMixerPayload(entry, template, shared),
    });
  }

  const results = await db.sequelize.transaction(async (transaction) => {
    const created = [];
    for (const { templateMixerId, payload: mixerPayload } of prepared) {
      created.push(
        await MixerService.insertIntoDB(mixerPayload, {
          entryType: COMBO_PRODUCTION_ENTRY_TYPE,
          templateMixerId,
          transaction,
        }),
      );
    }
    return created;
  });

  return Array.isArray(payload.items) ? results : results[0];
};

const getAllFromDB = (filters, options) =>
  MixerService.getAllFromDB(filters, options, {
    entryType: COMBO_PRODUCTION_ENTRY_TYPE,
  });

const deleteIdFromDB = async (id) => {
  const existing = await Mixer.findOne({
    where: { Id: id, entryType: COMBO_PRODUCTION_ENTRY_TYPE },
    attributes: ["Id"],
  });
  if (!existing) throw new ApiError(404, "Combo Production entry not found");

  return MixerService.deleteIdFromDB(id);
};

module.exports = {
  getCombos,
  insertIntoDB,
  getAllFromDB,
  deleteIdFromDB,
};
