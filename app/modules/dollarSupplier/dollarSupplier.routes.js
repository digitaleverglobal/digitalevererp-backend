const auth = require("../../middlewares/auth");
const DollarSupplierController = require("./dollarSupplier.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalDollarSupplier = applyApprovalWorkflow({ modelKey: "dollarSupplier", entityLabel: "Dollar Supplier", requestOnly: true });

router.post("/create", auth(), DollarSupplierController.insertIntoDB);
router.get("/", auth(), DollarSupplierController.getAllFromDB);
router.get("/all", auth(), DollarSupplierController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), DollarSupplierController.getDataById);
router.delete("/:id", auth(), approvalDollarSupplier, DollarSupplierController.deleteIdFromDB);
router.put("/:id", auth(), approvalDollarSupplier, DollarSupplierController.updateOneFromDB);

const DollarSupplierRoutes = router;
module.exports = DollarSupplierRoutes;
