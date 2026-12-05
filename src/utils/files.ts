export function getExtension(fileName: string): string {
  const match = /\.([^.\\/]+)$/.exec(fileName.trim());
  return match?.[1] ? match[1].toLowerCase() : '';
}

export function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.\\/]+$/, '').trim();
}

export function sanitizeFileName(fileName: string): string {
  const cleaned = fileName
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'document';
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next tick so the browser can start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof DOMException) {
    return (
      error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.code === 22
    );
  }
  return error instanceof Error && /quota/i.test(error.name + error.message);
}

export function readableError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown error';
}
