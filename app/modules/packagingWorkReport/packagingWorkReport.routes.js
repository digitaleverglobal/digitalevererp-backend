const router = require("express").Router();
const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const PackagingWorkReportController = require("./packagingWorkReport.controller");

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalPackagingWorkReport = applyApprovalWorkflow({ modelKey: "packagingWorkReport", entityLabel: "Packaging Work Report", requestOnly: true });

const reportPermissions = [
  "packaging_work_reports",
  "employee_profile",
  "employee_list",
  "employee_management",
];

const guard = [auth(), requireAnyPermission(reportPermissions)];

// Product list (the "Products" modal) — declared before "/:id".
router.get("/products", ...guard, PackagingWorkReportController.getProducts);
router.post("/products", ...guard, PackagingWorkReportController.createProduct);
router.put("/products/:id", ...guard, PackagingWorkReportController.updateProduct);
router.delete("/products/:id", ...guard, PackagingWorkReportController.deleteProduct);

router.post("/create", ...guard, PackagingWorkReportController.createReport);
router.get("/me", ...guard, PackagingWorkReportController.getMyReports);
router.put(
  "/:id",
  ...guard,
  approvalPackagingWorkReport,
  PackagingWorkReportController.updateReport,
);
router.delete(
  "/:id",
  ...guard,
  approvalPackagingWorkReport,
  PackagingWorkReportController.deleteReport,
);
router.get("/", ...guard, PackagingWorkReportController.getAllReports);
router.get("/:id", ...guard, PackagingWorkReportController.getDataById);

module.exports = router;
