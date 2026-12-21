const router = require("express").Router();
const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const EmployeeWorkReportController = require("./employeeWorkReport.controller");

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalEmployeeWorkReport = applyApprovalWorkflow({ modelKey: "employeeWorkReport", entityLabel: "CS Work Report", requestOnly: true });

const reportPermissions = [
  "cs_work_reports",
  "daily_work_reports",
  "profit_loss_user",
  "employee_profile",
  "employee_list",
  "employee_management",
];

router.post(
  "/create",
  auth(),
  requireAnyPermission(reportPermissions),
  EmployeeWorkReportController.createReport,
);
router.get(
  "/me",
  auth(),
  requireAnyPermission(reportPermissions),
  EmployeeWorkReportController.getMyReports,
);
router.put(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  approvalEmployeeWorkReport,
  EmployeeWorkReportController.updateReport,
);
router.delete(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  approvalEmployeeWorkReport,
  EmployeeWorkReportController.deleteReport,
);
router.get(
  "/",
  auth(),
  requireAnyPermission(reportPermissions),
  EmployeeWorkReportController.getAllReports,
);
router.get(
  "/:id",
  auth(),
  requireAnyPermission(reportPermissions),
  EmployeeWorkReportController.getDataById,
);

module.exports = router;
