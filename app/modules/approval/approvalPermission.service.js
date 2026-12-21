// Settings → Request Approval: master-permission users choose which menus'
// approval requests each user approves.
const db = require("../../../models");
const ApiError = require("../../../error/ApiError");
const {
  WORKFLOW_MODELS,
  isMasterUser,
  masterEmails,
  approvalModelKeys,
  getApprovalModelKeys,
} = require("./approvalCore");

const ensureMaster = async (user) => {
  if (!(await isMasterUser(user))) {
    throw new ApiError(403, "Only master permission users can give Request Approval permission");
  }
};

// Requisitions stay out of approvalModelKeys (they keep their own Pending →
// Approved flow), but a master can still grant them to a user, so they are
// listed here too.
const GRANTABLE_REQUISITION_MODEL_KEYS = ["itemRequisition", "assetsRequisition"];

const approvalMenus = () =>
  [
    ...approvalModelKeys(),
    ...GRANTABLE_REQUISITION_MODEL_KEYS.filter((modelKey) => WORKFLOW_MODELS.has(modelKey)),
  ]
    .map((modelKey) => ({ modelKey, label: WORKFLOW_MODELS.get(modelKey) || modelKey }))
    .sort((a, b) => a.label.localeCompare(b.label));

// modelKeys: the menus whose requests come to this user.
const getMyPermission = async (user) => ({
  isMaster: await isMasterUser(user),
  modelKeys: [...(await getApprovalModelKeys(user))],
});

const getOptions = async (user) => {
  await ensureMaster(user);
  const [users, rows] = await Promise.all([
    db.user.findAll({
      attributes: ["Id", "FirstName", "LastName", "Email", "role", "status"],
      order: [["FirstName", "ASC"]],
      raw: true,
    }),
    db.approvalPermission.findAll({ attributes: ["userId", "modelKeys"], raw: true }),
  ]);
  const keysByUser = new Map(
    rows.map((row) => [
      Number(row.userId),
      typeof row.modelKeys === "string" ? JSON.parse(row.modelKeys || "[]") : row.modelKeys || [],
    ]),
  );
  const masterSet = await masterEmails();

  return {
    menus: approvalMenus(),
    users: users.map((row) => ({
      Id: row.Id,
      name: [row.FirstName, row.LastName].filter(Boolean).join(" ") || row.Email,
      email: row.Email,
      role: row.role,
      status: row.status,
      isMaster: masterSet.has(String(row.Email || "").trim().toLowerCase()),
      modelKeys: keysByUser.get(Number(row.Id)) || [],
    })),
  };
};

const setUserPermission = async (userId, modelKeys, actor) => {
  await ensureMaster(actor);
  const user = await db.user.findOne({ where: { Id: Number(userId) }, attributes: ["Id"] });
  if (!user) throw new ApiError(404, "User not found");

  const known = new Set(approvalMenus().map((menu) => menu.modelKey));
  const keys = [...new Set((Array.isArray(modelKeys) ? modelKeys : []).map(String))].filter((key) =>
    known.has(key),
  );

  const existing = await db.approvalPermission.findOne({ where: { userId: Number(userId) } });
  if (existing) {
    await existing.update({ modelKeys: keys, updatedByUserId: actor?.Id || null });
  } else {
    await db.approvalPermission.create({
      userId: Number(userId),
      modelKeys: keys,
      updatedByUserId: actor?.Id || null,
    });
  }
  return { userId: Number(userId), modelKeys: keys };
};

module.exports = {
  getMyPermission,
  getOptions,
  setUserPermission,
};
