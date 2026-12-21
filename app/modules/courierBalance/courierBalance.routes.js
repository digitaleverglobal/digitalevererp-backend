const auth = require("../../middlewares/auth");
const CourierBalanceController = require("./courierBalance.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalCourierBalance = applyApprovalWorkflow({ modelKey: "courierBalance", entityLabel: "Courier Balance", requestOnly: true });

router.post("/create", auth(), CourierBalanceController.insertIntoDB);
router.get("/", auth(), CourierBalanceController.getAllFromDB);
router.get("/report-coverage", auth(), CourierBalanceController.getReportCoverage);
router.get("/:id", auth(), CourierBalanceController.getDataById);
router.put("/:id", auth(), approvalCourierBalance, CourierBalanceController.updateOneFromDB);
router.delete("/:id", auth(), approvalCourierBalance, CourierBalanceController.deleteIdFromDB);

module.exports = router;
