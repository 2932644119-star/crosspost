import initSqlJs, { Database as SqlJsDatabase } from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "./schema.js";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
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

// Auto-save on changes
function saveDb() {
  const data = sqlJsDb.export();
  writeFileSync(dbPath, Buffer.from(data));
}

export const db = drizzle(sqlJsDb, { schema });

// Save on process exit
process.on("exit", saveDb);
process.on("SIGINT", () => { saveDb(); process.exit(0); });
process.on("SIGTERM", () => { saveDb(); process.exit(0); });

// Periodic save every 30 seconds
setInterval(saveDb, 30000);
