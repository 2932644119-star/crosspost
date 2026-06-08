import type { AdapterCapabilities } from "@crosspost/core";

export const ZHIHU_CAPABILITIES: AdapterCapabilities = {
  supportsCodeHighlight: true,
  supportsMath: true,
  supportsMermaid: false,
  supportsTables: true,
  maxImageWidth: 800,
};