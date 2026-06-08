import type { PreviewRenderer } from "@crosspost/core";

function simpleMarkdownToHtml(md: string): string {
  let html = md
    // Headings
    .replace(/^### (.+)$/gm, '<h3 style="font-size:16px;font-weight:700;margin:16px 0 8px">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 style="font-size:18px;font-weight:700;margin:20px 0 10px">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1 style="font-size:20px;font-weight:700;margin:24px 0 12px">$1</h1>')
    // Bold and italic
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code style="background:#f0f0f0;padding:2px 6px;border-radius:3px;font-size:14px">$1</code>')
    // Code blocks → styled div (WeChat doesn't support real code highlighting)
    .replace(/```(\w*)\n([\s\S]*?)```/g, (_: string, lang: string, code: string) => {
      const escaped = code.trim().replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `<pre style="background:#282c34;color:#abb2bf;padding:12px;border-radius:6px;overflow-x:auto;font-size:13px;line-height:1.5"><code>${escaped}</code></pre>`;
    })
    // Horizontal rules
    .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid #e0e0e0;margin:20px 0">')
    // Blockquotes
    .replace(/^> (.+)$/gm, '<blockquote style="border-left:4px solid #07c160;padding:8px 16px;margin:12px 0;background:#f6f6f6;color:#666">$1</blockquote>')
    // Images
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" style="max-width:100%;border-radius:4px;margin:8px 0">')
    // Links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" style="color:#576b95;text-decoration:none">$1</a>')
    // Line breaks: double newline → paragraph, single → <br>
    .split(/\n\n+/)
    .map(block => {
      if (block.match(/^<(h[1-3]|pre|hr|blockquote|img)/)) return block;
      return `<p style="margin:8px 0;line-height:1.8;font-size:15px;color:#333">${block.replace(/\n/g, '<br>')}</p>`;
    })
    .join('\n');

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;max-width:600px;padding:16px">${html}</div>`;
}

export const previewRenderer: PreviewRenderer = (markdown: string, container: HTMLElement) => {
  container.innerHTML = simpleMarkdownToHtml(markdown);
};