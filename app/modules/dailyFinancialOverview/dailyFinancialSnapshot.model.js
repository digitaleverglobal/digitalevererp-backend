// One row per day: the Daily Financial Overview as it stood when that day
// closed (midnight, Asia/Dhaka). `data` holds the full overview for the page.
module.exports = (sequelize, DataTypes) => {
  const DailyFinancialSnapshot = sequelize.define(
    "DailyFinancialSnapshot",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        unique: true,
      },
      stockTotal: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      balanceTotal: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      payableTotal: {
        type: DataTypes.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
      },
      data: {
        type: DataTypes.JSON,
        allowNull: false,
      },
    },
    { timestamps: true },
  );

  return DailyFinancialSnapshot;
};
