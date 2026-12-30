const { Op } = require("sequelize");
const paginationHelpers = require("../../../helpers/paginationHelper");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const { EmployeeListSearchableFields } = require("./employeeList.constants");
const {
  applyCreateWorkflow,
  applyUpdateWorkflow,
  buildDeleteWorkflowPayload,
  canSkipApproval,
} = require("../../../shared/approvalWorkflow");
const { getAdvanceSummaries } = require("../ledgerHistory/advanceBalance.service");

const EmployeeList = db.employeeList;
const User = db.user;
const Department = db.department;
const Team = db.team;
const Designation = db.designation;
const Shift = db.shift;

const normalizeOptionalForeignKey = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
};

const employeeIncludes = [
  {
    model: User,
    as: "user",
    attributes: ["Id", "FirstName", "LastName", "Email", "Phone", "role"],
    required: false,
  },
  {
    model: Department,
    as: "department",
    attributes: ["Id", "name", "code", "status"],
    required: false,
  },
  {
    model: Team,
    as: "team",
    attributes: ["Id", "name", "code", "departmentId", "status"],
    required: false,
  },
  {
    model: Designation,
    as: "designation",
    attributes: ["Id", "name", "code", "status"],
    required: false,
  },
  {
    model: Shift,
    as: "shift",
    attributes: [
      "Id",
      "name",
      "code",
      "startTime",
      "endTime",
      "graceInMinutes",
      "graceOutMinutes",
      "weeklyOffDays",
      "status",
    ],
    required: false,
  },
  {
    model: EmployeeList,
    as: "reportingManager",
    attributes: ["Id", "name", "employeeCode", "employee_id"],
    required: false,
  },
];

const getSafeAmount = (value) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};

const buildAdvanceSummary = ({ paid = 0, unpaid = 0, balance = 0 } = {}) => ({
  advance: balance,
  advanceBalance: balance,
  ledgerPaidAmount: getSafeAmount(paid),
  ledgerUnpaidAmount: getSafeAmount(unpaid),
});

const getEmployeeAdvanceSummary = async (employee, transaction) => {
  const summaries = await getAdvanceSummaries([employee], transaction);
  return buildAdvanceSummary(summaries[employee.Id]);
};

const attachAdvanceSummary = async (employee, transaction) => {
  if (!employee) return employee;

  const plainEmployee =
    typeof employee.get === "function"
      ? employee.get({ plain: true })
      : employee;
  const advanceSummary = await getEmployeeAdvanceSummary(
    plainEmployee,
    transaction,
  );

  return {
    ...plainEmployee,
    ...advanceSummary,
  };
};

const attachAdvanceSummaries = async (employees, transaction) => {
  const plainEmployees = employees.map((employee) =>
    typeof employee.get === "function"
      ? employee.get({ plain: true })
      : employee,
  );
  const summaries = await getAdvanceSummaries(plainEmployees, transaction);

  return plainEmployees.map((employee) => ({
    ...employee,
    ...buildAdvanceSummary(summaries[employee.Id]),
  }));
};

const buildEmployeeData = (payload = {}, currentStatus) => {
  const inputStatus = String(payload.status || "").trim();
  const inputDateStr = String(payload.date || payload.joiningDate || "").slice(
    0,
    10,
  );
  const todayStr = new Date().toISOString().slice(0, 10);
  const note = String(payload.note || "").trim();

  const finalStatus =
    inputStatus ||
    currentStatus ||
    (inputDateStr && inputDateStr !== todayStr
      ? "Pending"
      : note
        ? "Pending"
        : "Active");

  return {
    name: payload.name,
    employee_id: payload.employee_id,
    employeeCode: payload.employeeCode || null,
    userId: normalizeOptionalForeignKey(payload.userId),
    email: payload.email || null,
    phone: payload.phone || null,
    departmentId: normalizeOptionalForeignKey(payload.departmentId),
    teamId: normalizeOptionalForeignKey(payload.teamId),
    designationId: normalizeOptionalForeignKey(payload.designationId),
    shiftId: normalizeOptionalForeignKey(payload.shiftId),
    reportingManagerId: normalizeOptionalForeignKey(payload.reportingManagerId),
    employmentType: payload.employmentType || null,
    joiningDate: payload.joiningDate || inputDateStr || null,
    salary: payload.salary,
    status: finalStatus,
    pendingAction: payload.pendingAction || null,
    approvalNote:
      payload.approvalNote !== undefined
        ? String(payload.approvalNote || "").trim() || null
        : null,
    requestedByUserId: payload.requestedByUserId || null,
    date: inputDateStr || null,
    note: finalStatus === "Approved" ? null : note || null,
  };
};

const normalizeEmployeeStatus = (value) => {
  const status = String(value || "")
    .trim()
    .toLowerCase();

  if (status === "active") return "Active";
  if (status === "deactive" || status === "inactive") return "Deactive";

  return null;
};

const ensureLinkedUserExists = async (userId) => {
  if (!userId) return;

  const user = await User.findOne({
    where: { Id: userId },
    attributes: ["Id"],
  });

  if (!user) {
    throw new ApiError(400, "Linked user was not found");
  }
};

const insertIntoDB = async (payload, user) => {
  const data = buildEmployeeData(applyCreateWorkflow(payload, user));

  await ensureLinkedUserExists(data.userId);

  return db.sequelize.transaction(async (t) => {
    const result = await EmployeeList.create(data, { transaction: t });

    const createdEmployee = await EmployeeList.findOne({
      where: { Id: result.Id },
      include: employeeIncludes,
      transaction: t,
    });

    return attachAdvanceSummary(createdEmployee, t);
  });
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);
  const { searchTerm, startDate, endDate, ...otherFilters } = filters;

  const andConditions = [];

  if (searchTerm && searchTerm.trim()) {
    const normalizedSearchTerm = searchTerm.trim();
    andConditions.push({
      [Op.or]: EmployeeListSearchableFields.map((field) => ({
        [field]: { [Op.like]: `%${normalizedSearchTerm}%` },
      })),
    });
  }

  Object.entries(otherFilters).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    andConditions.push({
      [key]: { [Op.eq]: value },
    });
  });

  if (startDate && endDate) {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);

    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    andConditions.push({
      date: { [Op.between]: [start, end] },
    });
  }

  andConditions.push({
    deletedAt: { [Op.is]: null },
  });

  const whereConditions = andConditions.length
    ? { [Op.and]: andConditions }
    : {};

  const result = await EmployeeList.findAll({
    where: whereConditions,
    offset: skip,
    limit,
    include: employeeIncludes,
    paranoid: true,
    order:
      options.sortBy && options.sortOrder
        ? [[options.sortBy, options.sortOrder.toUpperCase()]]
        : [["createdAt", "DESC"]],
  });

  const [count, activeCount, linkedUsers, assignedDepartments, withShift] =
    await Promise.all([
      EmployeeList.count({ where: whereConditions }),
      EmployeeList.count({
        where: { [Op.and]: [whereConditions, { status: "Active" }] },
      }),
      EmployeeList.count({
        where: { [Op.and]: [whereConditions, { userId: { [Op.ne]: null } }] },
      }),
      EmployeeList.count({
        where: { [Op.and]: [whereConditions, { departmentId: { [Op.ne]: null } }] },
      }),
      EmployeeList.count({
        where: { [Op.and]: [whereConditions, { shiftId: { [Op.ne]: null } }] },
      }),
    ]);

  return {
    meta: { count, page, limit, activeCount, linkedUsers, assignedDepartments, withShift },
    data: await attachAdvanceSummaries(result),
  };
};

const getDataById = async (id) => {
  const result = await EmployeeList.findOne({
    where: { Id: id },
    include: employeeIncludes,
  });

  return attachAdvanceSummary(result);
};

const getProfileByUserId = async (userId) => {
  const result = await EmployeeList.findOne({
    where: { userId },
    include: employeeIncludes,
  });

  if (!result) {
    throw new ApiError(404, "Employee profile was not found for this user");
  }

  return attachAdvanceSummary(result);
};

const deleteIdFromDB = async (id, user, note) => {
  const existing = await EmployeeList.findOne({
    where: { Id: id },
    attributes: ["Id"],
  });

  if (!existing) {
    throw new ApiError(404, "Employee record not found");
  }

  if (canSkipApproval(user)) {
    await EmployeeList.destroy({
      where: { Id: id },
    });

    return { deleted: true, workflowAction: "deleted" };
  }

  await EmployeeList.update(buildDeleteWorkflowPayload(note, user), {
    where: { Id: id },
  });

  return {
    ...(await getDataById(id)),
    workflowAction: "delete_requested",
  };
};

// Compare a stored value with an incoming one, ignoring "" vs null and
// "10000.00" vs 10000 style differences, so only real changes are recorded.
const toComparable = (value) => {
  if (value === undefined || value === null || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  const asNumber = Number(text);
  return text !== "" && Number.isFinite(asNumber) ? asNumber : text;
};

// Returns { field: { from, to } } for every field the update actually changes.
const diffEmployeeChanges = (before = {}, data = {}) => {
  const changes = {};

  Object.keys(data).forEach((field) => {
    if (data[field] === undefined) return;
    if (field === "updatedAt" || field === "createdAt") return;

    const from = toComparable(before[field]);
    const to = toComparable(data[field]);
    if (from === to) return;

    changes[field] = {
      from: before[field] ?? null,
      to: data[field] ?? null,
    };
  });

  return changes;
};

const updateOneFromDB = async (id, payload, user, trace = {}) => {
  const existing = await EmployeeList.findOne({
    where: { Id: id },
    raw: true,
  });

  if (!existing) {
    throw new ApiError(404, "Employee record not found");
  }

  const workflowPayload = applyUpdateWorkflow(payload, user);
  const explicitEmployeeStatus = normalizeEmployeeStatus(payload.status);

  if (explicitEmployeeStatus) {
    workflowPayload.status = explicitEmployeeStatus;
    workflowPayload.pendingAction = null;
    workflowPayload.approvalNote = null;
    workflowPayload.requestedByUserId = null;
  }

  const data = buildEmployeeData(workflowPayload, existing.status);
  // Only relink the login account when the caller explicitly sends userId.
  if (payload.userId === undefined) delete data.userId;

  await ensureLinkedUserExists(data.userId);

  trace.changes = diffEmployeeChanges(existing, data);

  await EmployeeList.update(data, {
    where: { Id: id },
  });

  return getDataById(id);
};

const approveOneFromDB = async (id) => {
  const existing = await EmployeeList.findOne({
    where: { Id: id },
    attributes: ["Id", "pendingAction"],
  });

  if (!existing) {
    throw new ApiError(404, "Employee record not found");
  }

  if (existing.pendingAction === "Delete") {
    await EmployeeList.destroy({ where: { Id: id } });
    return { deleted: true, workflowAction: "deleted" };
  }

  await EmployeeList.update(
    {
      status: "Active",
      pendingAction: null,
      approvalNote: null,
      requestedByUserId: null,
    },
    { where: { Id: id } },
  );

  return {
    ...(await getDataById(id)),
    workflowAction: "approved",
  };
};

const getAllFromDBWithoutQuery = async () => {
  const result = await EmployeeList.findAll({
    include: employeeIncludes,
    paranoid: true,
    order: [["createdAt", "DESC"]],
  });

  return attachAdvanceSummaries(result);
};

const EmployeeListService = {
  getAllFromDB,
  insertIntoDB,
  deleteIdFromDB,
  updateOneFromDB,
  approveOneFromDB,
  getDataById,
  getProfileByUserId,
  getAllFromDBWithoutQuery,
};

module.exports = EmployeeListService;
