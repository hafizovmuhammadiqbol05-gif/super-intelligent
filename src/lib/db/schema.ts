import { boolean, customType, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v),
});

/**
 * Users. In Phase 1 every visitor gets an anonymous user (isAnonymous = true).
 * Phase 2 adds email/Google login and upgrades the anonymous user in place,
 * so no chat history is lost when someone signs up.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique(),
  name: text("name"),
  plan: text("plan").notNull().default("free"), // free | plus | pro
  isAnonymous: boolean("is_anonymous").notNull().default(true),
  passwordHash: text("password_hash"),
  googleId: text("google_id").unique(),
  image: text("image"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /** Personalization: what SI should know about the user, and how they like answers. */
  aboutMe: text("about_me"),
  responseStyle: text("response_style"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Login sessions. The cookie holds a random token; only its SHA-256 hash is stored,
 * so a database leak cannot be used to log in. Sessions can be revoked individually.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(token)
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time tokens for password reset and email verification (hashed, short-lived). */
export const authTokens = pgTable("auth_tokens", {
  id: text("id").primaryKey(), // sha256(token)
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // reset_password | verify_email
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assistant: text("assistant").notNull().default("general"), // specialist assistant id (src/lib/assistants.ts)
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conversations_user_updated_idx").on(t.userId, t.updatedAt)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    reasoning: text("reasoning"),
    model: text("model"),
    sources: text("sources"), // JSON [{title,url}] when the answer used web search
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_conversation_created_idx").on(t.conversationId, t.createdAt)],
);

/**
 * Image bytes: photos users upload and images SI creates.
 * Stored in Postgres to keep things simple; at large scale move these to object storage (S3/R2).
 */
export const images = pgTable(
  "images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }), // set for generated images
    kind: text("kind").notNull(), // upload | generated
    mime: text("mime").notNull(),
    data: bytea("data").notNull(),
    prompt: text("prompt"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("images_user_idx").on(t.userId), index("images_message_idx").on(t.messageId)],
);

/**
 * Uploaded files. We keep only the extracted text (not the original file):
 * cheaper to store, and it is what the AI reads. Attached to a message once sent.
 */
export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    text: text("text").notNull(),
    truncated: boolean("truncated").notNull().default(false),
    imageId: uuid("image_id").references(() => images.id, { onDelete: "set null" }), // photos: the picture itself
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("attachments_message_idx").on(t.messageId), index("attachments_user_idx").on(t.userId)],
);

/** One row per AI call. Powers cost tracking (Phase 3) and plan limits. */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    mode: text("mode").notNull().default("fast"), // fast | think — counted against daily limits
    costMicros: integer("cost_micros").notNull().default(0), // what the call cost us, in millionths of a dollar
    inputTokens: integer("input_tokens").notNull().default(0),
    cachedTokens: integer("cached_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_user_created_idx").on(t.userId, t.createdAt), index("usage_created_idx").on(t.createdAt)],
);

/**
 * Paid subscriptions, mirrored from the payment provider via webhooks.
 * The provider is the source of truth; users.plan is recalculated from this table.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id"), // set for team subscriptions (seats = quantity)
    quantity: integer("quantity").notNull().default(1),
    provider: text("provider").notNull(), // lemonsqueezy
    providerSubscriptionId: text("provider_subscription_id").notNull().unique(),
    providerCustomerId: text("provider_customer_id"),
    plan: text("plan").notNull(), // plus | pro
    interval: text("interval").notNull().default("month"), // month | year
    status: text("status").notNull(), // on_trial | active | past_due | paused | unpaid | cancelled | expired
    renewsAt: timestamp("renews_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    cardBrand: text("card_brand"),
    cardLastFour: text("card_last_four"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("subscriptions_user_idx").on(t.userId)],
);

/** Webhook deliveries already processed — providers retry, so each event must apply only once. */
export const webhookEvents = pgTable("webhook_events", {
  id: text("id").primaryKey(), // sha256 of the raw body
  provider: text("provider").notNull(),
  eventName: text("event_name").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Team workspaces. A workspace pays for N seats; every member gets the Team plan.
 * status mirrors the team subscription: inactive until paid (or activated by an admin).
 */
export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  seats: integer("seats").notNull().default(0),
  status: text("status").notNull().default("inactive"), // inactive | active
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // owner | admin | member
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("workspace_members_user_idx").on(t.userId)],
);

export const workspaceInvites = pgTable(
  "workspace_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("workspace_invites_ws_idx").on(t.workspaceId)],
);

/**
 * Developer API keys. Only a SHA-256 hash is stored; the full key is shown once at creation.
 * API calls count against the owner's plan limits, exactly like using SI in the app.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(), // first characters, shown so people can tell keys apart
    keyHash: text("key_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("api_keys_user_idx").on(t.userId)],
);

export type User = typeof users.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
