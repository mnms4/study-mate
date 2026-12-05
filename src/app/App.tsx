import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { useI18n } from '@/i18n/context';
import { LandingPage } from '@/pages/LandingPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { Route, Routes } from 'react-router-dom';

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const DocumentPage = lazy(() =>
  import('@/pages/DocumentPage').then((module) => ({ default: module.DocumentPage })),
);
const ExamResultPage = lazy(() =>
  import('@/pages/ExamResultPage').then((module) => ({ default: module.ExamResultPage })),
);
const ExamSimulatorPage = lazy(() =>
  import('@/pages/ExamSimulatorPage').then((module) => ({ default: module.ExamSimulatorPage })),
);
const ExamsPage = lazy(() =>
  import('@/pages/ExamsPage').then((module) => ({ default: module.ExamsPage })),
);
const FlashcardsPage = lazy(() =>
  import('@/pages/FlashcardsPage').then((module) => ({ default: module.FlashcardsPage })),
);
const LibraryPage = lazy(() =>
  import('@/pages/LibraryPage').then((module) => ({ default: module.LibraryPage })),
);
const ProgressPage = lazy(() =>
  import('@/pages/ProgressPage').then((module) => ({ default: module.ProgressPage })),
);
const QuestionBankPage = lazy(() =>
  import('@/pages/QuestionBankPage').then((module) => ({ default: module.QuestionBankPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const SubjectPage = lazy(() =>
  import('@/pages/SubjectPage').then((module) => ({ default: module.SubjectPage })),
);

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function RouteFallback() {
  const { t } = useI18n();
  return (
    <div
      className="grid min-h-[50vh] place-items-center p-8 text-sm text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      {t('common.loading')}
    </div>
  );
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="library/:subjectId" element={<SubjectPage />} />
            <Route path="questions" element={<QuestionBankPage />} />
            <Route path="exams" element={<ExamsPage />} />
            <Route path="exams/:examId/take" element={<ExamSimulatorPage />} />
            <Route path="attempts/:attemptId" element={<ExamResultPage />} />
            <Route path="flashcards" element={<FlashcardsPage />} />
            <Route path="progress" element={<ProgressPage />} />
            <Route path="documents/:documentId" element={<DocumentPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}
