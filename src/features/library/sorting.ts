import type { DocumentMeta, Locale, Subject } from '@/types';

export type SortOption = 'name' | 'created' | 'accessed';

export const SORT_OPTIONS: readonly SortOption[] = ['name', 'created', 'accessed'];

function collatorFor(locale: Locale): Intl.Collator {
  return new Intl.Collator(locale === 'ar' ? 'ar' : 'en', {
    sensitivity: 'base',
    numeric: true,
  });
}

export function sortSubjects(
  subjects: readonly Subject[],
  sort: SortOption,
  locale: Locale,
): Subject[] {
  const collator = collatorFor(locale);
  const copy = [...subjects];
  switch (sort) {
    case 'name':
      return copy.sort((a, b) => collator.compare(a.name, b.name));
    case 'created':
      return copy.sort((a, b) => b.createdAt - a.createdAt);
    case 'accessed':
    default:
      return copy.sort(
        (a, b) => (b.lastAccessedAt ?? 0) - (a.lastAccessedAt ?? 0) || b.createdAt - a.createdAt,
      );
  }
}

export function sortDocuments(
  documents: readonly DocumentMeta[],
  sort: SortOption,
  locale: Locale,
): DocumentMeta[] {
  const collator = collatorFor(locale);
  const copy = [...documents];
  switch (sort) {
    case 'name':
      return copy.sort((a, b) => collator.compare(a.name, b.name));
    case 'created':
      return copy.sort((a, b) => b.createdAt - a.createdAt);
    case 'accessed':
    default:
      return copy.sort(
        (a, b) => (b.lastAccessedAt ?? 0) - (a.lastAccessedAt ?? 0) || b.createdAt - a.createdAt,
      );
  }
}
