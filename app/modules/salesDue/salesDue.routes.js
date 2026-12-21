const auth = require("../../middlewares/auth");
const SalesDueController = require("./salesDue.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalSalesDue = applyApprovalWorkflow({ modelKey: "salesDue", entityLabel: "Sales Due", requestOnly: true });

router.post("/create", auth(), SalesDueController.insertIntoDB);
router.get("/", auth(), SalesDueController.getAllFromDB);
router.get("/all", auth(), SalesDueController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), SalesDueController.getDataById);
router.post("/:id/pay", auth(), SalesDueController.addPaymentFromDB);
router.delete("/:id", auth(), approvalSalesDue, SalesDueController.deleteIdFromDB);
router.put("/:id", auth(), approvalSalesDue, SalesDueController.updateOneFromDB);

module.exports = router;
