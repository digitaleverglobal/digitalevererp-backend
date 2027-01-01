const validator = require("validator");
const bcrypt = require("bcryptjs");

module.exports = (sequelize, DataTypes) => {
  const SupplierHistory = sequelize.define(
    "SupplierHistory",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      amount: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // Links this ledger row back to the Item Purchase (Manufacture) record
      // it was created from, so editing that purchase's quantity/cost can
      // find and adjust the matching due/paid amount here instead of
      // leaving it stale. Null for rows created any other way (manual
      // supplier payments, etc.) or from before this column existed.
      manufactureId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // Links this row back to the Book Cash Out entry that created it, so
      // editing/deleting that entry can find and sync this history row.
      // Null for rows created from other flows (e.g. Item Purchase above).
      cashInOutId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // Links this due row back to the Item Requisition line that created it,
      // so editing/deleting the requisition keeps the supplier's due in sync.
      itemRequisitionId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // Links this row back to the Purchase Return Product row that created
      // it (status "Return"), so editing/deleting the return keeps it in sync.
      purchaseReturnProductId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // Links this row back to the Damage Return (DamageProducts row) that
      // created it (status "Return"), so deleting the return removes it.
      damageReturnId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      // "Discount" = supplier waived part of the due: reduces due like a
      // payment but no cash moves, so no Book entry is created for it.
      // "Return" = goods sent back to the supplier (Purchase Return
      // or Damage Return): also
      // reduces due without cash; beyond the due it becomes an advance.
      status: {
        type: DataTypes.ENUM("Paid", "Unpaid", "Discount", "Return"),
        allowNull: true,
        defaultValue: "Unpaid",
      },
      file: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      deletedAt: {
        type: DataTypes.DATE,
        allowNull: true, // This will be used for soft delete
      },
    },
    {
      timestamps: true,
      paranoid: true, // Soft delete enabled
    },
  );

  return SupplierHistory;
};
