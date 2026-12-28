import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Copy,
  Check,
  PlusCircle,
  LayoutDashboard,
} from 'lucide-react';
import { GoogleFormExportResult } from '../shared/schema';

interface SuccessScreenViewProps {
  result: GoogleFormExportResult;
  onCreateAnother: () => void;
  onReturnToDashboard: () => void;
  onNotify?: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const SuccessScreenView: React.FC<SuccessScreenViewProps> = ({
  result,
  onCreateAnother,
  onReturnToDashboard,
  onNotify,
}) => {
  const [copiedResponder, setCopiedResponder] = useState(false);
  const [copiedEdit, setCopiedEdit] = useState(false);

  const handleCopy = async (text: string, type: 'responder' | 'edit') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'responder') {
        setCopiedResponder(true);
        onNotify?.('تم نسخ رابط الإجابة للطلاب.', 'success');
        setTimeout(() => setCopiedResponder(false), 2000);
      } else {
        setCopiedEdit(true);
        onNotify?.('تم نسخ رابط تحرير النموذج.', 'success');
        setTimeout(() => setCopiedEdit(false), 2000);
      }
    } catch {
      onNotify?.('تعذر نسخ الرابط تلقائياً.', 'error');
    }
  };

  const stageItems = [
    {
      label: 'إنشاء النموذج الأساسي في حساب Google',
      done: result.stages.formCreated,
    },
    {
      label: 'إضافة الأسئلة والخيارات بالترتيب الأصلي',
      done: result.stages.questionsAdded,
    },
    {
      label: 'تفعيل إعدادات الاختبار ومفاتيح الإجابة المعتمدة',
      done: result.stages.quizConfigured,
    },
    {
      label: 'استرجاع روابط التحرير والمشاركة الرسمية من Google',
      done: result.stages.responderUrlRetrieved,
    },
    {
      label: 'ضبط حالة النشر وقبول الردود تلقائياً',
      done: result.stages.publishedStateConfigured,
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Main Confirmation Card */}
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              result.success
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-amber-600 dark:text-amber-400'
            }`}
          >
            {result.success ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <AlertTriangle className="w-6 h-6" />
            )}
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-[#0F766E] dark:text-teal-400">
              {result.success
                ? 'اكتملت عملية التصدير إلى Google Forms بنجاح'
                : 'تم إنشاء النموذج الأساسي مع ملاحظات جزئية'}
            </div>
            <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-50">
              {result.formTitle}
            </h1>
            {result.error && (
              <p className="text-xs text-red-700 dark:text-red-400 mt-1">{result.error}</p>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg">
            <div className="text-xs text-stone-500 dark:text-stone-400">إجمالي الأسئلة المنشأة</div>
            <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums mt-1">
              {result.totalQuestionsCreated}
            </div>
          </div>
          <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg">
            <div className="text-xs text-stone-500 dark:text-stone-400">
              الأسئلة المزودة بمفتاح تصحيح
            </div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
              {result.questionsWithAnswerKeys}
            </div>
          </div>
          <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg">
            <div className="text-xs text-stone-500 dark:text-stone-400">إجمالي النقاط الممكنة</div>
            <div className="text-2xl font-bold text-[#0F766E] dark:text-teal-400 tabular-nums mt-1">
              {result.totalPossiblePoints}
            </div>
          </div>
        </div>

        {/* Official Google Forms Links */}
        <div className="space-y-4 pt-2">
          {result.editUrl && (
            <div className="p-4 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                  رابط تحرير النموذج (خاص بالمعلم في Google Forms):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(result.editUrl!, 'edit')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-md hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                  >
                    {copiedEdit ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الرابط</span>
                      </>
                    )}
                  </button>
                  <a
                    href={result.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-md"
                  >
                    <span>فتح نموذج Google للتحرير</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              <div
                dir="ltr"
                className="text-xs font-mono text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded px-3 py-2 truncate"
              >
                {result.editUrl}
              </div>
            </div>
          )}

          {result.responderUrl && (
            <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 rounded-xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  رابط الإجابة للطلاب (Responder Link):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(result.responderUrl!, 'responder')}
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-white dark:bg-stone-800 border border-emerald-300 dark:border-emerald-800 rounded-md hover:bg-emerald-50 dark:hover:bg-stone-700 cursor-pointer"
                  >
                    {copiedResponder ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>تم نسخ رابط الطلاب</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ رابط الطلاب</span>
                      </>
                    )}
                  </button>
                  <a
                    href={result.responderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                  >
                    <span>معاينة صفحة الطالب</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              <div
                dir="ltr"
                className="text-xs font-mono text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 border border-emerald-200 dark:border-emerald-900/60 rounded px-3 py-2 truncate"
              >
                {result.responderUrl}
              </div>
            </div>
          )}
        </div>

        {/* Export Warnings / Notes */}
        {result.warnings && result.warnings.length > 0 && (
          <div className="space-y-2 border-t border-stone-100 dark:border-stone-800 pt-5">
            <h2 className="text-xs font-bold text-amber-900 dark:text-amber-300">
              ملاحظات وتنبيهات التصدير ({result.warnings.length}):
            </h2>
            <ul className="space-y-1.5">
              {result.warnings.map((w, idx) => (
                <li
                  key={idx}
                  className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg px-3 py-2 flex items-start gap-2 leading-relaxed"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Stage-by-Stage Execution Report */}
        <div className="border-t border-stone-100 dark:border-stone-800 pt-5 space-y-3">
          <h2 className="text-xs font-bold text-stone-700 dark:text-stone-300">
            سجل مراحل التنفيذ الفعلي عبر Google Forms API:
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {stageItems.map((st, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg px-3 py-2"
              >
                {st.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                )}
                <span>{st.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={onReturnToDashboard}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>العودة إلى لوحة التحكم</span>
          </button>

          <button
            type="button"
            onClick={onCreateAnother}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>تحويل مستند آخر</span>
          </button>
        </div>
      </div>
    </div>
  );
};
