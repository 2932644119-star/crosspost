import type { PreviewRenderer, PlatformId } from "@crosspost/core";
import { previewRenderer as wechatPreview } from "@adapters/wechat/preview";
import { previewRenderer as zhihuPreview } from "@adapters/zhihu/preview";
import { previewRenderer as csdnPreview } from "@adapters/csdn/preview";
import { previewRenderer as juejinPreview } from "@adapters/juejin/preview";
import { previewRenderer as weiboPreview } from "@adapters/weibo/preview";
import { previewRenderer as xhsPreview } from "@adapters/xiaohongshu/preview";
import { previewRenderer as bilibiliPreview } from "@adapters/bilibili/preview";

const registry: Record<string, PreviewRenderer> = {
  wechat: wechatPreview, zhihu: zhihuPreview, csdn: csdnPreview, juejin: juejinPreview, weibo: weiboPreview,
  xiaohongshu: xhsPreview,
  bilibili: bilibiliPreview,
};

export function getPreviewRenderer(platformId: PlatformId): PreviewRenderer | undefined { return registry[platformId]; }

export const supportedPlatforms: { id: PlatformId; name: string }[] = [
  { id: "wechat", name: "微信公众号" }, { id: "zhihu", name: "知乎" }, { id: "csdn", name: "CSDN" },
  { id: "juejin", name: "掘金" }, { id: "weibo", name: "微博" }, { id: "xiaohongshu", name: "小红书" },
  { id: "bilibili" as PlatformId, name: "B站" },
];