const validator = require("validator");
const bcrypt = require("bcryptjs");
const ApiError = require("../../../error/ApiError");

const assertNonNegativeQuantity = (quantity) => {
  if (quantity !== undefined && quantity !== null && Number(quantity) < 0) {
    throw new ApiError(400, "Inventory cannot be negative");
  }
};

const parseVariants = (variants) => {
  if (Array.isArray(variants)) return variants;
  if (typeof variants !== "string") return [];

  try {
    const parsed = JSON.parse(variants);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const assertNonNegativeVariants = (variants) => {
  parseVariants(variants).forEach((variant) => {
    if (Number(variant?.quantity || 0) < 0) {
      throw new ApiError(400, "Inventory variant cannot be negative");
    }
  });
};

module.exports = (sequelize, DataTypes) => {
  const InventoryMaster = sequelize.define(
    "InventoryMaster",
    {
      Id: {
        type: DataTypes.INTEGER(10),
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
          notEmpty: true, // Ensure name is not empty
        },
      },
      sku: {
        type: DataTypes.STRING,
        defaultValue: "",
        allowNull: true,
      },
      weight: {
        type: DataTypes.INTEGER(10),
        defaultValue: 0,
        allowNull: true,
      },
      productId: {
        type: DataTypes.INTEGER(10),
        allowNull: true,
      },
      quantity: {
        type: DataTypes.INTEGER(10),
        defaultValue: 0,
        allowNull: true,
      },
      minimumStock: {
        type: DataTypes.INTEGER(10),
        defaultValue: 0,
        allowNull: true,
      },
      variants: {
        type: DataTypes.JSON,
        defaultValue: [],
        allowNull: true,
      },
      purchase_price: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        // MySQL DECIMAL comes back as a string; keep callers on numbers.
        get() {
          const value = this.getDataValue("purchase_price");
          return value === null || value === undefined ? value : Number(value);
        },
        validate: {
          notEmpty: true, // Ensure name is not empty
        },
      },
      // Exact weighted-average unit cost (purchase_price only keeps 2
      // decimals). See shared/averageCost.js.
      averageCost: {
        type: DataTypes.DECIMAL(14, 4),
        allowNull: true,
      },
      sale_price: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        // MySQL DECIMAL comes back as a string; keep callers on numbers.
        get() {
          const value = this.getDataValue("sale_price");
          return value === null || value === undefined ? value : Number(value);
        },
        validate: {
          notEmpty: true, // Ensure name is not empty
        },
      },
      deletedAt: {
        type: DataTypes.DATE,
        allowNull: true, // This will be used for soft delete
      },
    },
    {
      timestamps: true,
      paranoid: true, // Soft delete enabled
      hooks: {
        beforeValidate: (inventory) => {
          assertNonNegativeQuantity(inventory.quantity);
          assertNonNegativeVariants(inventory.variants);
        },
        beforeBulkUpdate: (options) => {
          if (
            options?.attributes &&
            Object.prototype.hasOwnProperty.call(options.attributes, "quantity")
          ) {
            assertNonNegativeQuantity(options.attributes.quantity);
          }
          if (
            options?.attributes &&
            Object.prototype.hasOwnProperty.call(options.attributes, "variants")
          ) {
            assertNonNegativeVariants(options.attributes.variants);
          }
        },
      },
    },
  );

  return InventoryMaster;
};
