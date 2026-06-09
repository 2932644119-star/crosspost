import type { PreviewRenderer } from "@crosspost/core";

function md2html(md: string): string {
  return md
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" style="max-width:100%;height:auto" />')
    .split(/\n\n+/).map(b => b.match(/^<(h[1-3]|pre|img)/) ? b : '<p>' + b.replace(/\n/g, '<br>') + '</p>').join('');
}

export const previewRenderer: PreviewRenderer = (md, el) => {
  el.innerHTML = '<div class="bili-preview" style="max-width:800px;padding:20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.8;color:#222"><h1 style="font-size:22px;font-weight:700;border-bottom:1px solid #e8e8e8;padding-bottom:12px">B站专栏预览</h1>' + md2html(md) + '</div>';
};