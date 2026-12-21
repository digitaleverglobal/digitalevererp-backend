// Combo Split: a Stock Product combo taken apart back into its recipe items.
// The product quantity leaves Stock Product, and the recipe items (scaled to
// the quantity) return to Factory Stock / Item Stock. `components` keeps the
// exact recipe snapshot used, so the record stays readable even if the
// Mixer recipe changes later.
module.exports = (sequelize, DataTypes) => {
  const ComboSplit = sequelize.define(
    "ComboSplit",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      productId: {
        type: DataTypes.INTEGER(10),
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      quantity: {
        type: DataTypes.DECIMAL(12, 4),
        allowNull: false,
        defaultValue: 0,
      },
      manufacturerId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      manufacturerName: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      components: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      note: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      tableName: "ComboSplits",
      freezeTableName: true,
      timestamps: true,
    },
  );

  return ComboSplit;
};
