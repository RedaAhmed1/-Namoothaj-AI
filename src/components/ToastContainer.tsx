import React from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'warning' | 'error';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none no-print"
      aria-live="polite"
      aria-label="الإشعارات"
    >
      {toasts.map((t) => {
        const tone = t.tone || 'info';
        const styleMap = {
          success:
            'bg-white dark:bg-stone-900 border-emerald-200 dark:border-emerald-800/70 text-stone-900 dark:text-stone-100',
          info:
            'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100',
          warning:
            'bg-white dark:bg-stone-900 border-amber-200 dark:border-amber-800/70 text-stone-900 dark:text-stone-100',
          error:
            'bg-white dark:bg-stone-900 border-red-200 dark:border-red-800/70 text-stone-900 dark:text-stone-100',
        };
        const Icon =
          tone === 'success'
            ? CheckCircle2
            : tone === 'warning'
            ? AlertTriangle
            : tone === 'error'
            ? XCircle
            : Info;
        const iconColor =
          tone === 'success'
            ? 'text-teal-700 dark:text-teal-400'
            : tone === 'warning'
            ? 'text-amber-600 dark:text-amber-400'
            : tone === 'error'
            ? 'text-red-600 dark:text-red-400'
            : 'text-stone-500 dark:text-stone-400';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-sm text-xs font-medium transition-all ${styleMap[tone]}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="إغلاق الإشعار"
              className="p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
