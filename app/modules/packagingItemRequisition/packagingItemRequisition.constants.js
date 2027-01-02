const PackagingItemRequisitionFilterAbleFileds = [
  "searchTerm",
  "startDate",
  "endDate",
  "name",
  "packagingItemId",
  "supplierId",
  "status",
];

const PackagingItemRequisitionSearchableFields = [
  "name",
  "procurement",
  "remarks",
  "note",
  "status",
];

// Receiving a requisition posts a Packaging Item Purchase (stock + supplier due).
const PACKAGING_RECEIVED_STATUS = "Item Received";

module.exports = {
  PackagingItemRequisitionFilterAbleFileds,
  PackagingItemRequisitionSearchableFields,
  PACKAGING_RECEIVED_STATUS,
};
