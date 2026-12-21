const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const ApiError = require("../../../error/ApiError");
const db = require("../../../models");
const {
  PackagingWorkReportSearchableFields,
} = require("./packagingWorkReport.constants");

const PackagingWorkReport = db.packagingWorkReport;
const PackagingWorkProduct = db.packagingWorkProduct;
const User = db.user;
const EmployeeList = db.employeeList;

// Same reach as CS Work Reports: these roles see everyone's reports.
const PRIVILEGED_ROLES = new Set(["superAdmin", "admin"]);
// Only these roles may rename / delete products from the product list.
const PRODUCT_MANAGER_ROLES = new Set(["superAdmin", "admin"]);

const reportIncludes = [
  {
    model: User,
    as: "user",
    attributes: ["Id", "FirstName", "LastName", "Email", "role"],
    required: false,
  },
  {
    model: EmployeeList,
    as: "employee",
    attributes: ["Id", "name", "employeeCode", "employee_id", "departmentId"],
    required: false,
  },
];

const roundQty = (value) => Math.round((Number(value) || 0) * 100) / 100;

const normalizeDate = (value, fallbackDate) =>
  String(value || fallbackDate || "").slice(0, 10);

const getActorName = (actor, employee) =>
  employee?.name ||
  `${actor?.FirstName || ""} ${actor?.LastName || ""}`.trim() ||
  actor?.Email ||
  "Employee";

const normalizeName = (value) => {
  const name = String(value || "").trim();
  if (!name) {
    throw new ApiError(400, "Name is required");
  }
  return name;
};

const normalizeQuantity = (value) => {
  if (value === undefined || value === null || value === "") return 0;
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue < 0) {
    throw new ApiError(400, "Quantity must be a positive number");
  }
  return roundQty(numberValue);
};

/* ========================
   PRODUCT LIST
======================== */

const normalizeProductName = (value) => {
  const name = String(value || "").replace(/\s+/g, " ").trim();
  if (!name) throw new ApiError(400, "Product name is required");
  if (name.length > 180) {
    throw new ApiError(400, "Product name must be 180 characters or less");
  }
  return name;
};

const assertUniqueProductName = async (name, excludeId) => {
  const where = { name };
  if (excludeId) where.Id = { [Op.ne]: excludeId };
  const duplicate = await PackagingWorkProduct.findOne({ where });
  if (duplicate) {
    throw new ApiError(409, `Product "${name}" already exists`);
  }
};

const getProducts = async () =>
  PackagingWorkProduct.findAll({
    attributes: ["Id", "name", "createdAt"],
    order: [["name", "ASC"]],
  });

const createProduct = async (payload, actor) => {
  const name = normalizeProductName(payload?.name);
  await assertUniqueProductName(name);
  return PackagingWorkProduct.create({ name, createdByUserId: actor?.Id || null });
};

const assertProductManager = (actor) => {
  if (!PRODUCT_MANAGER_ROLES.has(actor?.role)) {
    throw new ApiError(403, "Only admin can change or delete products");
  }
};

const updateProduct = async (id, payload, actor) => {
  assertProductManager(actor);
  const product = await PackagingWorkProduct.findByPk(id);
  if (!product) throw new ApiError(404, "Product not found");

  const name = normalizeProductName(payload?.name);
  await assertUniqueProductName(name, id);
  await product.update({ name });
  return product;
};

const deleteProduct = async (id, actor) => {
  assertProductManager(actor);
  const product = await PackagingWorkProduct.findByPk(id);
  if (!product) throw new ApiError(404, "Product not found");
  // Reports keep their own productName copy, so old rows still read fine.
  await product.destroy();
  return { deleted: true };
};

/* ========================
   REPORTS
======================== */

// Validates rows against the product list, merges repeated products, and
// snapshots the current product name onto each row.
const normalizeReportProducts = async (products) => {
  if (!Array.isArray(products)) return [];

  const merged = new Map();
  products.forEach((item) => {
    const productId = Number(item?.productId || 0);
    if (!productId) return;
    const quantity = normalizeQuantity(item?.quantity);
    if (!quantity) return;
    merged.set(productId, roundQty((merged.get(productId) || 0) + quantity));
  });

  if (!merged.size) return [];

  const productRows = await PackagingWorkProduct.findAll({
    where: { Id: Array.from(merged.keys()) },
    attributes: ["Id", "name"],
    paranoid: false,
    raw: true,
  });
  const nameById = new Map(productRows.map((row) => [Number(row.Id), row.name]));

  return Array.from(merged.entries()).map(([productId, quantity]) => {
    if (!nameById.has(productId)) {
      throw new ApiError(400, `Product #${productId} not found`);
    }
    return { productId, productName: nameById.get(productId), quantity };
  });
};

const buildPayload = async (payload = {}, fallbackDate, fallbackName) => {
  const data = {
    reportDate: normalizeDate(payload.reportDate, fallbackDate),
    name: normalizeName(payload.name || fallbackName),
  };

  if (!data.reportDate) {
    throw new ApiError(400, "reportDate is required");
  }

  data.products = await normalizeReportProducts(payload.products);
  if (!data.products.length) {
    throw new ApiError(400, "Add at least one product with quantity");
  }
  data.totalQuantity = roundQty(
    data.products.reduce((sum, item) => sum + item.quantity, 0),
  );

  return data;
};

const getEmployeeProfile = async (userId) =>
  EmployeeList.findOne({
    where: { userId },
    attributes: ["Id", "name", "employeeCode", "employee_id"],
  });

const buildEmployeeFilter = async (employeeId) => {
  if (!employeeId) return null;

  const employee = await EmployeeList.findOne({
    where: { Id: employeeId },
    attributes: ["Id", "userId"],
    raw: true,
  });

  const employeeConditions = [{ employeeId }];
  if (employee?.userId) {
    employeeConditions.push({ userId: employee.userId });
  }

  return { [Op.or]: employeeConditions };
};

const getDataById = async (id, actor) => {
  const where = { Id: id };

  if (!PRIVILEGED_ROLES.has(actor.role)) {
    where.userId = actor.Id;
  }

  const result = await PackagingWorkReport.findOne({
    where,
    include: reportIncludes,
  });

  if (!result) {
    throw new ApiError(404, "Packaging work report not found");
  }

  return result;
};

const createReport = async (payload, actor) => {
  const today = new Date().toISOString().slice(0, 10);
  const employee = await getEmployeeProfile(actor.Id);
  const data = await buildPayload(payload, today, getActorName(actor, employee));

  const existing = await PackagingWorkReport.findOne({
    where: { userId: actor.Id, reportDate: data.reportDate },
  });

  if (existing) {
    throw new ApiError(409, "You have already submitted this work report date");
  }

  const result = await PackagingWorkReport.create({
    userId: actor.Id,
    employeeId: employee?.Id || null,
    ...data,
  });

  return getDataById(result.Id, actor);
};

const updateReport = async (id, payload, actor) => {
  const existing = await PackagingWorkReport.findOne({
    where: { Id: id, userId: actor.Id },
  });

  if (!existing) {
    throw new ApiError(404, "Packaging work report not found");
  }

  const data = await buildPayload(payload, existing.reportDate, existing.name);

  if (data.reportDate !== String(existing.reportDate).slice(0, 10)) {
    const duplicate = await PackagingWorkReport.findOne({
      where: {
        Id: { [Op.ne]: id },
        userId: actor.Id,
        reportDate: data.reportDate,
      },
    });

    if (duplicate) {
      throw new ApiError(409, "You have already submitted this work report date");
    }
  }

  await existing.update(data);
  return getDataById(id, actor);
};

const deleteReport = async (id, actor) => {
  const existing = await PackagingWorkReport.findOne({
    where: { Id: id, userId: actor.Id },
  });

  if (!existing) {
    throw new ApiError(404, "Packaging work report not found");
  }

  await existing.destroy();
  return { deleted: true };
};

const getMyReports = async (actor, filters, options) =>
  getAllReports({ ...filters, userId: actor.Id }, options, actor);

const getAllReports = async (filters = {}, options = {}, actor) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);
  const {
    searchTerm,
    name,
    reportDate,
    userId,
    employeeId,
    productId,
    startDate,
    endDate,
  } = filters;
  const andConditions = [];

  if (!PRIVILEGED_ROLES.has(actor.role)) {
    andConditions.push({ userId: actor.Id });
  }

  if (searchTerm && searchTerm.trim()) {
    const term = `%${searchTerm.trim()}%`;
    andConditions.push({
      [Op.or]: [
        ...PackagingWorkReportSearchableFields.map((field) => ({
          [field]: { [Op.like]: term },
        })),
        // Cast: an object filter on a JSON attribute is read as a JSON path.
        db.sequelize.where(
          db.sequelize.cast(
            db.sequelize.col("PackagingWorkReport.products"),
            "CHAR",
          ),
          { [Op.like]: term },
        ),
        { "$user.FirstName$": { [Op.like]: term } },
        { "$user.LastName$": { [Op.like]: term } },
        { "$user.Email$": { [Op.like]: term } },
        { "$employee.name$": { [Op.like]: term } },
        { "$employee.employeeCode$": { [Op.like]: term } },
        { "$employee.employee_id$": { [Op.like]: term } },
      ],
    });
  }

  if (reportDate) andConditions.push({ reportDate });
  if (name && name.trim()) andConditions.push({ name: name.trim() });

  if (startDate && endDate) {
    andConditions.push({ reportDate: { [Op.between]: [startDate, endDate] } });
  } else if (startDate) {
    andConditions.push({ reportDate: { [Op.gte]: startDate } });
  } else if (endDate) {
    andConditions.push({ reportDate: { [Op.lte]: endDate } });
  }

  if (userId) andConditions.push({ userId });

  const selectedProductId = Number(productId || 0);
  if (selectedProductId) {
    andConditions.push(
      db.sequelize.where(
        db.sequelize.fn(
          "JSON_CONTAINS",
          db.sequelize.col("PackagingWorkReport.products"),
          JSON.stringify({ productId: selectedProductId }),
        ),
        1,
      ),
    );
  }

  const employeeFilter = await buildEmployeeFilter(employeeId);
  if (employeeFilter) andConditions.push(employeeFilter);

  const where = andConditions.length ? { [Op.and]: andConditions } : {};
  const order =
    options.sortBy && options.sortOrder
      ? [[options.sortBy, options.sortOrder.toUpperCase()]]
      : [
          ["reportDate", "DESC"],
          ["createdAt", "DESC"],
        ];

  const aggregateIncludes = reportIncludes.map((include) => ({
    ...include,
    attributes: [],
  }));

  const [data, count, allMatching] = await Promise.all([
    PackagingWorkReport.findAll({
      where,
      offset: skip,
      limit,
      include: reportIncludes,
      order,
      subQuery: false,
    }),
    PackagingWorkReport.count({
      where,
      include: aggregateIncludes,
      distinct: true,
      col: "Id",
    }),
    // Every matching report's product rows, for the per-product totals.
    PackagingWorkReport.findAll({
      where,
      attributes: ["Id", "products"],
      include: aggregateIncludes,
      subQuery: false,
    }),
  ]);

  const productTotalsMap = new Map();
  allMatching.forEach((report) => {
    (report.products || []).forEach((item) => {
      const key = Number(item?.productId || 0);
      if (!key) return;
      const current = productTotalsMap.get(key) || {
        productId: key,
        productName: item?.productName || `#${key}`,
        quantity: 0,
      };
      current.quantity = roundQty(current.quantity + (Number(item?.quantity) || 0));
      productTotalsMap.set(key, current);
    });
  });

  const productTotals = Array.from(productTotalsMap.values()).sort(
    (a, b) => b.quantity - a.quantity,
  );
  // With a product filter, "total quantity" means that product only.
  const totalQuantity = roundQty(
    (selectedProductId
      ? productTotals.filter((item) => item.productId === selectedProductId)
      : productTotals
    ).reduce((sum, item) => sum + item.quantity, 0),
  );

  return {
    meta: { count, page, limit, totalQuantity, productTotals },
    data,
  };
};

module.exports = {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createReport,
  updateReport,
  deleteReport,
  getMyReports,
  getAllReports,
  getDataById,
};
