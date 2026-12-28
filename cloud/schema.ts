import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const invoices = sqliteTable("invoices", {
  id: text("id").primaryKey(),
  issued: text("issued").notNull(),
  description: text("description").notNull(),
  favorite: integer("favorite").notNull().default(0),
  deleted: integer("deleted"),
  created: integer("created").notNull(),
  revision: integer("revision").notNull().default(1),
}, table => [index("by_issue").on(table.issued,table.created)]);

export const attachments = sqliteTable("attachments", {
  key: text("object_key").primaryKey(),
  invoice: text("invoice").notNull().references(()=>invoices.id),
  kind: text("kind").notNull(),
  filename: text("filename").notNull(),
  bytes: integer("bytes").notNull(),
  digest: text("digest").notNull().unique(),
}, table => [uniqueIndex("unique_format").on(table.invoice, table.kind)]);

export const accounts=sqliteTable('accounts',{
  id:text('id').primaryKey(), proof:text('proof').notNull(), salt:text('salt').notNull(),
  revision:integer('revision').notNull().default(1)
})
export const tickets=sqliteTable('tickets',{
  token:text('token').primaryKey(), uid:text('uid').notNull(), revision:integer('revision').notNull(),
  active:integer('active').notNull(),expires:integer('expires').notNull()
})
export const limits=sqliteTable('limits',{
  k:text('k').primaryKey(),hits:integer('hits').notNull(),until:integer('until').notNull()
})
export const invites=sqliteTable('invites',{
  uid:text('uid').primaryKey(),hash:text('hash').notNull(),expires:integer('expires').notNull()
})
export const state=sqliteTable('state',{id:text('id').primaryKey(),value:text('value').notNull()})
