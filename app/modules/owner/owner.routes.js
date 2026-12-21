const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const OwnerController = require("./owner.controller");
const router = require("express").Router();
const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalOwner = applyApprovalWorkflow({ modelKey: "owner", entityLabel: "Owner", requestOnly: true });

const ownerPermission = requireAnyPermission(["owner", "owner_transaction"]);

router.post(
  "/create",
  auth(),
  ownerPermission,
  OwnerController.insertIntoDB,
);
router.get(
  "/",
  auth(),
  ownerPermission,
  OwnerController.getAllFromDB,
);
router.get(
  "/all",
  auth(),
  ownerPermission,
  OwnerController.getAllFromDBWithoutQuery,
);
router.get(
  "/:id",
  auth(),
  ownerPermission,
  OwnerController.getDataById,
);
router.delete(
  "/:id",
  auth(),
  ownerPermission,
  approvalOwner,
  OwnerController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  ownerPermission,
  approvalOwner,
  OwnerController.updateOneFromDB,
);

module.exports = router;
