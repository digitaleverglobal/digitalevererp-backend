const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const { MENU_PERMISSIONS } = require("../../enums/menuPermissions");
const AssetController = require("./asset.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalAsset = applyApprovalWorkflow({ modelKey: "asset", entityLabel: "Asset", requestOnly: true });

const assetPermission = requireAnyPermission([
  MENU_PERMISSIONS.ASSETS,
  MENU_PERMISSIONS.ASSET,
]);

router.post("/create", auth(), assetPermission, AssetController.insertIntoDB);
router.get("/", auth(), assetPermission, AssetController.getAllFromDB);
router.get(
  "/all",
  auth(),
  assetPermission,
  AssetController.getAllFromDBWithoutQuery,
);
router.get("/:id", auth(), assetPermission, AssetController.getDataById);
router.delete("/:id", auth(), assetPermission, approvalAsset, AssetController.deleteIdFromDB);
router.put("/:id", auth(), assetPermission, approvalAsset, AssetController.updateOneFromDB);

const AssetRoutes = router;
module.exports = AssetRoutes;
