import type { Locale } from '@/types';

const LOCALE_TAGS: Record<Locale, string> = {
  // Arabic UI keeps Latin digits: clearer when mixed with file sizes, dates and codes.
  ar: 'ar-u-nu-latn',
  en: 'en-GB',
};

export function intlLocale(locale: Locale): string {
  return LOCALE_TAGS[locale];
}

export function formatDate(timestamp: number, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(timestamp);
}

export function formatDateTime(timestamp: number, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

const UNITS = ['B', 'KB', 'MB', 'GB'] as const;

export function formatBytes(bytes: number, locale: Locale = 'en'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return locale === 'ar' ? '0 بايت' : '0 B';
  }
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const formatted = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: exponent === 0 ? 0 : 1,
  }).format(value);
  const unit = UNITS[exponent] ?? 'B';
  return `${formatted} ${unit}`;
}

export function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

/** "3 days ago" style label, localized through Intl.RelativeTimeFormat. */
export function formatRelativeTime(timestamp: number, locale: Locale, now = Date.now()): string {
  const diffMs = timestamp - now;
  const diffDays = Math.round(diffMs / 86_400_000);
  const formatter = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: 'auto' });

  if (Math.abs(diffDays) < 1) {
    const diffMinutes = Math.round(diffMs / 60_000);
    if (Math.abs(diffMinutes) < 60) return formatter.format(diffMinutes, 'minute');
    return formatter.format(Math.round(diffMs / 3_600_000), 'hour');
  }
  if (Math.abs(diffDays) < 30) return formatter.format(diffDays, 'day');
  if (Math.abs(diffDays) < 365) return formatter.format(Math.round(diffDays / 30), 'month');
  return formatter.format(Math.round(diffDays / 365), 'year');
}
