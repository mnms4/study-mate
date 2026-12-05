import {
  Check,
  Highlighter,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/i18n/context';
import type { TranslationKey } from '@/i18n/en';
import {
  addNoteComment,
  addNoteHighlight,
  clearNoteHighlights,
  deleteNoteComment,
  deleteNoteHighlight,
  deletePersonalNote,
  restoreNoteEntry,
  updateNoteEntry,
} from '@/services/storage/notes';
import type {
  DocumentKind,
  NoteComment,
  NoteHighlight,
  NoteKind,
  StudyNoteEntry,
  StudyTable,
} from '@/types';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/format';

const KIND_KEYS: Record<NoteKind, TranslationKey> = {
  heading: 'notes.kind.heading',
  'key-term': 'notes.kind.keyTerm',
  definition: 'notes.kind.definition',
  equation: 'notes.kind.equation',
  formula: 'notes.kind.formula',
  unit: 'notes.kind.unit',
  procedure: 'notes.kind.procedure',
  list: 'notes.kind.list',
  table: 'notes.kind.table',
  passage: 'notes.kind.passage',
  personal: 'notes.kind.personal',
};

function NoteTable({ table }: { table: StudyTable }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-start text-xs">
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className={cn(
                rowIndex !== 0 && 'border-t border-border',
                table.hasHeader && rowIndex === 0 && 'bg-muted/60 font-medium',
              )}
            >
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-3 py-2 align-top text-foreground">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function highlightedText(
  text: string,
  highlights: readonly NoteHighlight[],
): ReactNode[] {
  const sorted = [...highlights]
    .filter((highlight) => highlight.start >= 0 && highlight.end > highlight.start)
    .sort((a, b) => a.start - b.start);
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const highlight of sorted) {
    if (highlight.start < cursor) continue;
    const start = Math.min(highlight.start, text.length);
    const end = Math.min(highlight.end, text.length);
    if (start > cursor) nodes.push(text.slice(cursor, start));
    if (end > start) {
      nodes.push(
        <mark key={highlight.id} className="rounded-sm bg-warning-soft px-0.5 text-foreground">
          {text.slice(start, end)}
        </mark>,
      );
    }
    cursor = end;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export interface NoteEntryCardProps {
  entry: StudyNoteEntry;
  comments: NoteComment[];
  highlights: NoteHighlight[];
  documentKind: DocumentKind;
  onOpenPage?: (page: number) => void;
  onShowFormulas?: () => void;
}

export function NoteEntryCard({
  entry,
  comments,
  highlights,
  documentKind,
  onOpenPage,
  onShowFormulas,
}: NoteEntryCardProps) {
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.text);
  const [noteEditing, setNoteEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState(entry.note ?? '');
  const [showComments, setShowComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);

  const isPersonal = entry.kind === 'personal';
  const isFormula = entry.kind === 'equation' || entry.kind === 'formula';
  const isTable = entry.kind === 'table' && Boolean(entry.table);
  const edited = entry.originalText !== undefined && entry.text !== entry.originalText;

  useEffect(() => {
    setDraft(entry.text);
    setNoteDraft(entry.note ?? '');
  }, [entry.id, entry.text, entry.note]);

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      if (done) setFeedback(done);
    } catch {
      setFeedback(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  async function saveText() {
    const text = draft.trim();
    if (!text) return;
    await run(async () => {
      await updateNoteEntry(entry.id, { text });
      setEditing(false);
    }, t('notes.saved'));
  }

  async function saveNote() {
    await run(async () => {
      await updateNoteEntry(entry.id, { note: noteDraft });
      setNoteEditing(false);
    }, t('notes.saved'));
  }

  async function addHighlight() {
    const node = textRef.current;
    const selection = window.getSelection();
    if (!node || !selection || selection.rangeCount === 0) {
      setFeedback(t('notes.selectTextFirst'));
      return;
    }
    const range = selection.getRangeAt(0);
    if (!node.contains(range.commonAncestorContainer) || range.collapsed) {
      setFeedback(t('notes.selectTextFirst'));
      return;
    }
    const before = range.cloneRange();
    before.selectNodeContents(node);
    before.setEnd(range.startContainer, range.startOffset);
    const start = before.toString().length;
    const selected = range.toString();
    if (selected.trim().length === 0 || start < 0 || start + selected.length > entry.text.length) {
      setFeedback(t('notes.selectTextFirst'));
      return;
    }
    await run(async () => {
      await addNoteHighlight(entry.documentId, entry.id, start, start + selected.length, selected);
      selection.removeAllRanges();
    }, t('notes.highlightSaved'));
  }

  async function addComment() {
    const body = commentDraft.trim();
    if (!body) return;
    await run(async () => {
      await addNoteComment(entry.documentId, entry.id, body);
      setCommentDraft('');
    });
  }

  const pageLabel =
    entry.page !== undefined
      ? documentKind === 'pptx'
        ? t('notes.slide', { page: entry.page })
        : t('notes.page', { page: entry.page })
      : null;

  return (
    <li
      className={cn(
        'rounded-xl border p-3.5',
        isPersonal || !entry.generated
          ? 'border-accent/40 bg-accent-soft/20'
          : entry.kind === 'definition'
            ? 'border-accent/25 bg-card'
            : 'border-border bg-card',
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">{t(KIND_KEYS[entry.kind])}</Badge>
        <Badge variant={entry.generated ? (edited ? 'warning' : 'outline') : 'success'}>
          {entry.generated
            ? edited
              ? t('notes.badge.edited')
              : t('notes.badge.extracted')
            : t('notes.badge.personal')}
        </Badge>
        {pageLabel ? (
          <button
            type="button"
            className="ms-auto rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent-soft"
            onClick={() => {
              if (entry.page !== undefined) onOpenPage?.(entry.page);
            }}
          >
            {pageLabel}
          </button>
        ) : null}
      </div>

      {editing ? (
        <div className="mt-2.5 space-y-2">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={4}
            aria-label={t('notes.action.edit')}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void saveText()} disabled={busy || !draft.trim()}>
              <Check aria-hidden="true" />
              {t('common.save')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(entry.text);
                setEditing(false);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : isTable && entry.table ? (
        <div className="mt-2">
          {edited ? (
            <p className="mb-2 whitespace-pre-line break-words rounded-md bg-muted/40 px-2 py-1.5 text-xs text-foreground">
              {entry.text}
            </p>
          ) : null}
          <NoteTable table={entry.table} />
        </div>
      ) : (
        <div
          ref={textRef}
          className={cn(
            'mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-foreground',
            isFormula && 'font-mono text-[15px]',
            entry.kind === 'heading' && 'font-semibold',
          )}
        >
          {highlightedText(entry.text, highlights)}
        </div>
      )}

      {entry.items && entry.items.length > 1 && !isTable && !edited ? (
        <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-foreground">
          {entry.items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : null}

      {entry.sourceTitle || pageLabel ? (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {entry.sourceTitle ? t('notes.source', { title: entry.sourceTitle }) : null}
          {entry.sourceTitle && pageLabel ? ' · ' : null}
          {pageLabel}
        </p>
      ) : null}

      {entry.note && !noteEditing ? (
        <div className="mt-2 rounded-lg border-s-2 border-accent bg-muted/40 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t('notes.noteLabel')}
          </span>
          <p className="mt-0.5 whitespace-pre-line break-words text-sm text-foreground">
            {entry.note}
          </p>
        </div>
      ) : null}

      {noteEditing ? (
        <div className="mt-2 space-y-2">
          <Textarea
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            rows={3}
            placeholder={t('notes.notePlaceholder')}
            aria-label={t('notes.noteLabel')}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void saveNote()} disabled={busy}>
              <Check aria-hidden="true" />
              {t('common.save')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setNoteDraft(entry.note ?? '');
                setNoteEditing(false);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      {highlights.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {highlights.map((highlight) => (
            <span
              key={highlight.id}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-warning/30 bg-warning-soft px-2 py-0.5 text-[11px] text-foreground"
            >
              <span className="max-w-40 truncate">{highlight.text}</span>
              <button
                type="button"
                aria-label={t('notes.action.clearHighlights')}
                className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => void run(() => deleteNoteHighlight(highlight.id))}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          <button
            type="button"
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => void run(() => clearNoteHighlights(entry.id))}
          >
            {t('notes.action.clearHighlights')}
          </button>
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
        {!editing ? (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => setEditing(true)}>
            <Pencil className="size-3" aria-hidden="true" />
            {t('notes.action.edit')}
          </Button>
        ) : null}
        {edited ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => {
              void run(() => restoreNoteEntry(entry.id), t('notes.saved'));
            }}
            disabled={busy}
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            {t('notes.action.restore')}
          </Button>
        ) : null}
        {!isTable ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => void addHighlight()}
            disabled={busy || editing}
            title={t('notes.highlightHint')}
          >
            <Highlighter className="size-3" aria-hidden="true" />
            {t('notes.action.highlight')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-[11px]"
          onClick={() => setShowComments((visible) => !visible)}
          aria-expanded={showComments}
        >
          <MessageSquare className="size-3" aria-hidden="true" />
          {t('notes.action.comments')}
          {comments.length > 0 ? ` (${comments.length})` : ''}
        </Button>
        {!isPersonal ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => setNoteEditing(true)}
          >
            <Plus className="size-3" aria-hidden="true" />
            {t('notes.action.addNote')}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-danger hover:text-danger"
            onClick={() => void run(() => deletePersonalNote(entry.id))}
            disabled={busy}
          >
            <Trash2 className="size-3" aria-hidden="true" />
            {t('notes.action.delete')}
          </Button>
        )}
        {isFormula && onShowFormulas ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={onShowFormulas}
          >
            {t('notes.action.openNotebook')}
          </Button>
        ) : null}
      </div>

      {showComments ? (
        <div className="mt-2 space-y-2 rounded-lg bg-muted/40 p-2.5">
          {comments.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('notes.commentsEmpty')}</p>
          ) : (
            <ul className="space-y-2">
              {comments.map((comment) => (
                <li key={comment.id} className="rounded-md border border-border bg-card px-2.5 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 whitespace-pre-line break-words text-xs text-foreground">
                      {comment.body}
                    </p>
                    <button
                      type="button"
                      aria-label={t('notes.commentDelete')}
                      className="rounded p-0.5 text-muted-foreground hover:text-danger"
                      onClick={() => void run(() => deleteNoteComment(comment.id))}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {formatDate(comment.createdAt, locale)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2">
            <Textarea
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
              rows={2}
              placeholder={t('notes.commentPlaceholder')}
              aria-label={t('notes.commentPlaceholder')}
              className="min-h-9"
            />
            <Button
              size="sm"
              onClick={() => void addComment()}
              disabled={busy || !commentDraft.trim()}
            >
              {t('notes.commentAdd')}
            </Button>
          </div>
        </div>
      ) : null}

      {feedback ? (
        <p className="mt-2 text-[11px] text-muted-foreground" role="status">
          {feedback}
        </p>
      ) : null}
    </li>
  );
}
