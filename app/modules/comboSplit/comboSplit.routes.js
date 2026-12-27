const auth = require("../../middlewares/auth");
const ApiError = require("../../../error/ApiError");
const { ENUM_USER_ROLE } = require("../../enums/user");
const ComboSplitController = require("./comboSplit.controller");
const router = require("express").Router();

// Split a combo back into its recipe items: superAdmin, admin and inventor.
const COMBO_SPLIT_ROLES = [
  ENUM_USER_ROLE.SUPER_ADMIN,
  ENUM_USER_ROLE.ADMIN,
  ENUM_USER_ROLE.INVENTOR,
];
const comboSplitAccess = (req, res, next) =>
  COMBO_SPLIT_ROLES.includes(req.user?.role)
    ? next()
    : next(new ApiError(403, "Permission denied"));

router.get("/combos", auth(), comboSplitAccess, ComboSplitController.getSplittableCombos);
router.post("/create", auth(), comboSplitAccess, ComboSplitController.insertIntoDB);
router.get("/", auth(), ComboSplitController.getAllFromDB);

const ComboSplitRoutes = router;
module.exports = ComboSplitRoutes;
