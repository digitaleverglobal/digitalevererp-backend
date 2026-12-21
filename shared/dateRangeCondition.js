const { Op } = require("sequelize");

// A list's date filter on the entry's own `date` (DATEONLY), never createdAt:
// a row entered later but dated in the range belongs to that range.
// Returns a where-condition, or null when neither bound is given.
const dayOf = (value) => String(value || "").trim().slice(0, 10);

const dateRangeCondition = (startDate, endDate, field = "date") => {
  if (!startDate && !endDate) return null;
  return {
    [field]: {
      ...(startDate ? { [Op.gte]: dayOf(startDate) } : {}),
      ...(endDate ? { [Op.lte]: dayOf(endDate) } : {}),
    },
  };
};

module.exports = { dateRangeCondition, dayOf };
