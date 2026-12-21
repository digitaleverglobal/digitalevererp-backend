const catchAsync = require("../../../shared/catchAsync");
const sendResponse = require("../../../shared/sendResponse");
const ApprovalService = require("./approval.service");
const ApprovalPermissionService = require("./approvalPermission.service");

const listPending = catchAsync(async (req, res) => {
  const result = await ApprovalService.listPending(req.user, {
    ownOnly: req.query?.scope === "mine",
  });

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Pending approvals fetched successfully",
    meta: { isApprover: result.isApprover, count: result.items.length },
    data: result.items,
  });
});

const approve = catchAsync(async (req, res) => {
  const result = await ApprovalService.approve(req.params.key, req.user, req);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Approved",
    data: result,
  });
});

const reject = catchAsync(async (req, res) => {
  const result = await ApprovalService.reject(req.params.key, req.user, req.body?.note);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Rejected",
    data: result,
  });
});

const getMyPermission = catchAsync(async (req, res) => {
  const result = await ApprovalPermissionService.getMyPermission(req.user);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Request approval permission fetched successfully",
    data: result,
  });
});

const getPermissionOptions = catchAsync(async (req, res) => {
  const result = await ApprovalPermissionService.getOptions(req.user);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Request approval permissions fetched successfully",
    data: result,
  });
});

const setUserPermission = catchAsync(async (req, res) => {
  const result = await ApprovalPermissionService.setUserPermission(
    req.params.userId,
    req.body?.modelKeys,
    req.user,
  );

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Request approval permission saved",
    data: result,
  });
});

module.exports = {
  listPending,
  approve,
  reject,
  getMyPermission,
  getPermissionOptions,
  setUserPermission,
};
