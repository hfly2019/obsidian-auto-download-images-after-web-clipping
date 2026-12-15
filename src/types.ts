export type AttachmentPathMode = 'obsidian' | 'custom' | 'samename' | 'customTemplate';
export type Language = 'auto' | 'en' | 'zh';
export type CompressionFormat = 'webp' | 'jpeg';

export interface AutoDownloadSettings {
  // Core existing settings (kept 100% backward compatible with v2.4.0 data.json)
  watchFolders: string;
  delayMs: number;
  language: Language;
  attachmentPathMode: AttachmentPathMode;
  customAttachmentFolder: string;
  customTemplateFolder: string;
  imageNameTemplate: string;
  keepOriginalNoteName: boolean;
  enableContextMenu: boolean;

  // v2.5.0 enhancements
  excludeFolders: string;
  ignoreDomains: string;
  autoWatchOnCreate: boolean;
  minImageBytes: number;
  maxImageSizeMB: number;
  requestTimeoutMs: number;
  downloadConcurrency: number;
  deduplicateByHash: boolean;

  // Opt-in extra sources
  localizeFrontmatterImages: boolean;
  frontmatterImageProps: string;
  localizeBase64Images: boolean;

  // Opt-in Canvas compression
  enableCompression: boolean;
  compressionFormat: CompressionFormat;
  compressionQuality: number;
  compressionMaxWidth: number;
}

export const DEFAULT_SETTINGS: AutoDownloadSettings = {
  watchFolders: 'Clippings',
  delayMs: 2000,
  language: 'auto',
  attachmentPathMode: 'customTemplate',
  customAttachmentFolder: 'attachments',
  customTemplateFolder: 'assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}',
  imageNameTemplate: 'att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}',
  keepOriginalNoteName: false,
  enableContextMenu: false,

  excludeFolders: '',
  ignoreDomains: '',
  autoWatchOnCreate: true,
  minImageBytes: 256,
  maxImageSizeMB: 25,
  requestTimeoutMs: 15000,
  downloadConcurrency: 3,
  deduplicateByHash: true,

  localizeFrontmatterImages: false,
  frontmatterImageProps: 'cover, banner, image, thumbnail',
  localizeBase64Images: false,

  enableCompression: false,
  compressionFormat: 'webp',
  compressionQuality: 85,
  compressionMaxWidth: 0,
};

export type ImageSourceKind = 'markdown' | 'linked-markdown' | 'html' | 'frontmatter';

export interface ExtractedImageRef {
  kind: ImageSourceKind;
  rawMatch: string;
  start: number;
  end: number;
  rawUrl: string;
  fetchUrl: string;
  isDataUri: boolean;
  alt: string;
  width?: string;
  linkUrl?: string;
  inTable: boolean;
  frontmatterKey?: string;
  frontmatterQuote?: '"' | "'" | '';
}

export interface ValidatedPayload {
  valid: true;
  ext: string;
  mime: string;
  isAnimated: boolean;
}

export interface InvalidPayload {
  valid: false;
  reason: 'non-image' | 'too-small' | 'too-large';
  detail: string;
}

export type PayloadValidationResult = ValidatedPayload | InvalidPayload;

export interface DownloadSuccess {
  ok: true;
  buffer: ArrayBuffer;
  ext: string;
  mime: string;
  isAnimated: boolean;
}

export interface DownloadFailure {
  ok: false;
  reason: string;
  retryable: boolean;
  status?: number;
}

export type DownloadOutcome = DownloadSuccess | DownloadFailure;

export interface FileDownloadStats {
  succeeded: number;
  reused: number;
  failed: number;
  skipped: number;
  failedUrls: string[];
}
