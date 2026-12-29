const { ENUM_USER_ROLE } = require("../../enums/user");
const auth = require("../../middlewares/auth");
const { requireMenuPermission } = require("../../middlewares/requireMenuPermission");
const { uploadBrandAsset } = require("../../middlewares/upload");
const LogoController = require("./logo.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalLogo = applyApprovalWorkflow({ modelKey: "logo", entityLabel: "Logo", requestOnly: true });

// Public brand assets (logo + favicon paths) — must stay before "/:id".
router.get("/public", LogoController.getPublicBrand);

router.post(
  "/create",
  uploadBrandAsset,
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  requireMenuPermission("logo"),
  LogoController.insertIntoDB,
);
router.get("/", auth(), requireMenuPermission("logo"), LogoController.getAllFromDB);
router.get("/all", auth(), requireMenuPermission("logo"), LogoController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), requireMenuPermission("logo"), LogoController.getDataById);
router.delete(
  "/:id",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  requireMenuPermission("logo"),
  approvalLogo,
  LogoController.deleteIdFromDB,
);
router.put(
  "/:id",
  uploadBrandAsset,
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  requireMenuPermission("logo"),
  approvalLogo,
  LogoController.updateOneFromDB,
);
const LogoRoutes = router;
module.exports = LogoRoutes;
