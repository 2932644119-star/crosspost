import type { AdapterCapabilities } from "@crosspost/core";

export const ZHIHU_CAPABILITIES: AdapterCapabilities = {
  supportsCodeHighlight: true,
  supportsMath: true,
  supportsMermaid: false,
  supportsTables: true,
  maxImageWidth: 800,
};

export interface ZhihuDraftResponse {
  id: string;
  slug: string;
  title: string;
  url: string;
}

export interface ZhihuImageResponse {
  url: string;
  original_url: string;
  watermark_url: string;
}