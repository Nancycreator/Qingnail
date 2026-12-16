import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

export const shops = sqliteTable("shops", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull().unique(),
  profile: text("profile").notNull(),
  revision: integer("revision").notNull(),
});
// Each booking uses a random capability. Only its SHA-256 digest is stored.
export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    digest: text("digest").notNull().unique(),
    shop: text("shop").notNull(),
    staff: text("staff").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    created: integer("created").notNull(),
    expires: integer("expires").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull(),
    receipt: text("receipt").notNull(),
    payment: text("payment"),
    checkout: text("checkout"),
    mail: text("mail"),
    changed: integer("changed").notNull(),
    reason: text("reason"),
  },
  (t) => [
    index("agenda").on(t.shop, t.start),
    index("conflicts").on(t.shop, t.staff, t.end),
  ],
);
export const limits = sqliteTable("limits", {
  id: text("id").primaryKey(),
  n: integer("n").notNull(),
  expiry: integer("expiry").notNull(),
});

export const merchants = sqliteTable("merchants", {
  owner: text("owner").primaryKey(),
  email: text("email").notNull().unique(),
  verifier: text("verifier").notNull(),
  initial: integer("initial").notNull(),
  version: integer("version").notNull(),
});
export const sessions = sqliteTable(
  "merchant_sessions",
  {
    hash: text("hash").primaryKey(),
    owner: text("owner").notNull(),
    version: integer("version").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("session_expiry").on(t.expires),
    index("merchant_owner").on(t.owner),
  ],
);
