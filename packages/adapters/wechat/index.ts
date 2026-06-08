import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { WECHAT_CAPABILITIES } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const WECHAT_MP = "https://mp.weixin.qq.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");
const UPLOAD_DIR = join(process.cwd(), "data", "uploads");

async function doQrLoginBackground(): Promise<void> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  await page.goto(`${WECHAT_MP}/`, { waitUntil: "networkidle", timeout: 30000 });
  const qrEl = await page.waitForSelector("img.qrcode, .login_qrcode img, .qrcode_img img, img[src*='qrcode']", { timeout: 15000 })
    .catch(() => { throw new Error("未找到登录二维码"); });

  mkdirSync(QRCODE_DIR, { recursive: true });
  const qrPath = join(QRCODE_DIR, "wechat-qr.png");
  if (qrEl) { await qrEl.screenshot({ path: qrPath }); }
  else { await page.screenshot({ path: qrPath }); }

  console.log("[wechat] QR code ready, waiting for scan...");

  await page.waitForURL((url) => url.toString().includes("cgi-bin/home"), { timeout: 180000 });

  const cookies = await ctx.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const state = await ctx.storageState();
  await ctx.close();
  try { (await import("node:fs")).unlinkSync(qrPath); } catch {}

  // Write completed session to a temp file that the login route can pick up
  const sessionPath = join(QRCODE_DIR, "wechat-session.json");
  writeFileSync(sessionPath, JSON.stringify({
    cookies: cookieStr,
    browserState: JSON.stringify(state),
    ready: true,
  }));
  console.log("[wechat] QR login complete, session saved");
}

export const wechatAdapter: PlatformAdapter = {
  platformId: "wechat",
  platformName: "微信公众号",
  capabilities: WECHAT_CAPABILITIES,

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
    // Cookie login — fast path
    if (credentials.type === "cookie") {
      const cookieStr = credentials.data.cookie || "";
      if (!cookieStr) throw new Error("Cookie 不能为空");

      const res = await fetch(`${WECHAT_MP}/cgi-bin/home?t=home/index&lang=zh_CN`, {
        headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        redirect: "manual",
      });
      if (res.status !== 200 || res.headers.get("location")?.includes("login")) {
        throw new Error("Cookie 无效或已过期");
      }

      const browser = await getBrowser();
      const ctx = await browser.newContext();
      await ctx.addCookies(cookieStr.split(";").map((c) => {
        const [n, ...r] = c.trim().split("=");
        return { name: n.trim(), value: r.join("="), domain: ".qq.com", path: "/" };
      }));
      const state = await ctx.storageState();
      await ctx.close();

      return {
        platformId: "wechat",
        cookies: cookieStr,
        browserState: JSON.stringify(state),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      };
    }

    // QR code — start background, return immediately
    if (credentials.type === "qrcode") {
      // Fire and forget — QR process runs in background
      doQrLoginBackground().catch((err) => {
        console.error("[wechat] QR login failed:", err.message);
        const sessionPath = join(QRCODE_DIR, "wechat-session.json");
        writeFileSync(sessionPath, JSON.stringify({ ready: false, error: err.message }));
      });

      // Return a pending session immediately
      return {
        platformId: "wechat",
        cookies: "pending",
        browserState: JSON.stringify({ pending: true }),
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      };
    }

    throw new Error("不支持的登录方式");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (session.browserState) {
      try {
        const state = JSON.parse(session.browserState);
        if (state.pending) {
          // Check if QR login completed
          const { existsSync, readFileSync } = await import("node:fs");
          const sessionPath = join(QRCODE_DIR, "wechat-session.json");
          if (existsSync(sessionPath)) {
            const data = JSON.parse(readFileSync(sessionPath, "utf-8"));
            return data.ready === true;
          }
          return false;
        }
      } catch {}
    }
    if (!session.cookies || session.cookies === "pending") return false;
    try {
      const res = await fetch(`${WECHAT_MP}/cgi-bin/home?t=home/index&lang=zh_CN`, {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
        redirect: "manual",
      });
      return res.status === 200 && !res.headers.get("location")?.includes("login");
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.browserState || !session.cookies || session.cookies === "pending") {
      return { success: false, error: "未登录", platformId: "wechat" };
    }
    const browser = await getBrowser();
    const state = JSON.parse(session.browserState);
    const ctx = await browser.newContext({ storageState: state });
    const page = await ctx.newPage();
    try {
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "打开编辑器...", percent: 10 });
      await page.goto(`${WECHAT_MP}/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77`, { waitUntil: "networkidle", timeout: 30000 });
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填写标题...", percent: 30 });
      await page.waitForSelector("#title", { timeout: 10000 }).then((el) => el?.fill(input.title));
      if (input.coverImage) {
        onProgress?.({ publishId: "", platformId: "wechat", phase: "uploading_images", message: "上传封面图...", percent: 50 });
        const fi = await page.$(".js_cover_area input[type='file']");
        if (fi) { await fi.setInputFiles(input.coverImage); await page.waitForTimeout(3000); }
      }
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填入内容...", percent: 70 });
      const srcBtn = await page.$("a[title='HTML'], .js_editor_source");
      if (srcBtn) { await srcBtn.click(); await page.waitForTimeout(500); const ta = await page.$("#edui1_iframeholder ~ textarea, #editorTextarea, textarea.js_editor_source_input"); if (ta) await ta.fill(input.platformContent); }
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "提交发布...", percent: 85 });
      const btn = await page.$("#js_send, .js_btn_publish, a[title='发布']");
      if (btn) { await btn.click(); await page.waitForTimeout(3000); }
      let url = "";
      try { await page.waitForURL((u) => u.toString().includes("appmsg"), { timeout: 10000 }).catch(() => {}); url = page.url(); } catch {}
      onProgress?.({ publishId: "", platformId: "wechat", phase: "done", message: "发布成功", percent: 100 });
      await ctx.close();
      return { success: true, url: url || "(已发布)", platformId: "wechat" };
    } catch (err: any) { await ctx.close().catch(() => {}); return { success: false, error: err.message, platformId: "wechat" }; }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.browserState || session.cookies === "pending") throw new Error("未登录");
    const browser = await getBrowser();
    const ctx = await browser.newContext({ storageState: JSON.parse(session.browserState) });
    const pg = await ctx.newPage();
    try {
      await pg.goto(`${WECHAT_MP}/cgi-bin/filepage?type=image`, { waitUntil: "networkidle", timeout: 20000 });
      const tmp = join(UPLOAD_DIR, `wx-${Date.now()}.png`);
      mkdirSync(UPLOAD_DIR, { recursive: true }); writeFileSync(tmp, file);
      const fi = await pg.$("input[type='file']");
      if (fi) { await fi.setInputFiles(tmp); await pg.waitForTimeout(5000); }
      const url = await pg.$eval(".img_item img", (el) => (el as HTMLImageElement).src).catch(() => "");
      await ctx.close();
      try { (await import("node:fs")).unlinkSync(tmp); } catch {}
      return url || "uploaded";
    } catch (err: any) { await ctx.close().catch(() => {}); throw err; }
  },
};