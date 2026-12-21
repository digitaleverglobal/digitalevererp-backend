const { Op, where } = require("sequelize"); // Ensure Op is imported
const paginationHelpers = require("../../../helpers/paginationHelper");
const { dateRangeCondition } = require("../../../shared/dateRangeCondition");
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const { EmployeeSearchableFields } = require("./employee.constants");
const {
  resolveApprovalNotificationMessage,
  approvalNotificationTarget,
} = require("../../../shared/approvalNotification");
const { getOutstandingAdvance } = require("../ledgerHistory/advanceBalance.service");
const Employee = db.employee;
const Notification = db.notification;
const User = db.user;
const LedgerHistory = db.ledgerHistory;
const EmployeeList = db.employeeList;
const Department = db.department;
const Designation = db.designation;

const employeeInclude = [
  {
    model: EmployeeList,
    as: "employeeProfile",
    attributes: [
      "Id",
      "name",
      "employee_id",
      "employeeCode",
      "designationId",
      "joiningDate",
    ],
    required: false,
  },
  {
    model: Department,
    as: "department",
    attributes: ["Id", "name", "code", "status"],
    required: false,
  },
  {
    model: Designation,
    as: "designation",
    attributes: ["Id", "name", "code", "status", "departmentId"],
    required: false,
  },
];

const normalizeOptionalId = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
};

const getSafeAmount = (value) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};

const resolveEmployeeListId = async ({
  employeeListId,
  employee_id,
  transaction,
}) => {
  const directId = normalizeOptionalId(employeeListId);
  if (directId) return directId;

  if (!employee_id) return null;

  const employee = await EmployeeList.findOne({
    where: { employee_id },
    attributes: ["Id"],
    transaction,
  });

  return employee?.Id || null;
};

const resolveLedgerEmployeeId = ({ employee_id, employeeListId }) =>
  normalizeOptionalId(employeeListId) || normalizeOptionalId(employee_id);

const createAdvanceLedgerEntry = async (
  { employeeId, amount, bookId, date },
  transaction,
) => {
  const advanceAmount = getSafeAmount(amount);
  const normalizedEmployeeId = normalizeOptionalId(employeeId);
  const normalizedBookId = normalizeOptionalId(bookId);

  if (!normalizedEmployeeId || advanceAmount <= 0) return null;

  return LedgerHistory.create(
    {
      employeeId: normalizedEmployeeId,
      paidAmount: advanceAmount,
      unpaidAmount: 0,
      status: "Paid",
      bookId: normalizedBookId,
      date: date || new Date(),
      note: "Payroll advance adjustment",
    },
    { transaction },
  );
};

// Payroll may recover only what the Book has advanced and not yet recovered.
// `alreadyRecovered` is this payroll's own earlier recovery, when editing it.
const assertRecoveryWithinAdvance = async ({
  employeeId,
  amount,
  alreadyRecovered = 0,
  transaction,
}) => {
  const available =
    (await getOutstandingAdvance(employeeId, transaction)) + alreadyRecovered;
  if (amount > available + 0.005) {
    throw new ApiError(
      400,
      `Advance Recovered (৳${amount}) cannot be more than the Book advance balance (৳${available}).`,
    );
  }
};

const insertIntoDB = async (payload) => {
  const {
    name,
    employee_id,
    joining_date,
    pre_joining_days,
    payable_days,
    bookId,
    basic_salary,
    incentive,
    festival_bonus,
    bonus,
    additional_pay,
    holiday_payment,
    total_salary,
    advance,
    advance_recovered,
    late,
    early_leave,
    absent,
    half_day_absent,
    friday_absent,
    unapproval_absent,
    approval_absent,
    sick_exam_days,
    misc_deduction,
    sale_amount,
    net_salary,
    note,
    remarks,
    status,
    userId,
    employeeListId,
    departmentId,
    designationId,
    date,
  } = payload;

  console.log("employeeData", payload);
  const finalStatus = String(status || "").trim() || "Pending";

  return db.sequelize.transaction(async (t) => {
    const resolvedEmployeeListId = await resolveEmployeeListId({
      employeeListId,
      employee_id,
      transaction: t,
    });

    const recoveredAmount = getSafeAmount(advance_recovered);
    if (recoveredAmount > 0) {
      await assertRecoveryWithinAdvance({
        employeeId: resolveLedgerEmployeeId({
          employee_id,
          employeeListId: resolvedEmployeeListId,
        }),
        amount: recoveredAmount,
        transaction: t,
      });
    }

    const data = {
      name,
      employee_id,
      joining_date,
      pre_joining_days,
      payable_days,
      basic_salary,
      incentive,
      festival_bonus,
      bonus,
      additional_pay,
      holiday_payment,
      total_salary,
      advance,
      advance_recovered,
      late,
      early_leave,
      absent,
      half_day_absent,
      friday_absent,
      unapproval_absent,
      approval_absent,
      sick_exam_days,
      misc_deduction,
      sale_amount,
      net_salary,
      note,
      remarks,
      status: finalStatus,
      userId,
      employeeListId: resolvedEmployeeListId,
      departmentId: normalizeOptionalId(departmentId),
      designationId: normalizeOptionalId(designationId),
      bookId: normalizeOptionalId(bookId),
      date,
    };

    const result = await Employee.create(data, { transaction: t });

    if (!result) {
      throw new ApiError(500, "Failed to create employee record");
    }

    const payrollEmployeeId = resolveLedgerEmployeeId({
      employee_id,
      employeeListId: resolvedEmployeeListId,
    });

    if (payrollEmployeeId && getSafeAmount(result.advance_recovered) > 0) {
      await createAdvanceLedgerEntry(
        {
          employeeId: payrollEmployeeId,
          amount: result.advance_recovered,
          bookId,
          date: result.date,
        },
        t,
      );
    }

    return result;
  });
};

const getAllFromDB = async (filters, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options, {
    maxLimit: 200,
  });

  const { searchTerm, startDate, endDate, employeeListId, ...otherFilters } =
    filters;

  const andConditions = [];

  // ✅ Search (ILIKE on searchable fields)
  if (searchTerm && searchTerm.trim()) {
    andConditions.push({
      [Op.or]: EmployeeSearchableFields.map((field) => ({
        [field]: { [Op.iLike]: `%${searchTerm.trim()}%` },
      })),
    });
  }

  if (employeeListId) {
    const selectedEmployee = await EmployeeList.findOne({
      where: { Id: employeeListId },
      attributes: ["Id", "name", "employee_id"],
    });

    if (selectedEmployee) {
      const employeeMatches = [{ employeeListId: selectedEmployee.Id }];

      if (selectedEmployee.employee_id) {
        employeeMatches.push({ employee_id: selectedEmployee.employee_id });
      } else if (selectedEmployee.name) {
        employeeMatches.push({ name: selectedEmployee.name });
      }

      andConditions.push({ [Op.or]: employeeMatches });
    } else {
      andConditions.push({ employeeListId: { [Op.eq]: employeeListId } });
    }
  }

  // ✅ Exact filters (e.g. name)
  if (Object.keys(otherFilters).length) {
    andConditions.push(
      ...Object.entries(otherFilters).map(([key, value]) => ({
        [key]: { [Op.eq]: value },
      })),
    );
  }

  // ✅ Date range — by the entry's own `date`, not createdAt
  const dateCondition = dateRangeCondition(startDate, endDate);
  if (dateCondition) andConditions.push(dateCondition);

  // ✅ Exclude soft deleted records
  andConditions.push({
    deletedAt: { [Op.is]: null }, // Only include records with deletedAt as null (not deleted)
  });

  const whereConditions = andConditions.length
    ? { [Op.and]: andConditions }
    : {};

  const order =
    options.sortBy && options.sortOrder
      ? [[options.sortBy, options.sortOrder.toUpperCase()]]
      : [["createdAt", "DESC"]];

  const [result, count, totalSalary] = await Promise.all([
    Employee.findAll({
      where: whereConditions,
      offset: skip,
      limit,
      include: employeeInclude,
      paranoid: true,
      order,
    }),
    Employee.count({ where: whereConditions }),
    Employee.sum("net_salary", { where: whereConditions }),
  ]);

  return {
    meta: { count, totalSalary: Number(totalSalary || 0), page, limit },
    data: result,
  };
};

const getDataById = async (id) => {
  const result = await Employee.findOne({
    where: {
      Id: id,
    },
    include: employeeInclude,
  });

  return result;
};

const deleteIdFromDB = async (id) =>
  db.sequelize.transaction(async (t) => {
    const payroll = await Employee.findOne({
      where: { Id: id },
      attributes: ["employee_id", "employeeListId", "advance_recovered", "date"],
      transaction: t,
    });

    const result = await Employee.destroy({
      where: { Id: id },
      transaction: t,
    });

    // The recovery goes with the payroll, so the advance is owed again.
    const recovered = getSafeAmount(payroll?.advance_recovered);
    const ledgerEmployeeId =
      payroll &&
      resolveLedgerEmployeeId({
        employee_id: payroll.employee_id,
        employeeListId: payroll.employeeListId,
      });
    if (recovered > 0 && ledgerEmployeeId) {
      const recoveryRow = await LedgerHistory.findOne({
        where: {
          employeeId: ledgerEmployeeId,
          status: "Paid",
          note: "Payroll advance adjustment",
          paidAmount: recovered,
          ...(payroll.date ? { date: payroll.date } : {}),
        },
        order: [["Id", "DESC"]],
        transaction: t,
      });
      if (recoveryRow) await recoveryRow.destroy({ transaction: t });
    }

    return result;
  });

const updateOneFromDB = async (id, payload) => {
  const {
    name,
    employee_id,
    joining_date,
    pre_joining_days,
    payable_days,
    basic_salary,
    incentive,
    festival_bonus,
    bonus,
    additional_pay,
    holiday_payment,
    total_salary,
    advance,
    advance_recovered,
    late,
    early_leave,
    absent,
    half_day_absent,
    friday_absent,
    unapproval_absent,
    approval_absent,
    sick_exam_days,
    misc_deduction,
    sale_amount,
    net_salary,
    note,
    remarks,
    status,
    userId,
    employeeListId,
    departmentId,
    designationId,
    bookId,
    date,
    actorRole,
    isPayrollManager,
  } = payload;

  const todayStr = new Date().toISOString().slice(0, 10);
  const inputDateStr = String(date || "").slice(0, 10);

  // ✅ আগে পুরোনো ডাটা আনো (note পরিবর্তন ধরার জন্য)
  const existing = await Employee.findOne({
    where: { Id: id },
    attributes: [
      "Id",
      "note",
      "status",
      "advance",
      "advance_recovered",
      "employee_id",
      "employeeListId",
      "bookId",
      "date",
    ],
  });

  if (!existing) return 0;

  const oldNote = String(existing.note || "").trim();
  const newNote = String(note || "").trim();

  // ✅ newNote খালি না হলে + oldNote থেকে আলাদা হলে => pending trigger
  const noteTriggersPending = Boolean(newNote) && newNote !== oldNote;

  // ✅ today না হলে pending trigger (date না পাঠালে trigger হবে না)
  const dateTriggersPending =
    Boolean(inputDateStr) && inputDateStr !== todayStr;

  const inputStatus = String(status || "").trim();

  let finalStatus = existing.status || "Pending";

  const isPrivileged =
    Boolean(isPayrollManager) ||
    actorRole === "superAdmin" || actorRole === "admin" || actorRole === "hr";

  if (isPrivileged) {
    // ✅ superAdmin/admin: যা পাঠাবে সেটাই
    finalStatus = inputStatus || finalStatus;
  } else {
    // ✅ others: today date না হলে বা new note হলে Pending override
    if (dateTriggersPending || noteTriggersPending) {
      finalStatus = "Pending";
    } else {
      // ✅ otherwise: status পাঠালে সেটাই, না পাঠালে আগেরটা
      finalStatus = inputStatus || finalStatus;
    }
  }

  const resolvedEmployeeListId = await resolveEmployeeListId({
    employeeListId,
    employee_id,
  });

  // Re-saving an old payroll is fine; only a higher recovery (or another
  // employee) is checked against the Book advance.
  const recoveredAmount = getSafeAmount(advance_recovered);
  const previousRecovered = getSafeAmount(existing.advance_recovered);
  const sameEmployee =
    Number(resolvedEmployeeListId) === Number(existing.employeeListId);
  if (recoveredAmount > 0 && (!sameEmployee || recoveredAmount > previousRecovered)) {
    await assertRecoveryWithinAdvance({
      employeeId: resolveLedgerEmployeeId({
        employee_id,
        employeeListId: resolvedEmployeeListId,
      }),
      amount: recoveredAmount,
      alreadyRecovered: sameEmployee ? previousRecovered : 0,
    });
  }

  const data = {
    name,
    employee_id,
    joining_date,
    pre_joining_days,
    payable_days,
    basic_salary,
    incentive,
    festival_bonus,
    bonus,
    additional_pay,
    holiday_payment,
    total_salary,
    advance,
    advance_recovered,
    late,
    early_leave,
    absent,
    half_day_absent,
    friday_absent,
    unapproval_absent,
    approval_absent,
    sick_exam_days,
    misc_deduction,
    sale_amount,
    net_salary,
    note: finalStatus === "Completed" ? null : newNote || null,
    date: inputDateStr || undefined,
    remarks,
    status: finalStatus,
    userId,
    employeeListId: resolvedEmployeeListId,
    departmentId: normalizeOptionalId(departmentId),
    designationId: normalizeOptionalId(designationId),
    bookId: normalizeOptionalId(bookId),
  };

  const [updatedCount] = await Employee.update(data, {
    where: {
      Id: id,
    },
  });

  if (updatedCount > 0) {
    const updatedEmployee = await Employee.findOne({
      where: { Id: id },
      attributes: [
        "advance",
      "advance_recovered",
        "employee_id",
        "employeeListId",
        "bookId",
        "date",
      ],
    });

    if (updatedEmployee) {
      const updatedResolvedEmployeeListId = await resolveEmployeeListId({
        employeeListId: updatedEmployee.employeeListId,
        employee_id: updatedEmployee.employee_id,
      });
      const payrollEmployeeId = resolveLedgerEmployeeId({
        employee_id: updatedEmployee.employee_id,
        employeeListId: updatedResolvedEmployeeListId,
      });
      const oldAdvance = getSafeAmount(existing.advance_recovered);
      const newAdvance = getSafeAmount(updatedEmployee.advance_recovered);
      const advanceDateFilter = existing.date || updatedEmployee.date || null;
      const normalizedBookId = normalizeOptionalId(updatedEmployee.bookId);

      if (payrollEmployeeId) {
        const existingAdvanceLedger = await LedgerHistory.findOne({
          where: {
            employeeId: payrollEmployeeId,
            status: "Paid",
            note: "Payroll advance adjustment",
            ...(advanceDateFilter ? { date: advanceDateFilter } : {}),
          },
          order: [["Id", "DESC"]],
        });

        if (newAdvance > 0) {
          if (existingAdvanceLedger) {
            if (
              Number(existingAdvanceLedger.paidAmount) !== newAdvance ||
              existingAdvanceLedger.bookId !== normalizedBookId ||
              String(existingAdvanceLedger.date) !==
                String(updatedEmployee.date || existingAdvanceLedger.date)
            ) {
              await existingAdvanceLedger.update({
                paidAmount: newAdvance,
                unpaidAmount: 0,
                bookId: normalizedBookId,
                date: updatedEmployee.date || existingAdvanceLedger.date,
                note: "Payroll advance adjustment",
                status: "Paid",
              });
            }
          } else {
            await createAdvanceLedgerEntry({
              employeeId: payrollEmployeeId,
              amount: updatedEmployee.advance_recovered,
              bookId: updatedEmployee.bookId,
              date: updatedEmployee.date,
            });
          }
        } else if (oldAdvance > 0 && existingAdvanceLedger) {
          await existingAdvanceLedger.destroy();
        }
      }
    }
  }

  const users = await User.findAll({
    attributes: ["Id", "role"],
    where: {
      Id: { [Op.ne]: userId }, // sender বাদ
      role: { [Op.in]: ["superAdmin", "admin", "accountant"] }, // তোমার DB অনুযায়ী ঠিক করো
    },
  });

  console.log("users", users.length);
  if (!users.length) return updatedCount;

  const message = resolveApprovalNotificationMessage({
    status: finalStatus,
    note: newNote,
    date: inputDateStr,
    approvedMessage: "Employee salary calculation request approved",
    fallbackMessage: "Employee salary calculation updated",
  });

  await Promise.all(
    users.map((u) =>
      Notification.create({
        userId: u.Id,
        ...approvalNotificationTarget("employee", id),
        message,
        url: `/${process.env.APP_BASE_URL}/employee`,
      }),
    ),
  );

  return updatedCount;
};

const getAllFromDBWithoutQuery = async () => {
  const result = await Employee.findAll({
    include: employeeInclude,
    paranoid: true,
    order: [["createdAt", "DESC"]],
  });

  return result;
};

const EmployeeService = {
  getAllFromDB,
  insertIntoDB,
  deleteIdFromDB,
  updateOneFromDB,
  getDataById,
  getAllFromDBWithoutQuery,
};

module.exports = EmployeeService;
