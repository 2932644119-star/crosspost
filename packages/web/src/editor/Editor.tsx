import React, { useEffect, useRef, useCallback, useState } from "react";
import { api } from "../lib/api";

interface EditorProps {
  articleId?: string | null;
  onChange?: (markdown: string) => void;
  onSaveState?: (status: string) => void;
}

const DEFAULT_CONTENT = "";

// ── SVG icons ──
const icons: Record<string, JSX.Element> = {
  bold: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" /><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
    </svg>
  ),
  italic: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="19" y1="4" x2="10" y2="4" /><line x1="14" y1="20" x2="5" y2="20" /><line x1="15" y1="4" x2="9" y2="20" />
    </svg>
  ),
  strikethrough: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M17.5 12H6.5" /><path d="M16 6.5C16 4.5 13.5 3.5 12 3.5S8 4.5 8 6.5 10.5 8 12 8s4 1.5 4 4-2 3-3.5 3.5" />
    </svg>
  ),
  code: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" />
    </svg>
  ),
  quote: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M10 11h-2.23c-.21-1.67.28-3.5 1.55-4.78L7.43 5C5.42 7.34 5.22 10.54 6.42 13H10v5H3v-7zm9 0h-2.23c-.21-1.67.28-3.5 1.55-4.78L16.43 5C14.42 7.34 14.22 10.54 15.42 13H19v5h-7v-7z" /></svg>
  ),
  listUnordered: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" />
      <circle cx="3.5" cy="6" r="1.5" fill="currentColor" stroke="none" /><circle cx="3.5" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="3.5" cy="18" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  ),
  listOrdered: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="10" y1="6" x2="21" y2="6" /><line x1="10" y1="12" x2="21" y2="12" /><line x1="10" y1="18" x2="21" y2="18" />
      <text x="1" y="10" fontSize="10" fontWeight="bold" fill="currentColor" stroke="none">1</text>
      <text x="1" y="22" fontSize="10" fontWeight="bold" fill="currentColor" stroke="none">2</text>
    </svg>
  ),
  task: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" />
      <rect x="1.5" y="4.5" width="4" height="4" rx="1" /><rect x="1.5" y="10.5" width="4" height="4" rx="1" /><rect x="1.5" y="16.5" width="4" height="4" rx="1" />
    </svg>
  ),
  link: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  ),
  image: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" />
    </svg>
  ),
  divider: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <line x1="4" y1="12" x2="20" y2="12" />
    </svg>
  ),
};

interface ToolDef {
  label: string;
  icon: keyof typeof icons;
  before: string;
  after: string;
}

export const Editor: React.FC<EditorProps> = ({ articleId, onChange, onSaveState }) => {
  const [content, setContent] = useState(DEFAULT_CONTENT);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastSaved = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const autoSave = useCallback(async (md: string) => {
    if (md === lastSaved.current) return;
    if (!articleId) return;
    lastSaved.current = md;
    onSaveState?.("saving");
    try {
      await api.articles.update(articleId, { content: md });
      onSaveState?.("saved");
    } catch { onSaveState?.("unsaved"); }
  }, [articleId]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const md = e.target.value;
    setContent(md);
    onChange?.(md);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => autoSave(md), 2000);
  };

  const insertMarkdown = (before: string, after: string = "") => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = content.substring(start, end);
    const newText = content.substring(0, start) + before + selected + after + content.substring(end);
    setContent(newText);
    onChange?.(newText);
    setTimeout(() => {
      ta.focus();
      ta.selectionStart = start + before.length;
      ta.selectionEnd = start + before.length + selected.length;
    }, 0);
  };

  const toolButton = (tool: ToolDef) => (
    <button
      type="button"
      title={tool.label}
      onClick={() => insertMarkdown(tool.before, tool.after)}
      className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md hover:bg-white hover:shadow-sm text-gray-600 border border-transparent hover:border-gray-200 transition-colors"
    >
      {icons[tool.icon]}
      <span className="hidden sm:inline">{tool.label}</span>
    </button>
  );

  const groupStyles = "text-[10px] font-semibold text-gray-400 uppercase tracking-wider px-1 select-none";

  const groups: { name: string; tools: ToolDef[] }[] = [
    {
      name: "标题",
      tools: [
        { label: "一级标题", icon: "bold", before: "# " },
        { label: "二级标题", icon: "bold", before: "## " },
        { label: "三级标题", icon: "bold", before: "### " },
      ],
    },
    {
      name: "格式",
      tools: [
        { label: "粗体", icon: "bold", before: "**", after: "**" },
        { label: "斜体", icon: "italic", before: "*", after: "*" },
        { label: "删除线", icon: "strikethrough", before: "~~", after: "~~" },
        { label: "行内代码", icon: "code", before: "`", after: "`" },
      ],
    },
    {
      name: "区块",
      tools: [
        { label: "代码块", icon: "code", before: "\n```\n", after: "\n```\n" },
        { label: "引用", icon: "quote", before: "> " },
        { label: "分割线", icon: "divider", before: "\n---\n" },
      ],
    },
    {
      name: "列表",
      tools: [
        { label: "无序列表", icon: "listUnordered", before: "- " },
        { label: "有序列表", icon: "listOrdered", before: "1. " },
        { label: "待办事项", icon: "task", before: "- [ ] " },
      ],
    },
    {
      name: "媒体",
      tools: [
        { label: "链接", icon: "link", before: "[", after: "](url)" },
        { label: "图片", icon: "image", before: "![alt]", after: "(url)" },
      ],
    },
  ];

  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  return (
    <div className="flex flex-col h-full border rounded-lg bg-white shadow-sm overflow-hidden">
      {/* ── Toolbar ── */}
      <div className="flex items-center gap-0.5 px-3 py-1.5 bg-gray-50/80 border-b overflow-x-auto">
        {groups.map((group, gi) => (
          <React.Fragment key={group.name}>
            {gi > 0 && <span className="w-px h-5 bg-gray-200 mx-2 shrink-0" />}
            <span className={groupStyles}>{group.name}</span>
            {group.tools.map((tool, ti) => (
              <React.Fragment key={ti}>{toolButton(tool)}</React.Fragment>
            ))}
          </React.Fragment>
        ))}
      </div>

      {/* ── Editor area ── */}
      <textarea
        ref={textareaRef}
        value={content}
        onChange={handleChange}
        className="flex-1 w-full p-5 font-mono text-[15px] resize-none focus:outline-none leading-relaxed text-gray-800 placeholder:text-gray-300"
        placeholder="开始写作... 支持 Markdown 语法，或使用上方工具栏快捷插入"
        spellCheck={false}
      />
    </div>
  );
};