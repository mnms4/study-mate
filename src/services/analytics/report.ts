import JSZip from 'jszip';
import type { LearningAnalytics, Locale, TopicAnalytics } from '@/types';

interface ReportLabels {
  title: string;
  generated: string;
  summary: string;
  subjects: string;
  documents: string;
  completedExams: string;
  averageScore: string;
  bestScore: string;
  studyTime: string;
  reviews: string;
  pendingCards: string;
  streak: string;
  subjectProgress: string;
  subject: string;
  questions: string;
  examsColumn: string;
  averageColumn: string;
  cardsColumn: string;
  tasksColumn: string;
  lastActivity: string;
  examPerformance: string;
  exam: string;
  date: string;
  score: string;
  correct: string;
  incorrect: string;
  unanswered: string;
  time: string;
  topicAnalysis: string;
  topic: string;
  samples: string;
  accuracy: string;
  status: string;
  repeated: string;
  revisionHistory: string;
  reviewsColumn: string;
  planner: string;
  task: string;
  due: string;
  open: string;
  completed: string;
  methodology: string;
  methodologyBody: string;
  privacy: string;
  privacyBody: string;
  strong: string;
  developing: string;
  weak: string;
  insufficient: string;
  noData: string;
  page: string;
}

const EN: ReportLabels = {
  title: 'Study Mate learning report',
  generated: 'Generated',
  summary: 'Summary',
  subjects: 'Subjects',
  documents: 'Documents',
  completedExams: 'Completed exams',
  averageScore: 'Average score',
  bestScore: 'Best score',
  studyTime: 'Recorded exam time',
  reviews: 'Flashcard reviews',
  pendingCards: 'Cards due now',
  streak: 'Current streak',
  subjectProgress: 'Subject progress',
  subject: 'Subject',
  questions: 'Questions',
  examsColumn: 'Exams',
  averageColumn: 'Average',
  cardsColumn: 'Cards',
  tasksColumn: 'Open tasks',
  lastActivity: 'Last activity',
  examPerformance: 'Exam performance',
  exam: 'Exam',
  date: 'Date',
  score: 'Score',
  correct: 'Correct',
  incorrect: 'Incorrect',
  unanswered: 'Unanswered',
  time: 'Time',
  topicAnalysis: 'Topic analysis',
  topic: 'Topic',
  samples: 'Assessed questions',
  accuracy: 'Accuracy',
  status: 'Status',
  repeated: 'Repeated mistakes',
  revisionHistory: 'Revision history (last 14 days)',
  reviewsColumn: 'Reviews',
  planner: 'Study planner',
  task: 'Task',
  due: 'Due',
  open: 'Open',
  completed: 'Completed',
  methodology: 'How this report is calculated',
  methodologyBody:
    'Scores come from completed local exam attempts. Topic status uses at least 3 assessed questions before it can be labelled strong or weak: 80% or more is strong, below 60% is weak, everything else is developing. Insufficient data is never labelled weak.',
  privacy: 'Privacy',
  privacyBody:
    'This report was calculated on this device from local records. Study Mate sends no analytics, telemetry or report data to any server.',
  strong: 'Strong',
  developing: 'Developing',
  weak: 'Weak',
  insufficient: 'Insufficient data',
  noData: 'No data recorded yet.',
  page: 'Page',
};

const AR: ReportLabels = {
  title: 'تقرير التعلّم من Study Mate',
  generated: 'أُنشئ في',
  summary: 'الملخص',
  subjects: 'المواد',
  documents: 'المستندات',
  completedExams: 'الاختبارات المكتملة',
  averageScore: 'متوسط الدرجات',
  bestScore: 'أفضل درجة',
  studyTime: 'وقت الاختبارات المسجل',
  reviews: 'مراجعات البطاقات',
  pendingCards: 'بطاقات مستحقة الآن',
  streak: 'سلسلة النشاط الحالية',
  subjectProgress: 'تقدم المواد',
  subject: 'المادة',
  questions: 'الأسئلة',
  examsColumn: 'الاختبارات',
  averageColumn: 'المتوسط',
  cardsColumn: 'البطاقات',
  tasksColumn: 'مهام مفتوحة',
  lastActivity: 'آخر نشاط',
  examPerformance: 'أداء الاختبارات',
  exam: 'الاختبار',
  date: 'التاريخ',
  score: 'الدرجة',
  correct: 'صحيح',
  incorrect: 'خطأ',
  unanswered: 'دون إجابة',
  time: 'الوقت',
  topicAnalysis: 'تحليل الموضوعات',
  topic: 'الموضوع',
  samples: 'أسئلة مُقيَّمة',
  accuracy: 'الدقة',
  status: 'الحالة',
  repeated: 'أخطاء متكررة',
  revisionHistory: 'سجل المراجعة (آخر 14 يومًا)',
  reviewsColumn: 'المراجعات',
  planner: 'مخطط الدراسة',
  task: 'المهمة',
  due: 'الاستحقاق',
  open: 'مفتوحة',
  completed: 'مكتملة',
  methodology: 'كيف يُحسب هذا التقرير',
  methodologyBody:
    'تأتي الدرجات من محاولات الاختبار المحلية المكتملة. لا يُصنَّف الموضوع قويًا أو ضعيفًا قبل تقييم 3 أسئلة على الأقل: 80% أو أكثر قوي، وأقل من 60% ضعيف، وما بينهما قيد التطور. البيانات غير الكافية لا تُوصف أبدًا بالضعف.',
  privacy: 'الخصوصية',
  privacyBody:
    'حُسب هذا التقرير على هذا الجهاز من السجلات المحلية. لا يرسل Study Mate أي تحليلات أو تتبعات أو بيانات تقارير إلى أي خادم.',
  strong: 'قوي',
  developing: 'قيد التطور',
  weak: 'ضعيف',
  insufficient: 'بيانات غير كافية',
  noData: 'لا توجد بيانات مسجلة بعد.',
  page: 'صفحة',
};

function labelsFor(locale: Locale): ReportLabels {
  return locale === 'ar' ? AR : EN;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeXml(value: string): string {
  return escapeHtml(value);
}

function formatDate(timestamp: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(timestamp);
}

function formatDateTime(timestamp: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function statusLabel(status: TopicAnalytics['confidence'], labels: ReportLabels): string {
  return labels[status];
}

function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return '';
  return `<table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table>`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csvRows(rows: (string | number)[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function buildReportHtml(
  analytics: LearningAnalytics,
  locale: Locale = 'en',
): string {
  const labels = labelsFor(locale);
  const direction = locale === 'ar' ? 'rtl' : 'ltr';
  const subjectRows = analytics.subjectProgress.map((subject) => [
    subject.name,
    String(subject.documents),
    String(subject.questions),
    String(subject.attempts),
    subject.averageScore === null ? '—' : `${subject.averageScore}%`,
    String(subject.cards),
    String(subject.openTasks),
  ]);
  const examRows = analytics.examHistory.map((exam) => [
    exam.examTitle,
    formatDate(exam.submittedAt, locale),
    `${exam.score}/${exam.maxScore}`,
    `${exam.percentage}%`,
    String(exam.correct),
    String(exam.incorrect),
    String(exam.unanswered),
    formatDuration(exam.timeSpentSeconds),
  ]);
  const topicRows = analytics.topics.map((topic) => [
    topic.topic,
    String(topic.questions),
    `${topic.percentage}%`,
    statusLabel(topic.confidence, labels),
    String(topic.repeatedMistakes),
  ]);
  const revisionRows = analytics.revisionHistory.map((day) => [
    formatDate(day.at, locale),
    String(day.total),
    String(day.ratings.again),
    String(day.ratings.hard),
    String(day.ratings.good),
    String(day.ratings.easy),
  ]);
  const taskRows = analytics.tasks.map((task) => [
    task.title,
    task.subjectName ?? '—',
    formatDate(task.dueAt, locale),
    task.status === 'completed' ? labels.completed : labels.open,
  ]);
  const empty = `<p class="muted">${escapeHtml(labels.noData)}</p>`;

  return `<!doctype html>
<html lang="${locale}" dir="${direction}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(labels.title)}</title>
<style>
  :root { color-scheme: light; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  body { margin: 0; color: #17211c; background: #f4f6f4; line-height: 1.5; }
  main { max-width: 920px; margin: 0 auto; padding: 40px 32px 64px; background: #fff; }
  header { border-bottom: 3px solid #1f5a43; padding-bottom: 18px; margin-bottom: 24px; }
  h1 { margin: 0; font-size: 26px; }
  h2 { margin: 28px 0 8px; font-size: 17px; color: #1f5a43; border-bottom: 1px solid #dbe3de; padding-bottom: 5px; }
  .meta { color: #5d6b64; font-size: 12px; margin-top: 6px; }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 8px; margin: 16px 0; }
  .kpi { border: 1px solid #dbe3de; border-radius: 8px; padding: 10px; }
  .kpi strong { display: block; font-size: 19px; }
  .kpi span { font-size: 11px; color: #5d6b64; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 18px; font-size: 11px; }
  th, td { border-bottom: 1px solid #e4eae6; padding: 6px 5px; text-align: start; vertical-align: top; }
  th { background: #f0f5f1; color: #43554b; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  .muted { color: #68776f; font-size: 12px; }
  .note { border: 1px solid #dbe3de; background: #f8faf8; padding: 10px 12px; font-size: 11px; border-radius: 8px; margin: 8px 0; }
  footer { border-top: 1px solid #dbe3de; margin-top: 28px; padding-top: 12px; }
  @media print { body { background: #fff; } main { max-width: none; padding: 0; } h2 { break-after: avoid; } table { break-inside: auto; } tr { break-inside: avoid; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>${escapeHtml(labels.title)}</h1>
    <p class="meta">${escapeHtml(labels.generated)} ${escapeHtml(formatDateTime(analytics.generatedAt, locale))}</p>
  </header>
  <h2>${escapeHtml(labels.summary)}</h2>
  <div class="kpis">
    <div class="kpi"><strong>${analytics.subjectCount}</strong><span>${escapeHtml(labels.subjects)}</span></div>
    <div class="kpi"><strong>${analytics.documentCount}</strong><span>${escapeHtml(labels.documents)}</span></div>
    <div class="kpi"><strong>${analytics.completedExams}</strong><span>${escapeHtml(labels.completedExams)}</span></div>
    <div class="kpi"><strong>${analytics.averageScore === null ? '—' : `${analytics.averageScore}%`}</strong><span>${escapeHtml(labels.averageScore)}</span></div>
    <div class="kpi"><strong>${analytics.bestScore === null ? '—' : `${analytics.bestScore}%`}</strong><span>${escapeHtml(labels.bestScore)}</span></div>
    <div class="kpi"><strong>${formatDuration(analytics.totalStudySeconds)}</strong><span>${escapeHtml(labels.studyTime)}</span></div>
    <div class="kpi"><strong>${analytics.reviewCount}</strong><span>${escapeHtml(labels.reviews)}</span></div>
    <div class="kpi"><strong>${analytics.pendingCards}</strong><span>${escapeHtml(labels.pendingCards)}</span></div>
    <div class="kpi"><strong>${analytics.currentStreak}d</strong><span>${escapeHtml(labels.streak)}</span></div>
  </div>

  <h2>${escapeHtml(labels.subjectProgress)}</h2>
  ${table(
    [
      labels.subject,
      labels.documents,
      labels.questions,
      labels.examsColumn,
      labels.averageColumn,
      labels.cardsColumn,
      labels.tasksColumn,
    ],
    subjectRows,
  ) || empty}

  <h2>${escapeHtml(labels.examPerformance)}</h2>
  ${table(
    [
      labels.exam,
      labels.date,
      labels.score,
      labels.accuracy,
      labels.correct,
      labels.incorrect,
      labels.unanswered,
      labels.time,
    ],
    examRows,
  ) || empty}

  <h2>${escapeHtml(labels.topicAnalysis)}</h2>
  ${table(
    [
      labels.topic,
      labels.samples,
      labels.accuracy,
      labels.status,
      labels.repeated,
    ],
    topicRows,
  ) || empty}

  <h2>${escapeHtml(labels.revisionHistory)}</h2>
  ${table(
    [labels.date, labels.reviewsColumn, 'Again', 'Hard', 'Good', 'Easy'],
    revisionRows,
  ) || empty}

  <h2>${escapeHtml(labels.planner)}</h2>
  ${table([labels.task, labels.subject, labels.due, labels.status], taskRows) || empty}

  <div class="note"><strong>${escapeHtml(labels.methodology)}</strong><br />${escapeHtml(labels.methodologyBody)}</div>
  <div class="note"><strong>${escapeHtml(labels.privacy)}</strong><br />${escapeHtml(labels.privacyBody)}</div>
  <footer class="meta">Study Mate · Local report</footer>
</main>
</body>
</html>`;
}

/** Opens the browser print dialog with a self-contained report (Save as PDF). */
export function printReport(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Study Mate report');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.opacity = '0';
  frame.srcdoc = html;
  document.body.appendChild(frame);
  frame.addEventListener(
    'load',
    () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
      frame.contentWindow?.print();
      window.setTimeout(() => frame.remove(), 60_000);
    },
    { once: true },
  );
}

export function buildQuestionCsv(analytics: LearningAnalytics): string {
  const rows: (string | number)[][] = [
    ['question_id', 'prompt', 'subject', 'topics', 'attempts', 'incorrect', 'accuracy_percent'],
    ...analytics.questionPerformance.map((question) => [
      question.questionId,
      question.prompt,
      question.subjectName,
      question.topics.join('; '),
      question.attempts,
      question.incorrect,
      question.accuracy,
    ]),
  ];
  return `\uFEFF${csvRows(rows)}`;
}

export function buildPerformanceCsv(analytics: LearningAnalytics): string {
  const rows: (string | number)[][] = [
    [
      'exam',
      'submitted_at',
      'status',
      'score',
      'max_score',
      'percentage',
      'correct',
      'incorrect',
      'unanswered',
      'time_seconds',
    ],
    ...analytics.examHistory.map((exam) => [
      exam.examTitle,
      new Date(exam.submittedAt).toISOString(),
      exam.status,
      exam.score,
      exam.maxScore,
      exam.percentage,
      exam.correct,
      exam.incorrect,
      exam.unanswered,
      exam.timeSpentSeconds,
    ]),
  ];
  return `\uFEFF${csvRows(rows)}`;
}

function wordParagraph(text: string, bold = false, size = 22): string {
  return `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr>${
    bold ? '<w:b/>' : ''
  }<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function wordTable(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return '';
  const cell = (value: string, header = false) =>
    `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr><w:p><w:r><w:rPr>${
      header ? '<w:b/>' : ''
    }<w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r></w:p></w:tc>`;
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tr>${headers
    .map((header) => cell(header, true))
    .join('')}</w:tr>${rows
    .map((row) => `<w:tr>${row.map((value) => cell(value)).join('')}</w:tr>`)
    .join('')}</w:tbl>${wordParagraph('')}`;
}

export async function createDocxReport(
  analytics: LearningAnalytics,
  locale: Locale = 'en',
): Promise<Blob> {
  const labels = labelsFor(locale);
  const subjectRows = analytics.subjectProgress.map((subject) => [
    subject.name,
    String(subject.documents),
    String(subject.attempts),
    subject.averageScore === null ? '—' : `${subject.averageScore}%`,
  ]);
  const examRows = analytics.examHistory.map((exam) => [
    exam.examTitle,
    formatDate(exam.submittedAt, locale),
    `${exam.score}/${exam.maxScore} (${exam.percentage}%)`,
    formatDuration(exam.timeSpentSeconds),
  ]);
  const topicRows = analytics.topics.map((topic) => [
    topic.topic,
    String(topic.questions),
    `${topic.percentage}%`,
    statusLabel(topic.confidence, labels),
  ]);
  const body = [
    wordParagraph(labels.title, true, 34),
    wordParagraph(`${labels.generated}: ${formatDateTime(analytics.generatedAt, locale)}`, false, 18),
    wordParagraph(labels.summary, true, 28),
    wordParagraph(
      `${labels.subjects}: ${analytics.subjectCount}   ${labels.documents}: ${analytics.documentCount}   ${labels.completedExams}: ${analytics.completedExams}`,
      false,
      20,
    ),
    wordParagraph(
      `${labels.averageScore}: ${analytics.averageScore === null ? '—' : `${analytics.averageScore}%`}   ${labels.bestScore}: ${
        analytics.bestScore === null ? '—' : `${analytics.bestScore}%`
      }   ${labels.reviews}: ${analytics.reviewCount}   ${labels.pendingCards}: ${analytics.pendingCards}`,
      false,
      20,
    ),
    wordParagraph(labels.subjectProgress, true, 28),
    wordTable([labels.subject, labels.documents, labels.examsColumn, labels.averageColumn], subjectRows),
    wordParagraph(labels.examPerformance, true, 28),
    wordTable([labels.exam, labels.date, labels.score, labels.time], examRows),
    wordParagraph(labels.topicAnalysis, true, 28),
    wordTable([labels.topic, labels.samples, labels.accuracy, labels.status], topicRows),
    wordParagraph(labels.revisionHistory, true, 28),
    wordTable(
      [labels.date, labels.reviewsColumn, 'Again', 'Hard', 'Good', 'Easy'],
      analytics.revisionHistory.map((day) => [
        formatDate(day.at, locale),
        String(day.total),
        String(day.ratings.again),
        String(day.ratings.hard),
        String(day.ratings.good),
        String(day.ratings.easy),
      ]),
    ),
    wordParagraph(labels.methodology, true, 24),
    wordParagraph(labels.methodologyBody, false, 18),
    wordParagraph(labels.privacy, true, 24),
    wordParagraph(labels.privacyBody, false, 18),
    `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>`,
  ].join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const relationships = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', relationships);
  zip.file('word/document.xml', documentXml);
  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function buildReportFileName(locale: Locale, date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `study-mate-report-${locale}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}.docx`;
}
