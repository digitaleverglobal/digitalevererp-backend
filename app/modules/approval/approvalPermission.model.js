// Which menus' approval requests a user approves (Settings → Request
// Approval). Granted by master-permission users; one row per user.
module.exports = (sequelize, DataTypes) => {
  const ApprovalPermission = sequelize.define(
    "ApprovalPermission",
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
        unique: true,
      },
      // Workflow modelKeys (approvalCore WORKFLOW_MODELS), e.g. "inTransitProduct".
      modelKeys: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      updatedByUserId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
    },
    {
      timestamps: true,
    },
  );

  return ApprovalPermission;
};
