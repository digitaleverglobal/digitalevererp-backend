const db = require("../../../models");
const Logo = db.logo;

// Brand asset types stored in the Logo table.
const LOGO_TYPES = ["logo", "favicon"];

const getLatestByType = async (type) =>
  Logo.findOne({
    where: { type },
    paranoid: true, // soft deleted বাদ
    order: [["createdAt", "DESC"]], // latest
  });

// Creating a new asset of a type replaces the active one of that type:
// the previous row is soft-deleted (its file stays on disk as history).
const insertIntoDB = async (data) => {
  const result = await Logo.create(data);
  await Logo.destroy({
    where: { type: result.type, Id: { [db.Sequelize.Op.ne]: result.Id } },
  });
  return result;
};

// Header / PDF logo (type = "logo").
const getAllFromDB = async () => getLatestByType("logo");

const getDataById = async (id) => {
  const result = await Logo.findOne({
    where: {
      Id: id,
    },
  });

  return result;
};

const deleteIdFromDB = async (id) => {
  const result = await Logo.destroy({
    where: {
      Id: id,
    },
  });

  return result;
};

const updateOneFromDB = async (id, payload) => {
  const result = await Logo.update(payload, {
    where: {
      Id: id,
    },
  });

  return result;
};

const getAllFromDBWithoutQuery = async () => {
  const result = await Logo.findAll({
    paranoid: true,
    order: [["createdAt", "DESC"]],
  });

  return result;
};

// Public (no login): the browser tab needs the favicon before sign-in.
const getPublicBrand = async () => {
  const [logo, favicon] = await Promise.all([
    getLatestByType("logo"),
    getLatestByType("favicon"),
  ]);
  return {
    logo: logo?.file || null,
    favicon: favicon?.file || null,
    faviconVersion: favicon ? new Date(favicon.updatedAt).getTime() : null,
  };
};

const LogoService = {
  LOGO_TYPES,
  getAllFromDB,
  insertIntoDB,
  deleteIdFromDB,
  updateOneFromDB,
  getDataById,
  getAllFromDBWithoutQuery,
  getPublicBrand,
};

module.exports = LogoService;
