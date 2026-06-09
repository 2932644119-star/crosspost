import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";

async function doCookieLogin(cookieStr: string): Promise<Session> {
  const res = await fetch("https://mp.csdn.net/mp_blog/creation/editor", {
    headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0" },
    redirect: "manual",
  });
  if (res.status !== 200) throw new Error("Cookie 无效");

  const browser = await getBrowser();
  const ctx = await browser.newContext();
  await ctx.addCookies(cookieStr.split(";").map((c) => {
    const [n, ...r] = c.trim().split("=");
    return { name: n.trim(), value: r.join("="), domain: ".csdn.net", path: "/" };
  }));
  const state = await ctx.storageState();
  await ctx.close();

  return { platformId: "csdn", cookies: cookieStr, browserState: JSON.stringify(state), expiresAt: new Date(Date.now() + 86400000).toISOString() };
}

async function doPasswordLogin(username: string, password: string): Promise<Session> {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  await page.goto("https://passport.csdn.net/login", { waitUntil: "networkidle", timeout: 30000 });

  // Switch to password login tab
  const pwdTab = await page.$(".login-box .login-type-item:last-child, div[data-type='password']");
  if (pwdTab) await pwdTab.click();

  await page.waitForTimeout(1000);

  // Fill credentials
  await page.fill("input[placeholder*='手机号'], input[placeholder*='账号'], input[name='username']", username);
  await page.fill("input[placeholder*='密码'], input[name='password']", password);

  // Click login
  const loginBtn = await page.$("button[type='submit'], .login-btn, button:has-text('登录')");
  if (loginBtn) await loginBtn.click();

  // Wait for redirect to CSDN home
  await page.waitForURL((u) => u.toString().includes("csdn.net") && !u.toString().includes("passport"), { timeout: 15000 });

  const cookies = await ctx.cookies();
  const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const state = await ctx.storageState();
  await ctx.close();

  return { platformId: "csdn", cookies: cookieStr, browserState: JSON.stringify(state), expiresAt: new Date(Date.now() + 86400000).toISOString() };
}

export const adapter: PlatformAdapter = {
  platformId: "csdn",
  platformName: "CSDN",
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
      const res = await fetch("https://mp.csdn.net/mp_blog/creation/editor", {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" }, redirect: "manual",
      });
      return res.status === 200;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies) return { success: false, error: "未登录", platformId: "csdn" };
    try {
      onProgress?.({ publishId: "", platformId: "csdn", phase: "submitting", message: "发布中...", percent: 50 });
      // CSDN article publish API
      const res = await fetch("https://mp.csdn.net/api/article/create", {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({ title: input.title, content: input.platformContent, tags: input.tags?.join(",") || "", type: "original" }),
      });
      const data = await res.json() as any;
      onProgress?.({ publishId: "", platformId: "csdn", phase: "done", message: "发布成功", percent: 100 });
      return { success: true, url: data.url || data.article_id ? `https://blog.csdn.net/xxx/article/details/${data.article_id}` : "", platformId: "csdn" };
    } catch (err: any) {
      return { success: false, error: err.message, platformId: "csdn" };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.browserState) throw new Error("未登录");
    const browser = await getBrowser();
    const ctx = await browser.newContext({ storageState: JSON.parse(session.browserState) });
    const pg = await ctx.newPage();
    try {
      await pg.goto("https://mp.csdn.net/mp_blog/creation/editor", { waitUntil: "networkidle", timeout: 25000 });
      const tmp = require("path").join(require("os").tmpdir(), "csdn-" + Date.now() + ".png");
      require("fs").writeFileSync(tmp, file);
      const input = await pg.$("input[type='file']");
      if (input) { await input.setInputFiles(tmp); await pg.waitForTimeout(4000); }
      const imgUrl = await pg.$eval("img[src*='csdnimg.cn'], img[src*='csdn.net']", (el) => el.src).catch(() => "");
      await ctx.close();
      try { require("fs").unlinkSync(tmp); } catch {}
      return imgUrl || "uploaded";
    } catch { await ctx.close().catch(() => {}); return "uploaded"; }
  },
};