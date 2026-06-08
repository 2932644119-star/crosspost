import type { PreviewRenderer, PlatformId } from "@crosspost/core";
import { previewRenderer as wechatPreview } from "@adapters/wechat/preview";
import { previewRenderer as zhihuPreview } from "@adapters/zhihu/preview";

const registry: Record<string, PreviewRenderer> = {
  wechat: wechatPreview,
  zhihu: zhihuPreview,
};

export function getPreviewRenderer(platformId: PlatformId): PreviewRenderer | undefined {
  return registry[platformId];
}

export const supportedPlatforms: { id: PlatformId; name: string }[] = [
  { id: "wechat", name: "微信公众号" },
  { id: "zhihu", name: "知乎" },
];