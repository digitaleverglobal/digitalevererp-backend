const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const { diffValues } = require("../../utils/logChanges");

const UserLogHistory = db.userLogHistory;
const User = db.user;

const buildDateRange = (startDate, endDate) => {
  if (!startDate && !endDate) return null;

  const range = {};

  if (startDate) {
    const start = new Date(startDate);
    if (Number.isNaN(start.getTime())) {
      throw new ApiError(400, "Invalid startDate. Use YYYY-MM-DD");
    }
    start.setHours(0, 0, 0, 0);
    range[Op.gte] = start;
  }

  if (endDate) {
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) {
      throw new ApiError(400, "Invalid endDate. Use YYYY-MM-DD");
    }
    end.setHours(23, 59, 59, 999);
    range[Op.lte] = end;
  }

  return range;
};

const EMPLOYEE_UPDATE_ROUTE = "/api/v1/employee-list/:id";

// On MariaDB the JSON columns can come back as strings; parse them here.
const parseJsonField = (value) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    return null;
  }
};

// Plain object with the JSON columns parsed, so later steps can read them.
const normalizeLogRow = (row) => {
  const plain = row.toJSON ? row.toJSON() : { ...row };
  return {
    ...plain,
    requestParams: parseJsonField(plain.requestParams),
    requestBody: parseJsonField(plain.requestBody),
    metadata: parseJsonField(plain.metadata),
  };
};

// Older employee updates were logged before before/after values were stored.
// For those, the change is rebuilt from the previous successful update of the
// same employee (its saved request body). Nothing is written to the database.
const withDerivedEmployeeChanges = async (rows) =>
  Promise.all(
    rows.map(async (row) => {
      const plain = row.toJSON ? row.toJSON() : { ...row };
      const requestParams = parseJsonField(plain.requestParams);
      const requestBody = parseJsonField(plain.requestBody);
      const metadata = parseJsonField(plain.metadata);

      if (
        plain.method !== "PUT" ||
        plain.route !== EMPLOYEE_UPDATE_ROUTE ||
        metadata?.changes ||
        !requestBody ||
        !requestParams?.id
      ) {
        return plain;
      }

      const previous = await UserLogHistory.findOne({
        where: {
          method: "PUT",
          route: EMPLOYEE_UPDATE_ROUTE,
          status: "success",
          createdAt: { [Op.lt]: plain.createdAt },
          "requestParams.id": String(requestParams.id),
        },
        order: [["createdAt", "DESC"]],
        attributes: ["requestBody"],
      });

      const previousBody = parseJsonField(previous?.requestBody);
      if (!previousBody) return plain;

      const changes = diffValues(previousBody, requestBody, ["actorRole"]);
      if (!Object.keys(changes).length) return plain;

      return {
        ...plain,
        metadata: { ...(metadata || {}), changes },
      };
    }),
  );

const CREATE_IGNORED_FIELDS = new Set([
  "actorRole",
  "password",
  "confirmPassword",
  "token",
  "accessToken",
  "refreshToken",
]);
const CREATE_MAX_FIELDS = 15;

// A create log has no "before". Its saved body is what was created, so each
// filled-in field is shown as "- → value".
const withCreatedValues = (rows) =>
  rows.map((plain) => {
    const requestBody = parseJsonField(plain.requestBody);
    const metadata = parseJsonField(plain.metadata);

    if (
      plain.method !== "POST" ||
      plain.action !== "create" ||
      metadata?.changes ||
      !requestBody ||
      typeof requestBody !== "object" ||
      Array.isArray(requestBody)
    ) {
      return plain;
    }

    const changes = {};
    Object.entries(requestBody)
      .filter(
        ([field, value]) =>
          !CREATE_IGNORED_FIELDS.has(field) &&
          value !== null &&
          value !== undefined &&
          value !== "",
      )
      .slice(0, CREATE_MAX_FIELDS)
      .forEach(([field, value]) => {
        changes[field] = { from: null, to: value };
      });

    if (!Object.keys(changes).length) return plain;

    return { ...plain, metadata: { ...(metadata || {}), changes } };
  });

// Foreign-key fields in a change are stored as ids; show their names instead.
const CHANGE_NAME_MODELS = {
  departmentId: "department",
  designationId: "designation",
  teamId: "team",
};

const addChangeNames = async (rows) => {
  const idsByModel = {};

  rows.forEach((row) => {
    const changes = row.metadata?.changes || {};
    Object.keys(CHANGE_NAME_MODELS).forEach((field) => {
      if (!changes[field]) return;
      const model = CHANGE_NAME_MODELS[field];
      idsByModel[model] = idsByModel[model] || new Set();
      [changes[field].from, changes[field].to].forEach((id) => {
        if (id !== null && id !== undefined && id !== "") {
          idsByModel[model].add(String(id));
        }
      });
    });
  });

  const namesByModel = {};
  await Promise.all(
    Object.keys(idsByModel).map(async (model) => {
      const ids = [...idsByModel[model]];
      if (!ids.length || !db[model]) return;
      const found = await db[model].findAll({
        where: { Id: ids },
        attributes: ["Id", "name"],
        raw: true,
      });
      namesByModel[model] = new Map(
        found.map((item) => [String(item.Id), item.name]),
      );
    }),
  );

  rows.forEach((row) => {
    const changes = row.metadata?.changes;
    if (!changes) return;

    Object.keys(CHANGE_NAME_MODELS).forEach((field) => {
      const entry = changes[field];
      if (!entry) return;
      const names = namesByModel[CHANGE_NAME_MODELS[field]];
      if (!names) return;
      entry.fromName = names.get(String(entry.from)) || null;
      entry.toName = names.get(String(entry.to)) || null;
    });
  });

  return rows;
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip, sortBy, sortOrder } =
    paginationHelpers.calculatePagination(options);
  const {
    searchTerm,
    userId,
    method,
    module,
    action,
    status,
    statusCode,
    startDate,
    endDate,
  } = filters;

  const andConditions = [];

  if (searchTerm) {
    andConditions.push({
      [Op.or]: [
        { action: { [Op.like]: `%${searchTerm}%` } },
        { module: { [Op.like]: `%${searchTerm}%` } },
        { route: { [Op.like]: `%${searchTerm}%` } },
        { userEmail: { [Op.like]: `%${searchTerm}%` } },
        { responseMessage: { [Op.like]: `%${searchTerm}%` } },
      ],
    });
  }

  if (userId) {
    andConditions.push({ userId: Number(userId) });
  }

  if (method) {
    andConditions.push({ method: String(method).toUpperCase() });
  }

  if (module) {
    const modules = String(module)
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (modules.length > 1) {
      andConditions.push({ module: { [Op.in]: modules } });
    } else if (modules.length === 1) {
      andConditions.push({ module: modules[0] });
    }
  }

  if (action) {
    andConditions.push({ action });
  }

  if (status) {
    andConditions.push({ status: String(status).toLowerCase() });
  }

  if (statusCode) {
    andConditions.push({ statusCode: Number(statusCode) });
  }

  const createdAtRange = buildDateRange(startDate, endDate);
  if (createdAtRange) {
    andConditions.push({ createdAt: createdAtRange });
  }

  const where = andConditions.length ? { [Op.and]: andConditions } : {};

  const result = await UserLogHistory.findAll({
    where,
    include: [
      {
        model: User,
        as: "user",
        required: false,
        attributes: ["Id", "FirstName", "LastName", "Email", "role"],
      },
    ],
    offset: skip,
    limit,
    order: [[sortBy || "createdAt", sortOrder || "DESC"]],
  });

  const count = await UserLogHistory.count({ where });
  const data = await addChangeNames(
    withCreatedValues(
      await withDerivedEmployeeChanges(result.map(normalizeLogRow)),
    ),
  );

  return {
    meta: { page, limit, count },
    data,
  };
};

const getDataById = async (id) => {
  const result = await UserLogHistory.findOne({
    where: { Id: id },
    include: [
      {
        model: User,
        as: "user",
        required: false,
        attributes: ["Id", "FirstName", "LastName", "Email", "role"],
      },
    ],
  });

  if (!result) {
    throw new ApiError(404, "User log history not found");
  }

  return result;
};

const UserLogHistoryService = {
  getAllFromDB,
  getDataById,
};

module.exports = UserLogHistoryService;
