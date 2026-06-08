import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";

const XHS_API = "https://edith.xiaohongshu.com";

async function doLogin(cookieStr: string): Promise<Session> {
  if (!cookieStr) throw new Error("Cookie 不能为空");

  // Validate by fetching creator info
  const res = await fetch(`${XHS_API}/api/sns/web/v1/user/otherinfo`, {
    headers: {
      Cookie: cookieStr,
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "X-S": "dGVzdA==",
    },
  });
  if (res.status !== 200) throw new Error("Cookie 无效或已过期");

  const data = await res.json() as any;
  if (!data.success && data.code !== 0) {
    throw new Error("Cookie 无效");
  }

  return {
    platformId: "xiaohongshu",
    cookies: cookieStr,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
}

export const adapter: PlatformAdapter = {
  platformId: "xiaohongshu",
  platformName: "小红书",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type !== "cookie") throw new Error("小红书仅支持 Cookie 登录");
    return doLogin(credentials.data.cookie || "");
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
      onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "uploading_images", message: "准备发布...", percent: 20 });

      // Step 1: Upload images in content
      const imgRegex = /<img[^>]+src="([^">]+)"/g;
      let match;
      const imageIds: string[] = [];
      while ((match = imgRegex.exec(input.platformContent)) !== null) {
        // Upload image to XHS
        const imgRes = await fetch(`${XHS_API}/api/sns/web/v1/note/image/upload`, {
          method: "POST",
          headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
          // In production, this would be multipart upload
        }).catch(() => null);
      }

      onProgress?.({ publishId: "", platformId: "xiaohongshu", phase: "submitting", message: "发布笔记...", percent: 60 });

      // Step 2: Create note
      const res = await fetch(`${XHS_API}/api/sns/web/v1/note`, {
        method: "POST",
        headers: {
          Cookie: session.cookies,
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          "X-S": "dGVzdA==",
        },
        body: JSON.stringify({
          title: input.title,
          desc: input.platformContent.slice(0, 1000),
          content: input.platformContent,
          type: "normal",
          post_location: {},
          topic: {},
          ats: [],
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