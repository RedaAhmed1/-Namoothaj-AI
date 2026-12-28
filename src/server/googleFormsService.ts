import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  ExtractedQuestion,
  QuizSettings,
  GoogleFormExportResult,
  ExportStageStatus,
  validateQuestionsForExport,
  buildGoogleFormsBatchRequests,
} from '../shared/schema';

export interface PersonalOAuthSession {
  sessionId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string;
  name: string;
  connectedAt: string;
}

// Built-in runtime session secret generated automatically if SESSION_SECRET is not provided
export const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const SESSION_FILE_PATH = path.resolve(process.cwd(), '.namoothaj-session.enc');
const MAX_EXPORT_CACHE_ENTRIES = 100;

function deriveEncryptionKey(): Buffer {
  const secretSource =
    (process.env.SESSION_SECRET || '').trim() ||
    [
      process.env.GOOGLE_CLIENT_SECRET || '',
      process.env.GOOGLE_CLIENT_ID || '',
      os.hostname(),
      process.cwd(),
      String(process.getuid?.() ?? 'user'),
    ].join('|');
  return crypto.createHash('sha256').update(secretSource).digest();
}

function saveEncryptedSession(session: PersonalOAuthSession | null): void {
  try {
    if (!session) {
      if (fs.existsSync(SESSION_FILE_PATH)) {
        fs.unlinkSync(SESSION_FILE_PATH);
      }
      return;
    }
    const key = deriveEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = Buffer.from(JSON.stringify(session), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, authTag, encrypted]).toString('base64');
    fs.writeFileSync(SESSION_FILE_PATH, payload, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

function loadEncryptedSession(): PersonalOAuthSession | null {
  try {
    if (!fs.existsSync(SESSION_FILE_PATH)) return null;
    const raw = fs.readFileSync(SESSION_FILE_PATH, 'utf8').trim();
    if (!raw) return null;
    const buf = Buffer.from(raw, 'base64');
    if (buf.length < 28) return null;
    const iv = buf.subarray(0, 12);
    const authTag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = deriveEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as PersonalOAuthSession;
    if (parsed && parsed.sessionId && parsed.accessToken && parsed.expiresAt) {
      return parsed;
    }
    return null;
  } catch {
    try {
      if (fs.existsSync(SESSION_FILE_PATH)) {
        fs.unlinkSync(SESSION_FILE_PATH);
      }
    } catch {
      // Ignore cleanup failure
    }
    return null;
  }
}

// Minimum compatible OAuth scopes for creating Google Forms and configuring quizzes
export const PERSONAL_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'email',
];

// Single-user personal session persisted encrypted with AES-256-GCM locally
let activePersonalSession: PersonalOAuthSession | null = loadEncryptedSession();
const pendingOAuthStates = new Map<string, number>();

function pruneExpiredOAuthStates(): void {
  const now = Date.now();
  for (const [k, exp] of pendingOAuthStates.entries()) {
    if (now > exp) {
      pendingOAuthStates.delete(k);
    }
  }
}

// Bounded idempotency cache to prevent accidental duplicate form exports
const completedExportRequests = new Map<string, GoogleFormExportResult>();

function recordCompletedExport(key: string, value: GoogleFormExportResult): void {
  if (completedExportRequests.size >= MAX_EXPORT_CACHE_ENTRIES) {
    const oldestKey = completedExportRequests.keys().next().value;
    if (oldestKey !== undefined) {
      completedExportRequests.delete(oldestKey);
    }
  }
  completedExportRequests.set(key, value);
}

export function isGoogleOAuthConfigured(): boolean {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return Boolean(
    clientId &&
      clientSecret &&
      clientId !== 'YOUR_GOOGLE_CLIENT_ID' &&
      clientId !== 'YOUR_GOOGLE_OAUTH_CLIENT_ID' &&
      clientSecret !== 'YOUR_GOOGLE_CLIENT_SECRET' &&
      clientSecret !== 'YOUR_GOOGLE_OAUTH_CLIENT_SECRET'
  );
}

export function getGoogleRedirectUri(requestOrigin?: string): string {
  const configured = (process.env.GOOGLE_REDIRECT_URI || '').trim();
  if (
    configured &&
    configured !== 'https://your-app-url.run.app/api/auth/google/callback' &&
    configured !== 'YOUR_GOOGLE_REDIRECT_URI'
  ) {
    return configured;
  }
  const baseUrl = (
    requestOrigin ||
    process.env.APP_URL ||
    'http://localhost:3000'
  ).replace(/\/$/, '');
  return `${baseUrl}/api/auth/google/callback`;
}

export function createPersonalOAuthStartUrl(requestOrigin?: string): {
  url: string;
  state: string;
  redirectUri: string;
} {
  if (!isGoogleOAuthConfigured()) {
    throw new Error(
      'بيانات اعتماد Google OAuth غير مضافة بعد. يرجى إضافة GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في لوحة Secrets أولاً.'
    );
  }

  pruneExpiredOAuthStates();
  const state = crypto.randomBytes(24).toString('hex');
  pendingOAuthStates.set(state, Date.now() + 10 * 60 * 1000);
  const redirectUri = getGoogleRedirectUri(requestOrigin);

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: PERSONAL_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
    redirectUri,
  };
}

export async function handlePersonalOAuthCallback(
  code: string,
  state: string,
  requestOrigin?: string
): Promise<PersonalOAuthSession> {
  pruneExpiredOAuthStates();
  const expiry = pendingOAuthStates.get(state);
  pendingOAuthStates.delete(state);
  if (!expiry || Date.now() > expiry) {
    throw new Error('انتهت صلاحية طلب المصادقة (State Mismatch). يرجى إعادة المحاولة.');
  }

  const redirectUri = getGoogleRedirectUri(requestOrigin);

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    let detail = 'فشل تبديل رمز المصادقة مع خادم Google OAuth.';
    try {
      const parsed = JSON.parse(errText);
      if (parsed.error_description || parsed.error) {
        detail = `خطأ OAuth: ${parsed.error_description || parsed.error}`;
      }
    } catch {
      // Keep default detail
    }
    throw new Error(detail);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  let email = 'حسابي الشخصي';
  let name = 'المستخدم الشخصي';
  try {
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (userRes.ok) {
      const profile = (await userRes.json()) as { email?: string; name?: string };
      email = profile.email || email;
      name = profile.name || profile.email || name;
    }
  } catch {
    // Optional profile lookup
  }

  const sessionId = crypto.randomBytes(32).toString('hex');
  activePersonalSession = {
    sessionId,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || activePersonalSession?.refreshToken,
    expiresAt: Date.now() + (tokenData.expires_in || 3500) * 1000,
    email,
    name,
    connectedAt: new Date().toISOString(),
  };
  saveEncryptedSession(activePersonalSession);

  return activePersonalSession;
}

/**
 * Returns the active personal session, automatically refreshing the access token
 * if a refresh_token is available and the access_token is near expiry.
 */
export async function getValidPersonalSession(
  sessionIdFromReq?: string
): Promise<{
  session: PersonalOAuthSession | null;
  expiredReason?: string;
}> {
  if (!activePersonalSession) {
    return { session: null };
  }

  if (sessionIdFromReq && sessionIdFromReq !== activePersonalSession.sessionId) {
    return { session: null };
  }

  // Check if access token is still valid (with 60s buffer)
  if (Date.now() + 60 * 1000 < activePersonalSession.expiresAt) {
    return { session: activePersonalSession };
  }

  // Attempt automatic refresh if refresh_token is present
  if (activePersonalSession.refreshToken && isGoogleOAuthConfigured()) {
    try {
      const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          refresh_token: activePersonalSession.refreshToken,
          grant_type: 'refresh_token',
        }),
      });

      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as {
          access_token: string;
          expires_in?: number;
        };
        activePersonalSession = {
          ...activePersonalSession,
          accessToken: refreshed.access_token,
          expiresAt: Date.now() + (refreshed.expires_in || 3500) * 1000,
        };
        saveEncryptedSession(activePersonalSession);
        return { session: activePersonalSession };
      }
    } catch {
      // Fall through to expiration notice
    }
  }

  activePersonalSession = null;
  saveEncryptedSession(null);
  return {
    session: null,
    expiredReason:
      'انتهت صلاحية جلسة تفويض Google (في وضع الاختبار الشخصي Testing Mode تنتهي صلاحية رمز التحديث بعد 7 أيام). يرجى الضغط على «إعادة ربط حساب Google».',
  };
}

export function disconnectPersonalSession(): void {
  activePersonalSession = null;
  saveEncryptedSession(null);
}

/**
 * Exports reviewed questions and quiz settings to a real Google Form using the
 * official Google Forms API v1 (`https://forms.googleapis.com/v1/forms`).
 */
export async function exportToGoogleForms(params: {
  accessToken: string;
  questions: ExtractedQuestion[];
  quizSettings: QuizSettings;
  exportRequestId?: string;
}): Promise<GoogleFormExportResult> {
  const { accessToken, questions, quizSettings, exportRequestId } = params;

  if (exportRequestId && completedExportRequests.has(exportRequestId)) {
    return completedExportRequests.get(exportRequestId)!;
  }

  const stages: ExportStageStatus = {
    formCreated: false,
    quizConfigured: false,
    questionsAdded: false,
    responderUrlRetrieved: false,
    publishedStateConfigured: false,
  };

  if (!accessToken || !accessToken.trim()) {
    return {
      success: false,
      formTitle: quizSettings.formTitle,
      totalQuestionsCreated: 0,
      questionsWithAnswerKeys: 0,
      totalPossiblePoints: 0,
      stages,
      warnings: [],
      error: 'يرجى ربط حساب Google الشخصي أولاً لتتمكن من إنشاء النموذج.',
    };
  }

  const validation = validateQuestionsForExport(questions, quizSettings);
  if (!validation.canExportAsStandardForm) {
    return {
      success: false,
      formTitle: quizSettings.formTitle,
      totalQuestionsCreated: 0,
      questionsWithAnswerKeys: 0,
      totalPossiblePoints: 0,
      stages,
      warnings: validation.warnings.map((w) => w.message),
      error:
        validation.blockingErrors[0]?.message ||
        'توجد أخطاء في الأسئلة يجب معالجتها قبل التصدير.',
    };
  }

  const cleanTitle = quizSettings.formTitle.trim() || 'اختبار جديد — نموذجك';

  // Step 1: Create the form using `forms.create`
  const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title: cleanTitle,
        documentTitle: cleanTitle,
      },
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.text();
    let userMessage = 'فشل إنشاء نموذج Google.';
    if (createRes.status === 401 || createRes.status === 403) {
      userMessage =
        'انتهت صلاحية تفويض Google أو أن Google Forms API غير مفعّلة في مشروع Google Cloud. يرجى إعادة ربط حسابك والتأكد من تفعيل Google Forms API.';
    } else if (createRes.status === 429) {
      userMessage =
        'تم تجاوز حد الطلبات في Google Forms API. يرجى الانتظار قليلاً ثم المحاولة.';
    } else if (errBody) {
      try {
        const parsedErr = JSON.parse(errBody);
        if (parsedErr?.error?.message) {
          userMessage = `خطأ من Google Forms API: ${parsedErr.error.message}`;
        }
      } catch {
        // Ignore parse error
      }
    }

    return {
      success: false,
      formTitle: cleanTitle,
      totalQuestionsCreated: 0,
      questionsWithAnswerKeys: 0,
      totalPossiblePoints: 0,
      stages,
      warnings: [],
      error: userMessage,
    };
  }

  const createdForm = (await createRes.json()) as {
    formId: string;
    responderUri?: string;
    info?: { title?: string };
  };

  const formId = createdForm.formId;
  stages.formCreated = true;
  const editUrl = `https://docs.google.com/forms/d/${encodeURIComponent(formId)}/edit`;

  // Step 2: Populate description, quiz settings, and questions via `forms.batchUpdate`
  const builtBatch = buildGoogleFormsBatchRequests(questions, quizSettings);

  if (builtBatch.requests.length > 0) {
    const batchRes = await fetch(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          includeFormInResponse: true,
          requests: builtBatch.requests,
        }),
      }
    );

    if (!batchRes.ok) {
      const batchErrText = await batchRes.text();
      let detail = 'حدث خطأ أثناء إضافة الأسئلة وإعدادات الاختبار إلى النموذج.';
      try {
        const parsedBatchErr = JSON.parse(batchErrText);
        if (parsedBatchErr?.error?.message) {
          detail = `تم إنشاء النموذج الأساسي ولكن تعذر إكمال إضافة جميع الأسئلة: ${parsedBatchErr.error.message}`;
        }
      } catch {
        // Keep default
      }

      return {
        success: false,
        partialSuccess: true,
        formId,
        formTitle: cleanTitle,
        editUrl,
        responderUrl: createdForm.responderUri,
        totalQuestionsCreated: 0,
        questionsWithAnswerKeys: 0,
        totalPossiblePoints: 0,
        stages,
        warnings: validation.warnings.map((w) => w.message),
        error: detail,
      };
    }

    stages.quizConfigured = quizSettings.isQuiz;
    stages.questionsAdded = true;
  }

  const exportWarnings: string[] = validation.warnings.map((w) => w.message);

  // Step 3: Retrieve final form data for the official responderUri
  let finalResponderUri = createdForm.responderUri || '';
  try {
    const getFormRes = await fetch(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (getFormRes.ok) {
      const finalFormData = (await getFormRes.json()) as {
        responderUri?: string;
      };
      if (finalFormData.responderUri) {
        finalResponderUri = finalFormData.responderUri;
        stages.responderUrlRetrieved = true;
      }
    }
  } catch {
    if (finalResponderUri) {
      stages.responderUrlRetrieved = true;
    }
  }

  if (finalResponderUri) {
    stages.responderUrlRetrieved = true;
  }

  // Step 4: Attempt to configure publish / accepting-responses settings via Forms API
  try {
    const pubRes = await fetch(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}:setPublishSettings`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          publishSettings: {
            publishState: {
              isPublished: Boolean(quizSettings.acceptingResponses),
              isAcceptingResponses: Boolean(quizSettings.acceptingResponses),
            },
          },
        }),
      }
    );
    if (pubRes.ok) {
      stages.publishedStateConfigured = true;
    } else {
      stages.publishedStateConfigured = false;
      exportWarnings.push(
        quizSettings.acceptingResponses
          ? 'تنبيه: تعذر تفعيل استقبال الردود تلقائياً عبر API؛ يرجى فتح النموذج والضغط على Publish / قبول الردود يدوياً.'
          : 'ملاحظة: النموذج محفوظ كمسودة — يمكنك فتح أو إغلاق قبول الردود للطلاب من تبويب "الردود" (Responses) داخل محرر نماذج Google.'
      );
    }
  } catch {
    stages.publishedStateConfigured = false;
    exportWarnings.push(
      'ملاحظة: يمكنك التحكم في فتح أو إغلاق قبول الردود للطلاب من تبويب "الردود" (Responses) داخل محرر نماذج Google.'
    );
  }

  const finalResult: GoogleFormExportResult = {
    success: true,
    formId,
    formTitle: cleanTitle,
    editUrl,
    responderUrl: finalResponderUri,
    totalQuestionsCreated: questions.length,
    questionsWithAnswerKeys: builtBatch.questionsWithAnswerKeys,
    totalPossiblePoints: builtBatch.totalPossiblePoints,
    stages,
    warnings: exportWarnings,
  };

  if (exportRequestId) {
    recordCompletedExport(exportRequestId, finalResult);
  }

  return finalResult;
}
