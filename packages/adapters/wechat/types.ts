import type { AdapterCapabilities } from "@crosspost/core";

export const WECHAT_CAPABILITIES: AdapterCapabilities = {
  supportsCodeHighlight: false,
  supportsMath: false,
  supportsMermaid: false,
  supportsTables: true,
  maxImageWidth: 600,
};