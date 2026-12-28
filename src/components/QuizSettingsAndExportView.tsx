import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  Sliders,
  Printer,
  Download,
} from 'lucide-react';
import {
  ExtractedQuestion,
  QuizSettings,
  AnswerStatus,
  QuestionType,
  validateQuestionsForExport,
} from '../shared/schema';
import { ConnectedGoogleAccount } from '../services/googleAuth';
import {
  generateCsvExport,
  generateGiftExport,
  downloadTextFile,
} from '../utils/exportFormats';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PrintableExamModal } from './PrintableExamModal';

interface QuizSettingsAndExportViewProps {
  questions: ExtractedQuestion[];
  onChangeQuestions: (updated: ExtractedQuestion[]) => void;
  quizSettings: QuizSettings;
  onChangeQuizSettings: (updated: QuizSettings) => void;
  googleAccount: ConnectedGoogleAccount | null;
  isConnectingGoogle: boolean;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
  isExporting: boolean;
  exportError: string | null;
  onExecuteExport: () => void;
  onBackToReview: () => void;
  onNotify?: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const QuizSettingsAndExportView: React.FC<
  QuizSettingsAndExportViewProps
> = ({
  questions,
  onChangeQuestions,
  quizSettings,
  onChangeQuizSettings,
  googleAccount,
  isConnectingGoogle,
  onConnectGoogle,
  onDisconnectGoogle,
  isExporting,
  exportError,
  onExecuteExport,
  onBackToReview,
  onNotify,
}) => {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);

  const exportAllAsOptional = quizSettings.exportAllAsOptional ?? true;
  const shuffleOptions = quizSettings.shuffleOptions ?? false;

  const sectionCount = useMemo(() => {
    let count = 0;
    let lastSection = '';
    for (const q of questions) {
      const sec = (q.sectionTitle || '').trim();
      if (sec && sec !== lastSection) {
        count++;
        lastSection = sec;
      }
    }
    return count;
  }, [questions]);

  const validation = useMemo(
    () => validateQuestionsForExport(questions, quizSettings),
    [questions, quizSettings]
  );

  // Aligned strictly with validateQuestionsForExport logic
  const ungradedQuestions = useMemo(() => {
    if (!quizSettings.isQuiz || !quizSettings.autoGrading) {
      return [];
    }
    return questions.filter((q) => {
      if (q.type === QuestionType.PARAGRAPH || q.type === QuestionType.UNKNOWN) {
        return true;
      }
      if (q.answerStatus !== AnswerStatus.SOURCE_CONFIRMED) {
        return true;
      }
      if (q.type === QuestionType.SHORT_ANSWER) {
        return q.acceptedAnswers.length === 0;
      }
      return q.correctOptionIds.length === 0;
    });
  }, [questions, quizSettings.isQuiz, quizSettings.autoGrading]);

  const handleApplyDefaultPointsToAll = () => {
    const pts = Math.max(0, quizSettings.defaultPoints || 1);
    onChangeQuestions(questions.map((q) => ({ ...q, points: pts })));
    onNotify?.(`تم تطبيق ${pts} نقطة على جميع الأسئلة.`, 'success');
  };

  const handleApplyOptionalToAll = () => {
    const nextRequired = !exportAllAsOptional;
    onChangeQuestions(questions.map((q) => ({ ...q, required: nextRequired })));
    onNotify?.(
      nextRequired
        ? 'تم تعيين جميع الأسئلة كإجبارية.'
        : 'تم تعيين جميع الأسئلة كاختيارية.',
      'success'
    );
  };

  const handleAutoGroupSectionsByType = () => {
    const sectionOrder = [
      {
        title: 'اختيار من متعدد',
        description: 'اختر الإجابة الصحيحة لكل سؤال مما يلي.',
        matches: (t: QuestionType) =>
          t === QuestionType.SINGLE_CHOICE ||
          t === QuestionType.MULTIPLE_SELECT ||
          t === QuestionType.DROPDOWN,
      },
      {
        title: 'صح وخطأ',
        description: 'حدد ما إذا كانت كل عبارة صحيحة أم خاطئة.',
        matches: (t: QuestionType) => t === QuestionType.TRUE_FALSE,
      },
      {
        title: 'أسئلة مقالية وإجابات قصيرة',
        description: 'أجب عن الأسئلة التالية بإيجاز ووضوح.',
        matches: (t: QuestionType) =>
          t === QuestionType.SHORT_ANSWER ||
          t === QuestionType.PARAGRAPH ||
          t === QuestionType.UNKNOWN,
      },
    ];

    const grouped: ExtractedQuestion[] = [];
    for (const group of sectionOrder) {
      const items = questions.filter((q) => group.matches(q.type));
      items.forEach((q, idx) => {
        grouped.push({
          ...q,
          sectionTitle: group.title,
          sectionDescription: idx === 0 ? group.description : '',
        });
      });
    }

    const renumbered = grouped.map((q, idx) => ({ ...q, number: idx + 1 }));
    onChangeQuestions(renumbered);
    const createdSections = sectionOrder.filter((g) =>
      renumbered.some((q) => q.sectionTitle === g.title)
    ).length;
    onNotify?.(
      `تم تقسيم الأسئلة تلقائياً إلى ${createdSections} أقسام حسب نوع السؤال.`,
      'success'
    );
  };

  const handleClearAllSections = () => {
    onChangeQuestions(
      questions.map((q) => ({
        ...q,
        sectionTitle: '',
        sectionDescription: '',
      }))
    );
    onNotify?.('تم مسح جميع الأقسام من الأسئلة.', 'info');
  };

  const sanitizeFilename = (name: string) =>
    (name || 'namoothaj-quiz').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);

  const handleDownloadCsv = () => {
    const csv = generateCsvExport(questions, quizSettings);
    downloadTextFile(
      csv,
      `${sanitizeFilename(quizSettings.formTitle)}.csv`,
      'text/csv;charset=utf-8'
    );
    onNotify?.('تم تصدير ملف CSV بنجاح.', 'success');
  };

  const handleDownloadGift = () => {
    const gift = generateGiftExport(questions, quizSettings);
    downloadTextFile(
      gift,
      `${sanitizeFilename(quizSettings.formTitle)}.gift`,
      'text/plain;charset=utf-8'
    );
    onNotify?.('تم تصدير ملف GIFT (Moodle) بنجاح.', 'success');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <Sliders className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
            <span>إعدادات الاختبار والربط مع نماذج Google</span>
          </div>
          <h1 className="text-xl font-bold text-stone-900 dark:text-stone-50">
            ضبط إعدادات نموذج Google والتصدير
          </h1>
        </div>

        <button
          type="button"
          onClick={onBackToReview}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى ورشة المراجعة</span>
        </button>
      </div>

      {exportError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900 dark:text-red-200">
          <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">تعذر إتمام التصدير إلى نماذج Google</div>
            <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
              {exportError}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Metadata & Quiz Settings (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Form Information */}
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              1. معلومات النموذج الأساسية
            </h2>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="form-title-input"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  عنوان النموذج في Google Forms *
                </label>
                <input
                  id="form-title-input"
                  type="text"
                  value={quizSettings.formTitle}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      formTitle: e.target.value,
                    })
                  }
                  placeholder="أدخل عنوان الاختبار..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg focus:outline-none focus:border-[#0F766E] dark:focus:border-teal-500 text-stone-900 dark:text-stone-100"
                />
              </div>

              <div>
                <label
                  htmlFor="form-desc-input"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  وصف النموذج
                </label>
                <textarea
                  id="form-desc-input"
                  rows={2}
                  value={quizSettings.formDescription}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      formDescription: e.target.value,
                    })
                  }
                  placeholder="وصف مختصر يظهر أعلى النموذج..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg focus:outline-none focus:border-[#0F766E] dark:focus:border-teal-500 text-stone-900 dark:text-stone-100"
                />
              </div>

              <div>
                <label
                  htmlFor="form-intro-input"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  تعليمات تمهيدية للطلاب (اختياري)
                </label>
                <textarea
                  id="form-intro-input"
                  rows={2}
                  value={quizSettings.introInstructions}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      introInstructions: e.target.value,
                    })
                  }
                  placeholder="مثال: الزمن المتاح 45 دقيقة. يرجى مراجعة الإجابات قبل الإرسال."
                  className="w-full px-3.5 py-2 text-sm bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg focus:outline-none focus:border-[#0F766E] dark:focus:border-teal-500 text-stone-900 dark:text-stone-100"
                />
              </div>
            </div>
          </section>

          {/* 2. Quiz & Automatic Grading Configuration */}
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              2. إعدادات الاختبار والتصحيح التلقائي
            </h2>

            <div className="space-y-3">
              {/* Export All As Optional Toggle + Bulk Apply */}
              <div className="p-3.5 bg-teal-50/50 dark:bg-teal-950/25 border border-teal-200/80 dark:border-teal-900/60 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <label className="flex items-start gap-3 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={exportAllAsOptional}
                    onChange={(e) =>
                      onChangeQuizSettings({
                        ...quizSettings,
                        exportAllAsOptional: e.target.checked,
                      })
                    }
                    className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                  />
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      جعل جميع الأسئلة اختيارية عند التصدير
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      عند التفعيل، تُصدَّر جميع أسئلة Google Forms كاختيارية (غير إجبارية)
                      بغض النظر عن إعداد كل سؤال.
                    </p>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={handleApplyOptionalToAll}
                  className="px-3 py-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-white dark:bg-stone-800 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-50 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  تطبيق على جميع الأسئلة
                </button>
              </div>

              {/* Smart Option Shuffling Toggle */}
              <label className="flex items-start gap-3 p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={shuffleOptions}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      shuffleOptions: e.target.checked,
                    })
                  }
                  className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    خلط ترتيب الخيارات عشوائياً
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    تبقى أسئلة صح وخطأ والخيارات التي تتضمن عبارات مثل «جميع ما سبق» أو «لا شيء مما سبق» أو «أ و ب» بترتيبها الأصلي تلقائياً.
                  </p>
                </div>
              </label>

              {/* Form Sections Grouping Controls */}
              <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    أقسام النموذج (Page Breaks)
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                    عدد الأقسام الحالية: {sectionCount > 0 ? `${sectionCount} أقسام` : 'بدون أقسام (صفحة واحدة)'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleAutoGroupSectionsByType}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-white dark:bg-stone-800 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-50 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    تقسيم الأقسام تلقائياً حسب نوع السؤال
                  </button>
                  {sectionCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllSections}
                      className="px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      مسح جميع الأقسام
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={quizSettings.isQuiz}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      isQuiz: e.target.checked,
                    })
                  }
                  className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    تحويل النموذج إلى اختبار إلكتروني (Make this a quiz)
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    يفعّل خاصية الاختبارات الرسمية في نماذج Google لتخصيص النقاط ومفاتيح الإجابة.
                  </p>
                </div>
              </label>

              {quizSettings.isQuiz && (
                <>
                  <label className="flex items-start gap-3 p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quizSettings.autoGrading}
                      onChange={(e) =>
                        onChangeQuizSettings({
                          ...quizSettings,
                          autoGrading: e.target.checked,
                        })
                      }
                      className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        تفعيل التصحيح التلقائي للأسئلة ذات الإجابات المعتمدة
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        يتم إنشاء مفتاح إجابة فقط للأسئلة المؤكدة من المصدر أو المعتمدة يدوياً.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quizSettings.includeExplanationsInFeedback}
                      onChange={(e) =>
                        onChangeQuizSettings({
                          ...quizSettings,
                          includeExplanationsInFeedback: e.target.checked,
                        })
                      }
                      className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        إرفاق الشرح والتعليل في التغذية الراجعة للطالب
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        عند توفر شرح للإجابة، يُضاف تلقائياً إلى تعليقات الإجابة في Google Forms.
                      </p>
                    </div>
                  </label>

                  <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <label
                        htmlFor="default-points-input"
                        className="block text-xs font-semibold text-stone-800 dark:text-stone-200"
                      >
                        الدرجة الافتراضية لكل سؤال
                      </label>
                      <span className="text-xs text-stone-500 dark:text-stone-400">
                        وحّد درجات جميع الأسئلة بضغطة واحدة أو عدّل كل سؤال على حدة
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        id="default-points-input"
                        type="number"
                        min={0}
                        max={100}
                        value={quizSettings.defaultPoints}
                        onChange={(e) =>
                          onChangeQuizSettings({
                            ...quizSettings,
                            defaultPoints: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 px-3 py-1.5 text-sm font-semibold tabular-nums bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-center text-stone-900 dark:text-stone-100"
                      />
                      <button
                        type="button"
                        onClick={handleApplyDefaultPointsToAll}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-white dark:bg-stone-800 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-50 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        تطبيق على جميع الأسئلة
                      </button>
                    </div>
                  </div>
                </>
              )}

              <label className="flex items-start gap-3 p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={quizSettings.acceptingResponses}
                  onChange={(e) =>
                    onChangeQuizSettings({
                      ...quizSettings,
                      acceptingResponses: e.target.checked,
                    })
                  }
                  className="mt-1 rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    فتح النموذج لقبول الردود فور الإنشاء
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    افتراضياً يُحفظ النموذج كمسودة لتراجعه أولاً في Google Forms.
                  </p>
                </div>
              </label>
            </div>
          </section>

          {/* 3. Printable & Extra Export Formats */}
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              3. بدائل التصدير والطباعة الورقية
            </h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 bg-[#FAFAF9] dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                <span>نسخة للطباعة (طلاب + نموذج إجابة)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تصدير CSV (Excel)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadGift}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تصدير GIFT (Moodle)</span>
              </button>
            </div>
          </section>
        </div>

        {/* Summary, Google Connection & Export Action (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Grading & Points Summary */}
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              ملخص التصحيح والنقاط
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg">
                <div className="text-xs text-stone-500 dark:text-stone-400">إجمالي الأسئلة</div>
                <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums mt-1">
                  {questions.length}
                </div>
              </div>
              <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg">
                <div className="text-xs text-stone-500 dark:text-stone-400">مجموع النقاط</div>
                <div className="text-2xl font-bold text-[#0F766E] dark:text-teal-400 tabular-nums mt-1">
                  {validation.totalPoints}
                </div>
              </div>
              <div className="p-3.5 bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-lg">
                <div className="text-xs text-emerald-800 dark:text-emerald-300">تصحيح آلي</div>
                <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                  {validation.gradedQuestionsCount}
                </div>
              </div>
              <div className="p-3.5 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-lg">
                <div className="text-xs text-amber-900 dark:text-amber-300">تصحيح يدوي</div>
                <div className="text-xl font-bold text-amber-800 dark:text-amber-400 tabular-nums mt-1">
                  {validation.ungradedQuestionsCount}
                </div>
              </div>
            </div>

            {ungradedQuestions.length > 0 && (
              <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                    أسئلة بدون مفتاح تصحيح آلي ({ungradedQuestions.length}):
                  </span>
                  <button
                    type="button"
                    onClick={onBackToReview}
                    className="text-xs text-[#0F766E] dark:text-teal-400 hover:underline font-medium cursor-pointer"
                  >
                    مراجعتها الآن
                  </button>
                </div>
                <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-300 max-h-32 overflow-y-auto">
                  {ungradedQuestions.map((uq) => (
                    <li key={uq.id} className="truncate">
                      • سؤال #{uq.number}: {uq.text} (
                      {uq.type === QuestionType.UNKNOWN
                        ? 'بنية غير معروفة — يتطلب تحديد النوع'
                        : uq.type === QuestionType.PARAGRAPH
                        ? 'مقالي — تصحيح يدوي'
                        : uq.answerStatus === AnswerStatus.AI_SUGGESTED
                        ? 'إجابة مقترحة غير معتمدة'
                        : 'بدون إجابة'}
                      )
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Google Account Connection & Export Card */}
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                ربط حساب Google والتصدير المباشر
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                يستخدم التطبيق واجهة Google Forms API v1 الرسمية بأقل الصلاحيات اللازمة (
                <code dir="ltr" className="font-mono text-[11px]">
                  forms.body, drive.file, openid, email
                </code>
                ).
              </p>
            </div>

            <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  حالة الاتصال بحساب Google:
                </span>
                {googleAccount ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>متصل وجاهز للتصدير</span>
                  </span>
                ) : (
                  <span className="text-xs text-stone-500 dark:text-stone-400">غير متصل</span>
                )}
              </div>

              <div className="flex items-center justify-between">
                <GoogleSignInButton
                  account={googleAccount}
                  isConnecting={isConnectingGoogle}
                  onConnect={onConnectGoogle}
                  onDisconnect={onDisconnectGoogle}
                />
              </div>
            </div>

            {validation.blockingErrors.length > 0 && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-lg space-y-1.5">
                <div className="text-xs font-bold text-red-900 dark:text-red-200 flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                  <span>يوجد {validation.blockingErrors.length} خطأ يمنع التصدير:</span>
                </div>
                <ul className="text-xs text-red-800 dark:text-red-300 space-y-1">
                  {validation.blockingErrors.slice(0, 3).map((err) => (
                    <li key={err.id}>• {err.message}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              disabled={
                !googleAccount ||
                !validation.canExportAsStandardForm ||
                !quizSettings.formTitle.trim() ||
                isExporting
              }
              onClick={() => setShowConfirmModal(true)}
              className="w-full py-3 px-5 text-sm font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:bg-stone-300 dark:disabled:bg-stone-700 disabled:text-stone-500 dark:disabled:text-stone-400 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إنشاء النموذج وإضافة الأسئلة...</span>
                </>
              ) : (
                <>
                  <ExternalLink className="w-4 h-4" />
                  <span>تصدير وإنشاء نموذج Google الآن</span>
                </>
              )}
            </button>

            {!googleAccount && (
              <p className="text-xs text-center text-stone-500 dark:text-stone-400">
                يرجى ربط حساب Google أعلاه لتفعيل زر التصدير.
              </p>
            )}

            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-start gap-2 text-xs text-stone-500 dark:text-stone-400">
              <ShieldCheck className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
              <span>
                لا يقوم التطبيق بحفظ رموز وصول Google في المتصفح (localStorage)؛ تتم
                عملية التصدير بأمان عبر الخادم.
              </span>
            </div>
          </section>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-export-title"
        >
          <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h3
              id="confirm-export-title"
              className="text-base font-bold text-stone-900 dark:text-stone-100"
            >
              تأكيد إنشاء نموذج Google جديد في حسابك
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              سيقوم تطبيق <strong>نموذجك | Namoothaj AI</strong> بإنشاء نموذج Google
              جديد في حسابك (
              <span dir="ltr" className="font-medium text-stone-900 dark:text-stone-100">
                {googleAccount?.email}
              </span>
              ) بالمواصفات التالية:
            </p>
            <ul className="text-xs text-stone-700 dark:text-stone-200 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg p-3.5 space-y-1.5">
              <li>
                • <strong>عنوان النموذج:</strong> {quizSettings.formTitle}
              </li>
              <li>
                • <strong>عدد الأسئلة:</strong>{' '}
                <span className="tabular-nums">{questions.length}</span> سؤال
              </li>
              <li>
                • <strong>حالة الإلزامية:</strong>{' '}
                {exportAllAsOptional
                  ? 'جميع الأسئلة اختيارية عند التصدير'
                  : 'حسب إعداد كل سؤال في ورشة المراجعة'}
              </li>
              <li>
                • <strong>خلط الخيارات عشوائياً:</strong>{' '}
                {shuffleOptions
                  ? 'مفعّل (مع استثناء صح/خطأ وعبارات الترتيب الثابت)'
                  : 'غير مفعّل'}
              </li>
              <li>
                • <strong>عدد الأقسام (Page Breaks):</strong>{' '}
                <span className="tabular-nums">{sectionCount}</span>{' '}
                {sectionCount === 0 ? '(صفحة واحدة)' : 'قسم'}
              </li>
              <li>
                • <strong>وضع الاختبار:</strong>{' '}
                {quizSettings.isQuiz
                  ? `مفعّل (${validation.gradedQuestionsCount} بمفتاح معتمد · ${validation.totalPoints} نقطة)`
                  : 'نموذج عادي بدون درجات'}
              </li>
            </ul>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmModal(false);
                  onExecuteExport();
                }}
                className="px-5 py-2 text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
              >
                تأكيد وإنشاء النموذج
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrintModal && (
        <PrintableExamModal
          questions={questions}
          quizSettings={quizSettings}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
};
