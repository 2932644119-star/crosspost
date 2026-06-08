import initSqlJs, { Database as SqlJsDatabase } from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "./schema.js";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

const dbPath = process.env.DATABASE_PATH || "./data/crosspost.db";
mkdirSync(dirname(dbPath), { recursive: true });

const SQL = await initSqlJs();

let sqlJsDb: SqlJsDatabase;
if (existsSync(dbPath)) {
  const buffer = readFileSync(dbPath);
  sqlJsDb = new SQL.Database(buffer);
} else {
  sqlJsDb = new SQL.Database();
}

// Auto-create tables on first run
sqlJsDb.run("PRAGMA journal_mode = WAL");
sqlJsDb.run("PRAGMA foreign_keys = ON");

sqlJsDb.run(`CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`);

sqlJsDb.run(`CREATE TABLE IF NOT EXISTS article_platforms (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id),
  publish_id TEXT NOT NULL,
  platform_id TEXT NOT NULL,
  platform_content TEXT NOT NULL,
  publish_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL
)`);

sqlJsDb.run(`CREATE TABLE IF NOT EXISTS platform_sessions (
  id TEXT PRIMARY KEY,
  platform_id TEXT NOT NULL UNIQUE,
  cookies TEXT,
  browser_state TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
)`);

sqlJsDb.run(`CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  article_id TEXT,
  local_path TEXT NOT NULL,
  uploaded_urls TEXT,
  created_at TEXT NOT NULL
)`);

function saveDb() {
  const data = sqlJsDb.export();
  writeFileSync(dbPath, Buffer.from(data));
}

export const db = drizzle(sqlJsDb, { schema });

process.on("exit", saveDb);
process.on("SIGINT", () => { saveDb(); process.exit(0); });
process.on("SIGTERM", () => { saveDb(); process.exit(0); });

setInterval(saveDb, 30000);

console.log("[db] Database ready at " + dbPath);