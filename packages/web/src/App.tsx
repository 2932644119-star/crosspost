import React, { useState, useEffect, useCallback } from "react";
import { Editor } from "./editor/Editor";
import { PreviewPanel } from "./preview/PreviewPanel";
import { api, createSSEStream, type Platform, type PublishProgress } from "./lib/api";

export default function App() {
  const [markdown, setMarkdown] = useState("# 开始写作\n\n在这里编写你的 Markdown 内容...");
  const [articleId, setArticleId] = useState<string | null>(null);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [showPublish, setShowPublish] = useState(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<Set<string>>(new Set());
  const [publishProgress, setPublishProgress] = useState<Map<string, PublishProgress>>(new Map());
  const [isPublishing, setIsPublishing] = useState(false);
  const [showLogin, setShowLogin] = useState<string | null>(null);
  const [cookieInput, setCookieInput] = useState("");
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    api.platforms.list().then((res) => setPlatforms(res.platforms));
  }, []);

  const handleNewArticle = useCallback(async () => {
    const article = await api.articles.create({
      title: "新建文章",
      content: markdown,
    });
    setArticleId(article.id);
  }, [markdown]);

  const handlePublish = useCallback(async () => {
    if (!articleId) {
      const article = await api.articles.create({ title: "未命名", content: markdown });
      setArticleId(article.id);
      // Wait for state update — use the id directly
      setIsPublishing(true);
      setPublishProgress(new Map());
      const res = await api.articles.publish(article.id, Array.from(selectedPlatforms));
      const es = createSSEStream(
        article.id,
        res.publishId,
        (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
        () => setIsPublishing(false)
      );
      return;
    }
    setIsPublishing(true);
    setPublishProgress(new Map());
    const res = await api.articles.publish(articleId, Array.from(selectedPlatforms));
    createSSEStream(
      articleId,
      res.publishId,
      (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
      () => setIsPublishing(false)
    );
  }, [articleId, markdown, selectedPlatforms]);

  const handleLogin = useCallback(async () => {
    if (!showLogin) return;
    setLoginError("");
    try {
      await api.platforms.login(showLogin, "cookie", { cookie: cookieInput });
      setShowLogin(null);
      setCookieInput("");
      // Refresh platform list
      const res = await api.platforms.list();
      setPlatforms(res.platforms);
    } catch (err: any) {
      setLoginError(err.message);
    }
  }, [showLogin, cookieInput]);

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <aside className="w-56 bg-white border-r border-gray-200 p-4 flex flex-col gap-2 shrink-0">
        <h1 className="text-lg font-bold text-gray-800">Crosspost</h1>
        <button
          onClick={handleNewArticle}
          className="text-left px-3 py-2 rounded hover:bg-gray-100 text-sm"
        >
          + 新建文章
        </button>

        <hr className="my-2" />

        {/* Platform login section */}
        <h2 className="text-xs font-semibold text-gray-500 uppercase">平台登录</h2>
        {platforms.map((p) => (
          <div key={p.id} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${p.isLoggedIn ? "bg-green-500" : "bg-gray-300"}`} />
              {p.name}
            </span>
            <button
              onClick={() => { setShowLogin(p.id); setCookieInput(""); setLoginError(""); }}
              className="text-xs text-blue-500 hover:underline"
            >
              {p.isLoggedIn ? "更换" : "登录"}
            </button>
          </div>
        ))}

        <hr className="my-2" />

        {/* Publish button */}
        <button
          onClick={() => setShowPublish(!showPublish)}
          disabled={isPublishing}
          className={`px-4 py-2 rounded text-sm font-medium text-white ${
            isPublishing ? "bg-gray-400" : "bg-blue-500 hover:bg-blue-600"
          }`}
        >
          {isPublishing ? "发布中..." : "发布"}
        </button>
      </aside>

      {/* Main area */}
      <main className="flex-1 p-4 overflow-hidden flex gap-4">
        <div className="flex-1 overflow-y-auto">
          <Editor articleId={articleId} onChange={setMarkdown} />
        </div>
        <div className="w-[420px] shrink-0 overflow-y-auto flex flex-col gap-3">
          <PreviewPanel markdown={markdown} />
          {/* Progress display */}
          {publishProgress.size > 0 && (
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <h3 className="text-sm font-semibold mb-2">发布进度</h3>
              {Array.from(publishProgress.entries()).map(([pid, progress]) => (
                <div key={pid} className="mb-2">
                  <div className="flex justify-between text-xs mb-1">
                    <span>{pid === "wechat" ? "微信" : "知乎"}</span>
                    <span className={progress.phase === "error" ? "text-red-500" : "text-gray-500"}>
                      {progress.message}
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full transition-all ${
                        progress.phase === "error" ? "bg-red-400" : progress.phase === "done" ? "bg-green-400" : "bg-blue-400"
                      }`}
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Publish dialog */}
      {showPublish && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowPublish(false)}>
          <div className="bg-white rounded-lg p-6 w-80 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-3">选择发布平台</h2>
            {platforms.map((p) => (
              <label key={p.id} className="flex items-center gap-2 py-2 border-b border-gray-100">
                <input
                  type="checkbox"
                  checked={selectedPlatforms.has(p.id)}
                  onChange={(e) => {
                    const next = new Set(selectedPlatforms);
                    e.target.checked ? next.add(p.id) : next.delete(p.id);
                    setSelectedPlatforms(next);
                  }}
                  disabled={!p.isLoggedIn}
                />
                <span className="flex-1">{p.name}</span>
                {!p.isLoggedIn && <span className="text-xs text-orange-500">未登录</span>}
              </label>
            ))}
            <button
              onClick={() => { setShowPublish(false); handlePublish(); }}
              disabled={selectedPlatforms.size === 0}
              className="mt-4 w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:bg-gray-300"
            >
              确认发布
            </button>
          </div>
        </div>
      )}

      {/* Login dialog */}
      {showLogin && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowLogin(null)}>
          <div className="bg-white rounded-lg p-6 w-96 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-2">
              {showLogin === "zhihu" ? "知乎" : "微信公众号"} 登录
            </h2>
            <p className="text-sm text-gray-500 mb-3">
              请从浏览器中复制 Cookie 并粘贴到下方
            </p>
            <textarea
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              placeholder="粘贴完整的 Cookie 字符串..."
              className="w-full h-24 border border-gray-300 rounded p-2 text-sm font-mono"
            />
            {loginError && <p className="text-red-500 text-sm mt-1">{loginError}</p>}
            <div className="flex gap-2 mt-3">
              <button onClick={() => setShowLogin(null)} className="flex-1 px-3 py-2 border rounded text-sm">
                取消
              </button>
              <button onClick={handleLogin} className="flex-1 px-3 py-2 bg-blue-500 text-white rounded text-sm">
                登录
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}