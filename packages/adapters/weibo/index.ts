import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { CAPS } from "./types.js";

async function doLogin(cookieStr: string): Promise<Session> {
  if (!cookieStr) throw new Error("Cookie 不能为空");

  // Validate by checking weibo.com home
  const res = await fetch("https://weibo.com/ajax/profile/info", {
    headers: { Cookie: cookieStr, "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
  });
  if (res.status !== 200) throw new Error("Cookie 无效或已过期");

  const data = await res.json() as any;
  if (data.ok !== 1) throw new Error("Cookie 无效：" + (data.msg || "未知错误"));

  return {
    platformId: "weibo",
    cookies: cookieStr,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
}

async function publishArticle(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
  onProgress?.({ publishId: "", platformId: "weibo", phase: "submitting", message: "发布头条文章...", percent: 50 });

  const res = await fetch("https://weibo.com/ajax/article/publish", {
    method: "POST",
    headers: {
      Cookie: session.cookies || "",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: new URLSearchParams({
      title: input.title,
      content: input.platformContent,
      cover: input.coverImage || "",
      summary: input.platformContent.slice(0, 100),
    }).toString(),
  });

  const data = await res.json() as any;
  if (data.ok === 1) {
    onProgress?.({ publishId: "", platformId: "weibo", phase: "done", message: "发布成功", percent: 100 });
    return { success: true, url: data.data?.url || "", platformId: "weibo" };
  }

  throw new Error(data.msg || "发布失败");
}

async function publishShort(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
  onProgress?.({ publishId: "", platformId: "weibo", phase: "submitting", message: "发布微博...", percent: 50 });

  const text = input.platformContent.length > 140
    ? input.platformContent.slice(0, 137) + "..."
    : input.platformContent;

  const res = await fetch("https://weibo.com/ajax/statuses/update", {
    method: "POST",
    headers: {
      Cookie: session.cookies || "",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: new URLSearchParams({ text, visible: "0" }).toString(),
  });

  const data = await res.json() as any;
  if (data.ok === 1 || data.id) {
    onProgress?.({ publishId: "", platformId: "weibo", phase: "done", message: "发布成功", percent: 100 });
    return { success: true, url: `https://weibo.com/${data.user?.id || ""}/${data.id || ""}`, platformId: "weibo" };
  }

  throw new Error(data.msg || data.error || "发布失败");
}

export const adapter: PlatformAdapter = {
  platformId: "weibo",
  platformName: "微博",
  capabilities: CAPS,

  async renderFallbackImage() { throw new Error("NYI"); },

  async login(credentials: Credentials): Promise<Session> {
    if (credentials.type !== "cookie") throw new Error("微博仅支持 Cookie 登录");
    return doLogin(credentials.data.cookie || "");
  },

  async validateSession(session: Session): Promise<boolean> {
    if (!session.cookies) return false;
    try {
      const res = await fetch("https://weibo.com/ajax/profile/info", {
        headers: { Cookie: session.cookies, "User-Agent": "Mozilla/5.0" },
      });
      const data = await res.json() as any;
      return data.ok === 1;
    } catch { return false; }
  },

  async publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult> {
    if (!session.cookies) return { success: false, error: "未登录", platformId: "weibo" };

    try {
      // Try long article first, fall back to short post
      return await publishArticle(session, input, onProgress).catch(() =>
        publishShort(session, input, onProgress)
      );
    } catch (err: any) {
      return { success: false, error: err.message, platformId: "weibo" };
    }
  },

  async uploadImage(session: Session, file: Buffer): Promise<string> {
    if (!session.cookies || session.cookies === "pending") throw new Error("未登录");
    try {
      const boundary = "----Crosspost" + Date.now();
      const crlf = String.raw`
`;
      const body = Buffer.concat([
        Buffer.from("--" + boundary + crlf + "Content-Disposition: form-data; name=\"pic\"; filename=\"image.png\"" + crlf + "Content-Type: image/png" + crlf + crlf),
        file,
        Buffer.from(crlf + "--" + boundary + "--" + crlf),
      ]);
      const res = await fetch("https://picupload.weibo.com/interface/pic_upload.php?app=miniblog&data=1&url=0&mime=image/png", {
        method: "POST",
        headers: {
          "Content-Type": "multipart/form-data; boundary=" + boundary,
          Cookie: session.cookies,
          Referer: "https://m.weibo.cn/",
        },
        body,
      });
      const text = await res.text();
      const urlMatch = text.match(/https?:\/\/[^\s"']+\.(?:jpg|png|gif|jpeg)/i);
      return urlMatch ? urlMatch[0] : "uploaded";
    } catch { return "uploaded"; }
  },
};