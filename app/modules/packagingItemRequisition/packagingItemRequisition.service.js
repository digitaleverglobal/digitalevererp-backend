const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const {
  PackagingItemRequisitionSearchableFields,
  PACKAGING_RECEIVED_STATUS,
} = require("./packagingItemRequisition.constants");

const PackagingItemRequisition = db.packagingItemRequisition;
const PackagingItem = db.packagingItem;
const PackagingItemPurchase = db.packagingItemPurchase;
const Supplier = db.supplier;

// Required lazily: the purchase service is large and loads models itself.
const purchaseService = () =>
  require("../packagingItemPurchase/packagingItemPurchase.service");

const normalizeOptionalId = (value) => {
  const id = Number(value);
  return Number.isFinite(id) && id > 0 ? id : null;
};

const toMoney = (value) => {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
};

const toDateKey = (value) =>
  value ? String(value).slice(0, 10) : new Date().toISOString().slice(0, 10);

const buildPayload = async (data = {}, existing = null) => {
  const packagingItemId =
    data.packagingItemId !== undefined
      ? normalizeOptionalId(data.packagingItemId)
      : normalizeOptionalId(existing?.packagingItemId);
  if (!packagingItemId) {
    throw new ApiError(400, "Packaging item is required");
  }

  const packagingItem = await PackagingItem.findOne({
    where: { Id: packagingItemId },
  });
  if (!packagingItem) {
    throw new ApiError(404, "Packaging item not found");
  }

  const quantity =
    data.quantity !== undefined ? toMoney(data.quantity) : toMoney(existing?.quantity);
  const amount =
    data.amount !== undefined ? toMoney(data.amount) : toMoney(existing?.amount);
  const othersCost =
    data.othersCost !== undefined
      ? toMoney(data.othersCost)
      : toMoney(existing?.othersCost);

  if (quantity <= 0) throw new ApiError(400, "Quantity must be greater than 0");
  if (amount < 0) throw new ApiError(400, "Amount cannot be negative");
  if (othersCost < 0) throw new ApiError(400, "Other cost cannot be negative");

  const pick = (key, fallback = null) =>
    data[key] !== undefined ? data[key] || fallback : existing?.[key] ?? fallback;

  return {
    packagingItemId,
    name: packagingItem.name,
    supplierId: normalizeOptionalId(
      data.supplierId !== undefined ? data.supplierId : existing?.supplierId,
    ),
    quantity,
    unit: pick("unit", "Pcs"),
    amount,
    othersCost,
    status: pick("status", "Pending"),
    procurement: pick("procurement"),
    remarks: pick("remarks"),
    note: pick("note"),
    date: pick("date"),
  };
};

// Posts (or re-posts) the Packaging Item Purchase for a received line. Stock
// and the supplier due come from the purchase service, which already handles
// both. Edits and un-receiving remove the old purchase first.
const removePurchase = async (requisition) => {
  if (!requisition.purchaseBatchId) return;
  const purchases = await PackagingItemPurchase.findAll({
    where: { batchId: requisition.purchaseBatchId },
    attributes: ["Id"],
  });
  for (const purchase of purchases) {
    await purchaseService().deleteIdFromDB(purchase.Id);
  }
  await requisition.update({ purchaseBatchId: null });
};

const postPurchase = async (requisition) => {
  const batchId = `PIR-${requisition.Id}-${Date.now()}`;
  await purchaseService().insertIntoDB({
    batchId,
    packagingItemId: requisition.packagingItemId,
    unit: requisition.unit || "Pcs",
    unitValue: Number(requisition.quantity || 0),
    cost: Number(requisition.amount || 0),
    othersCost: Number(requisition.othersCost || 0),
    supplierId: requisition.supplierId || null,
    date: toDateKey(requisition.date),
    note: `Packaging Item Requisition #${requisition.Id}`,
  });
  await requisition.update({ purchaseBatchId: batchId });
};

const syncReceipt = async (requisition) => {
  const received = requisition.status === PACKAGING_RECEIVED_STATUS;
  if (!received) {
    await removePurchase(requisition);
    return;
  }
  // Every save of a received line re-posts its purchase, so stock and the
  // supplier due always match the line's current quantity, cost and supplier.
  await removePurchase(requisition);
  await postPurchase(requisition);
};

const insertIntoDB = async (data = {}) => {
  const payload = await buildPayload(data);
  const created = await PackagingItemRequisition.create({
    ...payload,
    status: payload.status || "Pending",
  });
  await syncReceipt(created);
  return PackagingItemRequisition.findOne({ where: { Id: created.Id } });
};

const updateOneFromDB = async (id, data = {}) => {
  const existing = await PackagingItemRequisition.findOne({ where: { Id: id } });
  if (!existing) throw new ApiError(404, "Packaging item requisition not found");

  const payload = await buildPayload(data, existing);
  await existing.update(payload);
  await syncReceipt(existing);
  return PackagingItemRequisition.findOne({ where: { Id: id } });
};

const deleteIdFromDB = async (id) => {
  const existing = await PackagingItemRequisition.findOne({ where: { Id: id } });
  if (!existing) throw new ApiError(404, "Packaging item requisition not found");

  await removePurchase(existing);
  await existing.destroy();
  return existing;
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);
  const { searchTerm, startDate, endDate, ...otherFilters } = filters;
  const andConditions = [];

  if (searchTerm && searchTerm.trim()) {
    andConditions.push({
      [Op.or]: PackagingItemRequisitionSearchableFields.map((field) => ({
        [field]: { [Op.like]: `%${searchTerm.trim()}%` },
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

  if (startDate && endDate) {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    andConditions.push({ date: { [Op.between]: [start, end] } });
  }

  const whereConditions = andConditions.length
    ? { [Op.and]: andConditions }
    : {};

  const [rows, count] = await Promise.all([
    PackagingItemRequisition.findAll({
      where: whereConditions,
      offset: skip,
      limit,
      include: [
        { model: Supplier, as: "supplier", attributes: ["Id", "name"] },
      ],
      order:
        options.sortBy && options.sortOrder
          ? [[options.sortBy, options.sortOrder.toUpperCase()]]
          : [["Id", "DESC"]],
    }),
    PackagingItemRequisition.count({ where: whereConditions }),
  ]);

  return {
    meta: { count, page, limit },
    data: rows,
  };
};

const getAllFromDBWithoutQuery = async () =>
  PackagingItemRequisition.findAll({
    include: [{ model: Supplier, as: "supplier", attributes: ["Id", "name"] }],
    order: [["Id", "DESC"]],
  });

const getDataById = async (id) =>
  PackagingItemRequisition.findOne({
    where: { Id: id },
    include: [{ model: Supplier, as: "supplier", attributes: ["Id", "name"] }],
  });

module.exports = {
  insertIntoDB,
  updateOneFromDB,
  deleteIdFromDB,
  getAllFromDB,
  getAllFromDBWithoutQuery,
  getDataById,
};
