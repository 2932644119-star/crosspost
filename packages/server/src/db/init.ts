import initSqlJs from "sql.js";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

const dbPath = process.env.DATABASE_PATH || "./data/crosspost.db";
mkdirSync(dirname(dbPath), { recursive: true });

const SQL = await initSqlJs();

let db: any;
if (existsSync(dbPath)) {
  db = new SQL.Database(readFileSync(dbPath));
} else {
  db = new SQL.Database();
}

db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA foreign_keys = ON");

db.run(`CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`);

db.run(`CREATE TABLE IF NOT EXISTS article_platforms (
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

db.run(`CREATE TABLE IF NOT EXISTS platform_sessions (
  id TEXT PRIMARY KEY,
  platform_id TEXT NOT NULL UNIQUE,
  cookies TEXT,
  browser_state TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
)`);

db.run(`CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  article_id TEXT,
  local_path TEXT NOT NULL,
  uploaded_urls TEXT,
  created_at TEXT NOT NULL
)`);

const data = db.export();
writeFileSync(dbPath, Buffer.from(data));
db.close();

console.log("Database initialized at " + dbPath);
