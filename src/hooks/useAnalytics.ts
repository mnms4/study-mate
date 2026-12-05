import { useLiveQuery } from 'dexie-react-hooks';
import { loadLearningAnalytics } from '@/services/analytics/analytics';
import type { LearningAnalytics } from '@/types';

/** Live local analytics. Recomputes when any of the source tables change. */
export function useLearningAnalytics(): LearningAnalytics | undefined {
  return useLiveQuery(() => loadLearningAnalytics(), []);
}
