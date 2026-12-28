import { GoogleGenAI } from '@google/genai';
import {
  ExtractionResult,
  ExtractedQuestion,
  validateAndNormalizeExtraction,
  deduplicateOverlappingQuestions,
  AnswerStatus,
  AnswerSource,
} from '../shared/schema';
import { IngestedDocument, ProcessedDocumentChunk } from './documentService';

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'مفتاح GEMINI_API_KEY غير مُعد في بيئة الخادم. يرجى التأكد من إعداد المفتاح في لوحة Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const EXTRACTION_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    document: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Document or exam title in its original language.',
        },
        description: {
          type: 'string',
          description: 'Brief summary or header instructions from the document.',
        },
        language: {
          type: 'string',
          description: 'Primary language code of the document: "ar", "en", or "mixed".',
        },
        totalPages: {
          type: 'integer',
          description: 'Total pages in the document.',
        },
        documentWarnings: {
          type: 'array',
          items: { type: 'string' },
          description: 'General document-level warnings in Arabic.',
        },
      },
      required: ['title', 'description', 'language', 'totalPages', 'documentWarnings'],
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Stable question ID such as q_001, q_002.',
          },
          number: {
            type: 'integer',
            description: 'Sequential question number as ordered in the document.',
          },
          type: {
            type: 'string',
            description:
              'One of: single_choice, multiple_select, true_false, short_answer, paragraph, dropdown, unknown.',
          },
          text: {
            type: 'string',
            description:
              'Exact original question text without summarizing or translating. Preserve mathematical symbols and formulas faithfully.',
          },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: {
                  type: 'string',
                  description: 'Stable option ID such as q_001_opt_a.',
                },
                label: {
                  type: 'string',
                  description: 'Original choice label such as أ, ب, ج, د or A, B, C, D.',
                },
                text: {
                  type: 'string',
                  description: 'Exact option text without summarizing or translating.',
                },
              },
              required: ['id', 'label', 'text'],
            },
          },
          correctOptionIds: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Array of option IDs explicitly marked or listed in the source answer key as correct. Empty array if not known from the source.',
          },
          acceptedAnswers: {
            type: 'array',
            items: { type: 'string' },
            description:
              'For short_answer questions only: exact answer strings confirmed in the source answer key.',
          },
          answerStatus: {
            type: 'string',
            description:
              'Use "source_confirmed" ONLY if the answer is explicitly present in the document or answer key. Use "unknown" if the document does not explicitly provide the answer. Never guess or invent an answer key.',
          },
          answerSource: {
            type: 'string',
            description:
              'One of: answer_key, inline_mark, solution_note, none.',
          },
          explanation: {
            type: 'string',
            description:
              'Explanation or solution steps if explicitly written in the source document; otherwise empty string.',
          },
          points: {
            type: 'number',
            description: 'Assigned marks/points if stated in the document, otherwise 1.',
          },
          required: {
            type: 'boolean',
            description: 'True by default unless marked optional in the source.',
          },
          source: {
            type: 'object',
            properties: {
              page: {
                type: 'integer',
                description: '1-based page number where this question appears.',
              },
              excerpt: {
                type: 'string',
                description: 'Short verbatim excerpt from the source to verify location.',
              },
              hasVisualDependency: {
                type: 'boolean',
                description:
                  'True if the question relies on a diagram, graph, figure, or complex table in the source.',
              },
              visualDescription: {
                type: 'string',
                description:
                  'Short Arabic description of the referenced figure or diagram if hasVisualDependency is true.',
              },
            },
            required: ['page', 'excerpt', 'hasVisualDependency', 'visualDescription'],
          },
          confidence: {
            type: 'string',
            description: 'Qualitative extraction confidence: "high", "medium", or "low".',
          },
          warnings: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Any extraction warnings in Arabic (e.g., unclear scan, missing option, complex equation, conflicting answer key).',
          },
        },
        required: [
          'id',
          'number',
          'type',
          'text',
          'options',
          'correctOptionIds',
          'acceptedAnswers',
          'answerStatus',
          'answerSource',
          'explanation',
          'points',
          'required',
          'source',
          'confidence',
          'warnings',
        ],
      },
    },
  },
  required: ['document', 'questions'],
};

const SYSTEM_INSTRUCTION = `أنت محرك ذكاء اصطناعي متخصص في تحليل المستندات التعليمية وبنوك الأسئلة والامتحانات لتحويلها إلى نماذج Google Forms.
مهمتك هي فهم البنية التعليمية للمستند واستخلاص جميع الأسئلة بدقة متناهية وفق القواعد الصارمة التالية:

1. الحفاظ الكامل على النص الأصلي:
   - استخلص نص كل سؤال وجميع خياراته حرفياً كما وردت في المستند الأصلي.
   - لا تقم بترجمة الأسئلة (حافظ على العربية أو الإنجليزية أو النص المختلط كما هو).
   - لا تقم بتلخيص أو إعادة صياغة أو حذف أي خيار.
   - حافظ على الرموز الرياضية والمعادلات والأسس والجذور والرموز الكيميائية والفيزيائية (مثل x², √, Δ, π, H₂O, m/s²) بدقة عالية.

2. التعرف على أنواع الأسئلة (type):
   - single_choice: اختيار من متعدد بإجابة صحيحة واحدة.
   - multiple_select: اختيار من متعدد يقبل عدة إجابات صحيحة.
   - true_false: أسئلة الصح والخطأ (صواب/خطأ أو True/False).
   - short_answer: إجابة قصيرة محددة (كلمة أو رقم أو مصطلح).
   - paragraph: سؤال مقالي أو شرح طويل أو برهان.
   - dropdown: قائمة منسدلة.
   - unknown: إذا كانت بنية السؤال مشوهة أو غير واضحة.

3. البحث عن نموذج الإجابة (Answer Key) وحالة الإجابة (answerStatus):
   - ابحث بعناية عن الإجابات الصحيحة في: جداول نماذج الإجابة في نهاية المستند، أو الصفحات المخصصة للحلول، أو العلامات الصريحة بجانب الخيارات الصحيحة (مثل خط تحت الإجابة، علامة ✓، تظليل واضح، أو كلمة "الإجابة الصحيحة").
   - إذا كانت الإجابة الصحيحة مؤكدة صراحةً في المستند، اجعل answerStatus = "source_confirmed" وحدد answerSource ("answer_key" أو "inline_mark" أو "solution_note")، وضع معرف الخيار الصحيح في correctOptionIds (أو النص في acceptedAnswers للأسئلة القصيرة).
   - قاعدة حاسمة: إذا لم يذكر المستند الإجابة الصحيحة، لا تقم بحل السؤال ولا تخترع إجابة! اجعل answerStatus = "unknown" و answerSource = "none" و correctOptionIds = [].

4. الرسوم والأشكال والجداول:
   - إذا كان السؤال يشير إلى رسم بياني أو شكل هندسي أو صورة أو جدول معقد ("في الشكل المقابل..."، "من الرسم البياني..."), اجعل source.hasVisualDependency = true واكتب وصفاً موجزاً في source.visualDescription وأضف تنبيهاً باللغة العربية في warnings.

5. مستويات الثقة (confidence):
   - "high": السؤال والخيارات واضحة ومقروءة بالكامل وبنيتها متسقة.
   - "medium": يوجد عدم يقين بسيط في التنسيق أو الترقيم.
   - "low": النص غير واضح أو ناقص أو يحتوي على تعارض في نموذج الإجابة.`;

const DEFAULT_PRIMARY_MODEL = 'gemini-helium';
const DEFAULT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function getExtractionModels(): string[] {
  const primary = (process.env.GEMINI_PRIMARY_MODEL || '').trim() || DEFAULT_PRIMARY_MODEL;
  const fallback = (process.env.GEMINI_FALLBACK_MODEL || '').trim() || DEFAULT_FALLBACK_MODEL;
  return primary === fallback ? [primary] : [primary, fallback];
}

const MODEL_TIMEOUT_MS = 60000;

export function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) {
    return 'حدث خطأ غير متوقع أثناء الاتصال بمحرك Gemini AI.';
  }

  // If it is already an Arabic user-facing message, return it directly
  if (/[\u0600-\u06FF]/.test(raw) && !raw.trim().startsWith('{')) {
    return raw;
  }

  const lower = raw.toLowerCase();
  if (
    raw.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('timeout')
  ) {
    return 'يشهد نموذج الذكاء الاصطناعي ضغطاً مؤقتاً أو تأخراً في الاستجابة حالياً. يرجى الضغط على زر التحليل مرة أخرى لإعادة المحاولة.';
  }
  if (raw.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return 'تم الوصول إلى الحد المؤقت لطلبات Gemini API. يرجى الانتظار بضع ثوانٍ ثم إعادة المحاولة.';
  }
  if (raw.includes('404') || lower.includes('not_found') || lower.includes('is not found')) {
    return 'نموذج الذكاء الاصطناعي المطلوب غير متاح على إصدار API الحالي. يرجى إعادة المحاولة بعد تحديث التطبيق.';
  }
  if (raw.includes('401') || raw.includes('403') || lower.includes('api_key') || lower.includes('permission_denied')) {
    return 'مفتاح GEMINI_API_KEY غير صالح أو غير مُفعل. يرجى التحقق من إعداد المفتاح في لوحة Settings > Secrets.';
  }
  if (lower.includes('fetch failed') || lower.includes('failed to fetch')) {
    return 'تعذر الاتصال بخادم المعالجة. يرجى تحديث الصفحة ثم المحاولة مجدداً.';
  }

  return 'تعذر تحليل المستند عبر الذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى.';
}

function isNonRetryableAuthError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  return (
    raw.includes('401') ||
    raw.includes('403') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied')
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withModelTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`MODEL_TIMEOUT_${timeoutMs}MS`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

async function generateInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    input: string | InteractionContentBlock[];
    systemInstruction?: string;
    jsonSchema: Record<string, unknown>;
  }
): Promise<string> {
  let lastError: unknown = null;

  const models = getExtractionModels();

  for (let pass = 0; pass < 2; pass++) {
    for (const model of models) {
      try {
        const thinkingLevel = model.includes('lite') ? 'minimal' : 'low';
        const interaction = await withModelTimeout(
          ai.interactions.create({
            model,
            input: params.input as never,
            ...(params.systemInstruction
              ? { system_instruction: params.systemInstruction }
              : {}),
            generation_config: {
              thinking_level: thinkingLevel,
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.jsonSchema,
            },
            store: false,
          }),
          MODEL_TIMEOUT_MS
        );

        const text = (interaction.output_text ?? '').trim();
        if (text) {
          return text;
        }
        lastError = new Error(`Empty output_text from ${model}`);
      } catch (err: unknown) {
        lastError = err;
        console.warn(
          `[Namoothaj AI] Model ${model} (pass ${pass + 1}) failed:`,
          err instanceof Error ? err.message.slice(0, 200) : err
        );
        if (isNonRetryableAuthError(err)) {
          throw new Error(formatGeminiErrorMessage(err));
        }
        await sleep(300 * (pass + 1));
      }
    }
    if (pass === 0) {
      await sleep(800);
    }
  }

  throw new Error(formatGeminiErrorMessage(lastError));
}

async function extractChunkWithGemini(
  ai: GoogleGenAI,
  chunk: ProcessedDocumentChunk,
  fileName: string,
  totalPages: number
): Promise<ExtractionResult> {
  const promptText = `قم بتحليل هذا المستند التعليمي ("${fileName}"، الصفحات من ${chunk.startPage} إلى ${chunk.endPage} من إجمالي ${totalPages} صفحات).
استخلص جميع الأسئلة الواردة في نطاق الصفحات من ${chunk.startPage} إلى ${chunk.endPage} فقط بالترتيب الأصلي، واستفد من أي صفحة نموذج إجابة مرفقة في نهاية المستند لمطابقة الإجابات الصحيحة المؤكدة في المصدر.
تأكد من أن أرقام الصفحات (source.page) تعكس رقم الصفحة الفعلي في المستند الأصلي (بين ${chunk.startPage} و ${chunk.endPage}).`;

  const inputBlocks: InteractionContentBlock[] = [];
  if (chunk.base64Data) {
    if (chunk.mimeType.startsWith('image/')) {
      inputBlocks.push({
        type: 'image',
        mime_type: chunk.mimeType,
        data: chunk.base64Data,
      });
    } else {
      inputBlocks.push({
        type: 'document',
        mime_type: chunk.mimeType,
        data: chunk.base64Data,
      });
    }
  }
  if (chunk.extractedTextOrHtml) {
    inputBlocks.push({
      type: 'text',
      text: `محتوى المستند المستخلص:\n${chunk.extractedTextOrHtml}`,
    });
  }
  inputBlocks.push({ type: 'text', text: promptText });

  const rawText = await generateInteractionWithFallback(ai, {
    input: inputBlocks,
    systemInstruction: SYSTEM_INSTRUCTION,
    jsonSchema: EXTRACTION_RESPONSE_SCHEMA,
  });

  if (!rawText) {
    throw new Error('لم يُرجع نموذج الذكاء الاصطناعي أي بيانات لهذا الجزء من المستند.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    // Attempt 1 repair retry
    return await repairInvalidJsonWithGemini(ai, rawText, ['استجابة JSON غير صالحة نحوياً']);
  }

  const validation = validateAndNormalizeExtraction(parsedJson);
  if (validation.valid && validation.data) {
    return validation.data;
  }

  // Controlled retry with repair prompt if validation failed
  return await repairInvalidJsonWithGemini(ai, rawText, validation.errors);
}

async function repairInvalidJsonWithGemini(
  ai: GoogleGenAI,
  brokenJsonText: string,
  validationErrors: string[]
): Promise<ExtractionResult> {
  const repairPrompt = `الاستجابة السابقة لم تجتز التحقق من المخطط (Schema Validation) للأسباب التالية:
${validationErrors.join('\n')}

يرجى إصلاح بيانات JSON التالية بحيث تطابق المخطط المطلوب تماماً دون حذف أي سؤال أو خيار:
${brokenJsonText}`;

  const repairedText = await generateInteractionWithFallback(ai, {
    input: repairPrompt,
    systemInstruction: SYSTEM_INSTRUCTION,
    jsonSchema: EXTRACTION_RESPONSE_SCHEMA,
  });
  let parsedRetry: unknown;
  try {
    parsedRetry = JSON.parse(repairedText);
  } catch {
    throw new Error('تعذر التحقق من بنية البيانات المستخلصة بعد المحاولة التصحيحية.');
  }

  const retryValidation = validateAndNormalizeExtraction(parsedRetry);
  if (!retryValidation.valid || !retryValidation.data) {
    throw new Error(
      `فشل التحقق من صحة البيانات المستخلصة: ${retryValidation.errors.slice(0, 3).join('، ')}`
    );
  }

  return retryValidation.data;
}

export interface ExtractionProgressEvent {
  stage: 'ingesting' | 'extracting' | 'validating';
  chunkIndex: number;
  totalChunks: number;
  startPage: number;
  endPage: number;
  message: string;
}

/**
 * Processes an IngestedDocument across one or more chunks and merges results
 * while preserving original question ordering, deduplicating carry-over overlaps,
 * and reporting real-time chunk progress.
 */
export async function extractQuestionsFromDocument(
  ingested: IngestedDocument,
  onProgress?: (event: ExtractionProgressEvent) => void
): Promise<ExtractionResult> {
  const ai = getGenAIClient();
  const totalChunks = ingested.chunks.length;

  const chunkResults: ExtractionResult[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const chunk = ingested.chunks[i];
    onProgress?.({
      stage: 'extracting',
      chunkIndex: i + 1,
      totalChunks,
      startPage: chunk.startPage,
      endPage: chunk.endPage,
      message:
        totalChunks > 1
          ? `معالجة الشريحة ${i + 1} من ${totalChunks} (الصفحات ${chunk.startPage}–${chunk.endPage})...`
          : `جاري تحليل المستند واستخلاص الأسئلة (${ingested.totalPages} ${ingested.totalPages === 1 ? 'صفحة' : 'صفحات'})...`,
    });

    const res = await extractChunkWithGemini(
      ai,
      chunk,
      ingested.fileName,
      ingested.totalPages
    );
    chunkResults.push(res);
  }

  onProgress?.({
    stage: 'validating',
    chunkIndex: totalChunks,
    totalChunks,
    startPage: 1,
    endPage: ingested.totalPages,
    message: 'جاري التحقق من صحة البيانات وإزالة أي تكرار بين الشرائح...',
  });

  if (chunkResults.length === 1) {
    const single = chunkResults[0];
    single.document.totalPages = ingested.totalPages;
    if (single.questions.length === 0) {
      throw new Error(
        'لم يتم العثور على أسئلة اختبار واضحة في الملف المرفوع. يرجى التأكد من أن المستند أو الصورة تحتوي على أسئلة مقروءة، أو استخدام زر «تجهيز ورقة اختبار تجريبية» للتجربة.'
      );
    }
    return single;
  }

  // Merge multi-chunk results preserving order and avoiding duplicate question IDs
  const rawMergedQuestions: ExtractedQuestion[] = [];
  const mergedWarnings = new Set<string>();
  let docTitle = chunkResults[0]?.document.title || ingested.fileName.replace(/\.[^.]+$/, '');
  let docDesc = chunkResults[0]?.document.description || '';
  let docLang = chunkResults[0]?.document.language || 'ar';

  chunkResults.forEach((cRes) => {
    (cRes.document.documentWarnings || []).forEach((w) => mergedWarnings.add(w));
    cRes.questions.forEach((q) => {
      rawMergedQuestions.push(q);
    });
  });

  // Deduplicate overlapping questions caused by final-page answer-key carry-over
  const dedupedQuestions = deduplicateOverlappingQuestions(rawMergedQuestions);

  const mergedQuestions: ExtractedQuestion[] = dedupedQuestions.map((q, idx) => {
    const seqNum = idx + 1;
    const newQId = `q_${String(seqNum).padStart(3, '0')}`;
    const idMap = new Map<string, string>();

    const updatedOptions = q.options.map((opt, oIdx) => {
      const newOptId = `${newQId}_opt_${oIdx + 1}`;
      idMap.set(opt.id, newOptId);
      return {
        ...opt,
        id: newOptId,
      };
    });

    const updatedCorrectIds = q.correctOptionIds
      .map((oldId) => idMap.get(oldId))
      .filter((id): id is string => Boolean(id));

    return {
      ...q,
      id: newQId,
      number: seqNum,
      options: updatedOptions,
      correctOptionIds: updatedCorrectIds,
    };
  });

  if (mergedQuestions.length === 0) {
    throw new Error(
      'لم يتم العثور على أسئلة اختبار واضحة في الملف المرفوع. يرجى التأكد من أن المستند يحتوي على أسئلة مقروءة.'
    );
  }

  const finalCheck = validateAndNormalizeExtraction({
    document: {
      title: docTitle,
      description: docDesc,
      language: docLang,
      totalPages: ingested.totalPages,
      documentWarnings: Array.from(mergedWarnings),
    },
    questions: mergedQuestions,
  });

  if (!finalCheck.valid || !finalCheck.data) {
    throw new Error('حدث خطأ أثناء دمج نتائج الصفحات المتعددة.');
  }

  return finalCheck.data;
}

/**
 * Optional user-triggered action: "Suggest Answer with AI" (اقتراح إجابة بالذكاء الاصطناعي).
 * Proposes an answer for a single question and strictly marks it as `ai_suggested`
 * so that it requires explicit user approval before becoming an answer key.
 */
export async function suggestAnswerForQuestion(
  question: ExtractedQuestion
): Promise<{
  correctOptionIds: string[];
  acceptedAnswers: string[];
  explanation: string;
  answerStatus: AnswerStatus;
  answerSource: AnswerSource;
}> {
  const ai = getGenAIClient();

  const suggestionSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      correctOptionIds: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Option IDs from the provided options list that are most likely correct.',
      },
      acceptedAnswers: {
        type: 'array',
        items: { type: 'string' },
        description:
          'For short_answer questions: concise exact answer strings.',
      },
      explanation: {
        type: 'string',
        description: 'Brief educational explanation in the same language as the question.',
      },
    },
    required: ['correctOptionIds', 'acceptedAnswers', 'explanation'],
  };

  const optionsDescription =
    question.options.length > 0
      ? question.options.map((o) => `- ID: "${o.id}" | (${o.label}) ${o.text}`).join('\n')
      : 'لا توجد خيارات (سؤال نصي / إجابة قصيرة)';

  const prompt = `بصفتك خبيراً أكاديمياً، اقترح الإجابة الصحيحة للسؤال التالي مع شرح مختصر.
ملاحظة: يجب استخدام نفس معرفات الخيارات (ID) المعطاة أدناه بدقة.

نوع السؤال: ${question.type}
نص السؤال: ${question.text}
الخيارات المتاحة:
${optionsDescription}`;

  const rawText = await generateInteractionWithFallback(ai, {
    input: prompt,
    jsonSchema: suggestionSchema,
  });

  const parsed = JSON.parse(rawText || '{}') as {
    correctOptionIds?: string[];
    acceptedAnswers?: string[];
    explanation?: string;
  };

  const validOptIds = new Set(question.options.map((o) => o.id));
  const filteredOptionIds = (parsed.correctOptionIds || []).filter((id) =>
    validOptIds.has(id)
  );

  return {
    correctOptionIds: filteredOptionIds,
    acceptedAnswers: (parsed.acceptedAnswers || []).map((a) => a.trim()).filter(Boolean),
    explanation: (parsed.explanation || '').trim(),
    answerStatus: AnswerStatus.AI_SUGGESTED,
    answerSource: AnswerSource.AI_SUGGESTION,
  };
}
