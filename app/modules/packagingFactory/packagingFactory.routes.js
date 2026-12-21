const auth = require("../../middlewares/auth");
const { requireMenuPermission } = require("../../middlewares/requireMenuPermission");
const PackagingFactoryController = require("./packagingFactory.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalPackagingFactory = applyApprovalWorkflow({ modelKey: "packagingFactory", entityLabel: "Packaging Factory", requestOnly: true });

router.post("/create", auth(), requireMenuPermission("packaging_factory"), PackagingFactoryController.insertIntoDB);
router.get("/", auth(), requireMenuPermission("packaging_factory"), PackagingFactoryController.getAllFromDB);
router.delete("/:id", auth(), requireMenuPermission("packaging_factory"), approvalPackagingFactory, PackagingFactoryController.deleteIdFromDB);
router.put("/:id", auth(), requireMenuPermission("packaging_factory"), approvalPackagingFactory, PackagingFactoryController.updateOneFromDB);

module.exports = router;
