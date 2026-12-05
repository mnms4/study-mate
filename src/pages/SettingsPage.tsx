import {
  Archive,
  Download,
  HardDrive,
  Languages,
  Loader2,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Notice } from '@/components/ui/notice';
import { documentCountLabel } from '@/features/library/presentation';
import { useLibrarySnapshot } from '@/hooks/useLibrary';
import { useToast } from '@/hooks/useToast';
import type { Translate } from '@/i18n';
import { useI18n } from '@/i18n/context';
import { useTheme } from '@/providers/theme-context';
import { createBackup } from '@/services/backup/export-backup';
import { readJsonBackup } from '@/services/backup/json-backup';
import { BACKUP_FORMAT_VERSION } from '@/services/backup/format';
import {
  BackupError,
  readBackupArchive,
  restoreBackup as restoreArchive,
  type ParsedBackup,
  type RestoreMode,
} from '@/services/backup/import-backup';
import { logActivity } from '@/services/storage/activity';
import { clearAllLocalData } from '@/services/storage/clear';
import { getStorageEstimate, type StorageEstimateInfo } from '@/services/storage/estimate';
import type { Locale, ThemePreference } from '@/types';
import { downloadBlob } from '@/utils/files';
import { formatBytes, formatDateTime } from '@/utils/format';
import { cn } from '@/utils/cn';

const THEME_OPTIONS: { value: ThemePreference; labelKey: 'settings.theme.light' | 'settings.theme.dark' | 'settings.theme.system'; icon: typeof Sun }[] = [
  { value: 'light', labelKey: 'settings.theme.light', icon: Sun },
  { value: 'dark', labelKey: 'settings.theme.dark', icon: Moon },
  { value: 'system', labelKey: 'settings.theme.system', icon: Monitor },
];

const LANGUAGE_OPTIONS: { value: Locale; label: string; hint: string }[] = [
  { value: 'en', label: 'English', hint: 'LTR' },
  { value: 'ar', label: 'العربية', hint: 'RTL' },
];

function describeBackupError(error: unknown, t: Translate): string {
  if (error instanceof BackupError) {
    if (error.code === 'version') {
      return t('settings.backup.version', { version: error.version ?? BACKUP_FORMAT_VERSION });
    }
    if (error.code === 'empty') return t('settings.backup.empty');
  }
  return t('settings.backup.invalid');
}

function subjectCountLabel(count: number, t: Translate): string {
  return count === 1 ? t('common.subjectsCountOne') : t('common.subjectsCount', { count });
}

function SettingSection({
  icon,
  title,
  description,
  children,
  tone = 'default',
}: {
  icon: typeof Sun;
  title: ReactNode;
  description?: string;
  children: ReactNode;
  tone?: 'default' | 'danger';
}) {
  const Icon = icon;
  return (
    <Card className={cn(tone === 'danger' && 'border-danger/30')}>
      <CardHeader className="flex-row items-start gap-3">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-xl',
            tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent',
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function SettingsPage() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const snapshot = useLibrarySnapshot();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [storage, setStorage] = useState<StorageEstimateInfo | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<ParsedBackup | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [restorePending, setRestorePending] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearPending, setClearPending] = useState(false);

  const subjectCount = snapshot?.subjects.length ?? 0;
  const documents = snapshot?.documents ?? [];
  const documentCount = documents.length;
  const libraryBytes = documents.reduce((sum, document) => sum + document.size, 0);

  useEffect(() => {
    let active = true;
    void getStorageEstimate().then((estimate) => {
      if (active) setStorage(estimate);
    });
    return () => {
      active = false;
    };
  }, [subjectCount, documentCount]);

  async function handleExport() {
    setExporting(true);
    try {
      const backup = await createBackup();
      downloadBlob(backup.blob, backup.fileName);
      await logActivity({ type: 'library.exported' });
      toast({ title: t('toast.backupExported'), variant: 'success' });
    } catch (error) {
      console.error(error);
      toast({ title: t('toast.backupFailed'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  }

  async function handleImportFile(file: File) {
    setImporting(true);
    setImportError(null);
    setRestoreError(null);
    try {
      const parsed = file.name.toLowerCase().endsWith('.json')
        ? await readJsonBackup(file)
        : await readBackupArchive(file);
      setPendingBackup(parsed);
      setRestoreMode('merge');
      setReplaceConfirmed(false);
    } catch (error) {
      setImportError(describeBackupError(error, t));
    } finally {
      setImporting(false);
    }
  }

  async function handleRestore() {
    if (!pendingBackup) return;
    setRestorePending(true);
    setRestoreError(null);
    try {
      const summary = await restoreArchive(pendingBackup, restoreMode);
      await logActivity({ type: 'library.imported' });
      const description =
        summary.mode === 'replace'
          ? t('settings.backup.restored.replace', {
              subjects: subjectCountLabel(summary.subjectsAdded, t),
              documents: documentCountLabel(summary.documentsAdded, t),
            })
          : t('settings.backup.restored.merge', {
              subjects: subjectCountLabel(summary.subjectsAdded, t),
              documents: documentCountLabel(summary.documentsAdded, t),
              skipped: summary.subjectsSkipped + summary.documentsSkipped,
            });

      if (summary.mode === 'replace') {
        setTheme(pendingBackup.manifest.preferences.theme);
        setLocale(pendingBackup.manifest.preferences.language);
      }

      toast({ title: t('toast.backupImported'), description, variant: 'success' });
      setPendingBackup(null);
    } catch (error) {
      console.error(error);
      setRestoreError(t('toast.importFailed'));
    } finally {
      setRestorePending(false);
    }
  }

  async function handleClear() {
    setClearPending(true);
    try {
      await clearAllLocalData();
      setTheme('system');
      setLocale('en');
      toast({ title: t('toast.dataCleared'), variant: 'success' });
      setClearOpen(false);
    } catch (error) {
      console.error(error);
      toast({ title: t('common.error'), variant: 'error' });
    } finally {
      setClearPending(false);
    }
  }

  const quota = storage?.supported ? storage.quota : 0;
  const usage = storage?.supported ? storage.usage : 0;
  const percent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />

      <div className="grid gap-4 lg:grid-cols-2">
        <SettingSection
          icon={Monitor}
          title={t('settings.appearance.title')}
          description={t('settings.appearance.body')}
        >
          <fieldset>
            <legend className="sr-only">{t('settings.appearance.title')}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {THEME_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm transition-colors',
                    theme === option.value
                      ? 'border-accent bg-accent-soft text-foreground'
                      : 'border-border bg-card hover:bg-muted/60',
                  )}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={option.value}
                    checked={theme === option.value}
                    onChange={() => setTheme(option.value)}
                    className="size-4 accent-[var(--primary)]"
                  />
                  <option.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="font-medium">{t(option.labelKey)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </SettingSection>

        <SettingSection
          icon={Languages}
          title={t('settings.language.title')}
          description={t('settings.language.body')}
        >
          <fieldset>
            <legend className="sr-only">{t('settings.language.title')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {LANGUAGE_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 text-sm transition-colors',
                    locale === option.value
                      ? 'border-accent bg-accent-soft'
                      : 'border-border bg-card hover:bg-muted/60',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="language"
                      value={option.value}
                      checked={locale === option.value}
                      onChange={() => setLocale(option.value)}
                      className="size-4 accent-[var(--primary)]"
                    />
                    <span className="font-medium text-foreground">{option.label}</span>
                  </span>
                  <Badge variant="outline">{option.hint}</Badge>
                </label>
              ))}
            </div>
          </fieldset>
        </SettingSection>
      </div>

      <SettingSection
        icon={HardDrive}
        title={t('settings.storage.title')}
        description={t('settings.storage.body')}
      >
        <div className="space-y-4">
          {storage?.supported ? (
            <>
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium text-foreground">
                    {formatBytes(usage, locale)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t('settings.storage.quota')}: {formatBytes(quota, locale)}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  aria-label={t('settings.storage.title')}
                >
                  <div
                    className={cn('h-full rounded-full', percent > 85 ? 'bg-danger' : 'bg-accent')}
                    style={{ width: `${Math.max(percent, 1)}%` }}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">{t('settings.storage.documents')}</p>
                  <p className="mt-0.5 text-lg font-semibold text-foreground">
                    {documentCount}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">{t('settings.storage.subjects')}</p>
                  <p className="mt-0.5 text-lg font-semibold text-foreground">{subjectCount}</p>
                </div>
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">{t('document.size')}</p>
                  <p className="mt-0.5 text-lg font-semibold text-foreground">
                    {formatBytes(libraryBytes, locale)}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('settings.storage.unavailable')}</p>
          )}
          <Notice tone="info">{t('settings.storage.hint')}</Notice>
        </div>
      </SettingSection>

      <SettingSection
        icon={Archive}
        title={t('settings.backup.title')}
        description={t('settings.backup.body')}
      >
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            {t('settings.backup.format', { version: BACKUP_FORMAT_VERSION })}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void handleExport()} disabled={exporting}>
              {exporting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {exporting ? t('settings.backup.exporting') : t('settings.backup.export')}
            </Button>
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
            >
              {importing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload aria-hidden="true" />
              )}
              {importing ? t('settings.backup.importing') : t('settings.backup.import')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".smbak,.json,application/zip,application/json"
              className="sr-only"
              aria-label={t('settings.backup.import')}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void handleImportFile(file);
              }}
            />
          </div>

          {importError ? <Notice tone="danger">{importError}</Notice> : null}

          <Notice tone="info">{t('settings.storage.hint')}</Notice>
        </div>
      </SettingSection>

      <SettingSection
        icon={ShieldCheck}
        title={t('settings.privacy.title')}
        description={t('settings.privacy.body')}
      >
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li>{t('landing.privacy.point.local.title')}</li>
          <li>{t('landing.privacy.point.noUpload.title')}</li>
          <li>{t('landing.privacy.point.backup.title')}</li>
          <li>{t('landing.free.point.one')}</li>
          <li>{t('settings.privacy.noAi')}</li>
        </ul>
      </SettingSection>

      <SettingSection
        icon={Trash2}
        title={t('settings.danger.title')}
        description={t('settings.danger.body')}
        tone="danger"
      >
        <Button variant="destructive" onClick={() => setClearOpen(true)}>
          <Trash2 aria-hidden="true" />
          {t('settings.danger.action')}
        </Button>
      </SettingSection>

      <Dialog
        open={Boolean(pendingBackup)}
        onOpenChange={(open) => {
          if (!open && !restorePending) {
            setPendingBackup(null);
            setRestoreError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.backup.inspect.title')}</DialogTitle>
            <DialogDescription>{t('settings.backup.inspect.body')}</DialogDescription>
          </DialogHeader>

          {pendingBackup ? (
            <div className="space-y-4">
              <Notice tone="info">
                {t('settings.backup.summary', {
                  date: formatDateTime(Date.parse(pendingBackup.manifest.exportedAt), locale),
                  subjects: subjectCountLabel(pendingBackup.subjects.length, t),
                  documents: documentCountLabel(pendingBackup.documents.length, t),
                })}
              </Notice>

              <fieldset className="space-y-2">
                <legend className="sr-only">{t('settings.backup.inspect.title')}</legend>
                {(
                  [
                    { value: 'merge', label: t('settings.backup.mode.merge'), hint: t('settings.backup.mode.mergeHint') },
                    { value: 'replace', label: t('settings.backup.mode.replace'), hint: t('settings.backup.mode.replaceHint') },
                  ] as const
                ).map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors',
                      restoreMode === option.value
                        ? 'border-accent bg-accent-soft'
                        : 'border-border bg-card hover:bg-muted/60',
                    )}
                  >
                    <input
                      type="radio"
                      name="restore-mode"
                      className="mt-0.5 size-4 accent-[var(--primary)]"
                      checked={restoreMode === option.value}
                      onChange={() => {
                        setRestoreMode(option.value);
                        setReplaceConfirmed(false);
                      }}
                    />
                    <span className="space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        {option.label}
                      </span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        {option.hint}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>

              {restoreMode === 'replace' ? (
                <>
                  <Notice tone="danger">{t('settings.backup.replaceWarning')}</Notice>
                  <label className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/60 p-3 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={replaceConfirmed}
                      onChange={(event) => setReplaceConfirmed(event.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--danger)]"
                    />
                    <span className="leading-relaxed">{t('confirm.clearData.checkbox')}</span>
                  </label>
                </>
              ) : null}

              {restoreError ? <Notice tone="danger">{restoreError}</Notice> : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingBackup(null)}
              disabled={restorePending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant={restoreMode === 'replace' ? 'destructive' : 'default'}
              onClick={() => void handleRestore()}
              disabled={restorePending || (restoreMode === 'replace' && !replaceConfirmed)}
            >
              {restorePending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : null}
              {restorePending ? t('settings.backup.importing') : t('settings.backup.restore')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={t('confirm.clearData.title')}
        description={t('confirm.clearData.body')}
        confirmLabel={t('confirm.clearData.action')}
        checkboxLabel={t('confirm.clearData.checkbox')}
        pending={clearPending}
        onConfirm={() => void handleClear()}
      />
    </div>
  );
}
