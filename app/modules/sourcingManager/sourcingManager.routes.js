const auth = require("../../middlewares/auth");
const { requireMenuPermission } = require("../../middlewares/requireMenuPermission");
const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");
const SourcingManagerController = require("./sourcingManager.controller");
const router = require("express").Router();

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approval = applyApprovalWorkflow({
  modelKey: "sourcingManager",
  entityLabel: "Sourcing Manager",
  requestOnly: true,
});
const creditLedger = requireMenuPermission("credit_ledger");

router.post("/create", auth(), creditLedger, SourcingManagerController.insertIntoDB);
router.get("/all", auth(), creditLedger, SourcingManagerController.getAllFromDB);
router.put("/:id", auth(), creditLedger, approval, SourcingManagerController.updateOneFromDB);
router.delete("/:id", auth(), creditLedger, approval, SourcingManagerController.deleteIdFromDB);

module.exports = router;
