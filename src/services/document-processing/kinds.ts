import type { DocumentKind } from '@/types';

const EXTENSION_KIND: Record<string, DocumentKind> = {
  pdf: 'pdf',
  docx: 'docx',
  pptx: 'pptx',
  txt: 'txt',
  text: 'txt',
  md: 'md',
  markdown: 'md',
};

const KIND_MIME: Record<DocumentKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  unsupported: 'application/octet-stream',
};

const MIME_KIND: Record<string, DocumentKind> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'unsupported',
  'application/vnd.ms-powerpoint': 'unsupported',
  'text/plain': 'txt',
  'text/markdown': 'md',
};

export function getFileExtension(fileName: string): string {
  const match = /\.([^.\\/]+)$/.exec(fileName.trim());
  return match?.[1]?.toLowerCase() ?? '';
}

export function detectDocumentKind(fileName: string, mimeType?: string): DocumentKind {
  const byExtension = EXTENSION_KIND[getFileExtension(fileName)];
  if (byExtension) return byExtension;
  if (mimeType) {
    const byMime = MIME_KIND[mimeType.toLowerCase()];
    if (byMime) return byMime;
  }
  return 'unsupported';
}

export function guessMimeType(kind: DocumentKind): string {
  return KIND_MIME[kind];
}

/** Friendly document title: the original file name without its extension. */
export function documentDisplayName(fileName: string): string {
  const base = fileName.replace(/\.[^.\\/]+$/, '').trim();
  return base.length > 0 ? base.slice(0, 160) : fileName.slice(0, 160);
}

export function fileExtensionForKind(kind: DocumentKind): string {
  switch (kind) {
    case 'pdf':
      return 'pdf';
    case 'docx':
      return 'docx';
    case 'pptx':
      return 'pptx';
    case 'md':
      return 'md';
    case 'txt':
      return 'txt';
    default:
      return 'bin';
  }
}
