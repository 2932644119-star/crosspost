import React, { useEffect, useRef, useCallback } from "react";
import { Editor as MilkEditor, rootCtx, defaultValueCtx } from "@milkdown/kit/core";
import { Crepe } from "@milkdown/crepe";
import { Milkdown, MilkdownProvider, useEditor } from "@milkdown/react";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { api } from "../lib/api";

import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";

interface MilkdownEditorProps {
  articleId?: string | null;
  onChange?: (markdown: string) => void;
}

const MilkdownEditor: React.FC<MilkdownEditorProps> = ({ articleId, onChange }) => {
  const lastSaved = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const autoSave = useCallback(async (md: string) => {
    if (md === lastSaved.current) return;
    if (!articleId) return;
    lastSaved.current = md;
    try {
      await api.articles.update(articleId, { content: md });
    } catch {}
  }, [articleId]);

  useEditor((root) => {
    return MilkEditor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root);
        ctx.set(defaultValueCtx, "# 开始写作\n\n在这里编写你的 Markdown 内容...");
        const listenerManager = ctx.get(listenerCtx);
        listenerManager.markdownUpdated((_, markdown) => {
          onChange?.(markdown);
          // Debounced auto-save
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => autoSave(markdown), 2000);
        });
      })
      .use(Crepe)
      .use(listener);
  }, []);

  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  return <Milkdown />;
};

interface EditorProps {
  articleId?: string | null;
  onChange?: (markdown: string) => void;
}

export const Editor: React.FC<EditorProps> = ({ articleId, onChange }) => {
  return (
    <MilkdownProvider>
      <div className="max-w-4xl mx-auto">
        <MilkdownEditor articleId={articleId} onChange={onChange} />
      </div>
    </MilkdownProvider>
  );
};