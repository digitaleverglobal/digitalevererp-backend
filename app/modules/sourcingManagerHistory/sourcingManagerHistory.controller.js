const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const pick = require("../../../shared/pick");
const { getUploadedFilePath } = require("../../config/uploads");
const SourcingManagerHistoryService = require("./sourcingManagerHistory.service");

const uploadedFile = (req) =>
  req.file?.path ? getUploadedFilePath(req.file) : undefined;

const respond = (res, message, result) =>
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message,
    meta: result?.meta,
    data: result?.meta ? result.data : result,
  });

const insertIntoDB = catchAsync(async (req, res) => {
  const result = await SourcingManagerHistoryService.insertIntoDB({
    ...req.body,
    file: uploadedFile(req),
  });
  respond(res, "Entry added!!", result);
});

const getStatement = catchAsync(async (req, res) => {
  const result = await SourcingManagerHistoryService.getStatement(
    pick(req.query, ["sourcingManagerId", "startDate", "endDate"]),
  );
  respond(res, "Sourcing Manager statement fetched!!", result);
});

const updateOneFromDB = catchAsync(async (req, res) => {
  const result = await SourcingManagerHistoryService.updateOneFromDB(req.params.id, {
    ...req.body,
    file: uploadedFile(req),
  });
  respond(res, "Entry updated!!", result);
});

const deleteIdFromDB = catchAsync(async (req, res) => {
  const result = await SourcingManagerHistoryService.deleteIdFromDB(req.params.id);
  respond(res, "Entry deleted!!", result);
});

module.exports = { insertIntoDB, getStatement, updateOneFromDB, deleteIdFromDB };
