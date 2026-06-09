import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";

async function doCookieLogin(cookieStr: string): Promise<Session> {
  const res = await fetch("https://juejin.cn/creator/content/article-edit", {
    headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0" }, redirect: "manual",
  });
  if (res.status !== 200) throw new Error("Cookie 无效");

  const browser = await getBrowser();
  const ctx = await browser.newContext();
  await ctx.addCookies(cookieStr.split(";").map((c) => {
    const [n, ...r] = c.trim().split("=");
    return { name: n.trim(), value: r.join("="), domain: ".juejin.cn", path: "/" };
  }));
  const state = await ctx.storageState();
  await ctx.close();

  return { platformId: "juejin", cookies: cookieStr, browserState: JSON.stringify(state), expiresAt: new Date(Date.now() + 86400000).toISOString() };
}

async function doPasswordLogin(username: string, password: string): Promise<Session> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  await page.goto("https://juejin.cn/login", { waitUntil: "networkidle", timeout: 30000 });

  // Fill phone/email
  await page.fill("input[placeholder*='手机号'], input[placeholder*='邮箱'], input[name='loginPhoneOrEmail']", username);
  await page.fill("input[placeholder*='密码'], input[name='loginPassword']", password);

  // Click login
  const loginBtn = await page.$("button[type='submit'], .login-btn, button:has-text('登录')");
  if (loginBtn) await loginBtn.click();

  // Wait for redirect
  await page.waitForURL((u) => u.toString().includes("juejin.cn") && !u.toString().includes("login"), { timeout: 15000 });

  const cookies = await ctx.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const state = await ctx.storageState();
  await ctx.close();

  return { platformId: "juejin", cookies: cookieStr, browserState: JSON.stringify(state), expiresAt: new Date(Date.now() + 86400000).toISOString() };
}

export const adapter: PlatformAdapter = {
  platformId: "juejin",
  platformName: "掘金",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") return doCookieLogin(credentials.data.cookie || "");
    if (credentials.type === "password") {
      return doPasswordLogin(credentials.data.username || "", credentials.data.password || "");
    }
    throw new Error("请使用账号密码或 Cookie 登录");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.cookies) return false;
    try {
      const res = await fetch("https://juejin.cn/creator/content/article-edit", {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" }, redirect: "manual",
      });
      return res.status === 200;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies) return { success: false, error: "未登录", platformId: "juejin" };
    try {
      onProgress?.({ publishId: "", platformId: "juejin", phase: "submitting", message: "发布中...", percent: 30 });
      // Create draft
      const draftRes = await fetch("https://api.juejin.cn/content_api/v1/article_draft/create", {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({ title: input.title, mark_content: input.platformContent, brief_content: input.platformContent.slice(0, 100), category_id: "6809637767543259144" }),
      });
      const draft = await draftRes.json() as any;
      if (draft.err_no !== 0) throw new Error(draft.err_msg || "创建草稿失败");

      onProgress?.({ publishId: "", platformId: "juejin", phase: "submitting", message: "发布中...", percent: 70 });
      // Publish
      const pubRes = await fetch("https://api.juejin.cn/content_api/v1/article/publish", {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({ article_id: draft.data?.id || draft.data?.article_id, category_id: "6809637767543259144" }),
      });
      const pub = await pubRes.json() as any;
      if (pub.err_no !== 0) throw new Error(pub.err_msg || "发布失败");

      onProgress?.({ publishId: "", platformId: "juejin", phase: "done", message: "发布成功", percent: 100 });
      return { success: true, url: `https://juejin.cn/post/${draft.data?.id || draft.data?.article_id}`, platformId: "juejin" };
    } catch (err: any) {
      return { success: false, error: err.message, platformId: "juejin" };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.browserState) throw new Error("未登录");
    const browser = await getBrowser();
    const ctx = await browser.newContext({ storageState: JSON.parse(session.browserState) });
    const pg = await ctx.newPage();
    try {
      await pg.goto("https://juejin.cn/editor/drafts/new", { waitUntil: "networkidle", timeout: 25000 });
      const tmp = require("path").join(require("os").tmpdir(), "juejin-" + Date.now() + ".png");
      require("fs").writeFileSync(tmp, file);
      const input = await pg.$("input[type='file']");
      if (input) { await input.setInputFiles(tmp); await pg.waitForTimeout(4000); }
      const imgUrl = await pg.$eval("img[src*='juejin.cn'], img[src*='bytedance']", (el) => el.src).catch(() => "");
      await ctx.close();
      try { require("fs").unlinkSync(tmp); } catch {}
      return imgUrl || "uploaded";
    } catch { await ctx.close().catch(() => {}); return "uploaded"; }
  },
};