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
    customer: text("customer"),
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
    index("customer_orders").on(t.customer, t.start),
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
  recoveryHash: text("recovery_hash"),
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

// Server-only Google grants. The transient handshake is bound to the initiating
// merchant session. An account fingerprint prevents reconnecting to a wrong calendar.
export const calendarLinks = sqliteTable("calendar_links", {
  shop: text("shop").primaryKey(),
  calendar: text("calendar").notNull().default("primary"),
  subject: text("subject"),
  token: text("token"),
  status: text("status").notNull().default("disconnected"),
  state: text("state"),
  session: text("session"),
  expires: integer("expires"),
});
export const calendarEvents = sqliteTable(
  "calendar_events",
  {
    booking: text("booking").primaryKey(),
    shop: text("shop").notNull(),
    event: text("event").notNull().unique(),
    syncedStart: integer("synced_start"),
    syncedEnd: integer("synced_end"),
    lease: integer("lease").notNull().default(0),
    retry: integer("retry").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [index("calendar_retry").on(t.shop, t.retry)],
);

export const customers = sqliteTable("customers", {
  verifiedAt: integer("verified_at"),
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  verifier: text("verifier").notNull(),
  created: integer("created").notNull(),
});
export const customerSessions = sqliteTable(
  "customer_sessions",
  {
    hash: text("hash").primaryKey(),
    customer: text("customer").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("customer_expiry").on(t.expires),
    index("customer_sessions_owner").on(t.customer),
  ],
);
export const customerLinks = sqliteTable(
  "customer_links",
  {
    hash: text("hash").primaryKey(),
    email: text("email").notNull(),
    purpose: text("purpose").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("customer_link_email").on(t.email),
    index("customer_link_expiry").on(t.expires),
  ],
);

export const merchantLinks = sqliteTable(
  "merchant_links",
  {
    hash: text("hash").primaryKey(),
    owner: text("owner").notNull(),
    version: integer("version").notNull(),
    expires: integer("expires").notNull(),
  },
  (t) => [
    index("merchant_link_owner").on(t.owner),
    index("merchant_link_expiry").on(t.expires),
  ],
);
