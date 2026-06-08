import type { PlatformAdapter, PlatformId } from "@crosspost/core";
import { wechatAdapter } from "../../../adapters/wechat/index.js";
import { zhihuAdapter } from "../../../adapters/zhihu/index.js";

const registry = new Map<PlatformId, PlatformAdapter>();

registry.set(wechatAdapter.platformId, wechatAdapter);
registry.set(zhihuAdapter.platformId, zhihuAdapter);

export function getAdapter(platformId: PlatformId): PlatformAdapter | undefined {
  return registry.get(platformId);
}

export function listAdapters(): PlatformAdapter[] {
  return Array.from(registry.values());
}