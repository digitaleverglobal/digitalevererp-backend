const auth = require("../../middlewares/auth");
const CourierProductStockController = require("./courierProductStock.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalCourierProductStock = applyApprovalWorkflow({ modelKey: "courierProductStock", entityLabel: "Courier Product Stock", requestOnly: true });

router.post("/create", auth(), CourierProductStockController.insertIntoDB);
router.get("/", auth(), CourierProductStockController.getAllFromDB);
router.get(
  "/all",
  auth(),
  CourierProductStockController.getAllFromDBWithoutQuery,
);
router.get("/:id", auth(), CourierProductStockController.getDataById);
router.delete("/:id", auth(), approvalCourierProductStock, CourierProductStockController.deleteIdFromDB);
router.put("/:id", auth(), approvalCourierProductStock, CourierProductStockController.updateOneFromDB);

module.exports = router;
