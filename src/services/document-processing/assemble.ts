import type { StudyBlock, StudySection, DocumentMeta } from '@/types';
import { newId } from '@/utils/id';
import type { DraftBlock, RawDocument } from './types';
import { ANALYSIS_LIMITS } from './limits';
import { countWords } from './text';
import { dedupeWarnings } from './structure-utils';

export interface AssembledDocument {
  title: string;
  sections: StudySection[];
  blocks: StudyBlock[];
  blockCount: number;
  wordCount: number;
  warnings: RawDocument['warnings'];
  truncated: boolean;
}

interface SectionDraft {
  title: string;
  level: number;
  page?: number;
  blocks: StudyBlock[];
}

function toStudyBlock(draft: DraftBlock, text: string): StudyBlock {
  const block: StudyBlock = { id: newId(), type: draft.type, text };
  if (draft.level !== undefined) block.level = draft.level;
  if (draft.page !== undefined) block.page = draft.page;
  if (draft.ordered !== undefined) block.ordered = draft.ordered;
  if (draft.items) block.items = draft.items;
  if (draft.table) block.table = draft.table;
  return block;
}

function sectionText(blocks: readonly StudyBlock[]): string {
  return blocks
    .map((block) => block.text)
    .filter((text) => text.trim().length > 0)
    .join('\n\n')
    .trim();
}

/**
 * Turns format-specific drafts into headings-based sections with page anchors.
 * Content that has no heading stays in a document-level section instead of being
 * dropped, and every cap records a truncation warning.
 */
export function assembleDocument(raw: RawDocument, meta: DocumentMeta): AssembledDocument {
  const warnings = dedupeWarnings(raw.warnings);
  let truncated = false;
  const blocks: StudyBlock[] = [];
  let chars = 0;

  for (const draft of raw.blocks) {
    if (blocks.length >= ANALYSIS_LIMITS.maxBlocks) {
      truncated = true;
      break;
    }
    let text = draft.text?.trim() ?? '';
    if (!text) continue;
    const remaining = ANALYSIS_LIMITS.maxTotalChars - chars;
    if (text.length > remaining) {
      text = text.slice(0, Math.max(0, remaining)).trimEnd();
      truncated = true;
    }
    if (!text) {
      truncated = true;
      break;
    }
    chars += text.length;
    blocks.push(toStudyBlock(draft, text));
  }

  const fallbackTitle = (raw.title ?? meta.name).trim() || meta.name;
  const drafts: SectionDraft[] = [];
  let current: SectionDraft | null = null;

  const pushCurrent = () => {
    if (!current) return;
    if (current.blocks.length === 0) {
      current = null;
      return;
    }
    drafts.push(current);
    current = null;
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      pushCurrent();
      current = {
        title: block.text || fallbackTitle,
        level: block.level ?? 1,
        page: block.page,
        blocks: [block],
      };
      continue;
    }
    if (!current) {
      current = {
        title: fallbackTitle,
        level: 0,
        page: block.page,
        blocks: [],
      };
    }
    current.blocks.push(block);
  }
  pushCurrent();

  if (blocks.length > 0 && drafts.length === 0) {
    drafts.push({ title: fallbackTitle, level: 0, page: blocks[0]?.page, blocks });
  }

  let sections: StudySection[] = drafts.map((draft, index) => ({
    id: newId(),
    documentId: meta.id,
    subjectId: meta.subjectId,
    index,
    title: draft.title,
    level: draft.level,
    ...(draft.page !== undefined ? { page: draft.page } : {}),
    blocks: draft.blocks,
    text: sectionText(draft.blocks),
  }));

  if (sections.length > ANALYSIS_LIMITS.maxSections) {
    truncated = true;
    const kept = sections.slice(0, ANALYSIS_LIMITS.maxSections);
    const overflow = sections.slice(ANALYSIS_LIMITS.maxSections);
    const last = kept[kept.length - 1];
    if (last) {
      last.blocks = [...last.blocks, ...overflow.flatMap((section) => section.blocks)];
      last.text = sectionText(last.blocks);
    }
    sections = kept;
  }

  if (truncated) warnings.push({ code: 'content-truncated' });

  const allText = sections.map((section) => section.text).join('\n\n');

  return {
    title: fallbackTitle,
    sections,
    blocks,
    blockCount: blocks.length,
    wordCount: countWords(allText),
    warnings,
    truncated,
  };
}
