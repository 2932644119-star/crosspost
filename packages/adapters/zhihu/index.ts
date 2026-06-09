import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { ZHIHU_CAPABILITIES } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const ZHIHU = "https://www.zhihu.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");

async function doQrLoginBackground(): Promise<void> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });
  const page = await ctx.newPage();

  try {
    await page.goto(ZHIHU + "/signin", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(4000);

    // Wait for QR canvas to appear
    const qrCanvas = await page.waitForSelector(".Qrcode-qrcode, canvas.Qrcode-qrcode", { timeout: 15000 })
      .catch(() => null);
    
    if (!qrCanvas) {
      // Fallback: screenshot the QR container
      const qrContainer = await page.$(".Qrcode-content");
      if (!qrContainer) throw new Error("未找到知乎登录二维码");
      mkdirSync(QRCODE_DIR, { recursive: true });
      const qrPath = join(QRCODE_DIR, "zhihu-qr.png");
      await qrContainer.screenshot({ path: qrPath });
    } else {
      mkdirSync(QRCODE_DIR, { recursive: true });
      const qrPath = join(QRCODE_DIR, "zhihu-qr.png");
      await qrCanvas.screenshot({ path: qrPath });
    }

    console.log("[zhihu] QR code ready, waiting for scan...");

    // Wait for redirect away from signin (login success)
    await page.waitForURL(
      (url) => !url.toString().includes("/signin"),
      { timeout: 180000 }
    );
    await page.waitForTimeout(2000);

    const cookies = await ctx.cookies();
    const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
    await ctx.close();

    // Clean up QR image
    try { const { unlinkSync } = await import("node:fs"); unlinkSync(join(QRCODE_DIR, "zhihu-qr.png")); } catch {}

    // Save session
    const sessionPath = join(QRCODE_DIR, "zhihu-session.json");
    writeFileSync(sessionPath, JSON.stringify({
      cookies: cookieStr,
      ready: true,
    }));
    console.log("[zhihu] QR login complete, session saved");
  } catch (err: any) {
    await ctx.close().catch(() => {});
    const sessionPath = join(QRCODE_DIR, "zhihu-session.json");
    writeFileSync(sessionPath, JSON.stringify({ ready: false, error: err.message }));
    throw err;
  }
}

export const zhihuAdapter: PlatformAdapter = {
  platformId: "zhihu",
  platformName: "知乎",
  capabilities: ZHIHU_CAPABILITIES,

  async renderFallbackImage(htmlFragment: string, _type: FallbackType): Promise<Buffer> {
    const browser = await getBrowser();
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.setContent(`<div style="padding:16px;font-size:14px">${htmlFragment}</div>`);
    const buf = await page.screenshot({ type: "png", fullPage: true });
    await ctx.close();
    return buf;
  },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") {
      const cookieStr = credentials.data.cookie || "";
      if (!cookieStr) throw new Error("Cookie 不能为空");
      const res = await fetch(ZHIHU + "/api/v4/me", {
        headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      });
      if (res.status !== 200) throw new Error("Cookie 无效");
      return {
        platformId: "zhihu",
        cookies: cookieStr,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      };
    }

    if (credentials.type === "qrcode") {
      doQrLoginBackground().catch((err) => {
        console.error("[zhihu] QR login failed:", err.message);
        const sessionPath = join(QRCODE_DIR, "zhihu-session.json");
        writeFileSync(sessionPath, JSON.stringify({ ready: false, error: err.message }));
      });
      return {
        platformId: "zhihu",
        cookies: "pending",
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      };
    }

    throw new Error("不支持的登录方式");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.cookies || session.cookies === "pending") return false;
    try {
      const res = await fetch(ZHIHU + "/api/v4/me", {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
      });
      return res.status === 200;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies || session.cookies === "pending") return { success: false, error: "未登录", platformId: "zhihu" };
    try {
      onProgress?.({ publishId: "", platformId: "zhihu", phase: "submitting", message: "发布文章...", percent: 50 });
      const res = await fetch(ZHIHU + "/api/v4/articles", {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        body: JSON.stringify({ title: input.title, content: input.platformContent }),
      });
      const data = await res.json() as any;
      if (data.id || data.url) {
        onProgress?.({ publishId: "", platformId: "zhihu", phase: "done", message: "发布成功", percent: 100 });
        return { success: true, url: data.url || (ZHIHU + "/p/" + data.id), platformId: "zhihu" };
      }
      throw new Error(data.error?.message || "发布失败");
    } catch (err: any) { return { success: false, error: err.message, platformId: "zhihu" }; }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.cookies || session.cookies === "pending") throw new Error("未登录");
    const res = await fetch(ZHIHU + "/api/v4/images", {
      method: "POST",
      headers: { Cookie: session.cookies },
      body: file,
    });
    const data = await res.json() as any;
    return data.url || "";
  },
};
