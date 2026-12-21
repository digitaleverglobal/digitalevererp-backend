const { ENUM_USER_ROLE } = require("../../enums/user");
const auth = require("../../middlewares/auth");
const ItemMasterController = require("./itemMaster.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalItemMaster = applyApprovalWorkflow({ modelKey: "itemMaster", entityLabel: "Item Stock", requestOnly: true });

router.post(
  "/create",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.INVENTOR,
  ),
  ItemMasterController.insertIntoDB,
);
router.get("/", auth(), ItemMasterController.getAllFromDB);
router.get("/all", auth(), ItemMasterController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), ItemMasterController.getDataById);
// Unit Cost edit — admin & superAdmin only.
router.patch(
  "/:id/unit-cost",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  ItemMasterController.updateUnitCost,
);
router.delete(
  "/:id",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  approvalItemMaster,
  ItemMasterController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.INVENTOR,
  ),
  approvalItemMaster,
  ItemMasterController.updateOneFromDB,
);

const ItemMasterRoutes = router;
module.exports = ItemMasterRoutes;
