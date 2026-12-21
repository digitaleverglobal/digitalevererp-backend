const auth = require("../../middlewares/auth");
const {
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const DirectorProfitShareController = require("./directorProfitShare.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalDirectorProfitShare = applyApprovalWorkflow({ modelKey: "directorProfitShare", entityLabel: "Director Profit Share", requestOnly: true });

router.post(
  "/create",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  DirectorProfitShareController.insertIntoDB,
);
router.get(
  "/",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  DirectorProfitShareController.getAllFromDB,
);
router.get(
  "/all",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  DirectorProfitShareController.getAllFromDBWithoutQuery,
);
router.get(
  "/:id",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  DirectorProfitShareController.getDataById,
);
router.delete(
  "/:id",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  approvalDirectorProfitShare,
  DirectorProfitShareController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  requireMenuPermission("director_profit_share_transaction"),
  approvalDirectorProfitShare,
  DirectorProfitShareController.updateOneFromDB,
);

module.exports = router;
