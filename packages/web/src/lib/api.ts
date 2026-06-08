const BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

export interface Article {
  id: string;
  title: string;
  content: string;
  tags: string[];
  platformStatuses: Record<string, string | null>;
  createdAt: string;
  updatedAt: string;
}

export interface Platform {
  id: string;
  name: string;
  capabilities: {
    supportsCodeHighlight: boolean;
    supportsMath: boolean;
    supportsMermaid: boolean;
    supportsTables: boolean;
    maxImageWidth: number;
  };
  isLoggedIn: boolean;
}

export interface PublishProgress {
  publishId: string;
  platformId: string;
  phase: "converting" | "uploading_images" | "submitting" | "done" | "error";
  message: string;
  percent: number;
}

export const api = {
  articles: {
    list: () => request<{ articles: Article[] }>("/articles"),
    create: (data: { title: string; content: string; tags?: string[] }) =>
      request<Article>("/articles", { method: "POST", body: JSON.stringify(data) }),
    get: (id: string) => request<Article & { platformStatuses: Record<string, string | null> }>(`/articles/${id}`),
    update: (id: string, data: any) =>
      request<any>(`/articles/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/articles/${id}`, { method: "DELETE" }),
    publish: (id: string, platforms: string[]) =>
      request<{ ok: boolean; publishId: string }>(`/articles/${id}/publish`, {
        method: "POST",
        body: JSON.stringify({ platforms }),
      }),
    getPlatforms: (id: string) =>
      request<{ platforms: any[] }>(`/articles/${id}/platforms`),
  },
  platforms: {
    list: () => request<{ platforms: Platform[] }>("/platforms"),
    login: (platformId: string, type: string, data: Record<string, string>) =>
      request<{ ok: boolean }>(`/platforms/${platformId}/auth`, {
        method: "POST",
        body: JSON.stringify({ type, data }),
      }),
    status: (platformId: string) =>
      request<{ isLoggedIn: boolean; expiresAt?: string }>(`/platforms/${platformId}/status`),
  },
};

export function createSSEStream(
  articleId: string,
  publishId: string,
  onProgress: (p: PublishProgress) => void,
  onDone: () => void
): EventSource {
  const es = new EventSource(`/api/articles/${articleId}/publish/stream?publishId=${publishId}`);
  es.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data) as PublishProgress;
      onProgress(data);
      // Check if this is the last event (done or error for final platform)
      if (data.phase === "done" || data.phase === "error") {
        // Keep connection open for other platforms
      }
    } catch {}
  };
  es.onerror = () => {
    es.close();
    onDone();
  };
  return es;
}