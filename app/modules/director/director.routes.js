const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const DirectorController = require("./director.controller");
const router = require("express").Router();
const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalDirector = applyApprovalWorkflow({ modelKey: "director", entityLabel: "Director", requestOnly: true });

const directorPermission = requireAnyPermission([
  "director_profit_share",
  "director_profit_share_transaction",
]);

router.post("/create", auth(), directorPermission, DirectorController.insertIntoDB);
router.get("/", auth(), directorPermission, DirectorController.getAllFromDB);
router.get(
  "/all",
  auth(),
  directorPermission,
  DirectorController.getAllFromDBWithoutQuery,
);
router.get("/:id", auth(), directorPermission, DirectorController.getDataById);
router.delete(
  "/:id",
  auth(),
  directorPermission,
  approvalDirector,
  DirectorController.deleteIdFromDB,
);
router.put(
  "/:id",
  auth(),
  directorPermission,
  approvalDirector,
  DirectorController.updateOneFromDB,
);

module.exports = router;
