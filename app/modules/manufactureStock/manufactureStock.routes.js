const { ENUM_USER_ROLE } = require("../../enums/user");
const auth = require("../../middlewares/auth");
const {
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const ManufactureStockController = require("./manufactureStock.controller");
const router = require("express").Router();

router.get(
  "/",
  auth(),
  requireMenuPermission("manufacture_stock"),
  ManufactureStockController.getAllFromDB,
);
router.get(
  "/all",
  auth(),
  requireMenuPermission("manufacture_stock"),
  ManufactureStockController.getAllFromDBWithoutQuery,
);
router.get(
  "/:id",
  auth(),
  requireMenuPermission("manufacture_stock"),
  ManufactureStockController.getDataById,
);

// Unit Cost edit — admin & superAdmin only (same rule as Item Stock).
router.patch(
  "/:id/unit-cost",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  ManufactureStockController.updateUnitCost,
);

const ManufactureStockRoutes = router;
module.exports = ManufactureStockRoutes;
