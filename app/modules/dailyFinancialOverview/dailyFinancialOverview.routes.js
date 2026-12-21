const router = require("express").Router();
const auth = require("../../middlewares/auth");
const {
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const DailyFinancialOverviewController = require("./dailyFinancialOverview.controller");

router.get(
  "/",
  auth(),
  requireMenuPermission("daily_financial_overview"),
  DailyFinancialOverviewController.getOverview,
);

router.get(
  "/entries",
  auth(),
  requireMenuPermission("daily_financial_overview"),
  DailyFinancialOverviewController.getRecentEntries,
);

router.get(
  "/party-history",
  auth(),
  requireMenuPermission("daily_financial_overview"),
  DailyFinancialOverviewController.getPartyHistory,
);

module.exports = router;
