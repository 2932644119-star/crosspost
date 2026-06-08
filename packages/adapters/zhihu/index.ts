import type {
  PlatformAdapter, Credentials, Session,
  PublishInput, PublishResult, PublishProgress, FallbackType
} from "@crosspost/core";
import { ZHIHU_CAPABILITIES, ZhihuDraftResponse, ZhihuImageResponse } from "./types.js";

const ZHIHU_API = "https://www.zhihu.com/api/v4";
const ZHIHU_ZHUANLAN = "https://zhuanlan.zhihu.com/api";

function parseCookieString(cookieStr: string): string {
  return cookieStr.trim();
}

async function apiRequest(
  url: string,
  options: RequestInit & { cookies?: string }
): Promise<Response> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "X-Requested-With": "fetch",
    ...(options.headers as Record<string, string> || {}),
  };

  if (options.cookies) {
    headers["Cookie"] = options.cookies;
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Zhihu API error ${res.status}: ${text.slice(0, 200)}`);
  }
  return res;
}

export const zhihuAdapter: PlatformAdapter = {
  platformId: "zhihu",
  platformName: "知乎",
  capabilities: ZHIHU_CAPABILITIES,

  async renderFallbackImage(_htmlFragment: string, _type: FallbackType): Promise<Buffer> {
    throw new Error("Zhihu doesn't need fallback images");
  },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type !== "cookie") {
      throw new Error("Zhihu only supports cookie login");
    }
    const cookieStr = credentials.data.cookie || "";
    if (!cookieStr) throw new Error("Cookie is required");

    // Quick validate: fetch user profile to check if cookie is valid
    const res = await apiRequest(`${ZHIHU_API}/me`, { cookies: cookieStr }).catch(() => null);
    if (!res || res.status !== 200) {
      throw new Error("Cookie 无效，请重新获取");
    }

    return {
      platformId: "zhihu",
      cookies: cookieStr,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.cookies) return false;
    try {
      const res = await apiRequest(`${ZHIHU_API}/me`, { cookies: session.cookies });
      return res.status === 200;
    } catch {
      return false;
    }
  },

  async publish(
    session: Session,
    input: PublishInput,
    onProgress?: (p: PublishProgress) => void
  ): Promise<PublishResult> {
    if (!session.cookies) {
      return { success: false, error: "未登录", platformId: "zhihu" };
    }

    try {
      // Step 1: Create draft
      onProgress?.({ publishId: "", platformId: "zhihu", phase: "submitting", message: "创建草稿...", percent: 20 });

      const createRes = await apiRequest(`${ZHIHU_ZHUANLAN}/articles`, {
        method: "POST",
        cookies: session.cookies,
        body: JSON.stringify({
          title: input.title,
          content: input.platformContent,
          title_image: input.coverImage || "",
          published: true,  // Publish directly
        }),
      });

      onProgress?.({ publishId: "", platformId: "zhihu", phase: "submitting", message: "发布中...", percent: 60 });

      const result: ZhihuDraftResponse = await createRes.json();
      const url = result.url || `https://zhuanlan.zhihu.com/p/${result.id}`;

      onProgress?.({ publishId: "", platformId: "zhihu", phase: "done", message: "发布成功", percent: 100 });

      return { success: true, url, platformId: "zhihu" };
    } catch (err: any) {
      const errorMsg = err.message || String(err);

      // API failed — fallback message (Playwright fallback not yet implemented)
      if (errorMsg.includes("401") || errorMsg.includes("403")) {
        return { success: false, error: "Cookie 已过期，请重新登录", platformId: "zhihu" };
      }

      return { success: false, error: `发布失败: ${errorMsg}`, platformId: "zhihu" };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.cookies) throw new Error("未登录");

    // Zhihu image upload uses multipart form
    const boundary = "----Crosspost" + Date.now();
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="source"; filename="image.png"\r\nContent-Type: image/png\r\n\r\n`),
      file,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(`${ZHIHU_API}/images?sync=1`, {
      method: "POST",
      headers: {
        "Cookie": session.cookies,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "X-Requested-With": "fetch",
      },
      body,
    });

    if (!res.ok) {
      throw new Error(`Image upload failed: ${res.status}`);
    }

    const data: ZhihuImageResponse = await res.json();
    return data.url || data.original_url;
  },
};