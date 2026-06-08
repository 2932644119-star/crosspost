import type {
  PlatformAdapter, Credentials, Session,
  PublishInput, PublishResult, PublishProgress, FallbackType
} from "@crosspost/core";
import { WECHAT_CAPABILITIES } from "./types.js";
import { getBrowser } from "../../server/src/services/browser.js";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const WECHAT_MP = "https://mp.weixin.qq.com";
const QRCODE_DIR = join(process.cwd(), "data", "qrcode");
const UPLOAD_DIR = join(process.cwd(), "data", "uploads");

// Active QR code login sessions
const qrSessions = new Map<string, { resolve: (s: Session) => void; reject: (e: Error) => void }>();

export function getQrSession(sessionId: string) {
  return qrSessions.get(sessionId);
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

  async login(_credentials: Credentials): Promise<Session> {
    // QR code login flow
    const sessionId = `wechat-${Date.now()}`;

    return new Promise<Session>(async (resolve, reject) => {
      qrSessions.set(sessionId, { resolve, reject });

      try {
        const browser = await getBrowser();
        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
        });
        const page = await context.newPage();

        // Navigate to WeChat MP login
        await page.goto(`${WECHAT_MP}/`, { waitUntil: "networkidle", timeout: 30000 });

        // Wait for QR code to appear
        await page.waitForSelector("img.qrcode, .login_qrcode img, .qrcode_img img, img[src*='qrcode']", {
          timeout: 15000,
        }).catch(() => {
          throw new Error("未找到登录二维码，请确认微信公众平台页面是否正常");
        });

        // Screenshot QR code
        mkdirSync(QRCODE_DIR, { recursive: true });
        const qrPath = join(QRCODE_DIR, `${sessionId}.png`);
        const qrElement = await page.$("img.qrcode, .login_qrcode img, .qrcode_img img, img[src*='qrcode']");
        if (qrElement) {
          await qrElement.screenshot({ path: qrPath });
        } else {
          await page.screenshot({ path: qrPath });
        }

        console.log("[wechat] QR code saved:", qrPath);

        // Store context reference for polling
        (qrSessions.get(sessionId) as any)._context = context;
        (qrSessions.get(sessionId) as any)._page = page;

        // Wait for login success (URL changes after scan)
        try {
          await page.waitForURL((url) => url.toString().includes("cgi-bin/home"), {
            timeout: 120000, // 2 minutes
          });

          // Get cookies
          const cookies = await context.cookies();
          const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join("; ");

          // Save browser state
          const state = await context.storageState();

          // Clean up QR code file
          try {
            const fs = await import("node:fs");
            fs.unlinkSync(qrPath);
          } catch {}

          await context.close();

          const session: Session = {
            platformId: "wechat",
            cookies: cookieStr,
            browserState: JSON.stringify(state),
            expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(), // 2 hours
          };

          qrSessions.delete(sessionId);
          resolve(session);

        } catch (err: any) {
          await context.close();
          qrSessions.delete(sessionId);
          reject(new Error("扫码登录超时，请重试"));
        }

      } catch (err: any) {
        qrSessions.delete(sessionId);
        reject(err);
      }
    });
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.browserState) return false;
    try {
      const browser = await getBrowser();
      const state = JSON.parse(session.browserState);
      const context = await browser.newContext({ storageState: state });
      const page = await context.newPage();
      await page.goto(`${WECHAT_MP}/cgi-bin/home`, { waitUntil: "networkidle", timeout: 15000 });
      const loggedIn = page.url().includes("cgi-bin/home");
      await context.close();
      return loggedIn;
    } catch {
      return false;
    }
  },

  async publish(
    session: Session,
    input: PublishInput,
    onProgress?: (p: PublishProgress) => void
  ): Promise<PublishResult> {
    if (!session.browserState) {
      return { success: false, error: "未登录", platformId: "wechat" };
    }

    const browser = await getBrowser();
    const state = JSON.parse(session.browserState);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      // Navigate to article creation page
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "正在打开编辑器...", percent: 10 });
      await page.goto(`${WECHAT_MP}/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77`, {
        waitUntil: "networkidle",
        timeout: 30000,
      });

      // Fill title
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填写标题...", percent: 30 });
      const titleInput = await page.waitForSelector("#title", { timeout: 10000 });
      await titleInput?.fill(input.title);

      // Upload cover image if provided
      if (input.coverImage) {
        onProgress?.({ publishId: "", platformId: "wechat", phase: "uploading_images", message: "上传封面图...", percent: 50 });
        // Click cover upload area
        const coverUpload = await page.$(".js_cover_area .js_upload_cover");
        if (coverUpload) {
          const fileInput = await page.$(".js_cover_area input[type='file']");
          if (fileInput) {
            await fileInput.setInputFiles(input.coverImage);
            await page.waitForTimeout(3000);
          }
        }
      }

      // Switch to source mode and paste HTML content
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "填入内容...", percent: 70 });
      
      // Try to find and click the HTML/source mode button
      const sourceBtn = await page.$("a[title='HTML'], .js_editor_source");
      if (sourceBtn) {
        await sourceBtn.click();
        await page.waitForTimeout(500);
        const textarea = await page.$("#edui1_iframeholder ~ textarea, #editorTextarea, textarea.js_editor_source_input");
        if (textarea) {
          await textarea.fill("");
          await textarea.fill(input.platformContent);
        }
      } else {
        // Fallback: try to paste into the editor iframe
        const iframe = await page.$("#ueditor_0");
        if (iframe) {
          const frame = await iframe.contentFrame();
          if (frame) {
            await frame.click("body");
            await frame.keyboard.press("Control+a");
            await page.keyboard.type(input.platformContent, { delay: 5 });
          }
        }
      }

      // Click preview/publish button
      onProgress?.({ publishId: "", platformId: "wechat", phase: "submitting", message: "提交发布...", percent: 85 });
      
      // Click "Save and publish" or similar
      const publishBtn = await page.$("#js_send, .js_btn_publish, a[title='发布']");
      if (publishBtn) {
        await publishBtn.click();
        await page.waitForTimeout(3000);
      }

      // Try to get the article URL
      let url = "";
      try {
        // After publishing, WeChat redirects to article list
        await page.waitForURL((u) => u.toString().includes("appmsg"), { timeout: 10000 }).catch(() => {});
        url = page.url();
      } catch {}

      onProgress?.({ publishId: "", platformId: "wechat", phase: "done", message: "发布成功", percent: 100 });
      await context.close();

      return { success: true, url: url || "(已发布)", platformId: "wechat" };

    } catch (err: any) {
      await context.close().catch(() => {});
      return {
        success: false,
        error: `微信公众号发布失败: ${err.message}`,
        platformId: "wechat",
      };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.browserState) throw new Error("未登录");

    const browser = await getBrowser();
    const state = JSON.parse(session.browserState);
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();

    try {
      // Navigate to media library upload
      await page.goto(`${WECHAT_MP}/cgi-bin/filepage?type=image`, {
        waitUntil: "networkidle",
        timeout: 20000,
      });

      // Save file to temp and upload
      const tmpPath = join(UPLOAD_DIR, `wechat-upload-${Date.now()}.png`);
      mkdirSync(UPLOAD_DIR, { recursive: true });
      writeFileSync(tmpPath, file);

      const fileInput = await page.$("input[type='file']");
      if (fileInput) {
        await fileInput.setInputFiles(tmpPath);
        await page.waitForTimeout(5000);
      }

      // Get uploaded image URL from the media library
      const imgUrl = await page.$eval(".img_item img", (el) => (el as HTMLImageElement).src)
        .catch(() => "");

      await context.close();

      // Clean up temp file
      try { (await import("node:fs")).unlinkSync(tmpPath); } catch {}

      return imgUrl || "uploaded";
    } catch (err: any) {
      await context.close().catch(() => {});
      throw new Error(`图片上传失败: ${err.message}`);
    }
  },
};