module.exports = (sequelize, DataTypes) => {
  const PackagingItemRequisition = sequelize.define(
    "PackagingItemRequisition",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      // Packaging Item (db.packagingItem) this requisition is for.
      packagingItemId: {
        type: DataTypes.INTEGER(10),
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true,
        },
      },
      supplierId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      quantity: {
        type: DataTypes.DECIMAL(15, 2),
        defaultValue: 0,
        allowNull: false,
      },
      unit: {
        type: DataTypes.STRING,
        defaultValue: "Pcs",
        allowNull: true,
      },
      // Product cost of the whole line (Packaging stock unit cost = amount ÷ qty).
      amount: {
        type: DataTypes.DECIMAL(15, 2),
        defaultValue: 0,
        allowNull: false,
      },
      // Added only to the supplier due, never to the stock unit cost.
      othersCost: {
        type: DataTypes.DECIMAL(15, 2),
        defaultValue: 0,
        allowNull: false,
      },
      procurement: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      remarks: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      note: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      // Pending → Approved → Item Received (posts stock + supplier due).
      status: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      // Batch id of the Packaging Item Purchase created when received.
      purchaseBatchId: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      deletedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      timestamps: true,
      paranoid: true,
      tableName: "PackagingItemRequisitions",
    },
  );

  return PackagingItemRequisition;
};
