// One row per movement on a sourcing manager's balance. This ledger stands
// alone: nothing here posts to the Book.
//   CashOut — company gave money            → balance goes up
//   Voucher — manager submitted a voucher   → balance goes down
//   CashIn  — manager returned unused money → balance goes down
module.exports = (sequelize, DataTypes) => {
  const SourcingManagerHistory = sequelize.define(
    "SourcingManagerHistory",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      sourcingManagerId: { type: DataTypes.INTEGER(10), allowNull: false },
      entryType: {
        type: DataTypes.ENUM("CashOut", "Voucher", "CashIn"),
        allowNull: false,
      },
      amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
      date: { type: DataTypes.DATEONLY, allowNull: false },
      voucherNo: { type: DataTypes.STRING, allowNull: true },
      note: { type: DataTypes.STRING, allowNull: true },
      // How the money moved, on Give Money and Return Money. For the record only:
      // nothing here touches the Book or any bank or cash balance.
      paymentMode: { type: DataTypes.STRING, allowNull: true },
      bankName: { type: DataTypes.STRING, allowNull: true },
      bankAccount: { type: DataTypes.STRING, allowNull: true },
      file: { type: DataTypes.STRING, allowNull: true },
      deletedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { timestamps: true, paranoid: true, tableName: "SourcingManagerHistories" },
  );

  return SourcingManagerHistory;
};
