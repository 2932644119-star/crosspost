import React, { useEffect } from "react";
import { Editor as MilkEditor, rootCtx, defaultValueCtx } from "@milkdown/kit/core";
import { Crepe } from "@milkdown/crepe";
import { Milkdown, MilkdownProvider, useEditor } from "@milkdown/react";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";

import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";

interface MilkdownEditorProps {
  onChange?: (markdown: string) => void;
}

const MilkdownEditor: React.FC<MilkdownEditorProps> = ({ onChange }) => {
  useEditor((root) => {
    return MilkEditor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root);
        ctx.set(defaultValueCtx, "# 开始写作\n\n在这里编写你的 Markdown 内容...");
        const listenerManager = ctx.get(listenerCtx);
        listenerManager.markdownUpdated((_, markdown) => {
          onChange?.(markdown);
        });
      })
      .use(Crepe)
      .use(listener);
  }, []);

  return <Milkdown />;
};

interface EditorProps {
  onChange?: (markdown: string) => void;
}

export const Editor: React.FC<EditorProps> = ({ onChange }) => {
  return (
    <MilkdownProvider>
      <div className="max-w-4xl mx-auto">
        <MilkdownEditor onChange={onChange} />
      </div>
    </MilkdownProvider>
  );
};