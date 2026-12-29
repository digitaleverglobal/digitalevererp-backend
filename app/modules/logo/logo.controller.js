const { getUploadedFilePath } = require("../../config/uploads");
const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const ApiError = require("../../../error/ApiError");
const LogoService = require("./logo.service");

const insertIntoDB = catchAsync(async (req, res) => {
  const type = req.body?.type || "logo";
  if (!LogoService.LOGO_TYPES.includes(type)) {
    throw new ApiError(400, "Type must be 'logo' or 'favicon'");
  }
  if (req.file === undefined) {
    throw new ApiError(400, "Please select a file!");
  }
  const data = {
    type,
    file: getUploadedFilePath(req.file),
  };

  const result = await LogoService.insertIntoDB(data);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo data created!!",
    data: result,
  });
});

const getAllFromDB = catchAsync(async (req, res) => {
  const result = await LogoService.getAllFromDB();
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo data fetched!!",
    data: result,
  });
});

// Public: logo + favicon paths for the app shell (no login, no menu check).
const getPublicBrand = catchAsync(async (req, res) => {
  const result = await LogoService.getPublicBrand();
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Brand assets fetched!!",
    data: result,
  });
});

const getDataById = catchAsync(async (req, res) => {
  const result = await LogoService.getDataById(req.params.id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo data fetched!!",
    data: result,
  });
});

const updateOneFromDB = catchAsync(async (req, res) => {
  const { id } = req.params;
  const data = {
    file: req.file === undefined ? undefined : getUploadedFilePath(req.file),
  };
  const result = await LogoService.updateOneFromDB(id, data);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo update successfully!!",
    data: result,
  });
});

const deleteIdFromDB = catchAsync(async (req, res) => {
  const result = await LogoService.deleteIdFromDB(req.params.id);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo delete successfully!!",
    data: result,
  });
});

const getAllFromDBWithoutQuery = catchAsync(async (req, res) => {
  const result = await LogoService.getAllFromDBWithoutQuery();
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Logo data fetch!!",
    data: result,
  });
});

const LogoController = {
  getAllFromDB,
  insertIntoDB,
  getDataById,
  updateOneFromDB,
  deleteIdFromDB,
  getAllFromDBWithoutQuery,
  getPublicBrand,
};

module.exports = LogoController;
