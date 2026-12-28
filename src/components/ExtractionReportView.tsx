import React, { useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  FileText,
  ArrowLeft,
  Sparkles,
  FileWarning,
} from 'lucide-react';
import {
  ConfidenceLevel,
  ExtractionReportStats,
  ExtractionResult,
  QuestionType,
} from '../shared/schema';

export type ReviewFilterType =
  | 'all'
  | 'needs_review'
  | 'high_confidence'
  | 'low_confidence'
  | 'source_confirmed'
  | 'ai_suggested'
  | 'unknown_answer'
  | 'single_choice'
  | 'multiple_select'
  | 'true_false'
  | 'dropdown'
  | 'short_answer'
  | 'paragraph';

interface ExtractionReportViewProps {
  extraction: ExtractionResult;
  report: ExtractionReportStats;
  fileName: string;
  onSelectCategoryAndReview: (filter: ReviewFilterType) => void;
  onProceedToReview: () => void;
  onProceedToQuizSettings: () => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  [QuestionType.SINGLE_CHOICE]: 'اختيار من متعدد (إجابة واحدة)',
  [QuestionType.MULTIPLE_SELECT]: 'تحديد متعدد (عدة إجابات)',
  [QuestionType.TRUE_FALSE]: 'صح أو خطأ',
  [QuestionType.DROPDOWN]: 'قائمة منسدلة',
  [QuestionType.SHORT_ANSWER]: 'إجابة قصيرة',
  [QuestionType.PARAGRAPH]: 'مقالي / فقرة',
  [QuestionType.UNKNOWN]: 'بنية غير محددة',
};

export const ExtractionReportView: React.FC<ExtractionReportViewProps> = ({
  extraction,
  report,
  fileName,
  onSelectCategoryAndReview,
  onProceedToReview,
  onProceedToQuizSettings,
}) => {
  // Deduplicate questions that are both UNKNOWN type and LOW confidence (backward-compatible with older saved reports)
  const deduplicatedLowOrUnextractable = useMemo(() => {
    if (typeof report.lowOrUnextractableCount === 'number') {
      return report.lowOrUnextractableCount;
    }
    return extraction.questions.filter(
      (q) =>
        q.confidence === ConfidenceLevel.LOW ||
        q.type === QuestionType.UNKNOWN ||
        !q.text.trim()
    ).length;
  }, [report.lowOrUnextractableCount, extraction.questions]);

  const statCards: Array<{
    id: ReviewFilterType;
    label: string;
    value: number;
    subtext: string;
    tone: 'neutral' | 'success' | 'warning' | 'danger';
  }> = [
    {
      id: 'all',
      label: 'إجمالي الأسئلة المستخلصة',
      value: report.totalQuestions,
      subtext: `من إجمالي ${report.totalPages} صفحات معالجة`,
      tone: 'neutral',
    },
    {
      id: 'high_confidence',
      label: 'أسئلة بثقة استخلاص عالية',
      value: report.highConfidenceCount,
      subtext: 'بنية واضحة ومكتملة الخيارات',
      tone: 'success',
    },
    {
      id: 'needs_review',
      label: 'أسئلة تتطلب مراجعة يدوية',
      value: report.needsReviewCount,
      subtext: 'تتضمن تنبيهات أو رسوماً أو إجابات مقترحة',
      tone: report.needsReviewCount > 0 ? 'warning' : 'neutral',
    },
    {
      id: 'low_confidence',
      label: 'أسئلة منخفضة الثقة / غير مكتملة',
      value: deduplicatedLowOrUnextractable,
      subtext: 'تحتاج تدقيق النص أو تحديد النوع',
      tone: deduplicatedLowOrUnextractable > 0 ? 'danger' : 'neutral',
    },
    {
      id: 'source_confirmed',
      label: 'إجابات مؤكدة من المصدر',
      value: report.sourceConfirmedCount,
      subtext: 'موثقة في نموذج الإجابة أو المستند',
      tone: 'success',
    },
    {
      id: 'ai_suggested',
      label: 'إجابات مقترحة بالذكاء الاصطناعي',
      value: report.aiSuggestedCount,
      subtext: 'تتطلب موافقتك الصريحة قبل اعتمادها',
      tone: report.aiSuggestedCount > 0 ? 'warning' : 'neutral',
    },
    {
      id: 'unknown_answer',
      label: 'أسئلة بدون إجابة معروفة',
      value: report.unknownAnswerCount,
      subtext: 'غير محلولة في المستند الأصلي',
      tone: 'neutral',
    },
  ];

  const toneBorderMap = {
    neutral:
      'border-[#E7E5E4] dark:border-stone-800 hover:border-teal-600/50 dark:hover:border-teal-500/50',
    success:
      'border-emerald-200/80 dark:border-emerald-900/70 hover:border-emerald-400 dark:hover:border-emerald-700',
    warning:
      'border-amber-200/80 dark:border-amber-900/70 hover:border-amber-400 dark:hover:border-amber-700',
    danger:
      'border-red-200/80 dark:border-red-900/70 hover:border-red-400 dark:hover:border-red-700',
  };

  const toneValueColorMap = {
    neutral: 'text-stone-900 dark:text-stone-100',
    success: 'text-emerald-700 dark:text-emerald-400',
    warning: 'text-amber-700 dark:text-amber-400',
    danger: 'text-red-700 dark:text-red-400',
  };

  const filterMap: Partial<Record<QuestionType, ReviewFilterType>> = {
    [QuestionType.SINGLE_CHOICE]: 'single_choice',
    [QuestionType.MULTIPLE_SELECT]: 'multiple_select',
    [QuestionType.TRUE_FALSE]: 'true_false',
    [QuestionType.DROPDOWN]: 'dropdown',
    [QuestionType.SHORT_ANSWER]: 'short_answer',
    [QuestionType.PARAGRAPH]: 'paragraph',
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header Banner */}
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <FileText className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
            <span>تقرير التحليل والاستخلاص</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-stone-700 dark:text-stone-200">{fileName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{report.totalPages} صفحات</span>
          </div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-50 leading-snug">
            {extraction.document.title}
          </h1>
          {extraction.document.description && (
            <p className="text-sm text-stone-600 dark:text-stone-300 max-w-3xl leading-relaxed">
              {extraction.document.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onProceedToQuizSettings}
            className="px-4 py-2.5 text-sm font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            إعدادات الاختبار والتصدير
          </button>
          <button
            type="button"
            onClick={onProceedToReview}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>بدء مراجعة وتدقيق الأسئلة</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive Report Categories Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            ملخص نتائج الاستخلاص وحالة الإجابات
          </h2>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            انقر على أي فئة لتصفية الأسئلة مباشرة في ورشة المراجعة
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectCategoryAndReview(card.id)}
              className={`text-right bg-white dark:bg-stone-900 border ${toneBorderMap[card.tone]} rounded-xl p-5 transition-all hover:shadow-xs flex flex-col justify-between gap-3 cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                  {card.label}
                </span>
                {card.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                {card.tone === 'warning' && (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                {card.tone === 'danger' && (
                  <FileWarning className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                )}
                {card.tone === 'neutral' && (
                  <HelpCircle className="w-4 h-4 text-stone-400 dark:text-stone-500 shrink-0" />
                )}
              </div>

              <div>
                <div
                  className={`text-3xl font-bold tabular-nums ${toneValueColorMap[card.tone]}`}
                >
                  {card.value}
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  {card.subtext}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Question Type Distribution & Warnings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            توزيع أنواع الأسئلة في المستند
          </h2>

          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((type) => {
              const count = report.typeDistribution[type] || 0;
              if (count === 0 && type === QuestionType.UNKNOWN) return null;
              const pct =
                report.totalQuestions > 0
                  ? Math.round((count / report.totalQuestions) * 100)
                  : 0;

              return (
                <div
                  key={type}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCategoryAndReview(filterMap[type] || 'all')
                        }
                        className="font-medium text-stone-800 dark:text-stone-200 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors cursor-pointer"
                      >
                        {QUESTION_TYPE_LABELS[type]}
                      </button>
                      <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                        {count} سؤال ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] dark:bg-teal-500 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            ملاحظات وتنبيهات الفحص الذكي
          </h2>

          {report.documentWarnings.length === 0 &&
          report.needsReviewCount === 0 ? (
            <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-lg flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                جميع الأسئلة المستخلصة واضحة ومكتملة البنية، ولم يتم رصد أي تعارضات
                في نموذج الإجابة.
              </div>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {report.documentWarnings.map((warn, i) => (
                <li
                  key={i}
                  className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{warn}</span>
                </li>
              ))}
              {report.aiSuggestedCount > 0 && (
                <li className="p-3 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 rounded-lg flex items-start gap-2.5 text-xs text-teal-950 dark:text-teal-200 leading-relaxed">
                  <Sparkles className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    يوجد <strong className="tabular-nums">{report.aiSuggestedCount}</strong>{' '}
                    سؤال بإجابة مقترحة من الذكاء الاصطناعي. لن يتم تفعيل التصحيح
                    التلقائي لها في نماذج Google إلا بعد ضغطك على زر{' '}
                    <strong>«اعتماد الإجابة»</strong> داخل ورشة المراجعة.
                  </span>
                </li>
              )}
              {report.visualDependencyCount > 0 && (
                <li className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    تم رصد{' '}
                    <strong className="tabular-nums">
                      {report.visualDependencyCount}
                    </strong>{' '}
                    سؤال يرتبط بشكل أو رسم بياني في المستند الأصلي (يمكنك قص الشكل وإرفاقه داخل ورشة المراجعة).
                  </span>
                </li>
              )}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
