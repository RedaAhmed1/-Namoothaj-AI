/**
 * Resilient API client for Namoothaj AI.
 *
 * Handles three real-world cloud preview scenarios gracefully:
 * 1. Brief server restarts (e.g. right after saving secrets in the Secrets panel)
 *    where Nginx temporarily returns 502/503 warmup HTML or resets the socket.
 * 2. AI Studio Cloud Run proxy auth-bridge token expiration (`user_auth_verification.lua`
 *    caches `__SECURE-aistudio_auth_token` for 5 minutes; once expired, background
 *    `fetch('/api/...')` calls receive a 302 redirect to `aistudio.google.com/applet-auth-bridge`
 *    which browsers block via CORS as `TypeError: Failed to fetch`).
 * 3. Translates all low-level network/parse exceptions into clear Arabic instructions.
 */

export class SessionRefreshRequiredError extends Error {
  public readonly isSessionRefreshRequired = true;

  constructor(message?: string) {
    super(
      message ||
        'انتهت صلاحية جلسة الاتصال المؤقتة بالخادم السحابي (تنتهي تلقائياً بعد عدة دقائق من عدم النشاط أو بعد تحديث المفاتيح). يرجى الضغط على «تجديد الاتصال بالخادم» للمتابعة فوراً.'
    );
    this.name = 'SessionRefreshRequiredError';
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Probes `/api/health` with `redirect: 'manual'` to check if the Cloud Run Nginx
 * auth bridge is trying to 302-redirect the browser to refresh `__SECURE-aistudio_auth_token`.
 */
export async function checkIfProxySessionExpired(): Promise<boolean> {
  try {
    const probe = await fetch(`/api/health?__t=${Date.now()}`, {
      method: 'GET',
      redirect: 'manual',
      credentials: 'include',
      cache: 'no-store',
    });
    if (probe.type === 'opaqueredirect' || probe.status === 302 || probe.status === 301) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Triggers a top-level or frame reload to allow the Cloud Run Nginx auth bridge
 * to mint a fresh `__SECURE-aistudio_auth_token` cookie.
 */
export function triggerServerSessionRefresh(): void {
  try {
    sessionStorage.setItem('namoothaj_session_refresh_ts', String(Date.now()));
  } catch {
    // Ignore storage error
  }
  window.location.reload();
}

export function formatClientErrorMessage(err: unknown, fallbackArabic: string): string {
  if (err instanceof SessionRefreshRequiredError) {
    return err.message;
  }
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallbackArabic;

  const lower = raw.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    return 'انقطع الاتصال المؤقت بالخادم السحابي (قد يحدث ذلك بعد تحديث المفاتيح في Secrets أو ترك الصفحة مفتوحة لعدة دقائق). اضغط على «تجديد الاتصال بالخادم» بالأسفل أو أعد تحميل الصفحة للمتابعة.';
  }

  if (lower.includes('unexpected token') && raw.includes('<')) {
    return 'الخادم يقوم بإعادة التشغيل حالياً لتطبيق الإعدادات الجديدة. يرجى الانتظار ثوانٍ قليلة ثم المحاولة مرة أخرى.';
  }

  return raw;
}

/**
 * Performs a `fetch` to our backend `/api/*` routes with:
 * - `credentials: 'include'` always enabled
 * - Automatic retry on transient network errors (`Failed to fetch`) or 502/503/504 warmup pages
 * - Automatic detection of expired Cloud Run proxy auth cookies (`opaqueredirect`)
 */
export async function apiFetch(
  url: string,
  options: RequestInit = {},
  maxRetries = 3
): Promise<Response> {
  const mergedOptions: RequestInit = {
    ...options,
    credentials: 'include',
  };

  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url, mergedOptions);

      // Check if Nginx returned the HTML warmup page while the Node server is restarting
      const contentType = response.headers.get('content-type') || '';
      if (
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < maxRetries - 1
      ) {
        await sleep(1000 * (attempt + 1));
        continue;
      }

      if (
        url.startsWith('/api/') &&
        !url.startsWith('/api/auth/google/callback') &&
        contentType.includes('text/html')
      ) {
        // Either warmup.html or an auth bridge HTML page was returned instead of JSON
        if (attempt < maxRetries - 1) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        const expired = await checkIfProxySessionExpired();
        if (expired) {
          throw new SessionRefreshRequiredError();
        }
        throw new Error(
          'الخادم يقوم بإعادة التشغيل حالياً. يرجى الضغط على «تجديد الاتصال بالخادم» أو الانتظار ثوانٍ قليلة.'
        );
      }

      return response;
    } catch (err: unknown) {
      lastError = err;
      if (err instanceof SessionRefreshRequiredError) {
        throw err;
      }

      // Check if the error is due to Cloud Run Nginx 302 redirect to applet-auth-bridge
      const expired = await checkIfProxySessionExpired();
      if (expired) {
        throw new SessionRefreshRequiredError();
      }

      if (attempt < maxRetries - 1) {
        await sleep(800 * (attempt + 1));
        continue;
      }
    }
  }

  throw new Error(
    formatClientErrorMessage(
      lastError,
      'تعذر الاتصال بخادم التطبيق حالياً. يرجى تحديث الصفحة والمحاولة مرة أخرى.'
    )
  );
}
