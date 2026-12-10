/**
 * AppSetting — small key/value store for settings that must survive a restart
 * but cannot live in the environment (the host's env vars are set at deploy
 * time; the AI key is entered later, from the app itself).
 */
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const AppSetting = sequelize.define('AppSetting', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  key: {
    type: DataTypes.STRING(64),
    allowNull: false,
    unique: true,
  },
  value: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'app_settings',
  timestamps: true,
  underscored: true,
});

module.exports = AppSetting;
