# Study Mate

**Study smarter. Practice better.**

Study Mate is a free, private, local-first study workspace for organizing course material, extracting readable lecture content, reviewing deterministic study notes, practising with approved questions, and tracking progress. It has no account system, backend, cloud database, or generative AI.

Everything is stored in the browser on the current device through IndexedDB. Clearing site data removes the library, so regular backups matter.

## Features

- Subjects and lecture documents with PDF, DOCX, PPTX, TXT, and Markdown support.
- Local text extraction, section structure, search, key-item classification, bookmarks, notes, highlights, and comments.
- Formula notebook with editable variables, units, and personal explanations.
- Deterministic, rule-based question generation with source references and review states.
- Manual questions, multiple question types, numerical answers, rubrics, and human review for short answers and essays.
- Exams built only from approved questions, with lecture selection, frozen question snapshots, timed attempts, autosave, grading, and result review.
- Flashcards with spaced-repetition scheduling and review history.
- Subject, lecture, topic, and exam analytics with transparent thresholds and revision priorities.
- Local planner tasks and upcoming flashcard revisions.
- JSON and `.smbak` backups, printable reports, DOCX reports, and CSV/JSON exports.
- English LTR and Arabic RTL interfaces with light and dark themes.

## Technology

- React 19, TypeScript, Vite
- Tailwind CSS
- React Router
- Dexie and IndexedDB
- PDF.js and Mammoth for local document extraction
- JSZip for backups and DOCX generation
- Vitest and Testing Library

There are no runtime API keys, AI providers, analytics trackers, or external document services.

## Requirements

- Node.js 22 or newer
- npm

Netlify is configured for a future static deployment, but this repository is not deployed by the build process.

## Setup

```bash
npm ci
npm run dev
```

The development server listens on `127.0.0.1`.

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The production output is written to `dist/`, which is intentionally ignored by Git.

## Data and Privacy

- Student data stays in this browser's IndexedDB.
- No document content is uploaded.
- No account, synchronization, backend, or cloud storage is used.
- Browser storage is not permanent and is not encrypted at rest; use the backup feature and keep backups somewhere safe.
- Backup files can contain private study material and should not be committed to this repository.
- Clearing browser or site data removes locally stored subjects, documents, notes, questions, exams, flashcards, and settings.
- PDF OCR is not included. Scanned PDFs can be viewed but may not provide selectable text.
- PDF table reconstruction is limited; extracted table content may remain as text lines.
- Large documents are paginated for responsive rendering, while deterministic analysis may report when only an initial portion of an unusually large document was processed.

## Project Structure

```text
src/
  app/          Routing and application shell
  components/   Shared UI and document workspaces
  features/     Feature-specific presentation logic
  hooks/        React hooks
  i18n/         English and Arabic dictionaries
  pages/        Route-level screens
  providers/    Theme, language, and notification providers
  services/     Local storage, extraction, questions, exams, backups, analytics
  test/         Shared test utilities and regression tests
  types/        Domain types
  utils/        Formatting and utility helpers
```

## Repository Safety

The `.gitignore` excludes dependencies, production output, local environment files, keys, browser/student data, backups, logs, caches, and test artifacts. Do not commit `.env` files, backups, exported student content, or local database files.
