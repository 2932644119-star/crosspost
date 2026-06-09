import type { PlatformAdapter, PlatformId } from "@crosspost/core";
import { wechatAdapter } from "../../../adapters/wechat/index.js";
import { zhihuAdapter } from "../../../adapters/zhihu/index.js";
import { adapter as csdnAdapter } from "../../../adapters/csdn/index.js";
import { adapter as juejinAdapter } from "../../../adapters/juejin/index.js";
import { adapter as weiboAdapter } from "../../../adapters/weibo/index.js";
import { adapter as xiaohongshuAdapter } from "../../../adapters/xiaohongshu/index.js";
import { adapter as bilibiliAdapter } from "../../../adapters/bilibili/index.js";

const registry = new Map<PlatformId, PlatformAdapter>();
registry.set(wechatAdapter.platformId, wechatAdapter);
registry.set(zhihuAdapter.platformId, zhihuAdapter);
registry.set(csdnAdapter.platformId, csdnAdapter);
registry.set(juejinAdapter.platformId, juejinAdapter);
registry.set(weiboAdapter.platformId, weiboAdapter);
registry.set(xiaohongshuAdapter.platformId, xiaohongshuAdapter);
registry.set(bilibiliAdapter.platformId, bilibiliAdapter);

export function getAdapter(platformId: PlatformId): PlatformAdapter | undefined { return registry.get(platformId); }
export function listAdapters(): PlatformAdapter[] { return Array.from(registry.values()); }