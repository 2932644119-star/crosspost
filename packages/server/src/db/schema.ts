import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const articles = sqliteTable("articles", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  tags: text("tags", { mode: "json" }).$type<string[]>(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const articlePlatforms = sqliteTable("article_platforms", {
  id: text("id").primaryKey(),
  articleId: text("article_id").notNull().references(() => articles.id),
  publishId: text("publish_id").notNull(),
  platformId: text("platform_id").notNull(),
  platformContent: text("platform_content").notNull(),
  publishUrl: text("publish_url"),
  status: text("status").notNull().default("pending"),
  errorMessage: text("error_message"),
  publishedAt: text("published_at"),
  scheduledAt: text("scheduled_at"),
  createdAt: text("created_at").notNull(),
});

export const platformSessions = sqliteTable("platform_sessions", {
  id: text("id").primaryKey(),
  platformId: text("platform_id").notNull().unique(),
  cookies: text("cookies", { mode: "json" }),
  browserState: text("browser_state", { mode: "json" }),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const images = sqliteTable("images", {
  id: text("id").primaryKey(),
  articleId: text("article_id"),
  localPath: text("local_path").notNull(),
  uploadedUrls: text("uploaded_urls", { mode: "json" }).$type<Record<string, string>>(),
  createdAt: text("created_at").notNull(),
});
