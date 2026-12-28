import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  AnswerStatus,
  ExtractedQuestion,
  QuestionType,
  QuizSettings,
} from '../shared/schema';

interface PrintableExamModalProps {
  questions: ExtractedQuestion[];
  quizSettings: QuizSettings;
  onClose: () => void;
}

export const PrintableExamModal: React.FC<PrintableExamModalProps> = ({
  questions,
  quizSettings,
  onClose,
}) => {
  let lastSection = '';

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/60 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="printable-exam-title"
    >
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Non-printing modal toolbar */}
        <div className="no-print px-5 py-3.5 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between gap-3 bg-[#FAFAF9] dark:bg-stone-950/60">
          <div>
            <h2
              id="printable-exam-title"
              className="text-sm font-bold text-stone-900 dark:text-stone-100"
            >
              معاينة الطباعة (نسخة الطالب + نموذج الإجابة)
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              يُطبع نموذج الإجابة تلقائياً في صفحة منفصلة بعد أسئلة الطلاب.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق معاينة الطباعة"
              className="p-2 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 rounded-lg hover:bg-stone-200/60 dark:hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Content */}
        <div className="overflow-y-auto p-6 sm:p-8 bg-white text-stone-900 space-y-6">
          {/* Student Copy Header */}
          <div className="border-b-2 border-stone-800 pb-4 space-y-1.5">
            <h1 className="text-xl font-bold text-stone-900">
              {quizSettings.formTitle || 'اختبار'}
            </h1>
            {quizSettings.formDescription && (
              <p className="text-xs text-stone-600 leading-relaxed">
                {quizSettings.formDescription}
              </p>
            )}
            {quizSettings.introInstructions && (
              <p className="text-xs text-stone-700 bg-stone-50 border border-stone-200 rounded px-3 py-1.5">
                <strong>التعليمات:</strong> {quizSettings.introInstructions}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-stone-700">
              <span>اسم الطالب/ة: ____________________________</span>
              <span>الشعبة / الصف: ______________</span>
              <span>التاريخ: ____ / ____ / ______</span>
            </div>
          </div>

          {/* Student Questions */}
          <div className="space-y-5">
            {questions.map((q) => {
              const sec = (q.sectionTitle || '').trim();
              const showSectionHeader = sec && sec !== lastSection;
              if (showSectionHeader) lastSection = sec;

              return (
                <div key={q.id} className="space-y-2.5 print-avoid-break">
                  {showSectionHeader && (
                    <div className="pt-2 pb-1 border-b border-stone-300 text-sm font-bold text-stone-900">
                      {sec}
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-4">
                    <p className="text-sm font-semibold text-stone-900 leading-relaxed math-content">
                      <span className="tabular-nums ml-1">{q.number}.</span>
                      {q.text}
                    </p>
                    <span className="text-xs text-stone-500 tabular-nums whitespace-nowrap shrink-0">
                      ({q.points} {q.points === 1 ? 'درجة' : 'درجات'})
                    </span>
                  </div>

                  {q.croppedImageDataUrl && (
                    <img
                      src={q.croppedImageDataUrl}
                      alt={`شكل مرتبط بالسؤال ${q.number}`}
                      referrerPolicy="no-referrer"
                      className="max-h-52 rounded border border-stone-300"
                    />
                  )}

                  {q.options.length > 0 && (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-4 text-xs text-stone-800">
                      {q.options.map((opt) => (
                        <li key={opt.id} className="flex items-center gap-2 math-content">
                          <span className="w-3.5 h-3.5 rounded-full border border-stone-400 inline-block shrink-0" />
                          <span className="font-semibold">{opt.label})</span>
                          <span>{opt.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {q.type === QuestionType.SHORT_ANSWER && (
                    <div className="pr-4 pt-2 text-xs text-stone-400">
                      الإجابة: ________________________________________________
                    </div>
                  )}

                  {q.type === QuestionType.PARAGRAPH && (
                    <div className="pr-4 pt-2 space-y-3 text-stone-300">
                      <div className="border-b border-stone-300 h-4" />
                      <div className="border-b border-stone-300 h-4" />
                      <div className="border-b border-stone-300 h-4" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Answer Key Page */}
          <div className="print-page-break pt-6 border-t-2 border-dashed border-stone-400 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                نموذج الإجابة المعتمد (خاص بالمعلم)
              </h2>
              <p className="text-xs text-stone-500">
                {quizSettings.formTitle}
              </p>
            </div>

            <table className="w-full text-xs border-collapse border border-stone-300">
              <thead>
                <tr className="bg-stone-100">
                  <th className="border border-stone-300 px-3 py-2 text-right">#</th>
                  <th className="border border-stone-300 px-3 py-2 text-right">الإجابة الصحيحة</th>
                  <th className="border border-stone-300 px-3 py-2 text-right">الحالة</th>
                  <th className="border border-stone-300 px-3 py-2 text-right">الدرجة</th>
                  <th className="border border-stone-300 px-3 py-2 text-right">الشرح</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((q) => {
                  const optMap = new Map(q.options.map((o) => [o.id, `${o.label}) ${o.text}`]));
                  const answerText =
                    q.type === QuestionType.PARAGRAPH
                      ? 'تصحيح يدوي'
                      : q.type === QuestionType.SHORT_ANSWER
                      ? q.acceptedAnswers.join(' / ') || 'غير محددة'
                      : q.correctOptionIds
                          .map((id) => optMap.get(id))
                          .filter(Boolean)
                          .join(' + ') || 'غير محددة';
                  const statusLabel =
                    q.answerStatus === AnswerStatus.SOURCE_CONFIRMED
                      ? 'مؤكدة'
                      : q.answerStatus === AnswerStatus.AI_SUGGESTED
                      ? 'مقترحة (غير معتمدة)'
                      : 'غير محددة';

                  return (
                    <tr key={q.id}>
                      <td className="border border-stone-300 px-3 py-2 tabular-nums font-semibold">
                        {q.number}
                      </td>
                      <td className="border border-stone-300 px-3 py-2 math-content">
                        {answerText}
                      </td>
                      <td className="border border-stone-300 px-3 py-2">{statusLabel}</td>
                      <td className="border border-stone-300 px-3 py-2 tabular-nums">
                        {q.points}
                      </td>
                      <td className="border border-stone-300 px-3 py-2 text-stone-600 leading-relaxed">
                        {q.explanation || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
