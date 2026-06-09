import { Hono } from "hono";
import { writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { v4 as uuid } from "uuid";

const UPLOAD_DIR = join(process.cwd(), "data", "uploads");

if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });

export const imagesRoute = new Hono()
  .post("/upload", async (c) => {
    try {
      const body = await c.req.parseBody();
      const file = body["file"];
      if (!file || !(file instanceof File)) {
        return c.json({ error: "No file provided" }, 400);
      }

      const ext = file.name.split(".").pop() || "png";
      const filename = uuid() + "." + ext;
      const filepath = join(UPLOAD_DIR, filename);

      const buffer = Buffer.from(await file.arrayBuffer());
      writeFileSync(filepath, buffer);

      const url = "/uploads/" + filename;
      return c.json({ url, filename, local_path: filepath });
    } catch (err) {
      return c.json({ error: String(err) }, 500);
    }
  })
  .get("/list", async (c) => {
    try {
      const files = readdirSync(UPLOAD_DIR)
        .filter(f => f.endsWith(".png") || f.endsWith(".jpg") || f.endsWith(".jpeg") || f.endsWith(".gif") || f.endsWith(".webp"))
        .map(f => ({ filename: f, url: "/uploads/" + f, size: statSync(join(UPLOAD_DIR, f)).size }));
      return c.json({ files });
    } catch { return c.json({ files: [] }); }
  });