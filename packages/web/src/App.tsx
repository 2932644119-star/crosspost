import React, { useState } from "react";
import { Editor } from "./editor/Editor";
import { PreviewPanel } from "./preview/PreviewPanel";

export default function App() {
  const [markdown, setMarkdown] = useState("# 开始写作\n\n在这里编写你的 Markdown 内容...");

  return (
    <div className="flex h-screen">
      <aside className="w-56 bg-white border-r border-gray-200 p-4 flex flex-col gap-2 shrink-0">
        <h1 className="text-lg font-bold text-gray-800">Crosspost</h1>
        <button className="text-left px-3 py-2 rounded hover:bg-gray-100 text-sm">
          + 新建文章
        </button>
      </aside>
      <main className="flex-1 p-4 overflow-hidden flex gap-4">
        <div className="flex-1 overflow-y-auto">
          <Editor onChange={setMarkdown} />
        </div>
        <div className="w-[420px] shrink-0 overflow-y-auto">
          <PreviewPanel markdown={markdown} />
        </div>
      </main>
    </div>
  );
}