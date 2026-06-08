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

  // Login dialog state
  const [showLogin, setShowLogin] = useState<string | null>(null);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginCookie, setLoginCookie] = useState("");
  const [loginError, setLoginError] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [qrPolling, setQrPolling] = useState(false);

  const refreshPlatforms = useCallback(async () => {
    const res = await api.platforms.list();
    setPlatforms(res.platforms);
  }, []);

  useEffect(() => { refreshPlatforms(); }, []);

  const handleNewArticle = useCallback(async () => {
    const article = await api.articles.create({ title: "新建文章", content: markdown });
    setArticleId(article.id);
  }, [markdown]);

  const handlePublish = useCallback(async () => {
    if (!articleId) {
      const article = await api.articles.create({ title: "未命名", content: markdown });
      setArticleId(article.id);
      const res = await api.articles.publish(article.id, Array.from(selectedPlatforms));
      setIsPublishing(true);
      setPublishProgress(new Map());
      createSSEStream(article.id, res.publishId,
        (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
        () => setIsPublishing(false));
      return;
    }
    setIsPublishing(true);
    setPublishProgress(new Map());
    const res = await api.articles.publish(articleId, Array.from(selectedPlatforms));
    createSSEStream(articleId, res.publishId,
      (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
      () => setIsPublishing(false));
  }, [articleId, markdown, selectedPlatforms]);

  const needsPassword = (pid: string) => pid === "csdn" || pid === "juejin";
  const needsQrCode = (pid: string) => pid === "wechat";
  const needsCookie = (pid: string) => pid === "zhihu" || pid === "weibo";

  const openLogin = (pid: string) => {
    setShowLogin(pid);
    setLoginUser(""); setLoginPass(""); setLoginCookie("");
    setLoginError(""); setQrUrl(""); setQrPolling(false);
  };

  const handleLogin = useCallback(async () => {
    if (!showLogin) return;
    setLoginError("");

    try {
      if (needsQrCode(showLogin)) {
        // WeChat: use cookie or QR
        if (loginCookie) {
          await api.platforms.login(showLogin, "cookie", { cookie: loginCookie });
        } else {
          // Start QR login
          const res = await fetch(`/api/platforms/${showLogin}/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: "qrcode", data: {} }),
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error);
          }
          // Show QR code image
          setQrUrl(`/api/platforms/${showLogin}/qrcode?t=${Date.now()}`);
          setQrPolling(true);
          return; // Don't close dialog — wait for scan
        }
      } else if (needsPassword(showLogin)) {
        await api.platforms.login(showLogin, "password", { username: loginUser, password: loginPass });
      } else {
        await api.platforms.login(showLogin, "cookie", { cookie: loginCookie });
      }

      setShowLogin(null);
      await refreshPlatforms();
    } catch (err: any) {
      setLoginError(err.message);
    }
  }, [showLogin, loginUser, loginPass, loginCookie, refreshPlatforms]);

  // Poll QR login status
  useEffect(() => {
    if (!qrPolling || !showLogin) return;
    const interval = setInterval(async () => {
      try {
        const status = await api.platforms.status(showLogin);
        if (status.isLoggedIn) {
          setQrPolling(false);
          setShowLogin(null);
          setQrUrl("");
          await refreshPlatforms();
        }
      } catch {}
    }, 2000);
    return () => clearInterval(interval);
  }, [qrPolling, showLogin, refreshPlatforms]);

  const platformName = (pid: string) => platforms.find((p) => p.id === pid)?.name || pid;

  return (
    <div className="flex h-screen">
      <aside className="w-56 bg-white border-r border-gray-200 p-4 flex flex-col gap-2 shrink-0">
        <h1 className="text-lg font-bold text-gray-800">Crosspost</h1>
        <button onClick={handleNewArticle} className="text-left px-3 py-2 rounded hover:bg-gray-100 text-sm">+ 新建文章</button>
        <hr className="my-2" />
        <h2 className="text-xs font-semibold text-gray-500 uppercase">平台登录</h2>
        {platforms.map((p) => (
          <div key={p.id} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${p.isLoggedIn ? "bg-green-500" : "bg-gray-300"}`} />
              {p.name}
            </span>
            <button onClick={() => openLogin(p.id)} className="text-xs text-blue-500 hover:underline">
              {p.isLoggedIn ? "更换" : "登录"}
            </button>
          </div>
        ))}
        <hr className="my-2" />
        <button onClick={() => setShowPublish(!showPublish)} disabled={isPublishing}
          className={`px-4 py-2 rounded text-sm font-medium text-white ${isPublishing ? "bg-gray-400" : "bg-blue-500 hover:bg-blue-600"}`}>
          {isPublishing ? "发布中..." : "发布"}
        </button>
      </aside>

      <main className="flex-1 p-4 overflow-hidden flex gap-4">
        <div className="flex-1 overflow-y-auto">
          <Editor articleId={articleId} onChange={setMarkdown} />
        </div>
        <div className="w-[420px] shrink-0 overflow-y-auto flex flex-col gap-3">
          <PreviewPanel markdown={markdown} />
          {publishProgress.size > 0 && (
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <h3 className="text-sm font-semibold mb-2">发布进度</h3>
              {Array.from(publishProgress.entries()).map(([pid, p]) => (
                <div key={pid} className="mb-2">
                  <div className="flex justify-between text-xs mb-1">
                    <span>{platformName(pid)}</span>
                    <span className={p.phase === "error" ? "text-red-500" : "text-gray-500"}>{p.message}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div className={`h-2 rounded-full transition-all ${p.phase === "error" ? "bg-red-400" : p.phase === "done" ? "bg-green-400" : "bg-blue-400"}`}
                      style={{ width: `${p.percent}%` }} />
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
                <input type="checkbox" checked={selectedPlatforms.has(p.id)}
                  onChange={(e) => { const n = new Set(selectedPlatforms); e.target.checked ? n.add(p.id) : n.delete(p.id); setSelectedPlatforms(n); }}
                  disabled={!p.isLoggedIn} />
                <span className="flex-1">{p.name}</span>
                {!p.isLoggedIn && <span className="text-xs text-orange-500">未登录</span>}
              </label>
            ))}
            <button onClick={() => { setShowPublish(false); handlePublish(); }} disabled={selectedPlatforms.size === 0}
              className="mt-4 w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:bg-gray-300">
              确认发布
            </button>
          </div>
        </div>
      )}

      {/* Login dialog */}
      {showLogin && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => { setShowLogin(null); setQrPolling(false); }}>
          <div className="bg-white rounded-lg p-6 w-96 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-2">{platformName(showLogin)} 登录</h2>

            {/* QR code display */}
            {qrUrl && (
              <div className="text-center py-4">
                <p className="text-sm text-gray-500 mb-2">请用微信扫描二维码</p>
                <img src={qrUrl} alt="QR Code" className="mx-auto border rounded" style={{ width: 200, height: 200 }} />
                <p className="text-xs text-gray-400 mt-2">等待扫码中...</p>
                <button onClick={() => { setQrPolling(false); setQrUrl(""); }}
                  className="mt-2 text-sm text-blue-500 hover:underline">取消</button>
              </div>
            )}

            {/* Password fields (CSDN/Juejin) */}
            {!qrUrl && needsPassword(showLogin) && (
              <>
                <input value={loginUser} onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="账号 / 手机号 / 邮箱" className="w-full border rounded p-2 mb-2 text-sm" />
                <input value={loginPass} onChange={(e) => setLoginPass(e.target.value)}
                  type="password" placeholder="密码" className="w-full border rounded p-2 mb-2 text-sm" />
              </>
            )}

            {/* Cookie field (Zhihu/Weibo) or optional for WeChat */}
            {!qrUrl && (needsCookie(showLogin) || needsQrCode(showLogin)) && (
              <>
                {needsQrCode(showLogin) && <p className="text-xs text-gray-400 mb-2">粘贴 Cookie 快速登录，或留空使用扫码</p>}
                <textarea value={loginCookie} onChange={(e) => setLoginCookie(e.target.value)}
                  placeholder="粘贴 Cookie..." className="w-full h-20 border rounded p-2 text-xs font-mono mb-2" />
              </>
            )}

            {loginError && <p className="text-red-500 text-sm mb-2">{loginError}</p>}

            {!qrUrl && (
              <div className="flex gap-2 mt-2">
                <button onClick={() => setShowLogin(null)} className="flex-1 px-3 py-2 border rounded text-sm">取消</button>
                <button onClick={handleLogin} className="flex-1 px-3 py-2 bg-blue-500 text-white rounded text-sm">登录</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}