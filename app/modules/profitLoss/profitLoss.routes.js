const { ENUM_USER_ROLE } = require("../../enums/user");
const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
  requireMenuPermission,
} = require("../../middlewares/requireMenuPermission");
const {
  applyApprovalWorkflow,
  approvePendingWorkflow,
} = require("../../middlewares/approvalRouteWorkflow");
const ProfitLossController = require("./profitLoss.controller");
const RolePermissionService = require("../rolePermission/rolePermission.service");
const ApiError = require("../../../error/ApiError");
const { registerWorkflowModel } = require("../approval/approvalCore");
const router = require("express").Router();

const profitLossPermissionByMode = {
  product: "profit_loss",
  auto: "auto_profit_loss",
  user: "profit_loss_user",
};

const profitLossPermissions = [
  "profit_loss",
  "auto_profit_loss",
  "profit_loss_user",
];

const profitLossModelKeyByMode = {
  auto: "autoProfitLoss",
  user: "userProfitLoss",
  product: "profitLoss",
};

// The model is picked per request, so list all three for the Approvals page up front.
registerWorkflowModel("profitLoss", "Daily Profit & Loss By Product");
registerWorkflowModel("autoProfitLoss", "Auto Profit & Loss");
registerWorkflowModel("userProfitLoss", "Daily Profit & Loss By User");

const resolveProfitLossModelKey = (req) =>
  profitLossModelKeyByMode[req.body?.mode || req.query?.mode] || "profitLoss";

const requireProfitLossPermission = (req, res, next) => {
  const mode = req.body?.mode || req.query?.mode;
  const requiredPermission = profitLossPermissionByMode[mode];

  return requiredPermission
    ? requireMenuPermission(requiredPermission)(req, res, next)
    : requireAnyPermission(profitLossPermissions)(req, res, next);
};

router.post(
  "/create",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireProfitLossPermission,
  applyApprovalWorkflow({
    modelKey: resolveProfitLossModelKey,
    entityLabel: "Daily Profit & Loss",
  }),
  ProfitLossController.insertIntoDB,
);
router.post(
  "/invoice",
  auth(),
  requireProfitLossPermission,
  ProfitLossController.sendInvoiceEmail,
);
router.get(
  "/",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireProfitLossPermission,
  ProfitLossController.getAllFromDB,
);
router.get(
  "/all",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireAnyPermission(profitLossPermissions),
  ProfitLossController.getAllFromDBWithoutQuery,
);
// Settings → Other Expense / Return Percentage: each value needs its own menu.
const requireDefaultsPermission = async (req, res, next) => {
  try {
    const permissions = await RolePermissionService.getEffectiveMenuPermissions(
      req.user?.role,
    );
    const has = (key) => RolePermissionService.hasMenuPermission(permissions, key);
    const required = [
      req.body?.defaultOtherExpenses !== undefined && "other_expense",
      req.body?.defaultReturnPercentage !== undefined && "return_percentage",
    ].filter(Boolean);
    const allowed = required.length
      ? required.every(has)
      : has("other_expense") || has("return_percentage");
    return allowed ? next() : next(new ApiError(403, "Permission denied"));
  } catch (error) {
    return next(error);
  }
};

router.get(
  "/defaults",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  requireDefaultsPermission,
  ProfitLossController.getDefaults,
);
router.put(
  "/defaults",
  auth(ENUM_USER_ROLE.SUPER_ADMIN, ENUM_USER_ROLE.ADMIN),
  requireDefaultsPermission,
  ProfitLossController.saveDefaults,
);
router.get(
  "/template",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireProfitLossPermission,
  ProfitLossController.getTemplate,
);
router.put(
  "/template",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireProfitLossPermission,
  ProfitLossController.saveTemplate,
);
router.get(
  "/:id",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireAnyPermission(profitLossPermissions),
  ProfitLossController.getDataById,
);
router.delete(
  "/:id",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireAnyPermission(profitLossPermissions),
  applyApprovalWorkflow({
    modelKey: resolveProfitLossModelKey,
    entityLabel: "Daily Profit & Loss",
  }),
  ProfitLossController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireAnyPermission(profitLossPermissions),
  applyApprovalWorkflow({
    modelKey: resolveProfitLossModelKey,
    entityLabel: "Daily Profit & Loss",
  }),
  ProfitLossController.updateOneFromDB,
);
router.post(
  "/:id/approve",
  auth(
    ENUM_USER_ROLE.SUPER_ADMIN,
    ENUM_USER_ROLE.ADMIN,
    ENUM_USER_ROLE.MARKETER,
  ),
  requireAnyPermission(profitLossPermissions),
  approvePendingWorkflow({
    modelKey: resolveProfitLossModelKey,
    entityLabel: "Daily Profit & Loss",
  }),
);

const ProfitLossRoutes = router;
module.exports = ProfitLossRoutes;
