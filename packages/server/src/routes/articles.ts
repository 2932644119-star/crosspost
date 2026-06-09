import { Hono } from "hono";
import { stream, streamSSE } from "hono/streaming";
import { v4 as uuid } from "uuid";
import { db } from "../db/index.js";
import { articles, articlePlatforms } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { createPublishJob, subscribeToJob } from "../services/publisher.js";
import type { PlatformId, PublishProgress } from "@crosspost/core";

export const articlesRoute = new Hono()
  .get("/", async (c) => {
    const rows = db.select().from(articles).all();
    // Derive platform statuses
    const result = rows.map((a) => {
      const platforms = db.select().from(articlePlatforms)
        .where(eq(articlePlatforms.articleId, a.id)).all();
      const platformStatuses: Record<string, string | null> = {};
      for (const p of platforms) {
        platformStatuses[p.platformId] = p.status;
      }
      return { ...a, platformStatuses };
    });
    return c.json({ articles: result });
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const id = uuid();
    const now = new Date().toISOString();
    const article = {
      id,
      title: body.title || "",
      content: body.content || "",
      tags: body.tags || [],
      createdAt: now,
      updatedAt: now,
    };
    db.insert(articles).values(article).run();
    return c.json(article, 201);
  })
  .get("/:id", async (c) => {
    const row = db.select().from(articles).where(eq(articles.id, c.req.param("id"))).get();
    if (!row) return c.json({ error: "Not found" }, 404);
    const platforms = db.select().from(articlePlatforms)
      .where(eq(articlePlatforms.articleId, row.id)).all();
    const platformStatuses: Record<string, string | null> = {};
    for (const p of platforms) {
      platformStatuses[p.platformId] = p.status;
    }
    return c.json({ ...row, platformStatuses });
  })
  .put("/:id", async (c) => {
    const body = await c.req.json();
    const id = c.req.param("id");
    const now = new Date().toISOString();
    db.update(articles).set({ ...body, updatedAt: now }).where(eq(articles.id, id)).run();
    const row = db.select().from(articles).where(eq(articles.id, id)).get();
    return c.json(row);
  })
  .delete("/:id", async (c) => {
    db.delete(articles).where(eq(articles.id, c.req.param("id"))).run();
    return c.json({ ok: true });
  })
  // Publish endpoint
  .post("/:id/publish", async (c) => {
    const body = await c.req.json();
    const platforms = body.platforms as PlatformId[];
    const scheduledAt = body.scheduledAt as string | undefined;
    if (!platforms || platforms.length === 0) {
      return c.json({ error: "No platforms specified" }, 400);
    }

    try {
      const publishId = createPublishJob(c.req.param("id"), platforms, scheduledAt);
      return c.json({ ok: true, publishId });
    } catch (err: any) {
      return c.json({ error: err.message }, 500);
    }
  })
  // SSE stream
  .get("/:id/publish/stream", (c) => {
    const publishId = c.req.query("publishId");
    if (!publishId) return c.json({ error: "publishId required" }, 400);

    return streamSSE(c, async (s) => {
      let closed = false;

      const unsubscribe = subscribeToJob(publishId, (event: PublishProgress) => {
        if (closed) return;
        s.writeSSE({
          data: JSON.stringify(event),
        });
        if (event.phase === "done" || event.phase === "error") {
          // Check if all platforms done
          // We send done event per platform; close when final platform reports
        }
      });

      // Heartbeat
      const heartbeat = setInterval(() => {
        if (closed) return;
        s.writeSSE({ data: ":keepalive" });
      }, 15000);

      s.onAbort(() => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      });

      // Wait for stream to close naturally after all platforms done
      await new Promise<void>((resolve) => {
        const check = setInterval(() => {
          if (closed) {
            clearInterval(check);
            resolve();
          }
        }, 2000);
      });
    });
  })
  // Publish history for an article
  .get("/:id/history", async (c) => {
    const rows = db.select().from(articlePlatforms)
      .where(eq(articlePlatforms.articleId, c.req.param("id")))
      .all()
      .sort((a,b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt));
    const article = db.select().from(articles).where(eq(articles.id, c.req.param("id"))).get();
    return c.json({ history: rows, article });
  })
  // Global publish history
  .get("/-/history", async (c) => {
    const all = db.select().from(articlePlatforms).all()
      .sort((a,b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt))
      .slice(0, 50);
    const enriched = all.map(p => {
      const article = db.select().from(articles).where(eq(articles.id, p.articleId)).get();
      return { ...p, articleTitle: article?.title || "(已删除)" };
    });
    return c.json({ history: enriched });
  })
  // Platform status for an article
  .get("/:id/platforms", async (c) => {
    const platforms = db.select().from(articlePlatforms)
      .where(eq(articlePlatforms.articleId, c.req.param("id"))).all();
    return c.json({ platforms });
  });