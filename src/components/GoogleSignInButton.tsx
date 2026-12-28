import React from 'react';
import { LogOut, CheckCircle2 } from 'lucide-react';
import { ConnectedGoogleAccount } from '../services/googleAuth';

interface GoogleSignInButtonProps {
  account: ConnectedGoogleAccount | null;
  isConnecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  compact?: boolean;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  account,
  isConnecting,
  onConnect,
  onDisconnect,
  compact = false,
}) => {
  if (account) {
    return (
      <div className="inline-flex items-center gap-2 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-700 dark:text-stone-200">
        <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
        <span
          className="font-medium text-stone-900 dark:text-stone-100 truncate max-w-[155px]"
          dir="ltr"
        >
          {account.email || account.displayName}
        </span>
        {!compact && (
          <>
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
              ·
            </span>
            <button
              type="button"
              onClick={onDisconnect}
              className="inline-flex items-center gap-1 text-stone-500 dark:text-stone-400 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="إلغاء ربط حساب Google"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>فصل الحساب</span>
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onConnect}
      disabled={isConnecting}
      className="gsi-material-button whitespace-nowrap shrink-0"
      aria-label="ربط حساب Google"
    >
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: 'block' }}
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span className="gsi-material-button-contents">
          {isConnecting ? 'جاري الاتصال...' : 'ربط Google'}
        </span>
      </div>
    </button>
  );
};
