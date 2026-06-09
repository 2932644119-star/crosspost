import { describe, it, expect } from "vitest";
import { renderForPlatform } from "../services/renderer.js";

describe("renderForPlatform", () => {
  it("passes through markdown for zhihu (full capabilities)", async () => {
    const md = "# Hello\n\nSome text with **bold**.\n";
    const result = await renderForPlatform(md, "zhihu");
    expect(result.platformContent).toBe(md);
    expect(result.fallbackCount).toBe(0);
  });

  it("marks code blocks as fallback on weibo (no code highlight)", async () => {
    const md = "# Test\n\n```js\nconsole.log(1);\n```\n";
    const result = await renderForPlatform(md, "weibo");
    expect(result.fallbackCount).toBeGreaterThan(0);
    expect(result.platformContent).toContain("<!--FALLBACK:code-->");
  });

  it("marks math as fallback on weibo (no math support)", async () => {
    const md = "Some math: $E=mc^2$\n";
    const result = await renderForPlatform(md, "weibo");
    expect(result.fallbackCount).toBeGreaterThan(0);
    expect(result.platformContent).toContain("<!--FALLBACK:math-->");
  });

  it("handles empty markdown", async () => {
    const result = await renderForPlatform("", "wechat");
    expect(result.platformContent).toBe("");
    expect(result.fallbackCount).toBe(0);
  });

  it("throws for unknown platform", async () => {
    // Using a non-existent platform ID
    await expect(renderForPlatform("# Hi", "unknown" as any))
      .rejects.toThrow("Unknown platform");
  });

  it("passes through for bilibili (code+tables, no math)", async () => {
    const md = "# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
    const result = await renderForPlatform(md, "bilibili");
    expect(result.platformContent).toContain("| a | b |");
  });
});