import React, { useState, useEffect, useCallback } from "react";
import { Editor } from "./editor/Editor";
import { PreviewPanel } from "./preview/PreviewPanel";
import { api, createSSEStream, type Platform, type PublishProgress, type Article } from "./lib/api";

export default function App() {
  const [markdown, setMarkdown] = useState("");
  const [articleId, setArticleId] = useState<string | null>(null);
  const [articleTitle, setArticleTitle] = useState("未命名");
  const [saveStatus, setSaveStatus] = useState("saved");
  const [myArticles, setMyArticles] = useState<Article[]>([]);
  const [scheduledTime, setScheduledTime] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [publishHistory, setPublishHistory] = useState<any[]>([]);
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
  const [loginPhone, setLoginPhone] = useState("");
  const [loginSmsCode, setLoginSmsCode] = useState("");
  const [smsSent, setSmsSent] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [qrPolling, setQrPolling] = useState(false);

  const refreshPlatforms = useCallback(async () => {
    const res = await api.platforms.list();
    setPlatforms(res.platforms);
  }, []);

  useEffect(() => { refreshPlatforms(); }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.articles.list();
        if (res.articles && res.articles.length > 0) {
          const last = res.articles[res.articles.length - 1];
          setArticleId(last.id);
          setArticleTitle(last.title || "未命名");
          setMarkdown(last.content || "");
          setMyArticles(res.articles);
          return;
        }
      } catch {}
      try {
        const article = await api.articles.create({ title: "未命名草稿", content: "" });
        setArticleId(article.id);
        setMyArticles([article]);
      } catch {}
    })();
  }, []);

  const loadArticles = useCallback(async () => {
    try { const res = await api.articles.list(); setMyArticles(res.articles || []); } catch {}
  }, []);

  const handleSwitchArticle = useCallback(async (id: string) => {
    try {
      const article = await api.articles.get(id);
      setArticleId(article.id);
      setArticleTitle(article.title || "未命名");
      setMarkdown(article.content || "");
      setSaveStatus("saved");
    } catch {}
  }, []);

  const handleDeleteArticle = useCallback(async (id: string) => {
    if (!confirm("确定删除这篇文章？")) return;
    try {
      await api.articles.delete(id);
      if (articleId === id) { setArticleId(null); setMarkdown(""); setArticleTitle("未命名"); }
      loadArticles();
    } catch {}
  }, [articleId, loadArticles]);

  const handleNewArticle = useCallback(async () => {
    setSaveStatus("saving");
    const article = await api.articles.create({ title: "新建文章", content: markdown });
    setArticleId(article.id);
    setArticleTitle("新建文章");
    setSaveStatus("saved");
    loadArticles();
  }, [markdown, loadArticles]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/articles/-/history");
      const data = await res.json();
      setPublishHistory(data.history || []);
    } catch {}
  }, []);

  const handlePublish = useCallback(async () => {
    if (!articleId) {
      const article = await api.articles.create({ title: articleTitle || "未命名", content: markdown });
      setArticleId(article.id);
      const res = await fetch("/api/articles/" + article.id + "/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platforms: Array.from(selectedPlatforms), scheduledAt: scheduledTime || undefined }),
      }).then(r => r.json());
      setIsPublishing(true);
      setPublishProgress(new Map());
      createSSEStream(article.id, res.publishId,
        (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
        () => setIsPublishing(false));
      return;
    }
    setIsPublishing(true);
    setPublishProgress(new Map());
    const res = await fetch("/api/articles/" + articleId + "/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platforms: Array.from(selectedPlatforms), scheduledAt: scheduledTime || undefined }),
      }).then(r => r.json());
    createSSEStream(articleId, res.publishId,
      (p) => setPublishProgress((prev) => new Map(prev).set(p.platformId, p)),
      () => setIsPublishing(false));
  }, [articleId, markdown, selectedPlatforms, scheduledTime]);

  const needsPassword = (pid: string) => pid === "csdn" || pid === "juejin";
  const needsQrCode = (pid: string) => pid === "wechat";
  const needsCookie = (pid: string) => pid === "zhihu" || pid === "weibo";
  const needsPhone = (pid: string) => pid === "xiaohongshu" || pid === "bilibili";

  const openLogin = (pid: string) => { setShowLogin(pid); setLoginUser(""); setLoginPass(""); setLoginCookie(""); setLoginError(""); setQrUrl(""); setQrPolling(false); setLoginPhone(""); setLoginSmsCode(""); setSmsSent(false); if (pid === "wechat") { setQrUrl("/api/platforms/wechat/qrcode?t=" + Date.now()); setQrPolling(true); } };

  const handleLogin = useCallback(async () => {
    if (!showLogin) return;
    setLoginError("");

    try {
      if (needsQrCode(showLogin)) { return; } else if (needsPassword(showLogin)) {
        await api.platforms.login(showLogin, "password", { username: loginUser, password: loginPass });
      } else if (needsPhone(showLogin)) {
        if (!smsSent) {
          setLoginError("");
          await api.platforms.login(showLogin, "sms_send", { phone: loginPhone });
          setSmsSent(true);
          setLoginError("验证码已发送，请查收短信");
          return;
        } else {
          await api.platforms.login(showLogin, "sms_verify", { code: loginSmsCode });
          setShowLogin(null);
          setSmsSent(false);
          await refreshPlatforms();
          return;
        }
      } else {
        await api.platforms.login(showLogin, "cookie", { cookie: loginCookie });
      }

      setShowLogin(null);
      await refreshPlatforms();
    } catch (err: any) {
      setLoginError(err.message);
    }
  }, [showLogin, loginUser, loginPass, loginCookie, loginPhone, loginSmsCode, smsSent, refreshPlatforms]);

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

  const platformIcon = (pid: string) => {
    const urls: Record<string, string> = {
      wechat: "https://cdn.simpleicons.org/wechat/07C160",
      zhihu: "https://cdn.simpleicons.org/zhihu/0066FF",
      csdn: "https://cdn.simpleicons.org/csdn/FC5531",
      juejin: "https://cdn.simpleicons.org/juejin/1E80FF",
      weibo: "https://cdn.simpleicons.org/sinaweibo/E6162D",
      xiaohongshu: "https://cdn.simpleicons.org/xiaohongshu/FF2442",
      bilibili: "https://cdn.simpleicons.org/bilibili/00A1D6",
    };
    return urls[pid] || "";
  };

  return (
    <div className="flex h-screen">
      <aside className="w-56 bg-white border-r border-gray-200 p-4 flex flex-col gap-2 shrink-0">
        <h1 className="text-lg font-bold text-gray-800">Crosspost</h1>
        <button onClick={handleNewArticle} className="text-left px-3 py-2 rounded hover:bg-gray-100 text-sm">+ 新建文章</button>
        <hr className="my-2" />
        <div className="flex-1 overflow-y-auto min-h-0">
          <h2 className="text-xs font-semibold text-gray-500 uppercase mb-2">我的文章</h2>
          {myArticles.length === 0 ? (
            <p className="text-xs text-gray-400">暂无文章</p>
          ) : (
            <div className="flex flex-col gap-0.5">
              {myArticles.map((art) => (
                <div key={art.id} className={"group flex items-center justify-between px-2 py-1.5 rounded text-xs cursor-pointer " + (art.id === articleId ? "bg-blue-50 text-blue-700" : "hover:bg-gray-50 text-gray-700")}>
                  <span onClick={() => handleSwitchArticle(art.id)} className="flex-1 truncate mr-1">{art.title || "未命名"}</span>
                  <button onClick={(e) => { e.stopPropagation(); handleDeleteArticle(art.id); }} className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-600 shrink-0">X</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <hr className="my-2" />
        <h2 className="text-xs font-semibold text-gray-500 uppercase">平台登录</h2>
        {platforms.map((p) => (
          <div key={p.id} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5">
              <img src={platformIcon(p.id)} alt="" className="w-[18px] h-[18px] flex-shrink-0 rounded-sm" />
              <span className={`w-2 h-2 rounded-full ${p.isLoggedIn ? "bg-green-500" : "bg-gray-300"}`} />
              {p.name}
            </span>
            <button onClick={() => openLogin(p.id)} className="text-xs text-blue-500 hover:underline">
              {p.isLoggedIn ? "更换" : "登录"}
            </button>
          </div>
        ))}
        <hr className="my-2" />
        <button onClick={() => { setShowHistory(true); fetchHistory(); }} className="px-4 py-2 rounded text-sm font-medium text-[#525252] bg-[#f5f5f5] hover:bg-[#e5e5e5] mb-1">
          发布历史
        </button>
        <button onClick={() => setShowPublish(!showPublish)} disabled={isPublishing}
          className={`px-4 py-2 rounded text-sm font-medium text-white ${isPublishing ? "bg-gray-400" : "bg-blue-500 hover:bg-blue-600"}`}>
          {isPublishing ? "发布中..." : "发布"}
        </button>
      </aside>

      <main className="flex-1 p-4 overflow-hidden flex flex-col gap-3">
        <div className="flex items-center gap-3 shrink-0">
          <input value={articleTitle} onChange={(e) => { setArticleTitle(e.target.value); setSaveStatus("unsaved"); }} className="text-xl font-bold border-none outline-none bg-transparent text-[#171717] placeholder-[#a3a3a3] flex-1" placeholder="文章标题..." />
          <span className={"text-xs px-2 py-1 rounded-full shrink-0 " + (saveStatus === "saved" ? "bg-[#dcfce7] text-[#16a34a]" : saveStatus === "saving" ? "bg-[#fef9c3] text-[#ca8a04]" : "bg-[#fef2f2] text-[#dc2626]")}>{saveStatus === "saved" ? "已保存" : saveStatus === "saving" ? "保存中..." : "未保存"}</span>
        </div>
        <div className="flex-1 overflow-hidden flex gap-4">
        <div className="flex-1 overflow-y-auto">
          <Editor articleId={articleId} onChange={setMarkdown} onSaveState={setSaveStatus} />
        </div>
        <div className="w-[420px] shrink-0 overflow-y-auto flex flex-col gap-3">
          <PreviewPanel markdown={markdown} />
          {publishProgress.size > 0 && (
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <h3 className="text-sm font-semibold mb-2">发布进度</h3>
              {Array.from(publishProgress.entries()).map(([pid, p]) => (
                <div key={pid} className="mb-2">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="flex items-center gap-1.5"><img src={platformIcon(pid)} alt="" className="w-[16px] h-[16px] flex-shrink-0 rounded-sm" />{platformName(pid)}</span>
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
        </div>
      </main>

      {/* History dialog */}
      {showHistory && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowHistory(false)}>
          <div className="bg-white rounded-lg p-6 w-[560px] max-h-[80vh] shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-bold">发布历史</h2>
              <button onClick={() => setShowHistory(false)} className="text-gray-400 hover:text-gray-600 text-xl">&times;</button>
            </div>
            <div className="overflow-y-auto max-h-[60vh]">
              {publishHistory.length === 0 ? (
                <p className="text-gray-400 text-sm py-8 text-center">暂无发布记录</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500 border-b">
                      <th className="pb-2 font-medium">文章</th>
                      <th className="pb-2 font-medium">平台</th>
                      <th className="pb-2 font-medium">状态</th>
                      <th className="pb-2 font-medium">时间</th>
                      <th className="pb-2 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {publishHistory.map((h: any, i: number) => (
                      <tr key={i} className="border-b border-gray-50">
                        <td className="py-2 pr-2 max-w-[160px] truncate text-gray-800">{h.articleTitle || "(已删除)"}</td>
                        <td className="py-2 pr-2">{platformName(h.platformId)}</td>
                        <td className="py-2 pr-2">
                          <span className={"text-xs px-1.5 py-0.5 rounded " + (h.status === "published" ? "bg-green-50 text-green-600" : h.status === "failed" ? "bg-red-50 text-red-600" : h.status === "scheduled" ? "bg-blue-50 text-blue-600" : "bg-gray-50 text-gray-500")}>
                            {h.status === "published" ? "成功" : h.status === "failed" ? "失败" : h.status === "scheduled" ? "已定时" : h.status}
                          </span>
                        </td>
                        <td className="py-2 pr-2 text-gray-400 text-xs whitespace-nowrap">{h.publishedAt ? new Date(h.publishedAt).toLocaleString("zh-CN") : "-"}</td>
                        <td className="py-2">
                          {h.publishUrl ? (
                            <a href={h.publishUrl} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline text-xs mr-2">查看</a>
                          ) : null}
                          <button onClick={() => { setSelectedPlatforms(new Set([h.platformId])); setShowHistory(false); setShowPublish(true); }} className="text-green-500 hover:underline text-xs">重发</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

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
                <span className="flex-1 flex items-center gap-1.5"><img src={platformIcon(p.id)} alt="" className="w-[18px] h-[18px] flex-shrink-0 rounded-sm" />{p.name}</span>
                {!p.isLoggedIn && <span className="text-xs text-orange-500">未登录</span>}
              </label>
            ))}
            <div className="mt-3">
              <label className="text-xs text-gray-500 block mb-1">定时发布（可选）</label>
              <input type="datetime-local" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className="w-full border rounded p-2 text-sm mb-2" />
            </div>
            <button onClick={() => { setShowPublish(false); handlePublish(); }} disabled={selectedPlatforms.size === 0}
              className="mt-2 w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:bg-gray-300">
              {scheduledTime ? "定时发布" : "确认发布"}
            </button>
          </div>
        </div>
      )}

      {/* Login dialog */}
      {showLogin && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => { setShowLogin(null); setQrPolling(false); }}>
          <div className="bg-white rounded-lg p-6 w-96 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold mb-2 flex items-center gap-2"><img src={platformIcon(showLogin || "")} alt="" className="w-[20px] h-[20px] flex-shrink-0 rounded-sm" />{platformName(showLogin)} 登录</h2>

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

            {/* Phone/SMS fields (Xiaohongshu/Bilibili) */}
            {!qrUrl && needsPhone(showLogin) && (
              <>
                <input value={loginPhone} onChange={(e) => { setLoginPhone(e.target.value); setSmsSent(false); }} placeholder="手机号" disabled={smsSent} className="w-full border rounded p-2 mb-2 text-sm" />
                {smsSent && (
                  <input value={loginSmsCode} onChange={(e) => setLoginSmsCode(e.target.value)} placeholder="验证码" className="w-full border rounded p-2 mb-2 text-sm" />
                )}
              </>
            )}

            {/* Cookie field (Zhihu/Weibo) or optional for WeChat */}
            {!qrUrl && needsCookie(showLogin) && (
              <>
                
                <textarea value={loginCookie} onChange={(e) => setLoginCookie(e.target.value)}
                  placeholder="粘贴 Cookie..." className="w-full h-20 border rounded p-2 text-xs font-mono mb-2" />
              </>
            )}

            {loginError && <p className="text-red-500 text-sm mb-2">{loginError}</p>}

            {!qrUrl && (
              <div className="flex gap-2 mt-2">
                <button onClick={() => setShowLogin(null)} className="flex-1 px-3 py-2 border rounded text-sm">取消</button>
                <button onClick={handleLogin} className="flex-1 px-3 py-2 bg-blue-500 text-white rounded text-sm">{needsPhone(showLogin) ? (smsSent ? "验证并登录" : "发送验证码") : "登录"}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}