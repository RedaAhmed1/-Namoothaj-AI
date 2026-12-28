import 'dotenv/config';
import express, { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  ingestDocumentBuffer,
  MAX_FILE_SIZE_MB,
  MAX_PDF_PAGES_PER_CHUNK,
} from './src/server/documentService';
import {
  extractQuestionsFromDocument,
  suggestAnswerForQuestion,
} from './src/server/geminiService';
import {
  RUNTIME_SESSION_SECRET,
  PERSONAL_OAUTH_SCOPES,
  isGoogleOAuthConfigured,
  getGoogleRedirectUri,
  createPersonalOAuthStartUrl,
  handlePersonalOAuthCallback,
  getValidPersonalSession,
  disconnectPersonalSession,
  exportToGoogleForms,
} from './src/server/googleFormsService';
import {
  computeExtractionReport,
  ExtractedQuestionSchema,
  QuizSettingsSchema,
} from './src/shared/schema';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_MB * 1024 * 1024,
  },
});

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRequestOrigin(req: Request): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = protoHeader || req.protocol || 'http';
  const hostHeader = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = hostHeader || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function isHttpsRequest(req: Request): boolean {
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return req.secure || protoHeader === 'https';
}

function getCookieOptions(req: Request) {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
  };
}

function resolveSessionIdFromReq(req: Request): string | undefined {
  const headerSid = req.headers['x-personal-session-id'];
  if (typeof headerSid === 'string' && headerSid.trim()) {
    return headerSid.trim();
  }
  if (req.cookies?.namoothaj_oauth_sid) {
    return String(req.cookies.namoothaj_oauth_sid);
  }
  return undefined;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser(RUNTIME_SESSION_SECRET));

  // 1. Health & Honest Configuration Status
  app.get('/api/health', async (req: Request, res: Response) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const oauthCredentialsConfigured = isGoogleOAuthConfigured();
    const { session } = await getValidPersonalSession(resolveSessionIdFromReq(req));

    res.json({
      status: 'ok',
      mode: 'personal_single_user',
      service: 'Namoothaj AI | نموذجك',
      geminiConfigured,
      oauthCredentialsConfigured,
      oauthConnected: Boolean(session),
      connectedEmail: session?.email || null,
      redirectUri: getGoogleRedirectUri(getRequestOrigin(req)),
      scopes: PERSONAL_OAUTH_SCOPES,
      maxFileSizeMb: MAX_FILE_SIZE_MB,
      maxPdfPagesPerChunk: MAX_PDF_PAGES_PER_CHUNK,
    });
  });

  // 2. Document Upload & Gemini AI Extraction (supports optional SSE progress streaming)
  app.post(
    '/api/extract',
    (req: Request, res: Response, next) => {
      upload.single('file')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({
              error: `حجم الملف يتجاوز الحد الأقصى المسموح به (${MAX_FILE_SIZE_MB} ميجابايت).`,
            });
            return;
          }
          res.status(400).json({ error: `خطأ في رفع الملف: ${err.message}` });
          return;
        } else if (err) {
          res.status(400).json({ error: 'حدث خطأ أثناء استلام الملف المرفوع.' });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file || !file.buffer) {
        res.status(400).json({
          error: 'لم يتم إرفاق أي ملف. يرجى اختيار ملف PDF أو DOCX أو صورة.',
        });
        return;
      }

      const wantsSse =
        String(req.headers.accept || '').includes('text/event-stream') ||
        req.query.stream === '1';

      const sendSse = (event: string, data: unknown) => {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      if (wantsSse) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        sendSse('progress', {
          stage: 'ingesting',
          chunkIndex: 0,
          totalChunks: 1,
          startPage: 1,
          endPage: 1,
          message: 'فحص صيغة الملف وتجهيز الصفحات للمعالجة...',
        });
      }

      try {
        const ingested = await ingestDocumentBuffer(
          file.buffer,
          file.originalname,
          file.mimetype
        );

        const extractionResult = await extractQuestionsFromDocument(
          ingested,
          wantsSse ? (evt) => sendSse('progress', evt) : undefined
        );
        const report = computeExtractionReport(extractionResult);

        // Immediately clear uploaded buffer from memory after processing
        file.buffer = Buffer.alloc(0);

        const payload = {
          extraction: extractionResult,
          report,
          documentPreview: {
            format: ingested.format,
            totalPages: ingested.totalPages,
            docxPreviewHtml: ingested.docxPreviewHtml || null,
          },
        };

        if (wantsSse) {
          sendSse('result', payload);
          res.end();
        } else {
          res.json(payload);
        }
      } catch (error: unknown) {
        file.buffer = Buffer.alloc(0);
        const message =
          error instanceof Error
            ? error.message
            : 'حدث خطأ غير متوقع أثناء معالجة المستند بالذكاء الاصطناعي.';
        if (wantsSse) {
          sendSse('error', { error: message });
          res.end();
        } else {
          res.status(422).json({ error: message });
        }
      }
    }
  );

  // 3. Optional AI Answer Suggestion for a Single Unanswered Question
  app.post('/api/suggest-answer', async (req: Request, res: Response) => {
    try {
      const parsedQuestion = ExtractedQuestionSchema.safeParse(req.body?.question);
      if (!parsedQuestion.success) {
        res.status(400).json({ error: 'بيانات السؤال غير صالحة.' });
        return;
      }

      const suggestion = await suggestAnswerForQuestion(parsedQuestion.data);
      res.json({ suggestion });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'تعذر اقتراح إجابة بواسطة الذكاء الاصطناعي حالياً.';
      res.status(422).json({ error: message });
    }
  });

  // 4. Personal Single-User Google OAuth 2.0 Routes
  app.get('/api/auth/google/start', (req: Request, res: Response) => {
    try {
      const clientOrigin =
        typeof req.query.origin === 'string' ? req.query.origin : getRequestOrigin(req);
      const { url, redirectUri } = createPersonalOAuthStartUrl(clientOrigin);
      res.json({ url, redirectUri });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'تعذر بدء جلسة مصادقة Google.';
      res.status(400).json({
        error: message,
        credentialsConfigured: isGoogleOAuthConfigured(),
        redirectUri: getGoogleRedirectUri(getRequestOrigin(req)),
      });
    }
  });

  app.get(
    ['/api/auth/google/callback', '/api/auth/google/callback/'],
    async (req: Request, res: Response) => {
      const code = String(req.query.code || '');
      const state = String(req.query.state || '');
      const oauthError = String(req.query.error || '');
      const requestOrigin = getRequestOrigin(req);
      const targetOriginJson = JSON.stringify(requestOrigin);

      if (oauthError) {
        res.send(`<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:2rem;">
          <p>تم إلغاء عملية تفويض حساب Google الشخصي.</p>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_CANCELLED' }, ${targetOriginJson});
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
        </body></html>`);
        return;
      }

      try {
        const session = await handlePersonalOAuthCallback(code, state, requestOrigin);
        res.cookie('namoothaj_oauth_sid', session.sessionId, {
          ...getCookieOptions(req),
          maxAge: 7 * 24 * 3600 * 1000,
        });

        res.send(`<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:2rem;">
          <h3 style="color:#0f172a;">تم ربط حساب Google الشخصي بنجاح</h3>
          <p style="color:#475569;">يمكنك إغلاق هذه النافذة والعودة إلى التطبيق.</p>
          <script>
            if (window.opener) {
              window.opener.postMessage({
                type: 'OAUTH_AUTH_SUCCESS',
                sessionId: ${JSON.stringify(session.sessionId)}
              }, ${targetOriginJson});
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
        </body></html>`);
      } catch (error: unknown) {
        const msg =
          error instanceof Error ? error.message : 'فشل التحقق من استجابة Google OAuth';
        const safeMsg = escapeHtml(msg);
        res.status(400).send(`<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;text-align:center;padding:2rem;">
          <h3 style="color:#dc2626;">تعذر إتمام الربط</h3>
          <p style="color:#334155;">${safeMsg}</p>
        </body></html>`);
      }
    }
  );

  app.get('/api/auth/google/status', async (req: Request, res: Response) => {
    const credentialsConfigured = isGoogleOAuthConfigured();
    const { session, expiredReason } = await getValidPersonalSession(
      resolveSessionIdFromReq(req)
    );

    if (session) {
      res.json({
        connected: true,
        credentialsConfigured,
        email: session.email,
        name: session.name,
        connectedAt: session.connectedAt,
        redirectUri: getGoogleRedirectUri(getRequestOrigin(req)),
      });
      return;
    }

    res.json({
      connected: false,
      credentialsConfigured,
      expiredReason: expiredReason || null,
      redirectUri: getGoogleRedirectUri(getRequestOrigin(req)),
    });
  });

  app.post('/api/auth/google/logout', (req: Request, res: Response) => {
    disconnectPersonalSession();
    res.clearCookie('namoothaj_oauth_sid', getCookieOptions(req));
    res.json({ success: true });
  });

  // 5. Official Google Forms API v1 Export Route
  app.post('/api/export/google-form', async (req: Request, res: Response) => {
    try {
      const { session, expiredReason } = await getValidPersonalSession(
        resolveSessionIdFromReq(req)
      );

      if (!session) {
        res.status(401).json({
          error:
            expiredReason ||
            'حساب Google الشخصي غير متصل حالياً. يرجى ربط حساب Google أولاً لتتمكن من تصدير الاختبار.',
        });
        return;
      }

      const questionsRaw = Array.isArray(req.body?.questions) ? req.body.questions : [];
      const parsedQuestions = questionsRaw.map((q: unknown) =>
        ExtractedQuestionSchema.parse(q)
      );
      const parsedSettings = QuizSettingsSchema.parse(req.body?.quizSettings || {});
      const exportRequestId =
        typeof req.body?.exportRequestId === 'string'
          ? req.body.exportRequestId
          : undefined;

      const result = await exportToGoogleForms({
        accessToken: session.accessToken,
        questions: parsedQuestions,
        quizSettings: parsedSettings,
        exportRequestId,
      });

      if (!result.success && !result.partialSuccess) {
        res.status(422).json(result);
        return;
      }

      res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'حدث خطأ أثناء تصدير الأسئلة إلى نماذج Google.';
      res.status(500).json({
        success: false,
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Namoothaj AI (Personal Single-User Tool) running on http://localhost:${PORT}`);
  });
}

startServer();
