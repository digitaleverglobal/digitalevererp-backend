const router = require("express").Router();
const auth = require("../../middlewares/auth");
const ApprovalController = require("./approval.controller");

// Open to every signed-in user; the service lists only the menus the user may
// approve (Settings → Request Approval) and refuses approve/reject for others.
router.get("/pending", auth(), ApprovalController.listPending);
// Request Approval permissions; options/save are for master-permission users only.
router.get("/permissions/me", auth(), ApprovalController.getMyPermission);
router.get("/permissions/options", auth(), ApprovalController.getPermissionOptions);
router.put("/permissions/:userId", auth(), ApprovalController.setUserPermission);
router.post("/:key/approve", auth(), ApprovalController.approve);
router.post("/:key/reject", auth(), ApprovalController.reject);

module.exports = router;
