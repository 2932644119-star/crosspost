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
    <div className="card h-full flex flex-col overflow-hidden p-0">
      <div className="flex gap-0 border-b border-[#e5e5e5] mb-0">
        {supportedPlatforms.map((p) => (
          <button
            key={p.id}
            onClick={() => setActivePlatform(p.id)}
            className={`preview-tab ${activePlatform === p.id ? "active" : ""}`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto bg-white rounded-b-lg p-4"
      />
    </div>
  );
};