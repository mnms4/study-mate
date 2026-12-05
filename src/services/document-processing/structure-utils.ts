import type { ProcessingWarning } from '@/types';
import type { AnalysisProgress, DraftBlock } from './types';

export function firstHeadingText(blocks: readonly DraftBlock[]): string | undefined {
  const heading = blocks.find((block) => block.type === 'heading' && block.text.trim().length > 0);
  return heading?.text.trim() || undefined;
}

export function dedupeWarnings(warnings: readonly ProcessingWarning[]): ProcessingWarning[] {
  const seen = new Map<string, ProcessingWarning>();
  for (const warning of warnings) {
    const key = `${warning.code}|${warning.detail ?? ''}`;
    if (!seen.has(key)) seen.set(key, warning);
  }
  return [...seen.values()];
}

export function reportProgress(
  onProgress: ((progress: AnalysisProgress) => void) | undefined,
  stage: AnalysisProgress['stage'],
  current: number,
  total: number,
): void {
  onProgress?.({ stage, current, total });
}

export { firstHeadingText as firstHeading };
