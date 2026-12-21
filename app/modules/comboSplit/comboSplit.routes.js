const auth = require("../../middlewares/auth");
const ComboSplitController = require("./comboSplit.controller");
const router = require("express").Router();

router.get("/combos", auth(), ComboSplitController.getSplittableCombos);
router.post("/create", auth(), ComboSplitController.insertIntoDB);
router.get("/", auth(), ComboSplitController.getAllFromDB);

const ComboSplitRoutes = router;
module.exports = ComboSplitRoutes;
