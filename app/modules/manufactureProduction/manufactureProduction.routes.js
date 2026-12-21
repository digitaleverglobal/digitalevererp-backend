const auth = require("../../middlewares/auth");
const {
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const ManufactureProductionController = require("./manufactureProduction.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalManufactureProduction = applyApprovalWorkflow({ modelKey: "manufactureProduction", entityLabel: "Factory", requestOnly: true });

router.post(
  "/create",
  auth(),
  requireMenuPermission("manufacture_menu"),
  ManufactureProductionController.insertIntoDB,
);
router.get(
  "/",
  auth(),
  requireMenuPermission("manufacture_menu"),
  ManufactureProductionController.getAllFromDB,
);
router.delete(
  "/:id",
  auth(),
  requireMenuPermission("manufacture_menu"),
  approvalManufactureProduction,
  ManufactureProductionController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  requireMenuPermission("manufacture_menu"),
  approvalManufactureProduction,
  ManufactureProductionController.updateOneFromDB,
);

const ManufactureProductionRoutes = router;
module.exports = ManufactureProductionRoutes;
