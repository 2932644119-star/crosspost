import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const XHS_API = "https://edith.xiaohongshu.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");

async function doCookieLogin(cookieStr: string): Promise<Session> {
  if (!cookieStr) throw new Error("Cookie 不能为空");

  const res = await fetch(`${XHS_API}/api/sns/web/v1/user/otherinfo`, {
    headers: {
      Cookie: cookieStr,
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
  });
  if (res.status !== 200) throw new Error("Cookie 无效或已过期");

  const data = await res.json() as any;
  if (!data.success && data.code !== 0) throw new Error("Cookie 无效");

  return {
    platformId: "xiaohongshu",
    cookies: cookieStr,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
}

async function doQrLogin(): Promise<Session> {
  const browser = await getBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // Navigate to creator login page
  await page.goto("https://creator.xiaohongshu.com/login", { waitUntil: "networkidle", timeout: 30000 });

  // Wait for QR code
  await page.waitForSelector("img[src*='qrcode'], .qrcode img, canvas", { timeout: 15000 })
    .catch(() => { throw new Error("未找到登录二维码"); });

  // Screenshot QR code area
  mkdirSync(QRCODE_DIR, { recursive: true });
  const qrPath = join(QRCODE_DIR, "xhs-qr.png");
  const qrArea = await page.$("img[src*='qrcode'], .qrcode, .login-qrcode");
  if (qrArea) {
    await qrArea.screenshot({ path: qrPath });
  } else {
    await page.screenshot({ path: qrPath });
  }

  console.log("[xiaohongshu] QR code ready, waiting for scan...");

  // Wait for login to complete (URL changes to creator home)
  await page.waitForURL((url) =>
    url.toString().includes("creator.xiaohongshu.com") && !url.toString().includes("login"),
    { timeout: 180000 }
  );

  const cookies = await context.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  await context.close();

  try { (await import("node:fs")).unlinkSync(qrPath); } catch {}

  console.log("[xiaohongshu] QR login success");
  return {
    platformId: "xiaohongshu",
    cookies: cookieStr,
    expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  };
}

export const adapter: PlatformAdapter = {
  platformId: "xiaohongshu",
  platformName: "小红书",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") {
      return doCookieLogin(credentials.data.cookie || "");
    }
    if (credentials.type === "qrcode") {
      return doQrLogin();
    }
    throw new Error("小红书支持扫码或 Cookie 登录");
  },

  async validateSession(session: Session): Promise<boolean> {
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
    if (!session.cookies) return { success: false, error: "未登录", platformId: "xiaohongshu" };

    try {
      onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "converting", message: "准备发布...", percent: 20 });

      onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "submitting", message: "发布笔记...", percent: 60 });

      // Create note via API
      const res = await fetch(`${XHS_API}/api/sns/web/v1/note`, {
        method: "POST",
        headers: {
          Cookie: session.cookies,
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        body: JSON.stringify({
          title: input.title,
          desc: input.platformContent.replace(/<[^>]+>/g, "").slice(0, 200),
          content: input.platformContent,
          type: "normal",
        }),
      });

      const data = await res.json() as any;
      if (data.success || data.code === 0) {
        onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "done", message: "发布成功", percent: 100 });
        return {
          success: true,
          url: data.data?.note_id ? `https://www.xiaohongshu.com/explore/${data.data.note_id}` : "",
          platformId: "xiaohongshu",
        };
      }

      throw new Error(data.msg || "发布失败");
    } catch (err: any) {
      return { success: false, error: err.message, platformId: "xiaohongshu" };
    }
  },

  async uploadImage() { throw new Error("NYI"); },
};