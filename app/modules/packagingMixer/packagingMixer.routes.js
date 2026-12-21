const auth = require("../../middlewares/auth");
const { requireMenuPermission } = require("../../middlewares/requireMenuPermission");
const PackagingMixerController = require("./packagingMixer.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalPackagingMixer = applyApprovalWorkflow({ modelKey: "packagingMixer", entityLabel: "Packaging Mixer", requestOnly: true });

router.post("/create", auth(), requireMenuPermission("packaging_mixer"), PackagingMixerController.insertIntoDB);
router.get("/", auth(), requireMenuPermission("packaging_mixer"), PackagingMixerController.getAllFromDB);
router.delete("/:id", auth(), requireMenuPermission("packaging_mixer"), approvalPackagingMixer, PackagingMixerController.deleteIdFromDB);
router.put("/:id", auth(), requireMenuPermission("packaging_mixer"), approvalPackagingMixer, PackagingMixerController.updateOneFromDB);

module.exports = router;
