/**
 * AiRouteLog — one row per provider attempt made by the AI router.
 * Kept so the routing can be scored from evidence (which provider actually
 * answered this kind of task, how fast) instead of a hard-coded guess.
 */
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const AiRouteLog = sequelize.define('AiRouteLog', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  user_id: { type: DataTypes.UUID, allowNull: true },
  task_kind: { type: DataTypes.STRING(32), allowNull: false },
  provider: { type: DataTypes.STRING(16), allowNull: false },
  model: { type: DataTypes.STRING(64), allowNull: true },
  ok: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  latency_ms: { type: DataTypes.INTEGER, allowNull: true },
  error: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'ai_route_log',
  timestamps: true,
  underscored: true,
  indexes: [{ fields: ['task_kind', 'provider', 'created_at'] }],
});

module.exports = AiRouteLog;
