import { Hono } from "hono";
import { v4 as uuid } from "uuid";
import { db } from "../db/index.js";
import { articles } from "../db/schema.js";
import { eq } from "drizzle-orm";

export const articlesRoute = new Hono()
  .get("/", async (c) => {
    const rows = db.select().from(articles).all();
    return c.json({ articles: rows.map((a) => ({ ...a, platformStatuses: {} })) });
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
    return c.json({ ...row, platformStatuses: {} });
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
  });
