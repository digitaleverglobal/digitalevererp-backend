const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const { DamageReturnSearchableFields } = require("./damageReturn.constants");
const parseVariants = require("../../../shared/parseVariants");
const { createStockTracker } = require("../../../shared/stockChangeTracker");
const mergeVariants = require("../../../shared/mergeVariants");
const subtractVariants = require("../../../shared/subtractVariants");
const {
  getVariantQuantityTotal,
} = require("../../../shared/variantQuantity");

const DamageProduct = db.damageProduct;
const DamageStock = db.damageStock;
const Supplier = db.supplier;
const SupplierHistory = db.supplierHistory;
const Warehouse = db.warehouse;

const findDamageStockByProductId = async (productId, transaction) =>
  DamageStock.findOne({
    where: { productId },
    transaction,
    lock: transaction?.LOCK?.UPDATE,
  });

const findDamageStockByReference = async (receivedId, transaction) => {
  const byId = await DamageStock.findOne({
    where: { Id: receivedId },
    transaction,
    lock: transaction?.LOCK?.UPDATE,
  });
  if (byId) return byId;

  return DamageStock.findOne({
    where: { productId: receivedId },
    transaction,
    lock: transaction?.LOCK?.UPDATE,
  });
};

const insertIntoDB = async (data) => {
  const {
    quantity,
    receivedId,
    variants,
    date,
    note,
    status,
    supplierId,
    warehouseId,
    batchId,
  } = data;

  const returnQty = Number(quantity);
  const rid = Number(receivedId);
  const incomingVariants = parseVariants(variants);

  if (!rid) throw new ApiError(400, "receivedId is required");
  if (!returnQty || returnQty <= 0) {
    throw new ApiError(400, "Quantity must be greater than 0");
  }

  const finalStatus = String(status || "").trim() || "Active";

  return await db.sequelize.transaction(async (t) => {
    const dStock = await findDamageStockByReference(rid, t);
    if (!dStock) throw new ApiError(404, "Damage stock product not found");

    const availableQty = Number(dStock.quantity || 0);
    if (availableQty < returnQty) {
      throw new ApiError(400, `Not enough damage stock. Available: ${availableQty}`);
    }

    const catalogProductId = Number(dStock.productId);
    // DamageStock.productId is a Products.Id, but DamageProducts.productId has
    // a foreign key to InventoryMasters.Id (see damageProduct.service.js, which
    // stores the inventory row Id). Resolve the inventory row, or the insert
    // fails with a FK constraint error.
    const inventory = catalogProductId
      ? await db.inventoryMaster.findOne({
          where: { productId: catalogProductId },
          order: [["Id", "ASC"]],
          transaction: t,
        })
      : null;
    if (!inventory) {
      throw new ApiError(
        404,
        `${dStock.name}: matching Stock Product not found (Products.Id ${catalogProductId || "missing"})`,
      );
    }

    // DamageStock prices are running totals; the returned share leaves at the
    // stock's per-unit value (same rule as Damage Repair).
    const unitPurchase = Number(dStock.purchase_price || 0) / availableQty;
    const unitSale = Number(dStock.sale_price || 0) / availableQty;
    const returnPurchase = unitPurchase * returnQty;
    const returnSale = unitSale * returnQty;

    const result = await DamageProduct.create(
      {
        name: dStock.name,
        supplierId,
        warehouseId,
        quantity: returnQty,
        variants: incomingVariants,
        source: "Damage Return",
        batchId: batchId || `batch-${Date.now()}`,
        purchase_price: returnPurchase,
        sale_price: returnSale,
        productId: inventory.Id,
        status: finalStatus || "---",
        note: finalStatus === "Approved" ? null : note || null,
        date: date,
      },
      { transaction: t },
    );

    const tracker = createStockTracker({
      transaction: t,
      sourceType: "DamageReturn",
      sourceId: result.Id,
      operation: "CREATE",
      date,
    });
    await tracker.touch("DamageStock", dStock);

    // Goods sent back reduce the supplier's due by their purchase cost (same
    // value as the return's Amount); beyond the due it becomes an advance.
    const supplierCredit = Math.round(returnPurchase);
    if (Number(supplierId) && supplierCredit > 0) {
      await SupplierHistory.create(
        {
          supplierId: Number(supplierId),
          damageReturnId: result.Id,
          amount: supplierCredit,
          status: "Return",
          date: date || new Date().toISOString().slice(0, 10),
        },
        { transaction: t },
      );
    }

    const nextDamageVariants = incomingVariants.length
      ? subtractVariants(dStock.variants, incomingVariants)
      : dStock.variants;
    const nextDamageQty = incomingVariants.length
      ? getVariantQuantityTotal(nextDamageVariants)
      : Math.max(0, availableQty - returnQty);

    await dStock.update(
      {
        quantity: nextDamageQty,
        variants: nextDamageVariants,
        purchase_price: Math.max(0, Number(dStock.purchase_price || 0) - returnPurchase),
        sale_price: Math.max(0, Number(dStock.sale_price || 0) - returnSale),
      },
      { transaction: t },
    );
    await tracker.flush();

    return result;
  });
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);
  const { searchTerm, startDate, endDate, ...otherFilters } = filters;

  const andConditions = [{ source: "Damage Return" }];

  if (searchTerm && searchTerm.trim()) {
    andConditions.push({
      [Op.or]: DamageReturnSearchableFields.map((field) => ({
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

  andConditions.push({ deletedAt: { [Op.is]: null } });

  const whereConditions = { [Op.and]: andConditions };

  const result = await DamageProduct.findAll({
    where: whereConditions,
    offset: skip,
    limit,
    include: [
      { model: Supplier, as: "supplier", attributes: ["Id", "name"] },
      { model: Warehouse, as: "warehouse", attributes: ["Id", "name"] },
    ],
    paranoid: true,
    order: options.sortBy && options.sortOrder
      ? [[options.sortBy, options.sortOrder.toUpperCase()]]
      : [["createdAt", "DESC"]],
  });

  const [count, totalQuantity] = await Promise.all([
    DamageProduct.count({ where: whereConditions }),
    DamageProduct.sum("quantity", { where: whereConditions }),
  ]);

  return {
    meta: { count, totalQuantity: totalQuantity || 0, page, limit },
    data: result,
  };
};

const deleteIdFromDB = async (id) => {
  return await db.sequelize.transaction(async (t) => {
    const ret = await DamageProduct.findOne({
      where: { Id: id, source: "Damage Return" },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!ret) throw new ApiError(404, "Damage Return product not found");

    const qty = Number(ret.quantity || 0);
    const itemVariants = parseVariants(ret.variants);

    const dStock = await findDamageStockByProductId(Number(ret.productId), t);
    const tracker = createStockTracker({
      transaction: t,
      sourceType: "DamageReturn",
      sourceId: ret.Id,
      operation: "DELETE",
      date: ret.date,
    });
    await tracker.touch("DamageStock", dStock);
    if (dStock) {
      const restoredVariants = mergeVariants(dStock.variants, itemVariants);
      const restoredQuantity = restoredVariants.length
        ? getVariantQuantityTotal(restoredVariants)
        : Number(dStock.quantity || 0) + qty;

      await dStock.update(
        {
          quantity: restoredQuantity,
          variants: restoredVariants,
          purchase_price: Number(dStock.purchase_price || 0) + Number(ret.purchase_price || 0),
          sale_price: Number(dStock.sale_price || 0) + Number(ret.sale_price || 0),
        },
        { transaction: t },
      );
    }

    await tracker.flush();

    // The goods are back with us, so the supplier's due comes back too.
    await SupplierHistory.destroy({
      where: { damageReturnId: ret.Id },
      transaction: t,
    });
    await DamageProduct.destroy({ where: { Id: id }, transaction: t });
    return { deleted: true };
  });
};

module.exports = {
  insertIntoDB,
  getAllFromDB,
  deleteIdFromDB,
};
