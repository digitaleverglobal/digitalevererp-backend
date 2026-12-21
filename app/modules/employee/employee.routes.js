const { ENUM_USER_ROLE } = require("../../enums/user");
const auth = require("../../middlewares/auth");
const ApiError = require("../../../error/ApiError");
const RolePermissionService = require("../rolePermission/rolePermission.service");
const {
  applyApprovalWorkflow,
  approvePendingWorkflow,
} = require("../../middlewares/approvalRouteWorkflow");
const EmployeeController = require("./employee.controller");
const router = require("express").Router();

// Payroll writes: superAdmin/admin/HR as before, plus any role given the
// "payroll" menu permission (e.g. accountant) — they get full payroll access.
const PAYROLL_ROLES = [
  ENUM_USER_ROLE.SUPER_ADMIN,
  ENUM_USER_ROLE.ADMIN,
  ENUM_USER_ROLE.HR,
];
const allowPayrollManager = async (req, res, next) => {
  try {
    if (!PAYROLL_ROLES.includes(req.user?.role)) {
      if (!req.menuPermissions) {
        req.menuPermissions =
          await RolePermissionService.getEffectiveMenuPermissions(req.user?.role);
      }
      if (!RolePermissionService.hasMenuPermission(req.menuPermissions, "payroll")) {
        return next(new ApiError(403, "Forbidden"));
      }
    }
    req.isPayrollManager = true;
    return next();
  } catch (error) {
    return next(error);
  }
};

router.post(
  "/create",
  auth(),
  allowPayrollManager,
  applyApprovalWorkflow({ modelKey: "employee", entityLabel: "Employee" }),
  EmployeeController.insertIntoDB,
);
router.get("/", auth(), EmployeeController.getAllFromDB);
router.get("/all", auth(), EmployeeController.getAllFromDBWithoutQuery);
router.get("/", auth(), EmployeeController.getDataById);
router.delete(
  "/:id",
  auth(),
  allowPayrollManager,
  applyApprovalWorkflow({ modelKey: "employee", entityLabel: "Employee" }),
  EmployeeController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  allowPayrollManager,
  applyApprovalWorkflow({ modelKey: "employee", entityLabel: "Employee" }),
  EmployeeController.updateOneFromDB,
);

router.post(
  "/:id/approve",
  auth(),
  allowPayrollManager,
  approvePendingWorkflow({ modelKey: "employee", entityLabel: "Employee" }),
);

const EmployeeRoutes = router;
module.exports = EmployeeRoutes;
