import type { PlatformAdapter, Credentials, Session, PublishInput, PublishResult, PublishProgress, FallbackType } from "@crosspost/core";
import { WECHAT_CAPABILITIES } from "./types.js";

export const wechatAdapter: PlatformAdapter = {
  platformId: "wechat",
  platformName: "微信公众号",
  capabilities: WECHAT_CAPABILITIES,

  async renderFallbackImage(_htmlFragment: string, _type: FallbackType): Promise<Buffer> {
    throw new Error("Not implemented: renderFallbackImage");
  },

  async login(_credentials: Credentials): Promise<Session> {
    throw new Error("Not implemented: login");
  },

  async validateSession(_session: Session): Promise<boolean> {
    return false;
  },

  async publish(
    _session: Session,
    _input: PublishInput,
    _onProgress?: (p: PublishProgress) => void
  ): Promise<PublishResult> {
    throw new Error("Not implemented: publish");
  },

  async uploadImage(_session: Session, _file: Buffer): Promise<string> {
    throw new Error("Not implemented: uploadImage");
  },
};