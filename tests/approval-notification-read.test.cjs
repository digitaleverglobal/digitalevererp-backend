const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { createRequire } = require("node:module");

// approvalCore with an in-memory Notifications table and InTransitProducts.
function setup({ notifications = [], records = [], permissions = [], masters = [] }) {
  const filename = path.resolve("app/modules/approval/approvalCore.js");
  const realRequire = createRequire(filename);
  const { Op } = realRequire("sequelize");
  const notification = {
    findAll: async ({ where }) => {
      const id = where[Op.and].targetId;
      return notifications.filter(
        (row) => row.modelKey === where.modelKey && !row.isRead &&
          JSON.parse(row.recordIds || "[]").includes(id),
      );
    },
    update: async (patch, { where }) => {
      const ids = where.id[Op.in];
      notifications.filter((row) => ids.includes(row.id)).forEach((row) => Object.assign(row, patch));
    },
  };
  const inTransitProduct = {
    rawAttributes: { status: {} },
    count: async ({ where }) =>
      records.filter((row) => where.Id[Op.in].includes(row.Id) && /^Pending/.test(row.status)).length,
  };
  const approvalPermission = {
    findAll: async () => permissions,
  };
  const sequelize = {
    // JSON_CONTAINS(recordIds, "<id>") = 1 → hand the id to findAll above.
    fn: (_name, _col, value) => ({ value }),
    col: () => null,
    where: (fn) => ({ targetId: Number(fn.value) }),
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    module, exports: module.exports, console, process,
    require(name) {
      if (name === "../../../models") {
        return { notification, inTransitProduct, cashInOut: {}, sequelize, approvalPermission };
      }
      if (name === "../masterPermission/masterPermission.service") return {
        DEFAULT_MASTER_EMAIL: "default@example.com",
        normalizeEmail: (email) => String(email || "").trim().toLowerCase(),
        getAllFromDB: async () => masters.map((email) => ({ email })),
      };
      if (name.startsWith("../") || name.startsWith("./")) return {};
      return realRequire(name);
    },
  }, { filename });
  return module.exports;
}

test("deciding a single entry marks its notices read for every approver", async () => {
  const notifications = [
    { id: 1, userId: "1", modelKey: "inTransitProduct", recordIds: "[3953]", isRead: false },
    { id: 2, userId: "2", modelKey: "inTransitProduct", recordIds: "[3953]", isRead: false },
    { id: 3, userId: "1", modelKey: "inTransitProduct", recordIds: "[3944]", isRead: false },
  ];
  const core = setup({ notifications, records: [{ Id: 3944, status: "Pending" }] });
  await core.markRecordNotificationsRead("inTransitProduct", 3953);
  assert.deepEqual(notifications.map((row) => row.isRead), [true, true, false]);
});

test("a batch notice stays unread until every entry in it is decided", async () => {
  const notifications = [
    { id: 1, userId: "1", modelKey: "inTransitProduct", recordIds: "[10,11]", isRead: false },
  ];
  const records = [
    { Id: 10, status: "Pending" },
    { Id: 11, status: "Pending" },
  ];
  const core = setup({ notifications, records });

  records[0].status = "Active";
  await core.markRecordNotificationsRead("inTransitProduct", 10);
  assert.equal(notifications[0].isRead, false);

  records[1].status = "Active";
  await core.markRecordNotificationsRead("inTransitProduct", 11);
  assert.equal(notifications[0].isRead, true);
});

test("other modules' notices with the same id are left alone", async () => {
  const notifications = [
    { id: 1, userId: "1", modelKey: "returnProduct", recordIds: "[3953]", isRead: false },
  ];
  const core = setup({ notifications, records: [] });
  await core.markRecordNotificationsRead("inTransitProduct", 3953);
  assert.equal(notifications[0].isRead, false);
});

test("requests go to the users granted the menu; menus granted to nobody go to masters", async () => {
  const permissions = [{ userId: 7, modelKeys: '["inTransitProduct"]' }];
  const core = setup({ masters: ["boss@example.com"], permissions });
  core.registerWorkflowModel("inTransitProduct", "Intransit Product");
  core.registerWorkflowModel("cashInOut", "Cash In Out");
  const master = { Id: 1, role: "staff", Email: "Boss@example.com" };
  const granted = { Id: 7, role: "accountant", Email: "a@example.com" };
  const admin = { Id: 9, role: "superAdmin", Email: "admin@example.com" };

  assert.deepEqual([...(await core.getApprovalModelKeys(granted))], ["inTransitProduct"]);
  assert.deepEqual([...(await core.getApprovalModelKeys(master))], ["cashInOut"]);
  assert.deepEqual([...(await core.getApprovalModelKeys(admin))], []);

  // The master can grant a menu to themselves as well.
  permissions.push({ userId: 1, modelKeys: '["inTransitProduct"]' });
  assert.deepEqual([...(await core.getApprovalModelKeys(master))].sort(), ["cashInOut", "inTransitProduct"]);

  assert.equal(await core.isApprover(granted, "inTransitProduct"), true);
  assert.equal(await core.isApprover(granted, "cashInOut"), false);
  assert.equal(await core.isApprover(master, "cashInOut"), true);
  // A role alone (even superAdmin) does not approve.
  assert.equal(await core.isApprover(admin, "inTransitProduct"), false);
});
