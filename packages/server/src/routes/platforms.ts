import { Hono } from "hono";
import { v4 as uuid } from "uuid";
import { db } from "../db/index.js";
import { platformSessions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { listAdapters, getAdapter } from "../services/adapter-registry.js";
import type { PlatformId } from "@crosspost/core";
import { readFileSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const QRCODE_DIR = join(process.cwd(), "data", "qrcode");

function checkQrSession(platformId: string): { ready: boolean; cookies?: string } | null {
  const prefix = platformId === "wechat" ? "wechat" : platformId === "zhihu" ? "zhihu" : "xhs";
  const sessionPath = join(QRCODE_DIR, `${prefix}-session.json`);
  if (!existsSync(sessionPath)) return null;
  try {
    const data = JSON.parse(readFileSync(sessionPath, "utf-8"));
    return data;
  } catch { return null; }
}

export const platformsRoute = new Hono()
  .get("/", async (c) => {
    const adapters = listAdapters();
    const sessions = db.select().from(platformSessions).all();
    const sessionMap = new Map(sessions.map((s) => [s.platformId, s]));
    return c.json({ platforms: adapters.map((a) => ({ id: a.platformId, name: a.platformName, capabilities: a.capabilities, isLoggedIn: sessionMap.has(a.platformId) })) });
  })
    // QR image
  .get("/:platform/qrcode", async (c) => {
    const platform = c.req.param("platform");
    const prefix = platform === "wechat" ? "wechat-qr" : platform === "zhihu" ? "zhihu-qr" : "xhs-qr";
    const qrFile = join(QRCODE_DIR, prefix + ".png");

    // If QR image exists, serve it
    if (existsSync(qrFile)) {
      const buf = readFileSync(qrFile);
      return new Response(buf, {
        headers: { "Content-Type": "image/png", "Cache-Control": "no-cache, no-store, must-revalidate" },
      });
    }

    // QR not ready yet — return a placeholder SVG
    const label = (() => { const p = c.req.param("platform"); return p === "wechat" ? "WeChat" : p === "zhihu" ? "知乎" : "小红书"; })();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f3f4f6" rx="8"/><text x="100" y="90" text-anchor="middle" fill="#6b7280" font-size="13" font-family="sans-serif">正在生成</text><text x="100" y="110" text-anchor="middle" fill="#6b7280" font-size="13" font-family="sans-serif">${label} 二维码...</text><text x="100" y="140" text-anchor="middle" fill="#9ca3af" font-size="10" font-family="sans-serif">请稍后刷新</text></svg>`;
    return new Response(svg, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-cache, no-store, must-revalidate" },
    });
  })
// Login
  .post("/:platform/auth", async (c) => {
    const platformId = c.req.param("platform") as PlatformId;
    const adapter = getAdapter(platformId);
    if (!adapter) return c.json({ error: "Unknown platform" }, 404);

    try {
      const body = await c.req.json().catch(() => ({}));
      const session = await adapter.login({ type: body.type || "cookie", data: body.data || {} });

      // Upsert session
      const existing = db.select().from(platformSessions).where(eq(platformSessions.platformId, platformId)).get();

      if (existing) {
        db.update(platformSessions).set({
          cookies: session.cookies || null,
          browserState: session.browserState || null,
          expiresAt: session.expiresAt,
        }).where(eq(platformSessions.id, existing.id)).run();
      } else {
        db.insert(platformSessions).values({
          id: uuid(), platformId,
          cookies: session.cookies || null,
          browserState: session.browserState || null,
          expiresAt: session.expiresAt,
          createdAt: new Date().toISOString(),
        }).run();
      }

      return c.json({ ok: true, pending: session.cookies === "pending" });
    } catch (err: any) {
      return c.json({ error: err.message }, 400);
    }
  })
  // Status — auto-completes QR sessions
  .get("/:platform/status", async (c) => {
    const platformId = c.req.param("platform") as PlatformId;
    const session = db.select().from(platformSessions).where(eq(platformSessions.platformId, platformId)).get();

    // Check if pending QR session completed
    if (session && session.cookies === "pending") {
      const qrResult = checkQrSession(platformId);
      if (qrResult && qrResult.ready && qrResult.cookies) {
        // Auto-update session with real cookies
        db.update(platformSessions).set({
          cookies: qrResult.cookies,
          expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        }).where(eq(platformSessions.id, session.id)).run();

        // Clean up session file
        const sPrefix = platformId === "wechat" ? "wechat" : platformId === "zhihu" ? "zhihu" : "xhs";
        const sessionPath = join(QRCODE_DIR, `${sPrefix}-session.json`);
        try { unlinkSync(sessionPath); } catch {}

        return c.json({ isLoggedIn: true });
      }
      return c.json({ isLoggedIn: false, pending: true });
    }

    if (!session) return c.json({ isLoggedIn: false });
    if (new Date(session.expiresAt) < new Date()) return c.json({ isLoggedIn: false, expired: true });
    return c.json({ isLoggedIn: true, expiresAt: session.expiresAt });
  });