import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Shield,
  BookOpen,
  FileCheck,
  Copy,
  Check,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { ConnectedGoogleAccount } from '../services/googleAuth';
import { apiFetch } from '../services/apiClient';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SettingsAndHelpViewProps {
  googleAccount: ConnectedGoogleAccount | null;
  isConnectingGoogle: boolean;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
  onNotify?: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

interface HealthStatus {
  geminiConfigured: boolean;
  oauthCredentialsConfigured: boolean;
  oauthConnected: boolean;
  connectedEmail: string | null;
  redirectUri: string;
  scopes: string[];
  maxFileSizeMb: number;
}

export const SettingsAndHelpView: React.FC<SettingsAndHelpViewProps> = ({
  googleAccount,
  isConnectingGoogle,
  onConnectGoogle,
  onDisconnectGoogle,
  onNotify,
}) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  const loadHealth = () => {
    apiFetch('/api/health', {}, 2)
      .then((r) => r.json())
      .then((data) => setHealth(data))
      .catch(() => setHealth(null));
  };

  useEffect(() => {
    loadHealth();
  }, [googleAccount]);

  const currentOriginCallback = `${window.location.origin}/api/auth/google/callback`;
  const configuredCallback = health?.redirectUri || currentOriginCallback;

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUri(key);
      onNotify?.('تم نسخ رابط الاسترجاع (Callback URI).', 'success');
      setTimeout(() => setCopiedUri(null), 2000);
    } catch {
      onNotify?.('تعذر نسخ الرابط تلقائياً.', 'error');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-stone-900 dark:text-stone-50">
            الإعدادات الشخصية وربط حساب Google
          </h1>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            هذه الأداة مصممة للاستخدام الشخصي الفردي فقط — بدون تسجيل مستخدمين أو
            قواعد بيانات سحابية خارجية.
          </p>
        </div>

        <button
          type="button"
          onClick={loadHealth}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>تحديث الحالة</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
              1. الحالة الفعلية للمفاتيح والاتصال
            </h2>

            <div className="space-y-3">
              <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  محرك Gemini AI للاستخلاص الذكي (<code>GEMINI_API_KEY</code>):
                </span>
                {health?.geminiConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>مفعّل على الخادم</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4" />
                    <span>غير مضاف في Secrets</span>
                  </span>
                )}
              </div>

              <div className="p-3.5 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  بيانات اعتماد OAuth (<code>GOOGLE_CLIENT_ID</code> &amp;{' '}
                  <code>SECRET</code>):
                </span>
                {health?.oauthCredentialsConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>مضافة على الخادم</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4" />
                    <span>غير مهيأة بعد</span>
                  </span>
                )}
              </div>

              <div className="p-4 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    حالة ربط حساب Google الشخصي:
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {googleAccount
                      ? `متصل بالحساب: ${googleAccount.email}`
                      : 'غير متصل حالياً — يمكنك رفع المستندات ومراجعتها بدون ربط Google، ويلزم الربط فقط عند التصدير.'}
                  </p>
                </div>

                <GoogleSignInButton
                  account={googleAccount}
                  isConnecting={isConnectingGoogle}
                  onConnect={onConnectGoogle}
                  onDisconnect={onDisconnectGoogle}
                />
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                2. خطوات إعداد Google Cloud المبسط (للاستخدام الشخصي)
              </h2>
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              بما أنك المستخدم الوحيد لهذا التطبيق، لست بحاجة إلى نشر التطبيق
              للعامة أو طلب مراجعة التحقق من Google (App Verification). اتبع هذه
              الخطوات الـ 8 البسيطة مرة واحدة فقط:
            </p>

            <ol className="space-y-2.5 text-xs text-stone-700 dark:text-stone-300 leading-relaxed list-decimal list-inside bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-4">
              <li>
                افتح{' '}
                <a
                  href="https://console.cloud.google.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0F766E] dark:text-teal-400 font-semibold hover:underline"
                >
                  Google Cloud Console
                </a>{' '}
                وأنشئ مشروعاً شخصياً جديداً (أو اختر مشروعاً حالياً).
              </li>
              <li>
                انتقل إلى <strong>APIs &amp; Services &gt; Library</strong> وابحث
                عن <strong>Google Forms API</strong> ثم اضغط على{' '}
                <strong>Enable</strong>.
              </li>
              <li>
                انتقل إلى <strong>OAuth consent screen</strong> واختر نوع{' '}
                <strong>External</strong> ثم اضغط Create، وأدخل اسم التطبيق (مثلاً{' '}
                <code>Namoothaj Personal</code>) وبريدك الشخصي.
              </li>
              <li>
                أبقِ حالة النشر (Publishing status) على وضع{' '}
                <strong>Testing</strong> (لا تضغط Publish App).
              </li>
              <li>
                في قسم <strong>Test users</strong>، أضف بريدك الشخصي في Gmail
                كمستخدم اختبار مصرّح له فقط.
              </li>
              <li>
                انتقل إلى <strong>Credentials &gt; Create Credentials &gt; OAuth client ID</strong>{' '}
                واختر نوع التطبيق <strong>Web application</strong>.
              </li>
              <li>
                في حقل <strong>Authorized redirect URIs</strong>، انسخ وأضف رابط
                الاسترجاع (Callback URI) التالي بالضبط:
              </li>
              <li>
                انسخ <code>Client ID</code> و <code>Client Secret</code> وأضفهما في
                لوحة <strong>Secrets</strong> بالأسماء:{' '}
                <code>GOOGLE_CLIENT_ID</code> و <code>GOOGLE_CLIENT_SECRET</code> و{' '}
                <code>GOOGLE_REDIRECT_URI</code> (اختياري عند التشغيل المحلي).
              </li>
            </ol>

            <div className="p-3.5 bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/60 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-950 dark:text-teal-200">
                  رابط الاسترجاع المطلوب (GOOGLE_REDIRECT_URI):
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText(configuredCallback, 'callback')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-teal-900 dark:text-teal-200 bg-white dark:bg-stone-800 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-stone-700 cursor-pointer"
                >
                  {copiedUri === 'callback' ? (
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
              </div>
              <div
                dir="ltr"
                className="text-xs font-mono text-stone-700 dark:text-stone-300 bg-white dark:bg-stone-900 border border-teal-200 dark:border-teal-900/60 rounded px-3 py-2 break-all"
              >
                {configuredCallback}
              </div>
            </div>
          </section>
        </div>

        {/* Secondary Column */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                قيود سياسة Google في وضع الاختبار الشخصي
              </h2>
            </div>

            <ul className="text-xs text-stone-600 dark:text-stone-300 space-y-2 leading-relaxed">
              <li>
                • <strong>حساب واحد مصرّح له:</strong> في وضع Testing، لن يسمح
                Google بتسجيل الدخول إلا للبريد الشخصي الذي أضفته في قائمة{' '}
                <strong>Test users</strong>.
              </li>
              <li>
                • <strong>صلاحية رمز التحديث (7 أيام):</strong> تفرض سياسة Google
                انتهاء صلاحية رمز التحديث بعد <strong>7 أيام</strong>. عند انتهاء
                الصلاحية، أعد ربط الحساب خلال ثوانٍ.
              </li>
              <li>
                • <strong>شاشة التحذير القياسية:</strong> قد تظهر شاشة{' '}
                <em>&quot;Google hasn’t verified this app&quot;</em> لأن التطبيق
                شخصي؛ اضغط <strong>Continue</strong> للمتابعة إلى حسابك.
              </li>
            </ul>
          </section>

          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                الإعدادات الافتراضية المدمجة والصيغ المدعومة
              </h2>
            </div>

            <ul className="text-xs text-stone-700 dark:text-stone-300 space-y-2 leading-relaxed">
              <li>
                • <strong>الصيغ المدعومة:</strong> ملفات PDF الرقمية والممسوحة
                ضوئياً، ملفات Word (DOCX)، والصور (PNG, JPG, WEBP).
              </li>
              <li>
                • <strong>الحد الأقصى لحجم الملف:</strong>{' '}
                <span className="tabular-nums">
                  {health?.maxFileSizeMb || 25} ميجابايت
                </span>
                .
              </li>
              <li>
                • <strong>نطاقات OAuth الفعلية الأقل صلاحية:</strong>{' '}
                <code dir="ltr" className="text-[11px] font-mono">
                  forms.body, drive.file, openid, email
                </code>
                .
              </li>
            </ul>
          </section>

          <section className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                الخصوصية والتخزين المحلي المشفر
              </h2>
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              تُحفظ مشاريعك المستخلصة محلياً داخل متصفحك عبر{' '}
              <strong>IndexedDB</strong>، مع إمكانية تصدير واستيراد نسخة احتياطية
              بصيغة JSON في أي وقت.
            </p>
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              تُحفظ جلسة تفويض Google مشفرة محلياً على الخادم عبر{' '}
              <strong>AES-256-GCM</strong> لاستمرارية تسجيل الدخول عند إعادة تشغيل
              الخادم، ولا تُكشف أبداً في <code>localStorage</code>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
