import { apiFetch, formatClientErrorMessage } from './apiClient';

export interface ConnectedGoogleAccount {
  email: string;
  displayName: string;
  connectedAt?: string;
}

export interface GoogleOAuthStatusResponse {
  connected: boolean;
  credentialsConfigured: boolean;
  email?: string;
  name?: string;
  connectedAt?: string;
  expiredReason?: string | null;
  redirectUri: string;
}

// Keep only an opaque session identifier in memory (never in localStorage, never raw OAuth tokens)
let inMemoryPersonalSessionId: string | null = null;

export function getPersonalSessionHeaders(): Record<string, string> {
  if (inMemoryPersonalSessionId) {
    return { 'X-Personal-Session-Id': inMemoryPersonalSessionId };
  }
  return {};
}

export async function fetchGoogleAuthStatus(): Promise<GoogleOAuthStatusResponse> {
  const res = await apiFetch(
    '/api/auth/google/status',
    {
      headers: {
        ...getPersonalSessionHeaders(),
      },
    },
    2
  );
  if (!res.ok) {
    throw new Error('تعذر التحقق من حالة اتصال Google.');
  }
  return (await res.json()) as GoogleOAuthStatusResponse;
}

export const initAuth = (
  onAuthSuccess?: (account: ConnectedGoogleAccount) => void,
  onAuthFailure?: (status?: GoogleOAuthStatusResponse) => void
) => {
  let active = true;

  fetchGoogleAuthStatus()
    .then((status) => {
      if (!active) return;
      if (status.connected) {
        onAuthSuccess?.({
          email: status.email || 'حساب Google متصل',
          displayName: status.name || status.email || 'حساب Google متصل',
          connectedAt: status.connectedAt,
        });
      } else {
        onAuthFailure?.(status);
      }
    })
    .catch(() => {
      if (active) onAuthFailure?.();
    });

  const handleMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
      if (typeof event.data.sessionId === 'string') {
        inMemoryPersonalSessionId = event.data.sessionId;
      }
      fetchGoogleAuthStatus()
        .then((status) => {
          if (status.connected) {
            onAuthSuccess?.({
              email: status.email || 'حساب Google متصل',
              displayName: status.name || status.email || 'حساب Google متصل',
              connectedAt: status.connectedAt,
            });
          }
        })
        .catch(() => {});
    }
  };

  window.addEventListener('message', handleMessage);
  return () => {
    active = false;
    window.removeEventListener('message', handleMessage);
  };
};

export const startPersonalGoogleSignIn = async (): Promise<{
  account?: ConnectedGoogleAccount;
  needsSetup?: boolean;
  errorMessage?: string;
}> => {
  try {
    const origin = window.location.origin;
    const startRes = await apiFetch(
      `/api/auth/google/start?origin=${encodeURIComponent(origin)}`,
      {},
      3
    );
    const data = await startRes.json();

    if (!startRes.ok) {
      return {
        needsSetup: !data.credentialsConfigured,
        errorMessage:
          data.error ||
          'بيانات اعتماد Google OAuth غير مضافة بعد في لوحة Secrets.',
      };
    }

    // Open Google's official OAuth 2.0 authorization URL directly
    const popup = window.open(
      data.url,
      'namoothaj_google_oauth',
      'width=560,height=680'
    );

    if (!popup) {
      return {
        errorMessage:
          'تم حظر النافذة المنبثقة من قِبل المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.',
      };
    }

    return new Promise((resolve) => {
      const checkClosedInterval = window.setInterval(async () => {
        if (popup.closed) {
          window.clearInterval(checkClosedInterval);
          try {
            const status = await fetchGoogleAuthStatus();
            if (status.connected) {
              resolve({
                account: {
                  email: status.email || 'حساب Google متصل',
                  displayName: status.name || status.email || 'حساب Google متصل',
                  connectedAt: status.connectedAt,
                },
              });
            } else {
              resolve({});
            }
          } catch {
            resolve({});
          }
        }
      }, 700);
    });
  } catch (err: unknown) {
    return {
      errorMessage: formatClientErrorMessage(
        err,
        'تعذر بدء جلسة الربط مع حساب Google الشخصي.'
      ),
    };
  }
};

export const logoutGoogle = async (): Promise<void> => {
  const headers = getPersonalSessionHeaders();
  inMemoryPersonalSessionId = null;
  try {
    await apiFetch(
      '/api/auth/google/logout',
      {
        method: 'POST',
        headers,
      },
      2
    );
  } catch {
    // Ignore logout error
  }
};
