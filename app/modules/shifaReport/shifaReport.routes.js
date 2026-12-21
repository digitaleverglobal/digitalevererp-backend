const router = require("express").Router();
const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const ShifaReportController = require("./shifaReport.controller");

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalShifaReport = applyApprovalWorkflow({ modelKey: "shifaReport", entityLabel: "Shifa Report", requestOnly: true });

const reportPermissions = [
  "shifa",
  "shifa_call_history",
  "shifa_starting_situation",
  "shifa_problem_history",
  "shifa_patient_update",
  "employee_profile",
  "employee_list",
  "employee_management",
];

router.post(
  "/create",
  auth(),
  requireAnyPermission(reportPermissions),
  ShifaReportController.createReport,
);
router.get(
  "/me",
  auth(),
  requireAnyPermission(reportPermissions),
  ShifaReportController.getMyReports,
);
router.put(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  approvalShifaReport,
  ShifaReportController.updateReport,
);
router.delete(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  approvalShifaReport,
  ShifaReportController.deleteReport,
);
router.get(
  "/",
  auth(),
  requireAnyPermission(reportPermissions),
  ShifaReportController.getAllReports,
);
router.get(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  ShifaReportController.getDataById,
);

module.exports = router;
