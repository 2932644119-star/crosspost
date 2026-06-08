import type { PreviewRenderer } from "@crosspost/core";

function md2html(md: string): string {
  return md
    .replace(/^### (.+)\$/gm, '<h3>\</h3>')
    .replace(/^## (.+)\$/gm, '<h2>\</h2>')
    .replace(/^# (.+)\$/gm, '<h1>\</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>\</strong>')
    .replace(/([^]+)/g, '<code>\</code>')
    .replace(/`(\w*)\n([\s\S]*?)`/g, '<pre><code>\</code></pre>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="\">\</a>')
    .split(/\n\n+/).map(b => b.match(/^<(h[1-3]|pre)/) ? b : '<p>'+b.replace(/\n/g,'<br>')+'</p>').join('');
}
export const previewRenderer: PreviewRenderer = (md, el) => { el.innerHTML = '<div style="max-width:700px;padding:16px;font-family:sans-serif">'+md2html(md)+'</div>'; };