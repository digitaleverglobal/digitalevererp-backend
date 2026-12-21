const { Op } = require("sequelize");
const db = require("../../../models");
const {
  computeAdvanceBalance,
  getAdvanceEmployeeIds,
} = require("./advanceBalance");

const ROW_ATTRIBUTES = ["Id", "employeeId", "date", "paidAmount", "unpaidAmount"];

const findTakenIds = async (codes, transaction) => {
  const list = codes.filter((code) => Number.isFinite(code) && code > 0);
  if (!list.length) return new Set();
  const rows = await db.employeeList.findAll({
    attributes: ["Id"],
    where: { Id: { [Op.in]: list } },
    paranoid: false,
    raw: true,
    transaction,
  });
  return new Set(rows.map((row) => Number(row.Id)));
};

// Accepts an EmployeeList.Id, or the employee code when no Id matches.
const resolveAdvanceEmployeeIds = async (idOrCode, transaction) => {
  const value = Number(idOrCode);
  if (!Number.isFinite(value) || value <= 0) return [];

  const options = {
    attributes: ["Id", "employee_id"],
    paranoid: false,
    raw: true,
    transaction,
  };
  const employee =
    (await db.employeeList.findOne({ ...options, where: { Id: value } })) ||
    (await db.employeeList.findOne({ ...options, where: { employee_id: value } }));
  if (!employee) return [value];

  const code = Number(employee.employee_id);
  const taken =
    code === Number(employee.Id)
      ? new Set()
      : await findTakenIds([code], transaction);
  return getAdvanceEmployeeIds(employee, taken);
};

const getOutstandingAdvance = async (idOrCode, transaction) => {
  const employeeIds = await resolveAdvanceEmployeeIds(idOrCode, transaction);
  if (!employeeIds.length) return 0;
  const rows = await db.ledgerHistory.findAll({
    attributes: ROW_ATTRIBUTES,
    where: { employeeId: { [Op.in]: employeeIds } },
    raw: true,
    transaction,
  });
  return computeAdvanceBalance(rows);
};

// { [employee.Id]: { paid, unpaid, balance } } for a list of EmployeeList rows.
const getAdvanceSummaries = async (employees, transaction) => {
  const taken = await findTakenIds(
    employees
      .filter((employee) => Number(employee.employee_id) !== Number(employee.Id))
      .map((employee) => Number(employee.employee_id)),
    transaction,
  );
  const idsByEmployee = employees.map((employee) => [
    employee.Id,
    getAdvanceEmployeeIds(employee, taken),
  ]);
  const allIds = [...new Set(idsByEmployee.flatMap(([, ids]) => ids))];
  const rows = allIds.length
    ? await db.ledgerHistory.findAll({
        attributes: ROW_ATTRIBUTES,
        where: { employeeId: { [Op.in]: allIds } },
        raw: true,
        transaction,
      })
    : [];

  const rowsByLedgerId = new Map();
  rows.forEach((row) => {
    const key = Number(row.employeeId);
    if (!rowsByLedgerId.has(key)) rowsByLedgerId.set(key, []);
    rowsByLedgerId.get(key).push(row);
  });

  return Object.fromEntries(
    idsByEmployee.map(([employeeId, ids]) => {
      const own = ids.flatMap((id) => rowsByLedgerId.get(id) || []);
      return [
        employeeId,
        {
          paid: own.reduce((sum, row) => sum + Number(row.paidAmount || 0), 0),
          unpaid: own.reduce((sum, row) => sum + Number(row.unpaidAmount || 0), 0),
          balance: computeAdvanceBalance(own),
        },
      ];
    }),
  );
};

module.exports = {
  resolveAdvanceEmployeeIds,
  getOutstandingAdvance,
  getAdvanceSummaries,
};
