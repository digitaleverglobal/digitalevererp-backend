const auth = require("../../middlewares/auth");
const CourierNoEntryController = require("./courierNoEntry.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalCourierNoEntry = applyApprovalWorkflow({ modelKey: "courierNoEntry", entityLabel: "Courier No Entry", requestOnly: true });

router.post("/create", auth(), CourierNoEntryController.insertIntoDB);
router.get("/", auth(), CourierNoEntryController.getAllFromDB);
router.get("/all", auth(), CourierNoEntryController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), CourierNoEntryController.getDataById);
router.delete("/:id", auth(), approvalCourierNoEntry, CourierNoEntryController.deleteIdFromDB);
router.put("/:id", auth(), approvalCourierNoEntry, CourierNoEntryController.updateOneFromDB);

module.exports = router;
