const auth = require("../../middlewares/auth");
const { uploadFile } = require("../../middlewares/upload");
const { requireMenuPermission } = require("../../middlewares/requireMenuPermission");
const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");
const SourcingManagerHistoryController = require("./sourcingManagerHistory.controller");
const router = require("express").Router();

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approval = applyApprovalWorkflow({
  modelKey: "sourcingManagerHistory",
  entityLabel: "Sourcing Manager Entry",
  requestOnly: true,
});
const creditLedger = requireMenuPermission("credit_ledger");

router.post("/create", uploadFile, auth(), creditLedger, SourcingManagerHistoryController.insertIntoDB);
router.get("/", auth(), creditLedger, SourcingManagerHistoryController.getStatement);
router.put("/:id", uploadFile, auth(), creditLedger, approval, SourcingManagerHistoryController.updateOneFromDB);
router.delete("/:id", auth(), creditLedger, approval, SourcingManagerHistoryController.deleteIdFromDB);

module.exports = router;
