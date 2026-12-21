const auth = require("../../middlewares/auth");
const {
  requireAnyPermission,
} = require("../../middlewares/requireMenuPermission");
const controller = require("./performanceTracker.controller");
const router = require("express").Router();

const { applyApprovalWorkflow } = require("../../middlewares/approvalRouteWorkflow");

// Settings → Request Approval: edits/deletes by users without this menu wait for approval.
const approvalPerformanceTrackerChannel = applyApprovalWorkflow({ modelKey: "performanceTrackerChannel", entityLabel: "Performance Tracker Channel", requestOnly: true });
const approvalPerformanceTrackerAdsAccount = applyApprovalWorkflow({ modelKey: "performanceTrackerAdsAccount", entityLabel: "Performance Tracker Ads Account", requestOnly: true });
const approvalPerformanceTrackerProduct = applyApprovalWorkflow({ modelKey: "performanceTrackerProduct", entityLabel: "Performance Tracker Product", requestOnly: true });
const approvalMarketingPerformanceEntry = applyApprovalWorkflow({ modelKey: "marketingPerformanceEntry", entityLabel: "Performance Tracker Entry", requestOnly: true });

const permissions = ["marketing", "automated_performance_tracker"];

router.get("/dashboard", auth(), requireAnyPermission(permissions), controller.getDashboard);
router.get("/compare", auth(), requireAnyPermission(permissions), controller.getCompare);

router.post("/channels/create", auth(), requireAnyPermission(permissions), controller.createChannel);
router.get("/channels", auth(), requireAnyPermission(permissions), controller.getChannels);
router.get("/channels/all", auth(), requireAnyPermission(permissions), controller.getAllChannels);
router.put("/channels/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerChannel, controller.updateChannel);
router.delete("/channels/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerChannel, controller.deleteChannel);

router.post("/ads-accounts/create", auth(), requireAnyPermission(permissions), controller.createAdsAccount);
router.get("/ads-accounts", auth(), requireAnyPermission(permissions), controller.getAdsAccounts);
router.get("/ads-accounts/all", auth(), requireAnyPermission(permissions), controller.getAllAdsAccounts);
router.put("/ads-accounts/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerAdsAccount, controller.updateAdsAccount);
router.delete("/ads-accounts/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerAdsAccount, controller.deleteAdsAccount);

router.post("/products/create", auth(), requireAnyPermission(permissions), controller.createProduct);
router.get("/products", auth(), requireAnyPermission(permissions), controller.getProducts);
router.get("/products/all", auth(), requireAnyPermission(permissions), controller.getAllProducts);
router.put("/products/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerProduct, controller.updateProduct);
router.delete("/products/:id", auth(), requireAnyPermission(permissions), approvalPerformanceTrackerProduct, controller.deleteProduct);

router.post("/entries/create", auth(), requireAnyPermission(permissions), controller.createEntry);
router.get("/entries", auth(), requireAnyPermission(permissions), controller.getEntries);
router.get("/entries/all", auth(), requireAnyPermission(permissions), controller.getAllEntries);
router.put("/entries/:id", auth(), requireAnyPermission(permissions), approvalMarketingPerformanceEntry, controller.updateEntry);
router.delete("/entries/:id", auth(), requireAnyPermission(permissions), approvalMarketingPerformanceEntry, controller.deleteEntry);

router.get("/targets", auth(), requireAnyPermission(permissions), controller.getTargets);
router.put("/targets", auth(), requireAnyPermission(permissions), controller.saveTargets);

module.exports = router;
