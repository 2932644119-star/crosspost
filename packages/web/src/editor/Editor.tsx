import React from "react";
import { Editor as MilkEditor, rootCtx, defaultValueCtx } from "@milkdown/kit/core";
import { Crepe } from "@milkdown/crepe";
import { Milkdown, MilkdownProvider, useEditor } from "@milkdown/react";

import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";

const MilkdownEditor: React.FC = () => {
  useEditor((root) => {
    return MilkEditor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root);
        ctx.set(defaultValueCtx, "# 开始写作\n\n在这里编写你的 Markdown 内容...");
      })
      .use(Crepe);
  }, []);

  return <Milkdown />;
};

export const Editor: React.FC = () => {
  return (
    <MilkdownProvider>
      <div className="max-w-4xl mx-auto">
        <MilkdownEditor />
      </div>
    </MilkdownProvider>
  );
};