import type {
  PlatformAdapter, Credentials, Session,
  PublishInput, PublishResult, PublishProgress, FallbackType
} from "@crosspost/core";
import { WECHAT_CAPABILITIES } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const WECHAT_MP = "https://mp.weixin.qq.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");
const UPLOAD_DIR = join(process.cwd(), "data", "uploads");

// Pending QR login sessions (async, non-blocking)
const pendingLogins = new Map<string, {
  promise: Promise<Session>;
  status: "scanning" | "done" | "error";
  error?: string;
}>();

export function getPendingLogin(sessionId: string) {
  return pendingLogins.get(sessionId);
}

async function doQrLogin(): Promise<Session> {
  const browser = await getBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  await page.goto(`${WECHAT_MP}/`, { waitUntil: "networkidle", timeout: 30000 });

  const qrEl = await page.waitForSelector("img.qrcode, .login_qrcode img, .qrcode_img img, img[src*='qrcode']", {
    timeout: 15000,
  }).catch(() => { throw new Error("未找到登录二维码"); });

  mkdirSync(QRCODE_DIR, { recursive: true });
  const qrPath = join(QRCODE_DIR, "wechat-qr.png");
  if (qrEl) {
    await qrEl.screenshot({ path: qrPath });
  } else {
    await page.screenshot({ path: qrPath });
  }

  console.log("[wechat] QR code ready, waiting for scan...");

  // Wait for login success
  await page.waitForURL((url) => url.toString().includes("cgi-bin/home"), { timeout: 180000 });

  const cookies = await context.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const state = await context.storageState();
  await context.close();

  try { (await import("node:fs")).unlinkSync(qrPath); } catch {}

  console.log("[wechat] QR login success");
  return {
    platformId: "wechat",
    cookies: cookieStr,
    browserState: JSON.stringify(state),
    expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  };
}

async function doCookieLogin(cookieStr: string): Promise<Session> {
  if (!cookieStr) throw new Error("Cookie 不能为空");

  const res = await fetch(`${WECHAT_MP}/cgi-bin/home?t=home/index&lang=zh_CN`, {
    headers: {
      Cookie: cookieStr,
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
    redirect: "manual",
  });

  if (res.status !== 200 || res.headers.get("location")?.includes("login")) {
    throw new Error("Cookie 无效或已过期");
  }

  const browser = await getBrowser();
  const context = await browser.newContext();
  const cookiePairs = cookieStr.split(";").map((c) => c.trim()).filter(Boolean);
  const cookies = cookiePairs.map((pair) => {
    const [name, ...rest] = pair.split("=");
    return { name: name.trim(), value: rest.join("=").trim(), domain: ".qq.com", path: "/" };
  });
  await context.addCookies(cookies);
  const state = await context.storageState();
  await context.close();

  console.log("[wechat] Cookie login success");
  return {
    platformId: "wechat",
    cookies: cookieStr,
    browserState: JSON.stringify(state),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };
}

export const wechatAdapter: PlatformAdapter = {
  platformId: "wechat",
  platformName: "微信公众号",
  capabilities: WECHAT_CAPABILITIES,

  async renderFallbackImage(htmlFragment: string, _type: FallbackType): Promise<Buffer> {
    const browser = await getBrowser();
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent(`<div style="padding:16px;font-size:14px">${htmlFragment}</div>`);
    const buf = await page.screenshot({ type: "png", fullPage: true });
    await context.close();
    return buf;
  },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") {
      return doCookieLogin(credentials.data.cookie || "");
    }

    // QR code — start async, return immediately
    if (credentials.type === "qrcode") {
      const sessionId = `wechat-${Date.now()}`;
      const promise = doQrLogin();
      pendingLogins.set(sessionId, { promise, status: "scanning" });

      promise.then(() => {
        const entry = pendingLogins.get(sessionId);
        if (entry) entry.status = "done";
      }).catch((err) => {
        const entry = pendingLogins.get(sessionId);
        if (entry) { entry.status = "error"; entry.error = err.message; }
      });

      // Return a pending session — caller should poll /status
      return {
        platformId: "wechat",
        cookies: `pending:${sessionId}`,
        browserState: JSON.stringify({ pendingSessionId: sessionId }),
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      };
    }

    throw new Error(`不支持的登录方式: ${credentials.type}`);
  },

  async validateSession(session: Session): Promise<boolean> {
    // Check if it's a pending QR session
    if (session.browserState) {
      try {
        const state = JSON.parse(session.browserState);
        if (state.pendingSessionId) {
          const pending = pendingLogins.get(state.pendingSessionId);
          if (pending && pending.status === "done") {
            // Session was completed — don't return true yet, caller should use the real session
            return false;
          }
          return false; // Still pending
        }
      } catch {}
    }

    if (!session.cookies || session.cookies.startsWith("pending:")) return false;
    try {
      const res = await fetch(`${WECHAT_MP}/cgi-bin/home?t=home/index&lang=zh_CN`, {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
        redirect: "manual",
      });
      return res.status === 200 && !res.headers.get("location")?.includes("login");
    } catch {
      return false;
    }
  },

  async publish(
    session: Session,
    input: PublishInput,
    onProgress?: (p: PublishProgress) => void
  ): Promise<PublishResult> {
    if (!session.browserState || !session.cookies || session.cookies.startsWith("pending:")) {
      return { success: false, error: "未登录", platformId: "wechat" };
    }

    const browser = await getBrowser();
    const state = JSON.parse(session.browserState);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "打开编辑器...", percent: 10 });
      await page.goto(`${WECHAT_MP}/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77`, {
        waitUntil: "networkidle", timeout: 30000,
      });

      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填写标题...", percent: 30 });
      await page.waitForSelector("#title", { timeout: 10000 }).then((el) => el?.fill(input.title));

      if (input.coverImage) {
        onProgress?.({ publishId: "", platformId: "wechat", phase: "uploading_images", message: "上传封面图...", percent: 50 });
        const fi = await page.$(".js_cover_area input[type='file']");
        if (fi) { await fi.setInputFiles(input.coverImage); await page.waitForTimeout(3000); }
      }

      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填入内容...", percent: 70 });
      const srcBtn = await page.$("a[title='HTML'], .js_editor_source");
      if (srcBtn) {
        await srcBtn.click(); await page.waitForTimeout(500);
        const ta = await page.$("#edui1_iframeholder ~ textarea, #editorTextarea, textarea.js_editor_source_input");
        if (ta) await ta.fill(input.platformContent);
      }

      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "提交发布...", percent: 85 });
      const btn = await page.$("#js_send, .js_btn_publish, a[title='发布']");
      if (btn) { await btn.click(); await page.waitForTimeout(3000); }

      let url = "";
      try { await page.waitForURL((u) => u.toString().includes("appmsg"), { timeout: 10000 }).catch(() => {}); url = page.url(); } catch {}

      onProgress?.({ publishId: "", platformId: "wechat", phase: "done", message: "发布成功", percent: 100 });
      await context.close();
      return { success: true, url: url || "(已发布)", platformId: "wechat" };
    } catch (err: any) {
      await context.close().catch(() => {});
      return { success: false, error: `发布失败: ${err.message}`, platformId: "wechat" };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.browserState || !session.cookies || session.cookies.startsWith("pending:")) throw new Error("未登录");
    const browser = await getBrowser();
    const state = JSON.parse(session.browserState);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    try {
      await page.goto(`${WECHAT_MP}/cgi-bin/filepage?type=image`, { waitUntil: "networkidle", timeout: 20000 });
      const tmpPath = join(UPLOAD_DIR, `wechat-${Date.now()}.png`);
      mkdirSync(UPLOAD_DIR, { recursive: true });
      writeFileSync(tmpPath, file);
      const fi = await page.$("input[type='file']");
      if (fi) { await fi.setInputFiles(tmpPath); await page.waitForTimeout(5000); }
      const url = await page.$eval(".img_item img", (el) => (el as HTMLImageElement).src).catch(() => "");
      await context.close();
      try { (await import("node:fs")).unlinkSync(tmpPath); } catch {}
      return url || "uploaded";
    } catch (err: any) { await context.close().catch(() => {}); throw err; }
  },
};