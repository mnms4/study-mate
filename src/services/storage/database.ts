import Dexie, { type Table } from 'dexie';
import type {
  ActivityEntry,
  DocumentBookmark,
  DocumentContent,
  DocumentFile,
  DocumentMeta,
  DocumentStructure,
  ExamAttempt,
  ExamRecord,
  ExamTemplate,
  ExtractedItem,
  Flashcard,
  FlashcardDeck,
  FlashcardReview,
  FormulaEntry,
  NoteComment,
  NoteHighlight,
  Question,
  QuestionReport,
  SearchIndexEntry,
  SettingRecord,
  StudyNoteEntry,
  StudyTask,
  StudyNoteSection,
  StudySection,
  Subject,
} from '@/types';

export const DEFAULT_DATABASE_NAME = 'study-mate';

/**
 * Local-only database. No remote sync, no server component.
 *
 * Table layout (schema version 7):
 * - subjects                subject metadata
 * - documents               document metadata only (no binaries)
 * - documentFiles           original file blobs, keyed by document id
 * - documentContents        extracted text, cached after the first successful read
 * - settings                small persisted preferences (mirrored to localStorage)
 * - activity                local activity log used by the dashboard
 * - documentStructures      analysis summary per document (status, counts, warnings)
 * - documentSections        heading/slide sections with page anchors and blocks
 * - documentItems           rule-based classifications (definitions, units, …)
 * - documentSearchIndex     normalized term index per document
 * - documentBookmarks       saved passages (part of the user's data, backed up)
 * - noteSections            smart-note sections, including bookmarks
 * - noteEntries             extracted note cards, student edits and personal notes
 * - noteComments            comments attached to note entries
 * - noteHighlights          highlighted text ranges inside note entries
 * - formulaEntries          formula notebook cards and student explanations
 * - questions               generated and manual question bank and review state
 * - questionReports         student reports of ambiguous questions
 * - exams                   saved exam configurations with frozen question snapshots
 * - examTemplates           reusable exam builder configurations
 * - examAttempts            resumable timed attempts, answers and graded results
 * - flashcardDecks          user decks, optionally tied to a subject
 * - flashcards              editable cards with SM-2 scheduling state
 * - flashcardReviews        append-only recall history for every rating
 * - studyTasks              local planner tasks with optional deadlines
 *
 * The four analysis tables (structures, sections, items, index) are regenerable
 * from the untouched original file and are not included in backups. Notes are
 * user data: they are retained and backed up.
 */
export class StudyMateDatabase extends Dexie {
  subjects!: Table<Subject, string>;
  documents!: Table<DocumentMeta, string>;
  documentFiles!: Table<DocumentFile, string>;
  documentContents!: Table<DocumentContent, string>;
  settings!: Table<SettingRecord, string>;
  activity!: Table<ActivityEntry, string>;
  documentStructures!: Table<DocumentStructure, string>;
  documentSections!: Table<StudySection, string>;
  documentItems!: Table<ExtractedItem, string>;
  documentSearchIndex!: Table<SearchIndexEntry, string>;
  documentBookmarks!: Table<DocumentBookmark, string>;
  noteSections!: Table<StudyNoteSection, string>;
  noteEntries!: Table<StudyNoteEntry, string>;
  noteComments!: Table<NoteComment, string>;
  noteHighlights!: Table<NoteHighlight, string>;
  formulaEntries!: Table<FormulaEntry, string>;
  questions!: Table<Question, string>;
  questionReports!: Table<QuestionReport, string>;
  exams!: Table<ExamRecord, string>;
  examTemplates!: Table<ExamTemplate, string>;
  examAttempts!: Table<ExamAttempt, string>;
  flashcardDecks!: Table<FlashcardDeck, string>;
  flashcards!: Table<Flashcard, string>;
  flashcardReviews!: Table<FlashcardReview, string>;
  studyTasks!: Table<StudyTask, string>;

  constructor(name: string = DEFAULT_DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      subjects: 'id, name, courseCode, createdAt, updatedAt, lastAccessedAt',
      documents: 'id, subjectId, name, kind, createdAt, updatedAt, lastAccessedAt',
      documentFiles: 'documentId',
      documentContents: 'documentId, status, kind',
      settings: 'key',
      activity: 'id, at, type, subjectId, documentId',
    });
    this.version(2).stores({
      documentStructures: 'documentId, subjectId, status, fingerprint',
      documentSections: 'id, documentId, subjectId, [documentId+index]',
      documentItems: 'id, documentId, subjectId, type, [documentId+type]',
      documentSearchIndex: 'id, term, documentId, subjectId, [documentId+term]',
      documentBookmarks: 'id, documentId, subjectId, [documentId+sectionId], createdAt',
    });
    this.version(3).stores({
      noteSections: 'id, documentId, subjectId, kind, bookmarked, [documentId+order]',
      noteEntries: 'id, documentId, subjectId, sectionId, kind, generated, [sectionId+order], [documentId+kind]',
      noteComments: 'id, documentId, entryId, createdAt',
      noteHighlights: 'id, documentId, entryId, createdAt',
      formulaEntries: 'id, documentId, subjectId, [documentId+createdAt]',
    });
    this.version(4).stores({
      questions: 'id, documentId, subjectId, type, status, fingerprint, [documentId+status], [documentId+type]',
      questionReports: 'id, questionId, documentId, createdAt',
    });
    this.version(5)
      .stores({
        questions:
          'id, documentId, subjectId, type, status, fingerprint, difficulty, origin, *topics, [documentId+status], [documentId+type], [subjectId+status]',
        exams: 'id, status, createdAt, updatedAt',
        examTemplates: 'id, createdAt, updatedAt',
      })
      .upgrade(async (transaction) => {
        await transaction
          .table('questions')
          .toCollection()
          .modify((raw: Record<string, unknown>) => {
            if (!Array.isArray(raw.topics)) raw.topics = [];
            if (typeof raw.origin !== 'string') raw.origin = 'generated';
            if (typeof raw.marks !== 'number') raw.marks = 1;
          });
      });
    this.version(6).stores({
      examAttempts: 'id, examId, status, startedAt, updatedAt, [examId+status]',
      flashcardDecks: 'id, subjectId, name, createdAt, updatedAt',
      flashcards: 'id, deckId, subjectId, documentId, origin, createdAt, updatedAt',
      flashcardReviews: 'id, cardId, reviewedAt',
    });
    this.version(7).stores({
      studyTasks: 'id, subjectId, status, dueAt, createdAt, updatedAt',
    });
  }
}

let activeDatabase: StudyMateDatabase | null = null;

export function getDatabase(): StudyMateDatabase {
  activeDatabase ??= new StudyMateDatabase();
  return activeDatabase;
}

/** Test helper: swap in an isolated database (or reset with `null`). */
export function setDatabase(database: StudyMateDatabase | null): void {
  activeDatabase = database;
}

export const ALL_TABLES = [
  'subjects',
  'documents',
  'documentFiles',
  'documentContents',
  'settings',
  'activity',
  'documentStructures',
  'documentSections',
  'documentItems',
  'documentSearchIndex',
  'documentBookmarks',
  'noteSections',
  'noteEntries',
  'noteComments',
  'noteHighlights',
  'formulaEntries',
  'questions',
  'questionReports',
  'exams',
  'examTemplates',
  'examAttempts',
  'flashcardDecks',
  'flashcards',
  'flashcardReviews',
  'studyTasks',
] as const;
