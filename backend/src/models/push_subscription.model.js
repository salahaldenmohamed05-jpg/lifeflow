/**
 * PushSubscription — one row per browser/device that agreed to receive
 * phone notifications from LifeFlow.
 *
 * A Web Push subscription is three values the browser gives us:
 *   endpoint  — the push service URL for that device
 *   p256dh    — the device public key
 *   auth      — the auth secret
 * The browser can change the endpoint at any time; when the push service
 * answers 404/410 the row is deleted.
 */
'use strict';

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const PushSubscription = sequelize.define('PushSubscription', {
  id: { type: DataTypes.STRING(36), primaryKey: true },
  user_id: { type: DataTypes.STRING(36), allowNull: false },
  endpoint: { type: DataTypes.TEXT, allowNull: false },
  p256dh: { type: DataTypes.STRING(255), allowNull: false },
  auth: { type: DataTypes.STRING(255), allowNull: false },
  user_agent: { type: DataTypes.TEXT, allowNull: true },
  platform: { type: DataTypes.STRING(24), allowNull: true },
  last_used_at: { type: DataTypes.DATE, allowNull: true },
  failure_count: { type: DataTypes.INTEGER, defaultValue: 0 },
}, {
  tableName: 'push_subscriptions',
  indexes: [{ unique: true, fields: ['endpoint'], name: 'push_subscriptions_endpoint_unique' }],
});

module.exports = PushSubscription;
