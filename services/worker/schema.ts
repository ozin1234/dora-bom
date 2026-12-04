import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  passwordSalt: text('password_salt').notNull(),
  passwordHash: text('password_hash').notNull(),
  regionCode: text('region_code').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
});

export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  csrfToken: text('csrf_token').notNull(),
  expiresAt: integer('expires_at').notNull()
}, table => [index('idx_sessions_account').on(table.accountId)]);

export const planRequests = sqliteTable('plan_requests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  idempotencyKey: text('idempotency_key').notNull(),
  requestFingerprint: text('request_fingerprint').notNull(),
  originStopId: integer('origin_stop_id').notNull(),
  targetStopId: integer('target_stop_id').notNull(),
  appointmentAt: text('appointment_at').notNull(),
  visitMinutes: integer('visit_minutes').notNull(),
  walkMinutes: integer('walk_minutes').notNull(),
  resultStatus: text('result_status').notNull(),
  outboundTripId: integer('outbound_trip_id'),
  returnTripId: integer('return_trip_id'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
}, table => [uniqueIndex('idx_plans_account_key').on(table.accountId, table.idempotencyKey), index('idx_plans_account_created').on(table.accountId, table.createdAt)]);

export const journeys = sqliteTable('journeys', {
  id: integer('id').primaryKey({autoIncrement: true}),
  accountId: integer('account_id').notNull().references(() => accounts.id),
  requestKey: text('request_key').notNull(),
  payload: text('payload').notNull()
}, table => [uniqueIndex('idx_journeys_account_key').on(table.accountId, table.requestKey)]);
