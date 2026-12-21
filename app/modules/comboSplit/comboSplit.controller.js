const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const ComboSplitService = require("./comboSplit.service");

const getSplittableCombos = catchAsync(async (req, res) => {
  const result = await ComboSplitService.getSplittableCombos();
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Combos fetched!!",
    data: result,
  });
});

const insertIntoDB = catchAsync(async (req, res) => {
  const result = await ComboSplitService.insertIntoDB(req.body);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Combo split into stock!!",
    data: result,
  });
});

const getAllFromDB = catchAsync(async (req, res) => {
  const options = {
    page: req.query.page,
    limit: req.query.limit,
    sortBy: req.query.sortBy,
    sortOrder: req.query.sortOrder,
  };
  const result = await ComboSplitService.getAllFromDB({}, options);
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Combo splits fetched!!",
    meta: result.meta,
    data: result.data,
  });
});

module.exports = {
  getSplittableCombos,
  insertIntoDB,
  getAllFromDB,
};
