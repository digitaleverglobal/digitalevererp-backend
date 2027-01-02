const auth = require("../../middlewares/auth");
const { uploadFile } = require("../../middlewares/upload");
const PackagingItemRequisitionController = require("./packagingItemRequisition.controller");
const router = require("express").Router();

router.post("/create", uploadFile, auth(), PackagingItemRequisitionController.insertIntoDB);
router.get("/", auth(), PackagingItemRequisitionController.getAllFromDB);
router.get("/all", auth(), PackagingItemRequisitionController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), PackagingItemRequisitionController.getDataById);
router.put("/:id", uploadFile, auth(), PackagingItemRequisitionController.updateOneFromDB);
router.delete("/:id", auth(), PackagingItemRequisitionController.deleteIdFromDB);

const PackagingItemRequisitionRoutes = router;
module.exports = PackagingItemRequisitionRoutes;
