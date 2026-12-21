// Employee advance balance. Advances (Unpaid rows) raise it, recoveries (Paid
// rows) lower it, replayed oldest first and never below 0: a recovery with no
// advance behind it (deleted Book entry, old payroll) must not swallow the
// advances given after it.
const round2 = (value) => Math.round(Number(value || 0) * 100) / 100;

const computeAdvanceBalance = (rows = []) =>
  [...rows]
    .sort(
      (a, b) =>
        String(a.date || "").localeCompare(String(b.date || "")) ||
        Number(a.Id) - Number(b.Id),
    )
    .reduce(
      (balance, row) =>
        Math.max(
          round2(
            balance + Number(row.unpaidAmount || 0) - Number(row.paidAmount || 0),
          ),
          0,
        ),
      0,
    );

// LedgerHistory.employeeId holds EmployeeList.Id; very old rows may hold the
// employee code. A code that is also another employee's Id belongs to that
// employee, so it is not matched.
const getAdvanceEmployeeIds = (employee, takenIds = new Set()) => {
  const ids = [Number(employee.Id)];
  const code = Number(employee.employee_id);
  if (Number.isFinite(code) && code > 0 && !takenIds.has(code)) ids.push(code);
  return [...new Set(ids)];
};

module.exports = { computeAdvanceBalance, getAdvanceEmployeeIds };
