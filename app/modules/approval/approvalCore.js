// Shared pieces of the approval workflow, used by the route middleware
// (app/middlewares/approvalRouteWorkflow.js) and the Approvals API.
const { Op } = require("sequelize");
const db = require("../../../models");
const {
  rebuildAssetsStockBalances,
} = require("../assetsStock/assetsStockSync");

// Requisitions are requests by nature — they keep their own Pending → Approved
// flow and are not part of the edit/delete approval rules.
const REQUISITION_MODEL_KEYS = new Set([
  "purchaseRequisition",
  "assetsRequisition",
  "itemRequisition",
]);

const ASSET_MODEL_KEYS = ["assetsPurchase", "assetsSale", "assetsDamage"];

// modelKey → entityLabel of every route that runs the workflow; filled when
// the route files load.
const WORKFLOW_MODELS = new Map();
// Request-only menus: an edit/delete waits in ApprovalRequests and the record
// itself is never flagged — their `status` column (if any) means something
// else (e.g. a leave request's Pending/Approved), so the workflow keeps off it.
// Approve replays the module's own PUT/DELETE route.
const REQUEST_ONLY_MODEL_KEYS = new Set();
const registerWorkflowModel = (modelKey, entityLabel, { requestOnly = false } = {}) => {
  if (typeof modelKey === "string" && db[modelKey] && !WORKFLOW_MODELS.has(modelKey)) {
    WORKFLOW_MODELS.set(modelKey, entityLabel || modelKey);
    if (requestOnly) REQUEST_ONLY_MODEL_KEYS.add(modelKey);
  }
};

const hasAttribute = (Model, field) => Boolean(Model?.rawAttributes?.[field]);

const isRequestOnly = (modelKey) => REQUEST_ONLY_MODEL_KEYS.has(modelKey);

// Does the workflow mark this model's records Pending / Pending Delete?
const usesWorkflowStatus = (modelKey) =>
  !isRequestOnly(modelKey) && hasAttribute(db[modelKey], "status");

// Settings → Request Approval: a master-permission user grants menus
// (workflow modelKeys) to users, themselves included — ApprovalPermissions.
// A menu's requests go to the users granted it; a menu granted to nobody goes
// to the masters. Masters may still act on any request and edit directly.
const masterEmails = async () => {
  const MasterPermissionService = require("../masterPermission/masterPermission.service");
  const rows = await MasterPermissionService.getAllFromDB();
  return new Set([
    MasterPermissionService.DEFAULT_MASTER_EMAIL,
    ...rows.map((row) => MasterPermissionService.normalizeEmail(row.email)),
  ]);
};

const isMasterUser = async (user) => {
  const email = String(user?.Email || user?.email || "").trim().toLowerCase();
  return Boolean(email) && (await masterEmails()).has(email);
};

const parseModelKeys = (value) => {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// Every menu whose entries can wait for approval (requisitions keep their own flow).
const approvalModelKeys = () =>
  [...WORKFLOW_MODELS.keys()].filter((key) => !REQUISITION_MODEL_KEYS.has(key));

const loadGrants = async () =>
  (await db.approvalPermission.findAll({ attributes: ["userId", "modelKeys"], raw: true })).map(
    (row) => ({ userId: Number(row.userId), modelKeys: parseModelKeys(row.modelKeys) }),
  );

// The menus whose requests come to this user: their own grants, plus — for a
// master — every menu nobody has been granted (unless ownOnly: the popup
// reminder only goes to users granted the menu).
const getApprovalModelKeys = async (user, { ownOnly = false } = {}) => {
  if (!user?.Id) return new Set();
  const grants = await loadGrants();
  const own = new Set(grants.find((row) => row.userId === Number(user.Id))?.modelKeys || []);
  if (ownOnly || !(await isMasterUser(user))) return own;
  const granted = new Set(grants.flatMap((row) => row.modelKeys));
  approvalModelKeys()
    .filter((key) => !granted.has(key))
    .forEach((key) => own.add(key));
  return own;
};

// With a modelKey: may this user approve that menu's requests (and so edit /
// delete it directly)? Without one: do they approve any menu at all?
const isApprover = async (user, modelKey) => {
  if (!user?.Id) return false;
  if (await isMasterUser(user)) return true;
  const keys = await getApprovalModelKeys(user);
  return modelKey ? keys.has(modelKey) : keys.size > 0;
};

// Who gets a menu's requests: the users granted it, else the masters.
const getApproverUserIds = async (modelKey) => {
  const grantedIds = (await loadGrants())
    .filter((row) => row.modelKeys.includes(modelKey))
    .map((row) => row.userId);
  if (grantedIds.length) return [...new Set(grantedIds)].filter(Boolean);

  const masters = await db.user.findAll({
    where: db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("Email")), {
      [Op.in]: [...(await masterEmails())],
    }),
    attributes: ["Id"],
    raw: true,
  });
  return [...new Set(masters.map((row) => Number(row.Id)))].filter(Boolean);
};

const notifyUsers = async (userIds, message, url = "approvals") => {
  const ids = [...new Set(userIds.map(Number).filter(Boolean))];
  // One create per user (not bulkCreate) so the email/SMS afterCreate hook fires.
  return Promise.all(
    ids.map((userId) =>
      db.notification.create({ userId, message: String(message).slice(0, 250), url }),
    ),
  );
};

// Returns the created notifications so a request can clear them later.
const notifyApprovers = async (message, exceptUserId, modelKey) =>
  notifyUsers(
    (await getApproverUserIds(modelKey)).filter((id) => id !== Number(exceptUserId)),
    message,
  );

// Records that move stock must be deleted through their own service, which
// puts the stock back and logs the StockMovement — a bare Model.destroy would
// drop the document but leave its stock effect in place. Required lazily to
// avoid require cycles with the services.
const STOCK_DELETE_SERVICES = [
  "receivedProduct", "inTransitProduct", "returnProduct", "purchaseReturnProduct",
  "posReport", "damageProduct", "damageRepair", "damageRepaired", "mixer",
  "manufacture", "stockAdjustment", "factoryStockAdjustment", "packagingItemPurchase",
  "packagingItemStockAdjustment", "packagingFactoryStockAdjustment",
];
// Same idea for documents whose delete must also clear a linked ledger row
// (Item Requisition → its supplier due; DM Expense Cash In → its dollar
// supplier due; Book entry → its party rows; Payroll → its advance recovery).
const LINKED_DELETE_SERVICE_PATHS = {
  itemRequisition: "../itemRequision/itemRequision.service",
  marketingExpense: "../marketingExpense/marketingExpense.service",
  cashInOut: "../cashInOut/cashInOut.service",
  employee: "../employee/employee.service",
};
const stockDeleteService = (modelKey) => {
  if (LINKED_DELETE_SERVICE_PATHS[modelKey]) {
    return require(LINKED_DELETE_SERVICE_PATHS[modelKey]);
  }
  return STOCK_DELETE_SERVICES.includes(modelKey)
    ? require(`../${modelKey}/${modelKey}.service`)
    : null;
};

const rebuildAssetsIfNeeded = async (modelKey) => {
  if (!ASSET_MODEL_KEYS.includes(modelKey)) return;
  await db.sequelize.transaction(async (t) => {
    await rebuildAssetsStockBalances(t);
  });
};

const deleteWorkflowRecord = async (modelKey, id) => {
  const deleteService = stockDeleteService(modelKey);
  if (deleteService) {
    await deleteService.deleteIdFromDB(id);
  } else {
    await db[modelKey].destroy({ where: { Id: id } });
  }
  await markRecordNotificationsRead(modelKey, id);
  await rebuildAssetsIfNeeded(modelKey);
};

const findOpenRequest = (modelKey, recordId) =>
  db.approvalRequest.findOne({
    where: { modelKey, recordId: Number(recordId), status: "Pending" },
  });

// MariaDB hands JSON columns back as text.
const parseIds = (value) => {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// Once one approver decides, the request's notification is done for every approver.
const markRequestNotificationsRead = async (requests) => {
  const ids = [requests].flat().flatMap((request) => parseIds(request?.notificationIds));
  if (!ids.length) return;
  await db.notification.update({ isRead: true }, { where: { id: { [Op.in]: ids } } });
};

// Notices that name this record (Notification.modelKey/recordIds) — e.g. a
// back-dated entry awaiting approval — are done for every user once it is
// decided. A notice for a batch is done when none of its records is pending.
const markRecordNotificationsRead = async (modelKey, recordId) => {
  const id = Number(recordId);
  if (!modelKey || !id || !db[modelKey]) return;
  const rows = await db.notification.findAll({
    attributes: ["id", "recordIds"],
    where: {
      modelKey,
      isRead: false,
      [Op.and]: db.sequelize.where(
        db.sequelize.fn("JSON_CONTAINS", db.sequelize.col("recordIds"), String(id)),
        1,
      ),
    },
    raw: true,
  });
  if (!rows.length) return;

  const doneIds = [];
  const batchDone = new Map();
  for (const row of rows) {
    const others = parseIds(row.recordIds).map(Number).filter((other) => other && other !== id);
    const batchKey = others.sort((x, y) => x - y).join(",");
    if (!batchDone.has(batchKey)) {
      const stillPending = others.length && usesWorkflowStatus(modelKey)
        ? await db[modelKey].count({
            where: { Id: { [Op.in]: others }, status: { [Op.like]: "Pending%" } },
          })
        : 0;
      batchDone.set(batchKey, stillPending === 0);
    }
    if (batchDone.get(batchKey)) doneIds.push(row.id);
  }
  if (!doneIds.length) return;
  await db.notification.update({ isRead: true }, { where: { id: { [Op.in]: doneIds } } });
};

// An approver changed or deleted the record directly: earlier requests on it are void.
const closeOpenRequests = async (modelKey, recordId, userId, note) => {
  await markRecordNotificationsRead(modelKey, recordId);
  const where = { modelKey, recordId: Number(recordId), status: "Pending" };
  const open = await db.approvalRequest.findAll({ where, attributes: ["Id", "notificationIds"], raw: true });
  if (!open.length) return;
  await db.approvalRequest.update(
    {
      status: "Rejected",
      resolvedByUserId: userId || null,
      resolvedAt: new Date(),
      resolutionNote: note,
    },
    { where },
  );
  await markRequestNotificationsRead(open);
};

module.exports = {
  REQUISITION_MODEL_KEYS,
  WORKFLOW_MODELS,
  registerWorkflowModel,
  hasAttribute,
  isRequestOnly,
  usesWorkflowStatus,
  isApprover,
  isMasterUser,
  masterEmails,
  approvalModelKeys,
  getApprovalModelKeys,
  getApproverUserIds,
  notifyUsers,
  notifyApprovers,
  stockDeleteService,
  rebuildAssetsIfNeeded,
  deleteWorkflowRecord,
  findOpenRequest,
  closeOpenRequests,
  markRequestNotificationsRead,
  markRecordNotificationsRead,
};
