import { describe, it, expect } from "vitest";
import { getAdapter, listAdapters } from "../services/adapter-registry.js";

describe("Adapter Registry", () => {
  it("lists all 7 platform adapters", () => {
    const adapters = listAdapters();
    expect(adapters.length).toBe(7);
    const ids = adapters.map(a => a.platformId).sort();
    expect(ids).toEqual([
      "bilibili", "csdn", "juejin",
      "wechat", "weibo", "xiaohongshu", "zhihu",
    ]);
  });

  it("each adapter has required fields", () => {
    for (const adapter of listAdapters()) {
      expect(adapter.platformId).toBeTruthy();
      expect(adapter.platformName).toBeTruthy();
      expect(adapter.capabilities).toBeDefined();
      expect(typeof adapter.login).toBe("function");
      expect(typeof adapter.publish).toBe("function");
      expect(typeof adapter.uploadImage).toBe("function");
      expect(typeof adapter.validateSession).toBe("function");
    }
  });

  it("getAdapter returns correct adapter by ID", () => {
    const wechat = getAdapter("wechat");
    expect(wechat).toBeDefined();
    expect(wechat!.platformId).toBe("wechat");
    expect(wechat!.platformName).toBe("微信公众号");
  });

  it("getAdapter returns undefined for unknown platform", () => {
    expect(getAdapter("unknown" as any)).toBeUndefined();
  });
});