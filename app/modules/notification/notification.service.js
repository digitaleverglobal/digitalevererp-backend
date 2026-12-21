// notification.service.js
const { Op } = require("sequelize");
const db = require("../../../models");
const paginationHelpers = require("../../../helpers/paginationHelper");
const Notification = db.notification;
const User = db.user;

// 🔹 Get all notifications (userId optional, branch+role match)
const getNotificationByUser = async (payload, options) => {
  const { page, limit, skip } = paginationHelpers.calculatePagination(options);

  // Destructuring is correct, but let's ensure the values are ready for the query
  const { userId } = payload;

  const result = await Notification.findAll({
    where: {
      userId: userId,
    },
    offset: skip,
    limit,
    order: [["createdAt", "DESC"]],
  });

  let count = await Notification.count({
    where: {
      userId: userId,
    },
  });

  return {
    meta: { count, page, limit },
    data: result,
  };
};

const createNotification = async ({ message, url, userId }) => {
  console.log("notificationInfo", message, url, userId);

  const users = await User.findAll({
    where: {
      id: { [Op.ne]: userId }, // 👈 Exclude sender
      role: { [Op.in]: ["superAdmin", "admin", "accountant", "inventor"] },
    },
  });

  console.log("Target users:", users);

  if (!users.length) {
    console.log("No users found for notification.");
    return [];
  }

  const notifications = await Promise.all(
    users.map((user) =>
      Notification.create({
        userId: user.id,
        message,
        url,
      }),
    ),
  );

  console.log("Notifications created:", notifications.length);
  return notifications;
};

// 🔹 Mark notification as read for specific user
const markAsReadNotification = async (id, userId) => {
  const notif = await Notification.findOne({
    where: { id, userId },
  });

  if (!notif) return null;

  notif.isRead = true;
  await notif.save();
  return notif;
};

// 🔹 Unread notifications for the header ticker: each distinct message once
// (latest first), with how many unread copies it has.
const getUnreadSummary = async (userId) => {
  const where = { userId: String(userId), isRead: false };
  const [groups, total] = await Promise.all([
    Notification.findAll({
      attributes: [
        "message",
        [db.sequelize.fn("MAX", db.sequelize.col("id")), "latestId"],
        [db.sequelize.fn("COUNT", db.sequelize.col("id")), "count"],
      ],
      where,
      group: ["message"],
      order: [[db.sequelize.literal("latestId"), "DESC"]],
      limit: 100,
      raw: true,
    }),
    Notification.count({ where }),
  ]);

  const latest = groups.length
    ? await Notification.findAll({
        attributes: ["id", "url"],
        where: { id: { [Op.in]: groups.map((row) => row.latestId) } },
        raw: true,
      })
    : [];
  const urlById = new Map(latest.map((row) => [Number(row.id), row.url]));

  return {
    total,
    items: groups.map((row) => ({
      id: Number(row.latestId),
      message: row.message,
      url: urlById.get(Number(row.latestId)) || null,
      count: Number(row.count),
    })),
  };
};

// 🔹 Mark every unread copy of one message read (ticker item clicked)
const markMessageRead = async (userId, message) => {
  const [updated] = await Notification.update(
    { isRead: true },
    { where: { userId: String(userId), isRead: false, message: String(message || "") } },
  );
  return { updated };
};

const NotificationService = {
  getNotificationByUser,
  createNotification,
  markAsReadNotification,
  getUnreadSummary,
  markMessageRead,
};

module.exports = NotificationService;
