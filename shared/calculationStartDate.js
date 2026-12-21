const { Op } = require("sequelize");

// Holy Gift only: page totals (Book, Petty Cash) count entries dated on/after
// 2026-09-01. Older entries still show in the lists but stay out of the
// calculation. Other companies count every entry. A per-page env var
// (e.g. BOOK_CALCULATION_START_DATE) overrides this; empty = count all.
const HOLY_GIFT_START_DATE = "2026-09-01";

const calculationStartDate = (envKey) =>
  process.env[envKey] !== undefined
    ? String(process.env[envKey]).trim()
    : /holygift/i.test(String(process.env.DB_NAME || ""))
      ? HOLY_GIFT_START_DATE
      : "";

// Conditions to spread into an Op.and list.
const calculationDateCondition = (envKey) => {
  const start = calculationStartDate(envKey);
  return start ? [{ date: { [Op.gte]: start } }] : [];
};

module.exports = { calculationStartDate, calculationDateCondition };
