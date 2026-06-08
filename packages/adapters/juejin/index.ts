import type { PlatformAdapter } from "@crosspost/core";
import { CAPS } from "./types.js";

export const adapter: PlatformAdapter = {
  platformId: "juejin",
  platformName: "掘金",
  capabilities: CAPS,
  async renderFallbackImage() { throw new Error("NYI"); },
  async login() { throw new Error("NYI"); },
  async validateSession() { return false; },
  async publish() { throw new Error("NYI"); },
  async uploadImage() { throw new Error("NYI"); },
};