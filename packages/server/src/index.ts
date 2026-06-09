import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { join } from "node:path";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { articlesRoute } from "./routes/articles.js";
import { platformsRoute } from "./routes/platforms.js";
import { imagesRoute } from "./routes/images.js";
import { getBrowser, closeBrowser } from "./services/browser.js";
import { startScheduler, stopScheduler } from "./services/publisher.js";

const app = new Hono();

// Serve uploaded images statically
app.use("/uploads/*", serveStatic({
  root: join(process.cwd(), "data"),
}));

app.use("*", cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:5173",
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization"],
}));

app.route("/api/articles", articlesRoute);
app.route("/api/platforms", platformsRoute);
app.route("/api/images", imagesRoute);

app.get("/api/health", (c) => c.json({ ok: true }));

const port = Number(process.env.PORT) || 3000;

getBrowser().catch((err) => console.warn("[browser] warm-up failed:", err.message));

startScheduler();

console.log("[server] Crosspost server starting on http://localhost:" + port);

serve({ fetch: app.fetch, port });

process.on("SIGINT", async () => {
  console.log("\n[server] Shutting down...");
  stopScheduler();
  await closeBrowser();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await closeBrowser();
  process.exit(0);
});