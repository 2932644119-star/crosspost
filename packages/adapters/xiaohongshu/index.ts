import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const XHS_API = "https://edith.xiaohongshu.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");

async function doQrLoginBackground(): Promise<void> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  await page.goto("https://creator.xiaohongshu.com/login", { waitUntil: "networkidle", timeout: 30000 });

  const qrEl = await page.waitForSelector("img[src*='qrcode'], .qrcode img, canvas", { timeout: 15000 })
    .catch(() => { throw new Error("未找到登录二维码"); });

  mkdirSync(QRCODE_DIR, { recursive: true });
  const qrPath = join(QRCODE_DIR, "xhs-qr.png");
  if (qrEl) { await qrEl.screenshot({ path: qrPath }); }
  else { await page.screenshot({ path: qrPath }); }

  console.log("[xiaohongshu] QR code ready, waiting for scan...");

  await page.waitForURL((url) =>
    url.toString().includes("creator.xiaohongshu.com") && !url.toString().includes("login"),
    { timeout: 180000 }
  );

  const cookies = await ctx.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  await ctx.close();
  try { (await import("node:fs")).unlinkSync(qrPath); } catch {}

  const sessionPath = join(QRCODE_DIR, "xhs-session.json");
  writeFileSync(sessionPath, JSON.stringify({ cookies: cookieStr, ready: true }));
  console.log("[xiaohongshu] QR login complete");
}

export const adapter: PlatformAdapter = {
  platformId: "xiaohongshu",
  platformName: "小红书",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") {
      const cookieStr = credentials.data.cookie || "";
      if (!cookieStr) throw new Error("Cookie 不能为空");
      const res = await fetch(`${XHS_API}/api/sns/web/v1/user/otherinfo`, {
        headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      });
      if (res.status !== 200) throw new Error("Cookie 无效");
      const data = await res.json() as any;
      if (!data.success && data.code !== 0) throw new Error("Cookie 无效");
      return { platformId: "xiaohongshu", cookies: cookieStr, expiresAt: new Date(Date.now() + 86400000).toISOString() };
    }

    if (credentials.type === "qrcode") {
      doQrLoginBackground().catch((err) => {
        console.error("[xiaohongshu] QR login failed:", err.message);
        const sessionPath = join(QRCODE_DIR, "xhs-session.json");
        writeFileSync(sessionPath, JSON.stringify({ ready: false, error: err.message }));
      });
      return {
        platformId: "xiaohongshu",
        cookies: "pending",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      };
    }

    throw new Error("不支持的登录方式");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (session.cookies === "pending") {
      try {
        const { existsSync, readFileSync } = await import("node:fs");
        const sessionPath = join(QRCODE_DIR, "xhs-session.json");
        if (existsSync(sessionPath)) {
          const data = JSON.parse(readFileSync(sessionPath, "utf-8"));
          return data.ready === true;
        }
      } catch {}
      return false;
    }
    if (!session.cookies) return false;
    try {
      const res = await fetch(`${XHS_API}/api/sns/web/v1/user/otherinfo`, {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
      });
      const data = await res.json() as any;
      return data.success || data.code === 0;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies || session.cookies === "pending") return { success: false, error: "未登录", platformId: "xiaohongshu" };
    try {
      onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "submitting", message: "发布笔记...", percent: 50 });
      const res = await fetch(`${XHS_API}/api/sns/web/v1/note`, {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        body: JSON.stringify({ title: input.title, desc: input.platformContent.replace(/<[^>]+>/g, "").slice(0, 200), content: input.platformContent, type: "normal" }),
      });
      const data = await res.json() as any;
      if (data.success || data.code === 0) {
        onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "done", message: "发布成功", percent: 100 });
        return { success: true, url: data.data?.note_id ? `https://www.xiaohongshu.com/explore/${data.data.note_id}` : "", platformId: "xiaohongshu" };
      }
      throw new Error(data.msg || "发布失败");
    } catch (err: any) { return { success: false, error: err.message, platformId: "xiaohongshu" }; }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.cookies || session.cookies === "pending") throw new Error("未登录");
    const browser = await getBrowser();
    const ctx = await browser.newContext();
    await ctx.addCookies(session.cookies.split(";").map((c) => {
      const parts = c.trim().split("=");
      return { name: parts[0].trim(), value: parts.slice(1).join("="), domain: ".xiaohongshu.com", path: "/" };
    }));
    const pg = await ctx.newPage();
    try {
      await pg.goto("https://creator.xiaohongshu.com/publish/publish", { waitUntil: "networkidle", timeout: 25000 });
      const tmp = require("path").join(require("os").tmpdir(), "xhs-" + Date.now() + ".png");
      require("fs").writeFileSync(tmp, file);
      const input = await pg.$("input[type='file']");
      if (input) { await input.setInputFiles(tmp); await pg.waitForTimeout(4000); }
      const imgUrl = await pg.$eval("img[src*='xhscdn'], img[src*='xiaohongshu.com']", (el) => el.src).catch(() => "");
      await ctx.close();
      try { require("fs").unlinkSync(tmp); } catch {}
      return imgUrl || "uploaded";
    } catch { await ctx.close().catch(() => {}); return "uploaded"; }
  },
};