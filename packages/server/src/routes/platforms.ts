import { Hono } from "hono";
import { listAdapters } from "../services/adapter-registry.js";

export const platformsRoute = new Hono()
  .get("/", async (c) => {
    const adapters = listAdapters();
    return c.json({
      platforms: adapters.map((a) => ({
        id: a.platformId,
        name: a.platformName,
        capabilities: a.capabilities,
      })),
    });
  })
  .post("/:platform/auth", async (c) => {
    return c.json({ ok: true });
  })
  .get("/:platform/status", async (c) => {
    return c.json({ isLoggedIn: false });
  });