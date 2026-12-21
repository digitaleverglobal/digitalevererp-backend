const auth = require("../../middlewares/auth");
const LoanController = require("./loan.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalLoan = applyApprovalWorkflow({ modelKey: "loan", entityLabel: "Lender", requestOnly: true });

router.post("/create", auth(), LoanController.insertIntoDB);
router.get("/", auth(), LoanController.getAllFromDB);
router.get("/all", auth(), LoanController.getAllFromDBWithoutQuery);
router.get("/:id", auth(), LoanController.getDataById);
router.delete("/:id", auth(), approvalLoan, LoanController.deleteIdFromDB);
router.put("/:id", auth(), approvalLoan, LoanController.updateOneFromDB);

module.exports = router;
