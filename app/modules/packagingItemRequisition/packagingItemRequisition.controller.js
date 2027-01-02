const { getUploadedFilePath } = require("../../config/uploads");
const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const pick = require("../../../shared/pick");
const PackagingItemRequisitionService = require("./packagingItemRequisition.service");
const {
  PackagingItemRequisitionFilterAbleFileds,
} = require("./packagingItemRequisition.constants");

const getUserDisplayName = (user = {}) => {
  const fullName = `${user.FirstName || ""} ${user.LastName || ""}`.trim();
  return fullName || user.Name || user.name || user.Email || user.email || null;
};

const insertIntoDB = catchAsync(async (req, res) => {
  const file = req.file ? getUploadedFilePath(req.file) : undefined;
  const result = await PackagingItemRequisitionService.insertIntoDB({
    ...req.body,
    procurement: getUserDisplayName(req.user),
    file,
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition created!!",
    data: result,
  });
});

const getAllFromDB = catchAsync(async (req, res) => {
  const filters = pick(req.query, PackagingItemRequisitionFilterAbleFileds);
  const options = pick(req.query, ["limit", "page", "sortBy", "sortOrder"]);
  const result = await PackagingItemRequisitionService.getAllFromDB(filters, options);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition fetched!!",
    meta: result.meta,
    data: result.data,
  });
});

const getAllFromDBWithoutQuery = catchAsync(async (req, res) => {
  const result = await PackagingItemRequisitionService.getAllFromDBWithoutQuery();

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition fetched!!",
    data: result,
  });
});

const getDataById = catchAsync(async (req, res) => {
  const result = await PackagingItemRequisitionService.getDataById(req.params.id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition fetched!!",
    data: result,
  });
});

const updateOneFromDB = catchAsync(async (req, res) => {
  const file = req.file ? getUploadedFilePath(req.file) : undefined;
  const { procurement: _procurement, ...body } = req.body;
  const result = await PackagingItemRequisitionService.updateOneFromDB(req.params.id, {
    ...body,
    ...(file !== undefined ? { file } : {}),
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition updated!!",
    data: result,
  });
});

const deleteIdFromDB = catchAsync(async (req, res) => {
  const result = await PackagingItemRequisitionService.deleteIdFromDB(req.params.id);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Packaging item requisition deleted!!",
    data: result,
  });
});

module.exports = {
  insertIntoDB,
  getAllFromDB,
  getAllFromDBWithoutQuery,
  getDataById,
  updateOneFromDB,
  deleteIdFromDB,
};
