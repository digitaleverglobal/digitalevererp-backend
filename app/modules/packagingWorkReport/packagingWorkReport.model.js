module.exports = (sequelize, DataTypes) => {
  const PackagingWorkReport = sequelize.define(
    "PackagingWorkReport",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      userId: {
        type: DataTypes.INTEGER(10),
        allowNull: false,
      },
      employeeId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      reportDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING(180),
        allowNull: false,
      },
      // [{ productId, productName, quantity }] — productId → PackagingWorkProducts.
      products: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: [],
        // MariaDB stores JSON as LONGTEXT, so the driver can hand back a string.
        get() {
          const value = this.getDataValue("products");
          if (Array.isArray(value)) return value;
          if (typeof value !== "string") return [];
          try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        },
      },
      // Sum of products[].quantity, stored so list totals can be SUMmed in SQL.
      totalQuantity: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      timestamps: true,
      paranoid: true,
      tableName: "PackagingWorkReports",
      indexes: [
        {
          unique: true,
          fields: ["userId", "reportDate"],
        },
      ],
    },
  );

  return PackagingWorkReport;
};
