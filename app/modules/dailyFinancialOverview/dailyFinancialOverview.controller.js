const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const DailyFinancialOverviewService = require("./dailyFinancialOverview.service");

const getOverview = catchAsync(async (req, res) => {
  const result = await DailyFinancialOverviewService.getOverview({
    date: req.query.date,
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Daily financial overview fetched successfully",
    data: result,
  });
});

const getRecentEntries = catchAsync(async (req, res) => {
  const { startDate, endDate, page, limit } = req.query;
  const result = await DailyFinancialOverviewService.getRecentEntries({
    startDate,
    endDate,
    page,
    limit,
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Daily financial entries fetched successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getPartyHistory = catchAsync(async (req, res) => {
  const result = await DailyFinancialOverviewService.getPartyHistory({
    key: req.query.key,
    id: req.query.id,
    date: req.query.date,
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Party history fetched successfully",
    data: result,
  });
});

module.exports = { getOverview, getRecentEntries, getPartyHistory };
