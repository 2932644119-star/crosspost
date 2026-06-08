import { Hono } from "hono";
import { v4 as uuid } from "uuid";
import { db } from "../db/index.js";
import { platformSessions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { listAdapters, getAdapter } from "../services/adapter-registry.js";
import { wechatAdapter } from "../../../adapters/wechat/index.js";
import type { PlatformId } from "@crosspost/core";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const QRCODE_DIR = join(process.cwd(), "data", "qrcode");

export const platformsRoute = new Hono()
  .get("/", async (c) => {
    const adapters = listAdapters();
    const sessions = db.select().from(platformSessions).all();
    const sessionMap = new Map(sessions.map((s) => [s.platformId, s]));

    return c.json({
      platforms: adapters.map((a) => ({
        id: a.platformId,
        name: a.platformName,
        capabilities: a.capabilities,
        isLoggedIn: sessionMap.has(a.platformId),
      })),
    });
  })
  // QR code image endpoint
  .get("/:platform/qrcode", async (c) => {
    const files = existsSync(QRCODE_DIR)
      ? (await import("node:fs")).readdirSync(QRCODE_DIR)
      : [];
    const qrFile = files.find((f) => f.startsWith("wechat-") && f.endsWith(".png"));
    if (!qrFile) return c.json({ error: "QR code not found" }, 404);

    const buf = readFileSync(join(QRCODE_DIR, qrFile));
    return new Response(buf, {
      headers: { "Content-Type": "image/png" },
    });
  })
  // Login
  .post("/:platform/auth", async (c) => {
    const platformId = c.req.param("platform") as PlatformId;
    const adapter = getAdapter(platformId);
    if (!adapter) return c.json({ error: "Unknown platform" }, 404);

    try {
      const body = await c.req.json().catch(() => ({}));

      // For WeChat, QR login — call login without credentials
      if (platformId === "wechat") {
        const session = await wechatAdapter.login({ type: "qrcode", data: {} });
        // Save session
        const existing = db.select().from(platformSessions)
          .where(eq(platformSessions.platformId, platformId)).get();

        if (existing) {
          db.update(platformSessions).set({
            cookies: session.cookies || null,
            browserState: session.browserState || null,
            expiresAt: session.expiresAt,
          }).where(eq(platformSessions.id, existing.id)).run();
        } else {
          db.insert(platformSessions).values({
            id: uuid(),
            platformId,
            cookies: session.cookies || null,
            browserState: session.browserState || null,
            expiresAt: session.expiresAt,
            createdAt: new Date().toISOString(),
          }).run();
        }
        return c.json({ ok: true });
      }

      // For other platforms, use credentials
      const session = await adapter.login({
        type: body.type || "cookie",
        data: body.data || {},
      });

      const existing = db.select().from(platformSessions)
        .where(eq(platformSessions.platformId, platformId)).get();

      if (existing) {
        db.update(platformSessions).set({
          cookies: session.cookies || null,
          browserState: session.browserState || null,
          expiresAt: session.expiresAt,
        }).where(eq(platformSessions.id, existing.id)).run();
      } else {
        db.insert(platformSessions).values({
          id: uuid(),
          platformId,
          cookies: session.cookies || null,
          browserState: session.browserState || null,
          expiresAt: session.expiresAt,
          createdAt: new Date().toISOString(),
        }).run();
      }

      return c.json({ ok: true });
    } catch (err: any) {
      return c.json({ error: err.message }, 400);
    }
  })
  // Check status
  .get("/:platform/status", async (c) => {
    const platformId = c.req.param("platform") as PlatformId;
    const session = db.select().from(platformSessions)
      .where(eq(platformSessions.platformId, platformId)).get();

    if (!session) return c.json({ isLoggedIn: false });

    if (new Date(session.expiresAt) < new Date()) {
      return c.json({ isLoggedIn: false, expired: true });
    }

    return c.json({ isLoggedIn: true, expiresAt: session.expiresAt });
  });