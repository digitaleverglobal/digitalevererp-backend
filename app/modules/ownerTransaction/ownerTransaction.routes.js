const auth = require("../../middlewares/auth");
const {
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const OwnerTransactionController = require("./ownerTransaction.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalOwnerTransaction = applyApprovalWorkflow({ modelKey: "ownerTransaction", entityLabel: "Owner Transaction", requestOnly: true });

router.post(
  "/create",
  auth(),
  requireMenuPermission("owner_transaction"),
  OwnerTransactionController.insertIntoDB,
);
router.get(
  "/",
  auth(),
  requireMenuPermission("owner_transaction"),
  OwnerTransactionController.getAllFromDB,
);
router.get(
  "/all",
  auth(),
  requireMenuPermission("owner_transaction"),
  OwnerTransactionController.getAllFromDBWithoutQuery,
);
router.get(
  "/:id",
  auth(),
  requireMenuPermission("owner_transaction"),
  OwnerTransactionController.getDataById,
);
router.delete(
  "/:id",
  auth(),
  requireMenuPermission("owner_transaction"),
  approvalOwnerTransaction,
  OwnerTransactionController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  requireMenuPermission("owner_transaction"),
  approvalOwnerTransaction,
  OwnerTransactionController.updateOneFromDB,
);

module.exports = router;
