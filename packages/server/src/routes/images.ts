import { Hono } from "hono";

export const imagesRoute = new Hono()
  .post("/upload", async (c) => {
    return c.json({ id: "placeholder", local_path: "placeholder" });
  });
