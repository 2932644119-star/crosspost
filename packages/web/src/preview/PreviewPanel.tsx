import React, { useEffect, useRef, useState } from "react";
import type { PlatformId } from "@crosspost/core";
import { getPreviewRenderer, supportedPlatforms } from "./previewRegistry";

interface PreviewPanelProps {
  markdown: string;
}

export const PreviewPanel: React.FC<PreviewPanelProps> = ({ markdown }) => {
  const [activePlatform, setActivePlatform] = useState<PlatformId>("wechat");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const renderer = getPreviewRenderer(activePlatform);
    if (renderer) {
      renderer(markdown, containerRef.current);
    } else {
      containerRef.current.innerHTML = "<p class='text-gray-400'>此平台暂不支持预览</p>";
    }
  }, [markdown, activePlatform]);

  return (
    <div className="h-full flex flex-col">
      <div className="flex gap-1 border-b border-gray-200 mb-3">
        {supportedPlatforms.map((p) => (
          <button
            key={p.id}
            onClick={() => setActivePlatform(p.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activePlatform === p.id
                ? "border-blue-500 text-blue-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto bg-white border border-gray-200 rounded-lg p-4"
      />
    </div>
  );
};