const catchAsync = require("../../../shared/catchAsync");
const pick = require("../../../shared/pick");
const sendResponse = require("../../../shared/sendResponse");
const {
  PackagingWorkReportFilterableFields,
} = require("./packagingWorkReport.constants");
const PackagingWorkReportService = require("./packagingWorkReport.service");

const send = (res, statusCode, message, result) =>
  sendResponse(res, { statusCode, success: true, message, data: result });

const sendList = (res, message, result) =>
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message,
    meta: result.meta,
    data: result.data,
  });

const getProducts = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.getProducts();
  send(res, 200, "Packaging products fetched successfully", result);
});

const createProduct = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.createProduct(req.body, req.user);
  send(res, 201, "Product added successfully", result);
});

const updateProduct = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.updateProduct(
    req.params.id,
    req.body,
    req.user,
  );
  send(res, 200, "Product updated successfully", result);
});

const deleteProduct = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.deleteProduct(
    req.params.id,
    req.user,
  );
  send(res, 200, "Product deleted successfully", result);
});

const createReport = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.createReport(req.body, req.user);
  send(res, 201, "Packaging work report submitted successfully", result);
});

const updateReport = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.updateReport(
    req.params.id,
    req.body,
    req.user,
  );
  send(res, 200, "Packaging work report updated successfully", result);
});

const deleteReport = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.deleteReport(
    req.params.id,
    req.user,
  );
  send(res, 200, "Packaging work report deleted successfully", result);
});

const getMyReports = catchAsync(async (req, res) => {
  const filters = pick(req.query, PackagingWorkReportFilterableFields);
  const options = pick(req.query, ["limit", "page", "sortBy", "sortOrder"]);
  const result = await PackagingWorkReportService.getMyReports(
    req.user,
    filters,
    options,
  );
  sendList(res, "My packaging work reports fetched successfully", result);
});

const getAllReports = catchAsync(async (req, res) => {
  const filters = pick(req.query, PackagingWorkReportFilterableFields);
  const options = pick(req.query, ["limit", "page", "sortBy", "sortOrder"]);
  const result = await PackagingWorkReportService.getAllReports(
    filters,
    options,
    req.user,
  );
  sendList(res, "Packaging work reports fetched successfully", result);
});

const getDataById = catchAsync(async (req, res) => {
  const result = await PackagingWorkReportService.getDataById(
    req.params.id,
    req.user,
  );
  send(res, 200, "Packaging work report fetched successfully", result);
});

module.exports = {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createReport,
  updateReport,
  deleteReport,
  getMyReports,
  getAllReports,
  getDataById,
};
