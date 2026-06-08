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

export const api = {
  articles: {
    list: () => request<{ articles: any[] }>("/articles"),
    create: (data: { title: string; content: string; tags?: string[] }) =>
      request<any>("/articles", { method: "POST", body: JSON.stringify(data) }),
    get: (id: string) => request<any>(`/articles/${id}`),
    update: (id: string, data: any) =>
      request<any>(`/articles/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/articles/${id}`, { method: "DELETE" }),
  },
  platforms: {
    list: () => request<{ platforms: any[] }>("/platforms"),
  },
};