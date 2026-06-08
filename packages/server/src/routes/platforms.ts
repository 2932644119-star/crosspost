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
  const sessionPath = join(QRCODE_DIR, `${platformId === "wechat" ? "wechat" : "xhs"}-session.json`);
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
    if (!existsSync(QRCODE_DIR)) return c.json({ error: "No QR code" }, 404);
    const prefix = c.req.param("platform") === "wechat" ? "wechat-qr" : "xhs-qr";
    const files = readdirSync(QRCODE_DIR).filter((f) => f === `${prefix}.png`);
    if (files.length === 0) return c.json({ error: "QR code not ready yet" }, 404);
    const buf = readFileSync(join(QRCODE_DIR, files[0]));
    return new Response(buf, { headers: { "Content-Type": "image/png", "Cache-Control": "no-cache" } });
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
        const sessionPath = join(QRCODE_DIR, `${platformId === "wechat" ? "wechat" : "xhs"}-session.json`);
        try { unlinkSync(sessionPath); } catch {}

        return c.json({ isLoggedIn: true });
      }
      return c.json({ isLoggedIn: false, pending: true });
    }

    if (!session) return c.json({ isLoggedIn: false });
    if (new Date(session.expiresAt) < new Date()) return c.json({ isLoggedIn: false, expired: true });
    return c.json({ isLoggedIn: true, expiresAt: session.expiresAt });
  });