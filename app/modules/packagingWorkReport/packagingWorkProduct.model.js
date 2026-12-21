// Product list for Packaging Work Reports — managed from the "Products" modal
// on that page and offered as the Product dropdown. Separate from inventory.
module.exports = (sequelize, DataTypes) => {
  const PackagingWorkProduct = sequelize.define(
    "PackagingWorkProduct",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING(180),
        allowNull: false,
      },
      createdByUserId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
    },
    {
      timestamps: true,
      paranoid: true,
      tableName: "PackagingWorkProducts",
    },
  );

  return PackagingWorkProduct;
};
