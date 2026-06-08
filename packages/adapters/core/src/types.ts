// ==================== Platform identifiers ====================
export type PlatformId = "wechat" | "zhihu" | "weibo" | "csdn" | "juejin" | "xiaohongshu";

// ==================== Adapter capabilities ====================
export interface AdapterCapabilities {
  supportsCodeHighlight: boolean;
  supportsMath: boolean;
  supportsMermaid: boolean;
  supportsTables: boolean;
  maxImageWidth: number;
}

// ==================== Authentication ====================
export interface Credentials {
  type: "cookie" | "qrcode" | "password";
  data: Record<string, string>;
}

export interface Session {
  platformId: PlatformId;
  cookies?: string;
  browserState?: string;
  expiresAt: string;
}

// ==================== Publishing ====================
export interface PublishInput {
  title: string;
  platformContent: string;
  tags?: string[];
  coverImage?: string;
}

export interface PublishResult {
  success: boolean;
  url?: string;
  error?: string;
  platformId: PlatformId;
}

export interface PublishProgress {
  publishId: string;
  platformId: PlatformId;
  phase: "converting" | "uploading_images" | "submitting" | "done" | "error";
  message: string;
  percent: number;
}

export type FallbackType = "code" | "math" | "table" | "mermaid";

// ==================== Preview (frontend) ====================
export type PreviewRenderer = (markdown: string, container: HTMLElement) => void;

// ==================== Adapter interface ====================
export interface PlatformAdapter {
  readonly platformId: PlatformId;
  readonly platformName: string;
  readonly capabilities: AdapterCapabilities;

  renderFallbackImage(htmlFragment: string, type: FallbackType): Promise<Buffer>;
  login(credentials: Credentials): Promise<Session>;
  validateSession(session: Session): Promise<boolean>;
  publish(
    session: Session,
    input: PublishInput,
    onProgress?: (p: PublishProgress) => void
  ): Promise<PublishResult>;
  uploadImage(session: Session, file: Buffer): Promise<string>;
}
