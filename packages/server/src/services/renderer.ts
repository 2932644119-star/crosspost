import type { PlatformAdapter, PlatformId, FallbackType } from "@crosspost/core";
import { getAdapter } from "./adapter-registry.js";

export interface RenderResult {
  platformContent: string;
  fallbackCount: number;
}

export async function renderForPlatform(
  markdown: string,
  platformId: PlatformId
): Promise<RenderResult> {
  const adapter = getAdapter(platformId);
  if (!adapter) {
    throw new Error(`Unknown platform: ${platformId}`);
  }

  const caps = adapter.capabilities;
  let content = markdown;
  let fallbackCount = 0;

  // For zhihu and other MD-native platforms, pass through
  if (caps.supportsCodeHighlight && caps.supportsMath && caps.supportsTables) {
    return { platformContent: content, fallbackCount: 0 };
  }

  // Apply fallback transformations for unsupported features
  // In a real impl, this would parse the markdown AST and selectively convert.
  // For now, we do regex-based detection and mark unsupported blocks.

  if (!caps.supportsCodeHighlight) {
    // Find code blocks and mark them for fallback
    content = content.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, lang, code) => {
      return `\n<!--FALLBACK:code-->\n\`\`\`${lang}\n${code}\n\`\`\`\n`;
    });
    fallbackCount += (content.match(/<!--FALLBACK:code-->/g) || []).length;
  }

  if (!caps.supportsMath) {
    content = content.replace(/\$\$([\s\S]*?)\$\$/g, "<!--FALLBACK:math-->$$\n$1\n$$");
    content = content.replace(/\$([^$]+)\$/g, "<!--FALLBACK:math-->$1$");
    fallbackCount += (content.match(/<!--FALLBACK:math-->/g) || []).length;
  }

  if (!caps.supportsMermaid) {
    content = content.replace(/```mermaid\n([\s\S]*?)```/g, "<!--FALLBACK:mermaid-->\n$1");
    fallbackCount += (content.match(/<!--FALLBACK:mermaid-->/g) || []).length;
  }

  return { platformContent: content, fallbackCount };
}