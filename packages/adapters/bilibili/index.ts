import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import type { Page, BrowserContext } from "playwright";

const BILI_API = "https://api.bilibili.com";
const BILI_LOGIN = "https://passport.bilibili.com/login";

let smsPage: Page | null = null;
let smsContext: BrowserContext | null = null;

async function cleanupSms(): Promise<void> {
  if (smsContext) { try { await smsContext.close(); } catch {} smsContext = null; }
  smsPage = null;
}

async function sendSmsCode(phone: string): Promise<void> {
  await cleanupSms();
  const browser = await getBrowser();
  smsContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });
  smsPage = await smsContext.newPage();
  await smsPage.goto(BILI_LOGIN, { waitUntil: "domcontentloaded", timeout: 30000 });
  await smsPage.waitForTimeout(3000);

  const smsTab = await smsPage.$("text=短信验证码");
  if (!smsTab) {
    const smsTab2 = await smsPage.$("text=短信登录");
    if (smsTab2) await smsTab2.click();
  } else {
    await smsTab.click();
  }
  await smsPage.waitForTimeout(1000);

  let phoneInput = await smsPage.$("input[type='tel']");
  if (!phoneInput) phoneInput = await smsPage.$("input[placeholder*='手机']");
  if (!phoneInput) {
    const inputs = await smsPage.$$("input[type='text']");
    phoneInput = inputs[0] || null;
  }
  if (!phoneInput) throw new Error("未找到手机号输入框");

  await phoneInput.click();
  await phoneInput.fill(phone);
  await smsPage.waitForTimeout(500);

  const checkbox = await smsPage.$("input[type='checkbox']");
  if (checkbox) {
    const checked = await checkbox.isChecked();
    if (!checked) await checkbox.click();
  }

  const sendBtn = await smsPage.$("text=发送验证码");
  if (!sendBtn) throw new Error("未找到发送验证码按钮");
  await sendBtn.click();
  await smsPage.waitForTimeout(1000);
  console.log("[bilibili] SMS sent to", phone);
}

async function verifySmsCode(code: string): Promise<{ cookies: string }> {
  if (!smsPage) throw new Error("请先发送验证码");
  let codeInput = await smsPage.$("input[placeholder*='验证码']");
  if (!codeInput) {
    const inputs = await smsPage.$$("input[type='text']");
    codeInput = inputs[1] || inputs[0] || null;
  }
  if (!codeInput) throw new Error("未找到验证码输入框");
  await codeInput.fill(code);
  await smsPage.waitForTimeout(500);
  const loginBtn = await smsPage.$("text=登录");
  if (!loginBtn) throw new Error("未找到登录按钮");
  await loginBtn.click();
  await smsPage.waitForURL(
    (url) => url.toString().includes("bilibili.com") && !url.toString().includes("passport"),
    { timeout: 30000 }
  );
  const cookies = await smsContext!.cookies();
  const cookieStr = cookies.map((c) => c.name + "=" + c.value).join("; ");
  await cleanupSms();
  return { cookies: cookieStr };
}

export const adapter: PlatformAdapter = {
  platformId: "bilibili",
  platformName: "B站",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type === "cookie") {
      const cookieStr = credentials.data.cookie || "";
      if (!cookieStr) throw new Error("Cookie 不能为空");
      const res = await fetch(BILI_API + "/x/web-interface/nav", {
        headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0" },
      });
      if (res.status !== 200) throw new Error("Cookie 无效");
      const data = await res.json() as any;
      if (!data.data || !data.data.isLogin) throw new Error("Cookie 已过期");
      return { platformId: "bilibili", cookies: cookieStr, expiresAt: new Date(Date.now() + 86400000).toISOString() };
    }

    if (credentials.type === "sms_send") {
      const phone = credentials.data.phone || "";
      if (!phone) throw new Error("手机号不能为空");
      await sendSmsCode(phone);
      return { platformId: "bilibili", cookies: "pending", expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString() };
    }

    if (credentials.type === "sms_verify") {
      const code = credentials.data.code || "";
      if (!code) throw new Error("验证码不能为空");
      const result = await verifySmsCode(code);
      return { platformId: "bilibili", cookies: result.cookies, expiresAt: new Date(Date.now() + 86400000).toISOString() };
    }

    throw new Error("不支持的登录方式");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.cookies || session.cookies === "pending") return false;
    try {
      const res = await fetch(BILI_API + "/x/web-interface/nav", {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
      });
      const data = await res.json() as any;
      return data.data?.isLogin === true;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies || session.cookies === "pending") return { success: false, error: "未登录", platformId: "bilibili" };
    try {
      onProgress?.({ publishId: "", platformId: "bilibili", phase: "submitting", message: "发布专栏...", percent: 50 });
      const res = await fetch("https://member.bilibili.com/x/article/web/create", {
        method: "POST",
        headers: { Cookie: session.cookies, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({ title: input.title, content: input.platformContent, category: 1, original: 1 }),
      });
      const data = await res.json() as any;
      onProgress?.({ publishId: "", platformId: "bilibili", phase: "done", message: "发布成功", percent: 100 });
      return { success: true, url: data.data?.url || "", platformId: "bilibili" };
    } catch (err: any) { return { success: false, error: err.message, platformId: "bilibili" }; }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.cookies || session.cookies === "pending") throw new Error("未登录");
    const browser = await getBrowser();
    const ctx = await browser.newContext();
    await ctx.addCookies(session.cookies.split(";").map((c: string) => {
      const parts = c.trim().split("=");
      return { name: parts[0].trim(), value: parts.slice(1).join("="), domain: ".bilibili.com", path: "/" };
    }));
    const pg = await ctx.newPage();
    try {
      await pg.goto("https://member.bilibili.com/platform/upload/text", { waitUntil: "networkidle", timeout: 25000 });
      const tmp = require("path").join(require("os").tmpdir(), "bili-" + Date.now() + ".png");
      require("fs").writeFileSync(tmp, file);
      const input = await pg.$("input[type='file']");
      if (input) { await input.setInputFiles(tmp); await pg.waitForTimeout(4000); }
      const imgUrl = await pg.$eval("img[src*='hdslb.com'], img[src*='bilibili.com']", (el: any) => el.src).catch(() => "");
      await ctx.close();
      try { require("fs").unlinkSync(tmp); } catch {}
      return imgUrl || "uploaded";
    } catch { await ctx.close().catch(() => {}); return "uploaded"; }
  },
};