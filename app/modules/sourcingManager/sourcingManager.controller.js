const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const SourcingManagerService = require("./sourcingManager.service");

const respond = (res, message, data) =>
  sendResponse(res, { statusCode: 200, success: true, message, data });

const insertIntoDB = catchAsync(async (req, res) => {
  respond(res, "Sourcing Manager created!!", await SourcingManagerService.insertIntoDB(req.body));
});
const getAllFromDB = catchAsync(async (req, res) => {
  respond(res, "Sourcing Managers fetched!!", await SourcingManagerService.getAllFromDB());
});
const updateOneFromDB = catchAsync(async (req, res) => {
  respond(res, "Sourcing Manager updated!!", await SourcingManagerService.updateOneFromDB(req.params.id, req.body));
});
const deleteIdFromDB = catchAsync(async (req, res) => {
  respond(res, "Sourcing Manager deleted!!", await SourcingManagerService.deleteIdFromDB(req.params.id));
});

module.exports = { insertIntoDB, getAllFromDB, updateOneFromDB, deleteIdFromDB };
