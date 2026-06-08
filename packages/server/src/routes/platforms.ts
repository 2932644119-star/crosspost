import { Hono } from "hono";

export const platformsRoute = new Hono()
  .get("/", async (c) => {
    return c.json({ platforms: [] });
  })
  .post("/:platform/auth", async (c) => {
    return c.json({ ok: true });
  })
  .get("/:platform/status", async (c) => {
    return c.json({ isLoggedIn: false });
  });
