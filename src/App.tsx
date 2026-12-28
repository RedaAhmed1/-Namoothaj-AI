import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  CheckCircle2,
  Trash2,
  FolderOpen,
  ArrowLeft,
  Loader2,
  XCircle,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Sun,
  Moon,
  Download,
  FileUp,
  ChevronLeft,
} from 'lucide-react';
import {
  ExtractedQuestion,
  QuizSettings,
  GoogleFormExportResult,
  ExtractionResultSchema,
  QuizSettingsSchema,
  computeExtractionReport,
} from './shared/schema';
import {
  initAuth,
  startPersonalGoogleSignIn,
  logoutGoogle,
  getPersonalSessionHeaders,
  ConnectedGoogleAccount,
} from './services/googleAuth';
import {
  apiFetch,
  formatClientErrorMessage,
  triggerServerSessionRefresh,
  SessionRefreshRequiredError,
} from './services/apiClient';
import {
  SavedProject,
  SessionDocumentAsset,
  saveProjectToIndexedDB,
  listProjectsFromIndexedDB,
  deleteProjectFromIndexedDB,
  savePendingUploadToIndexedDB,
  getPendingUploadFromIndexedDB,
  clearPendingUploadFromIndexedDB,
} from './services/storageService';
import {
  createBenchmarkSampleProject,
  generateSampleExamImageFile,
} from './services/sampleGenerator';
import { downloadTextFile } from './utils/exportFormats';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import {
  ExtractionReportView,
  ReviewFilterType,
} from './components/ExtractionReportView';
import { ReviewWorkspaceView } from './components/ReviewWorkspaceView';
import { QuizSettingsAndExportView } from './components/QuizSettingsAndExportView';
import { SuccessScreenView } from './components/SuccessScreenView';
import { SettingsAndHelpView } from './components/SettingsAndHelpView';
import { ToastContainer, ToastItem } from './components/ToastContainer';

type AppPage =
  | 'dashboard'
  | 'new_conversion'
  | 'processing'
  | 'report'
  | 'review'
  | 'quiz_settings'
  | 'success'
  | 'settings';

type ProcessingStage = 'ingesting' | 'extracting' | 'validating';

const PAGE_TO_HASH: Record<AppPage, string> = {
  dashboard: '#dashboard',
  new_conversion: '#new-conversion',
  processing: '#processing',
  report: '#report',
  review: '#review',
  quiz_settings: '#quiz-settings',
  success: '#success',
  settings: '#settings',
};

const HASH_TO_PAGE: Record<string, AppPage> = {
  '': 'dashboard',
  '#': 'dashboard',
  '#dashboard': 'dashboard',
  '#new-conversion': 'new_conversion',
  '#new_conversion': 'new_conversion',
  '#processing': 'processing',
  '#report': 'report',
  '#review': 'review',
  '#quiz-settings': 'quiz_settings',
  '#quiz_settings': 'quiz_settings',
  '#success': 'success',
  '#settings': 'settings',
};

function parseHashToPage(hash: string): AppPage {
  return HASH_TO_PAGE[hash.toLowerCase()] || 'dashboard';
}

function normalizeProject(proj: SavedProject): SavedProject {
  return {
    ...proj,
    quizSettings: {
      ...proj.quizSettings,
      exportAllAsOptional: proj.quizSettings?.exportAllAsOptional ?? true,
      shuffleOptions: proj.quizSettings?.shuffleOptions ?? false,
    },
  };
}

function isSafeDataUrlOrEmpty(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val) return undefined;
  if (/^data:(image\/|application\/pdf)/i.test(val)) return val;
  return undefined;
}

export default function App() {
  const [activePage, setActivePageState] = useState<AppPage>(() => {
    const parsed = parseHashToPage(window.location.hash);
    if (parsed === 'processing' || parsed === 'success') return 'dashboard';
    return parsed;
  });
  const [recentProjects, setRecentProjects] = useState<SavedProject[]>([]);
  const [currentProject, setCurrentProject] = useState<SavedProject | null>(null);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilterType>('all');
  const [projectsLoaded, setProjectsLoaded] = useState(false);

  // Theme state (persisted in localStorage)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('namoothaj_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Upload & SSE progress state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processingStage, setProcessingStage] =
    useState<ProcessingStage>('ingesting');
  const [processingMessage, setProcessingMessage] = useState<string>(
    'فحص صيغة الملف وتجهيز الصفحات للمعالجة...'
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importProjectInputRef = useRef<HTMLInputElement | null>(null);

  // Google Auth state
  const [googleAccount, setGoogleAccount] =
    useState<ConnectedGoogleAccount | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] =
    useState<GoogleFormExportResult | null>(null);

  // Toast notifications state
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync dark mode class & localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('namoothaj_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Hash navigation helper
  const navigateTo = useCallback((page: AppPage, replace = false) => {
    setActivePageState(page);
    const targetHash = PAGE_TO_HASH[page];
    if (window.location.hash !== targetHash) {
      if (replace) {
        window.history.replaceState(null, '', targetHash);
      } else {
        window.history.pushState(null, '', targetHash);
      }
    }
  }, []);

  // Listen to browser Back / Forward via hashchange
  useEffect(() => {
    const handleHashChange = () => {
      const nextPage = parseHashToPage(window.location.hash);
      if (
        (nextPage === 'report' ||
          nextPage === 'review' ||
          nextPage === 'quiz_settings') &&
        !currentProject
      ) {
        setActivePageState('dashboard');
        return;
      }
      if (nextPage === 'success' && !exportResult && !currentProject?.lastExportResult) {
        setActivePageState(currentProject ? 'quiz_settings' : 'dashboard');
        return;
      }
      if (nextPage === 'success' && !exportResult && currentProject?.lastExportResult) {
        setExportResult(currentProject.lastExportResult);
      }
      setActivePageState(nextPage);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [currentProject, exportResult]);

  // Load saved projects from IndexedDB and initialize Google Auth listener
  const refreshProjectsList = useCallback(async () => {
    try {
      const list = (await listProjectsFromIndexedDB()).map(normalizeProject);
      if (list.length === 0) {
        const sample = createBenchmarkSampleProject();
        await saveProjectToIndexedDB(sample);
        setRecentProjects([sample]);
        setCurrentProject(sample);
      } else {
        setRecentProjects(list);
        setCurrentProject((prev) => prev || list[0]);
      }

      const pendingFile = await getPendingUploadFromIndexedDB();
      if (pendingFile) {
        setSelectedFile(pendingFile);
        navigateTo('new_conversion', true);
      }
    } catch {
      const fallback = createBenchmarkSampleProject();
      setRecentProjects([fallback]);
      setCurrentProject(fallback);
    } finally {
      setProjectsLoaded(true);
    }
  }, [navigateTo]);

  useEffect(() => {
    refreshProjectsList();
    const unsub = initAuth(
      (account) => {
        setGoogleAccount(account);
      },
      (status) => {
        setGoogleAccount(null);
        if (status?.expiredReason) {
          setAuthError(status.expiredReason);
        }
      }
    );
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [refreshProjectsList]);

  // Guard initial hash page once projects finish loading
  useEffect(() => {
    if (!projectsLoaded) return;
    if (
      (activePage === 'report' ||
        activePage === 'review' ||
        activePage === 'quiz_settings') &&
      !currentProject
    ) {
      navigateTo('dashboard', true);
    }
  }, [projectsLoaded, activePage, currentProject, navigateTo]);

  const handleConnectGoogle = async () => {
    setIsConnectingGoogle(true);
    setAuthError(null);
    try {
      const res = await startPersonalGoogleSignIn();
      if (res.account) {
        setGoogleAccount(res.account);
        addToast('تم ربط حساب Google الشخصي بنجاح.', 'success');
      } else if (res.needsSetup) {
        setAuthError(
          res.errorMessage ||
            'يرجى إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في لوحة Secrets أولاً (راجع خطوات الإعداد في صفحة الإعدادات).'
        );
        navigateTo('settings');
      } else if (res.errorMessage) {
        setAuthError(res.errorMessage);
      }
    } catch (err: unknown) {
      setAuthError(
        formatClientErrorMessage(err, 'تعذر إتمام ربط حساب Google الشخصي.')
      );
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await logoutGoogle();
    setGoogleAccount(null);
    addToast('تم فصل حساب Google الشخصي.', 'info');
  };

  const persistUpdatedProject = async (updated: SavedProject) => {
    setCurrentProject(updated);
    try {
      await saveProjectToIndexedDB(updated);
      const list = (await listProjectsFromIndexedDB()).map(normalizeProject);
      setRecentProjects(list);
    } catch {
      // Ignore IndexedDB quota warnings
    }
  };

  const handleUpdateQuestions = (updatedQuestions: ExtractedQuestion[]) => {
    if (!currentProject) return;
    const nextExtraction = {
      ...currentProject.extraction,
      questions: updatedQuestions,
    };
    const nextReport = computeExtractionReport(nextExtraction);
    const updatedProj: SavedProject = {
      ...currentProject,
      updatedAt: new Date().toISOString(),
      extraction: nextExtraction,
      report: nextReport,
    };
    persistUpdatedProject(updatedProj);
  };

  const handleUpdateQuizSettings = (updatedSettings: QuizSettings) => {
    if (!currentProject) return;
    const updatedProj: SavedProject = {
      ...currentProject,
      updatedAt: new Date().toISOString(),
      quizSettings: updatedSettings,
    };
    persistUpdatedProject(updatedProj);
  };

  const handleExportProjectJson = (proj: SavedProject) => {
    const safeName = (proj.extraction.document.title || proj.fileName || 'project')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 60);
    downloadTextFile(
      JSON.stringify(proj, null, 2),
      `${safeName}.namoothaj.json`,
      'application/json;charset=utf-8'
    );
    addToast('تم تصدير نسخة احتياطية للمشروع بصيغة JSON.', 'success');
  };

  const handleImportProjectJson = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);

      const extractionParsed = ExtractionResultSchema.safeParse(parsed?.extraction);
      if (!extractionParsed.success) {
        throw new Error('ملف المشروع لا يحتوي على بنية أسئلة صالحة.');
      }

      const settingsCandidate = parsed?.quizSettings || {
        formTitle: extractionParsed.data.document.title || file.name,
      };
      const settingsParsed = QuizSettingsSchema.safeParse({
        ...settingsCandidate,
        exportAllAsOptional: settingsCandidate.exportAllAsOptional ?? true,
        shuffleOptions: settingsCandidate.shuffleOptions ?? false,
      });
      if (!settingsParsed.success) {
        throw new Error('إعدادات الاختبار داخل الملف غير صالحة.');
      }

      const existingIds = new Set(recentProjects.map((p) => p.id));
      const baseId =
        typeof parsed?.id === 'string' && parsed.id.trim()
          ? parsed.id.trim()
          : `proj_import_${Date.now()}`;
      const uniqueId = existingIds.has(baseId)
        ? `${baseId}_${Date.now()}`
        : baseId;

      const fileFormat: 'pdf' | 'docx' | 'image' =
        parsed?.fileFormat === 'pdf' ||
        parsed?.fileFormat === 'docx' ||
        parsed?.fileFormat === 'image'
          ? parsed.fileFormat
          : 'docx';

      const docAsset: SessionDocumentAsset | undefined = parsed?.documentAsset
        ? {
            fileName: String(
              parsed.documentAsset.fileName || parsed.fileName || file.name
            ),
            mimeType: String(
              parsed.documentAsset.mimeType || 'application/octet-stream'
            ),
            fileSize: Number(parsed.documentAsset.fileSize) || file.size,
            format:
              parsed.documentAsset.format === 'pdf' ||
              parsed.documentAsset.format === 'docx' ||
              parsed.documentAsset.format === 'image'
                ? parsed.documentAsset.format
                : fileFormat,
            totalPages: Math.max(
              1,
              Number(parsed.documentAsset.totalPages) ||
                extractionParsed.data.document.totalPages ||
                1
            ),
            dataUrl: isSafeDataUrlOrEmpty(parsed.documentAsset.dataUrl),
            docxPreviewHtml:
              typeof parsed.documentAsset.docxPreviewHtml === 'string'
                ? parsed.documentAsset.docxPreviewHtml
                : null,
          }
        : undefined;

      const importedProject: SavedProject = {
        id: uniqueId,
        createdAt:
          typeof parsed?.createdAt === 'string'
            ? parsed.createdAt
            : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        fileName: String(parsed?.fileName || file.name),
        fileFormat,
        fileSize: Number(parsed?.fileSize) || file.size,
        extraction: extractionParsed.data,
        report: computeExtractionReport(extractionParsed.data),
        quizSettings: settingsParsed.data,
        documentAsset: docAsset,
      };

      await persistUpdatedProject(importedProject);
      addToast('تم استيراد المشروع وحفظه محلياً بنجاح.', 'success');
    } catch (err: unknown) {
      addToast(
        formatClientErrorMessage(
          err,
          'تعذر استيراد ملف المشروع. تأكد من صلاحية ملف JSON.'
        ),
        'error'
      );
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  const handleFileSelect = (file: File | null) => {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      clearPendingUploadFromIndexedDB();
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['pdf', 'docx', 'png', 'jpg', 'jpeg', 'webp'];
    if (!allowedExts.includes(ext)) {
      setUploadError(
        'صيغة الملف غير مدعومة. يرجى رفع ملف بصيغة PDF أو DOCX أو صورة (PNG, JPG, WEBP).'
      );
      return;
    }

    if (file.size === 0) {
      setUploadError('الملف المختار فارغ (0 بايت). يرجى اختيار ملف صالح.');
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setUploadError('حجم الملف يتجاوز الحد الأقصى المسموح به (25 ميجابايت).');
      return;
    }

    setSelectedFile(file);
    savePendingUploadToIndexedDB(file);
  };

  const handlePrepareSampleExamFile = async () => {
    setUploadError(null);
    try {
      const file = await generateSampleExamImageFile();
      setSelectedFile(file);
      savePendingUploadToIndexedDB(file);
    } catch (err: unknown) {
      setUploadError(
        formatClientErrorMessage(err, 'تعذر تجهيز ملف الاختبار التجريبي.')
      );
    }
  };

  const handleStartExtraction = async () => {
    if (!selectedFile) return;
    setUploadError(null);
    navigateTo('processing');
    setProcessingStage('ingesting');
    setProcessingMessage('فحص صيغة الملف وتجهيز الصفحات للمعالجة...');

    try {
      await savePendingUploadToIndexedDB(selectedFile);

      let localDataUrl: string | undefined;
      if (selectedFile.size <= 12 * 1024 * 1024) {
        try {
          localDataUrl = await readFileAsDataUrl(selectedFile);
        } catch {
          localDataUrl = undefined;
        }
      }

      const formData = new FormData();
      formData.append('file', selectedFile);

      setProcessingStage('extracting');
      setProcessingMessage('جاري إرسال المستند لتحليل الأسئلة ونموذج الإجابة...');

      const res = await apiFetch(
        '/api/extract?stream=1',
        {
          method: 'POST',
          headers: {
            Accept: 'text/event-stream, application/json',
          },
          body: formData,
        },
        2
      );

      const contentType = res.headers.get('content-type') || '';
      let payload: any = null;

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let streamError: string | null = null;

        const processBlock = (rawBlock: string) => {
          const lines = rawBlock.split(/\r?\n/);
          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) return;
          const dataStr = dataLines.join('\n');
          let parsed: any;
          try {
            parsed = JSON.parse(dataStr);
          } catch {
            return;
          }
          if (eventName === 'progress') {
            if (
              parsed.stage === 'ingesting' ||
              parsed.stage === 'extracting' ||
              parsed.stage === 'validating'
            ) {
              setProcessingStage(parsed.stage);
            }
            if (typeof parsed.message === 'string' && parsed.message.trim()) {
              setProcessingMessage(parsed.message);
            }
          } else if (eventName === 'result') {
            payload = parsed;
          } else if (eventName === 'error') {
            streamError =
              parsed?.error || 'تعذر تحليل المستند واستخلاص الأسئلة.';
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const block = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            if (block.trim()) processBlock(block);
            sepIdx = buffer.indexOf('\n\n');
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) processBlock(buffer);

        if (streamError) {
          throw new Error(streamError);
        }
        if (!payload) {
          throw new Error('انقطع بث نتائج الاستخلاص قبل اكتماله.');
        }
      } else {
        setProcessingStage('validating');
        payload = await res.json();
        if (!res.ok) {
          throw new Error(
            payload?.error || 'تعذر تحليل المستند واستخلاص الأسئلة عبر Gemini AI.'
          );
        }
      }

      setProcessingStage('validating');
      setProcessingMessage('التحقق من سلامة البنية ومفاتيح الإجابة...');

      const { extraction, report, documentPreview } = payload;

      const asset: SessionDocumentAsset = {
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        fileSize: selectedFile.size,
        format: documentPreview.format,
        totalPages: documentPreview.totalPages || 1,
        dataUrl: localDataUrl,
        docxPreviewHtml: documentPreview.docxPreviewHtml,
      };

      const newProject: SavedProject = {
        id: `proj_${Date.now()}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        fileName: selectedFile.name,
        fileFormat: documentPreview.format,
        fileSize: selectedFile.size,
        extraction,
        report,
        quizSettings: {
          formTitle:
            extraction.document.title ||
            selectedFile.name.replace(/\.[^.]+$/, ''),
          formDescription: extraction.document.description || '',
          introInstructions: '',
          isQuiz: true,
          autoGrading: true,
          defaultPoints: 1,
          acceptingResponses: false,
          includeExplanationsInFeedback: true,
          exportAllAsOptional: true,
          shuffleOptions: false,
        },
        documentAsset: asset,
      };

      await persistUpdatedProject(newProject);
      await clearPendingUploadFromIndexedDB();
      setSelectedFile(null);
      setReviewFilter('all');
      addToast('اكتمل استخلاص الأسئلة بنجاح.', 'success');
      navigateTo('report');
    } catch (err: unknown) {
      if (err instanceof SessionRefreshRequiredError && window.self === window.top) {
        const lastRefresh = Number(
          sessionStorage.getItem('namoothaj_session_refresh_ts') || '0'
        );
        if (Date.now() - lastRefresh > 20000) {
          triggerServerSessionRefresh();
          return;
        }
      }

      setUploadError(
        formatClientErrorMessage(
          err,
          'حدث خطأ أثناء معالجة المستند. يرجى المحاولة مرة أخرى.'
        )
      );
      navigateTo('new_conversion');
    }
  };

  const handleExecuteGoogleFormExport = async () => {
    if (!currentProject) return;
    setIsExporting(true);
    setExportError(null);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getPersonalSessionHeaders(),
      };

      const exportRequestId = `${currentProject.id}_${currentProject.updatedAt}`;

      const res = await apiFetch(
        '/api/export/google-form',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            questions: currentProject.extraction.questions,
            quizSettings: currentProject.quizSettings,
            exportRequestId,
          }),
        },
        3
      );

      const data = (await res.json()) as GoogleFormExportResult;

      if (!res.ok && !data.partialSuccess) {
        throw new Error(
          data.error || 'تعذر إنشاء نموذج Google. يرجى التحقق من صلاحيات الحساب.'
        );
      }

      setExportResult(data);
      const updatedProj: SavedProject = {
        ...currentProject,
        lastExportResult: data,
      };
      await persistUpdatedProject(updatedProj);
      addToast('تم إنشاء نموذج Google Forms بنجاح.', 'success');
      navigateTo('success');
    } catch (err: unknown) {
      setExportError(
        formatClientErrorMessage(
          err,
          'حدث خطأ غير متوقع أثناء التصدير إلى نماذج Google.'
        )
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteSavedProject = async (id: string) => {
    await deleteProjectFromIndexedDB(id);
    const list = (await listProjectsFromIndexedDB()).map(normalizeProject);
    setRecentProjects(list);
    if (currentProject?.id === id) {
      setCurrentProject(list[0] || null);
    }
    addToast('تم حذف المشروع من المتصفح.', 'info');
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const activeWorkflowSteps: Array<{ id: AppPage; label: string; enabled: boolean }> = [
    { id: 'report', label: 'تقرير الاستخلاص', enabled: Boolean(currentProject) },
    { id: 'review', label: 'ورشة المراجعة', enabled: Boolean(currentProject) },
    { id: 'quiz_settings', label: 'إعدادات الاختبار', enabled: Boolean(currentProject) },
    {
      id: 'success',
      label: 'التصدير',
      enabled: Boolean(exportResult || currentProject?.lastExportResult),
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] dark:bg-[#0C0A09] text-stone-900 dark:text-stone-100">
      {/* Simplified Sticky Header: Wordmark + 3 Nav Links + Theme Toggle + Google Button */}
      <header className="no-print sticky top-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-xs border-b border-[#E7E5E4] dark:border-stone-800 px-4 sm:px-8 py-3 flex items-center justify-between gap-4 sm:gap-8">
        <a
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            navigateTo('dashboard');
          }}
          className="text-sm sm:text-lg font-bold tracking-tight text-stone-900 dark:text-stone-50 whitespace-nowrap shrink-0"
        >
          <span className="hidden sm:inline">Namoothaj AI </span>
          <span className="text-[#0F766E] dark:text-teal-400 font-semibold">
            <span className="hidden sm:inline">| </span>نموذجك
          </span>
        </a>

        <nav
          className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-600 dark:text-stone-300"
          aria-label="التنقل الرئيسي"
        >
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('dashboard');
            }}
            className={`hover:text-stone-900 dark:hover:text-stone-50 transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'dashboard'
                ? 'text-[#0F766E] dark:text-teal-400 font-semibold underline underline-offset-8'
                : ''
            }`}
          >
            لوحة التحكم
          </a>
          <a
            href="#new-conversion"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('new_conversion');
            }}
            className={`hover:text-stone-900 dark:hover:text-stone-50 transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'new_conversion'
                ? 'text-[#0F766E] dark:text-teal-400 font-semibold underline underline-offset-8'
                : ''
            }`}
          >
            تحويل جديد
          </a>
          <a
            href="#settings"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('settings');
            }}
            className={`hover:text-stone-900 dark:hover:text-stone-50 transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'settings'
                ? 'text-[#0F766E] dark:text-teal-400 font-semibold underline underline-offset-8'
                : ''
            }`}
          >
            الإعدادات والمساعدة
          </a>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            aria-label={isDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
            title={isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}
            className="p-2 rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-[#FAFAF9] dark:bg-stone-800 text-stone-600 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <GoogleSignInButton
            account={googleAccount}
            isConnecting={isConnectingGoogle}
            onConnect={handleConnectGoogle}
            onDisconnect={handleDisconnectGoogle}
            compact
          />
        </div>
      </header>

      {/* Mobile Primary Navigation Strip (3 links) */}
      <div className="no-print flex md:hidden items-center gap-2 overflow-x-auto px-4 py-2 bg-white dark:bg-stone-900 border-b border-[#E7E5E4] dark:border-stone-800 text-xs font-medium text-stone-600 dark:text-stone-300">
        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          className={`px-2.5 py-1 rounded whitespace-nowrap cursor-pointer ${
            activePage === 'dashboard'
              ? 'bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-300 font-semibold'
              : ''
          }`}
        >
          لوحة التحكم
        </button>
        <button
          type="button"
          onClick={() => navigateTo('new_conversion')}
          className={`px-2.5 py-1 rounded whitespace-nowrap cursor-pointer ${
            activePage === 'new_conversion'
              ? 'bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-300 font-semibold'
              : ''
          }`}
        >
          تحويل جديد
        </button>
        <button
          type="button"
          onClick={() => navigateTo('settings')}
          className={`px-2.5 py-1 rounded whitespace-nowrap cursor-pointer ${
            activePage === 'settings'
              ? 'bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-300 font-semibold'
              : ''
          }`}
        >
          الإعدادات والمساعدة
        </button>
      </div>

      {/* Compact 4-Step Workflow Stepper (when a project is active) */}
      {currentProject && activePage !== 'processing' && (
        <div
          className="no-print bg-[#FAFAF9] dark:bg-stone-950/80 border-b border-[#E7E5E4] dark:border-stone-800"
          aria-label="خطوات العمل"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
            {activeWorkflowSteps.map((step, idx) => {
              const isCurrent = activePage === step.id;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    disabled={!step.enabled}
                    onClick={() => {
                      if (step.id === 'success') {
                        const res = exportResult || currentProject.lastExportResult;
                        if (res) {
                          setExportResult(res);
                          navigateTo('success');
                        }
                      } else {
                        navigateTo(step.id);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isCurrent
                        ? 'bg-[#0F766E] dark:bg-teal-600 text-white font-semibold'
                        : step.enabled
                        ? 'text-stone-700 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 cursor-pointer'
                        : 'text-stone-400 dark:text-stone-600 cursor-not-allowed'
                    }`}
                  >
                    <span className="tabular-nums opacity-80">{idx + 1}.</span>
                    <span>{step.label}</span>
                  </button>
                  {idx < activeWorkflowSteps.length - 1 && (
                    <ChevronLeft
                      className="w-3.5 h-3.5 text-stone-300 dark:text-stone-700 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {authError && (
        <div className="no-print max-w-6xl mx-auto w-full px-4 pt-4">
          <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-200 rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3">
            <span>{authError}</span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={triggerServerSessionRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>تجديد الاتصال بالخادم</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-red-700 dark:text-red-300 font-semibold hover:underline cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1">
        {/* Hidden JSON Import Input */}
        <input
          ref={importProjectInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportProjectJson}
          className="hidden"
          aria-label="استيراد ملف مشروع JSON"
        />

        {/* PAGE A: DASHBOARD */}
        {activePage === 'dashboard' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-10">
            {/* Hero / Welcome Banner */}
            <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#0F766E] dark:text-teal-400 font-medium">
                  <span>منصة التحويل التعليمي الذكي</span>
                  <span aria-hidden="true">·</span>
                  <span>Gemini AI &amp; Google Forms API v1</span>
                </div>
                <h1
                  className="text-2xl sm:text-4xl font-bold text-stone-900 dark:text-stone-50 leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  من مستندك إلى اختبار إلكتروني جاهز خلال دقائق.
                </h1>
                <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed max-w-2xl">
                  ارفع ملفات الأسئلة والامتحانات بصيغة PDF أو Word (DOCX) أو صور
                  ممسوحة ضوئياً باللغتين العربية والإنجليزية. يستخلص النظام الأسئلة
                  والخيارات ونماذج الإجابة بدقة، ويتيح لك مراجعتها وتصديرها مباشرةً
                  إلى نماذج Google أو PDF للطباعة أو CSV و GIFT.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('new_conversion')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-xl transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>تحويل مستند جديد</span>
                  </button>

                  {currentProject && (
                    <button
                      type="button"
                      onClick={() => navigateTo('review')}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-stone-800 dark:text-stone-100 bg-stone-100 dark:bg-stone-800 rounded-xl hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                      <span>متابعة مراجعة المشروع الحالي</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Workflow Summary Panel */}
              <div className="lg:col-span-5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  خطوات العمل الأربع المتكاملة
                </h2>
                <ol className="space-y-3 text-xs text-stone-600 dark:text-stone-300">
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-md bg-[#0F766E] dark:bg-teal-600 text-white font-bold tabular-nums flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div>
                      <strong className="text-stone-900 dark:text-stone-100 block">
                        رفع المستند التعليمي (PDF / DOCX / صورة)
                      </strong>
                      <span>
                        يدعم المستندات الرقمية والممسوحة ضوئياً والمعادلات العلمية.
                      </span>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-md bg-[#0F766E] dark:bg-teal-600 text-white font-bold tabular-nums flex items-center justify-center shrink-0">
                      2
                    </span>
                    <div>
                      <strong className="text-stone-900 dark:text-stone-100 block">
                        الاستخلاص الهيكلي والتعرف على نموذج الإجابة
                      </strong>
                      <span>
                        يميز بدقة بين الإجابات المؤكدة في المصدر والإجابات المقترحة.
                      </span>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-md bg-[#0F766E] dark:bg-teal-600 text-white font-bold tabular-nums flex items-center justify-center shrink-0">
                      3
                    </span>
                    <div>
                      <strong className="text-stone-900 dark:text-stone-100 block">
                        ورشة المراجعة والتدقيق التفاعلية جنباً إلى جنب
                      </strong>
                      <span>
                        عدّل النصوص والخيارات والأقسام وقارنها بالمستند الأصلي.
                      </span>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-md bg-[#0F766E] dark:bg-teal-600 text-white font-bold tabular-nums flex items-center justify-center shrink-0">
                      4
                    </span>
                    <div>
                      <strong className="text-stone-900 dark:text-stone-100 block">
                        التصدير الفعلي إلى Google Forms أو الطباعة
                      </strong>
                      <span>
                        إنشاء الاختبار وتفعيل التصحيح الآلي أو تصدير CSV / GIFT.
                      </span>
                    </div>
                  </li>
                </ol>
              </div>
            </section>

            {/* Recent Local Projects (Stored in IndexedDB) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                    المشاريع المحلية المحفوظة على هذا المتصفح
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    يتم حفظ تقدمك محلياً عبر IndexedDB مع دعم التصدير والاستيراد بصيغة JSON
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => importProjectInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
                    <span>استيراد مشروع (.json)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('new_conversion')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#0F766E] dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    + مشروع تحويل جديد
                  </button>
                </div>
              </div>

              {recentProjects.length === 0 ? (
                <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-8 text-center space-y-3">
                  <p className="text-sm text-stone-600 dark:text-stone-300">
                    لا توجد مشاريع محفوظة حتى الآن. ابدأ برفع أول مستند أسئلة لتحويله.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateTo('new_conversion')}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer"
                  >
                    رفع مستند الآن
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {recentProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />
                            <span className="font-medium text-stone-700 dark:text-stone-200 truncate">
                              {proj.fileName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums shrink-0">
                              {formatFileSize(proj.fileSize)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleExportProjectJson(proj)}
                              aria-label={`تصدير مشروع ${proj.extraction.document.title} بصيغة JSON`}
                              title="تصدير نسخة احتياطية JSON"
                              className="p-1 text-stone-400 hover:text-[#0F766E] dark:hover:text-teal-400 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedProject(proj.id)}
                              aria-label={`حذف مشروع ${proj.extraction.document.title}`}
                              title="حذف المشروع"
                              className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 leading-snug">
                          {proj.extraction.document.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                          <span className="tabular-nums font-semibold text-stone-800 dark:text-stone-200">
                            {proj.report.totalQuestions} سؤال
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                            {proj.report.sourceConfirmedCount} إجابة مؤكدة
                          </span>
                          {proj.report.needsReviewCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums text-amber-700 dark:text-amber-400">
                                {proj.report.needsReviewCount} تحتاج مراجعة
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentProject(proj);
                            setReviewFilter('all');
                            navigateTo('review');
                          }}
                          className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer text-center"
                        >
                          فتح في ورشة المراجعة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentProject(proj);
                            navigateTo('report');
                          }}
                          className="py-2 px-3 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                        >
                          عرض التقرير
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentProject(proj);
                            navigateTo('quiz_settings');
                          }}
                          className="py-2 px-3 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                        >
                          إعدادات التصدير
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Supported Formats Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                  <FileText className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                  <span>مستندات PDF الرقمية والممسوحة</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  فهم بصري وهيكلية كاملة للصفحات المتعددة والرموز الرياضية والجداول
                  باللغتين العربية والإنجليزية.
                </p>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                  <span>ملفات Microsoft Word (DOCX)</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  استخلاص الفقرات والقوائم المرقمة والحرفية والجداول مع معاينة آمنة
                  ومباشرة لبنية المستند.
                </p>
              </div>
              <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
                  <ImageIcon className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                  <span>صور أوراق الاختبارات (PNG / JPG / WEBP)</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  تحليل متعدد الوسائط لأوراق الأسئلة المصورة مع إمكانية قص الأشكال
                  وإرفاقها مباشرةً بالأسئلة.
                </p>
              </div>
            </section>
          </div>
        )}

        {/* PAGE B: NEW CONVERSION (UPLOAD) */}
        {activePage === 'new_conversion' && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-50">
                رفع مستند أسئلة لتحويله إلى اختبار إلكتروني
              </h1>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                اختر ملف PDF أو Word (DOCX) أو صورة تحتوي على أسئلة، وسيقوم محرك
                Gemini AI بتحليل البنية واستخلاص الأسئلة والخيارات ونماذج الإجابة.
              </p>
            </div>

            {uploadError && (
              <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200">
                <div className="flex items-start gap-3">
                  <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={triggerServerSessionRefresh}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تجديد الاتصال بالخادم</span>
                </button>
              </div>
            )}

            {/* Drag and Drop Area */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                  handleFileSelect(e.dataTransfer.files[0]);
                }
              }}
              className={`bg-white dark:bg-stone-900 border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${
                isDragging
                  ? 'border-[#0F766E] bg-teal-50/40 dark:bg-teal-950/25'
                  : 'border-stone-300 dark:border-stone-700 hover:border-[#0F766E]/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="hidden"
                aria-label="اختيار ملف المستند"
              />

              {!selectedFile ? (
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-400 flex items-center justify-center mx-auto">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                      اسحب وأفلت ملف الأسئلة هنا، أو تصفح جهازك
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      الصيغ المدعومة: PDF · DOCX · PNG · JPG · WEBP (بحد أقصى 25 ميجابايت)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-5 py-2.5 text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
                    >
                      استعراض الملفات من جهازك
                    </button>

                    <button
                      type="button"
                      onClick={handlePrepareSampleExamFile}
                      className="px-4 py-2.5 text-xs font-semibold text-[#0F766E] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-950/60 transition-colors cursor-pointer"
                    >
                      تجهيز ورقة اختبار تجريبية للتحليل الفعلي
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-xl flex items-center justify-between gap-4 text-right">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="w-8 h-8 text-[#0F766E] dark:text-teal-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                          {selectedFile.name}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-2 mt-0.5">
                          <span className="uppercase">
                            {selectedFile.name.split('.').pop()}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatFileSize(selectedFile.size)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                      >
                        استبدال الملف
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFileSelect(null)}
                        className="px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-white dark:bg-stone-800 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        إزالة
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartExtraction}
                    className="w-full py-3.5 px-6 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>بدء تحليل المستند واستخلاص الأسئلة بالذكاء الاصطناعي</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 space-y-2 text-xs text-stone-600 dark:text-stone-300">
              <div className="font-bold text-stone-900 dark:text-stone-100">
                قواعد الأمانة العلمية في الاستخلاص:
              </div>
              <ul className="space-y-1">
                <li>• يحافظ المحرك على النص الأصلي للسؤال والخيارات دون ترجمة أو تلخيص.</li>
                <li>• يتم ربط نموذج الإجابة الموجود في نهاية المستند تلقائياً بالأسئلة المقابلة.</li>
                <li>• لا يقوم النظام باختراع مفاتيح إجابة للأسئلة غير المحلولة في المستند الأصلي.</li>
              </ul>
            </div>
          </div>
        )}

        {/* PAGE C: PROCESSING SCREEN (LIVE SSE PROGRESS) */}
        {activePage === 'processing' && (
          <div className="max-w-xl mx-auto px-4 py-16">
            <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-2xl p-8 space-y-6 text-center">
              <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-400 flex items-center justify-center mx-auto">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>

              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                  جاري تحليل المستند واستخلاص الأسئلة...
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {selectedFile?.name || 'المستند المرفوع'}
                </p>
                <p
                  className="text-xs font-medium text-[#0F766E] dark:text-teal-400 pt-1"
                  aria-live="polite"
                >
                  {processingMessage}
                </p>
              </div>

              <div className="space-y-3 text-right pt-2">
                <div className="p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#FAFAF9] dark:bg-stone-950/60 flex items-center gap-3 text-xs">
                  {processingStage === 'ingesting' ? (
                    <Loader2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 animate-spin shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="font-medium text-stone-800 dark:text-stone-200">
                    1. فحص صيغة الملف وتجهيز الصفحات للمعالجة
                  </span>
                </div>

                <div className="p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#FAFAF9] dark:bg-stone-950/60 flex items-center gap-3 text-xs">
                  {processingStage === 'extracting' ? (
                    <Loader2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 animate-spin shrink-0" />
                  ) : processingStage === 'validating' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-stone-300 dark:border-stone-600 shrink-0" />
                  )}
                  <span className="font-medium text-stone-800 dark:text-stone-200">
                    2. تحليل الأسئلة والخيارات ونماذج الإجابة عبر Gemini AI
                  </span>
                </div>

                <div className="p-3.5 rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-[#FAFAF9] dark:bg-stone-950/60 flex items-center gap-3 text-xs">
                  {processingStage === 'validating' ? (
                    <Loader2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-stone-300 dark:border-stone-600 shrink-0" />
                  )}
                  <span className="font-medium text-stone-800 dark:text-stone-200">
                    3. إزالة التكرار والتحقق من سلامة البنية وإصدار التقرير
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE D: EXTRACTION REPORT */}
        {activePage === 'report' && currentProject && (
          <ExtractionReportView
            extraction={currentProject.extraction}
            report={currentProject.report}
            fileName={currentProject.fileName}
            onSelectCategoryAndReview={(filter) => {
              setReviewFilter(filter);
              navigateTo('review');
            }}
            onProceedToReview={() => {
              setReviewFilter('all');
              navigateTo('review');
            }}
            onProceedToQuizSettings={() => navigateTo('quiz_settings')}
          />
        )}

        {/* PAGE E: REVIEW WORKSPACE */}
        {activePage === 'review' && currentProject && (
          <ReviewWorkspaceView
            questions={currentProject.extraction.questions}
            onChangeQuestions={handleUpdateQuestions}
            documentAsset={currentProject.documentAsset}
            quizSettings={currentProject.quizSettings}
            activeFilter={reviewFilter}
            onChangeFilter={setReviewFilter}
            onProceedToQuizSettings={() => navigateTo('quiz_settings')}
            onBackToReport={() => navigateTo('report')}
            onNotify={addToast}
          />
        )}

        {/* PAGE F: QUIZ SETTINGS & EXPORT */}
        {activePage === 'quiz_settings' && currentProject && (
          <QuizSettingsAndExportView
            questions={currentProject.extraction.questions}
            onChangeQuestions={handleUpdateQuestions}
            quizSettings={currentProject.quizSettings}
            onChangeQuizSettings={handleUpdateQuizSettings}
            googleAccount={googleAccount}
            isConnectingGoogle={isConnectingGoogle}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            isExporting={isExporting}
            exportError={exportError}
            onExecuteExport={handleExecuteGoogleFormExport}
            onBackToReview={() => navigateTo('review')}
            onNotify={addToast}
          />
        )}

        {/* PAGE G: SUCCESS SCREEN */}
        {activePage === 'success' && exportResult && (
          <SuccessScreenView
            result={exportResult}
            onCreateAnother={() => {
              setExportResult(null);
              navigateTo('new_conversion');
            }}
            onReturnToDashboard={() => navigateTo('dashboard')}
            onNotify={addToast}
          />
        )}

        {/* PAGE H: SETTINGS & HELP */}
        {activePage === 'settings' && (
          <SettingsAndHelpView
            googleAccount={googleAccount}
            isConnectingGoogle={isConnectingGoogle}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            onNotify={addToast}
          />
        )}
      </main>

      <footer className="no-print border-t border-[#E7E5E4] dark:border-stone-800 bg-white dark:bg-stone-900 py-5 px-4 sm:px-8 text-xs text-stone-500 dark:text-stone-400">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            نموذجك | Namoothaj AI — أداة شخصية لتحويل المستندات التعليمية إلى اختبارات Google Forms
          </span>
          <span>تخزين محلي خاص عبر IndexedDB بدون تسجيل مستخدمين</span>
        </div>
      </footer>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
