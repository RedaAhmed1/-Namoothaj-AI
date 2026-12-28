import { z } from 'zod';

export enum QuestionType {
  SINGLE_CHOICE = 'single_choice',
  MULTIPLE_SELECT = 'multiple_select',
  TRUE_FALSE = 'true_false',
  SHORT_ANSWER = 'short_answer',
  PARAGRAPH = 'paragraph',
  DROPDOWN = 'dropdown',
  UNKNOWN = 'unknown',
}

export enum AnswerStatus {
  SOURCE_CONFIRMED = 'source_confirmed',
  AI_SUGGESTED = 'ai_suggested',
  UNKNOWN = 'unknown',
}

export enum AnswerSource {
  ANSWER_KEY = 'answer_key',
  INLINE_MARK = 'inline_mark',
  SOLUTION_NOTE = 'solution_note',
  AI_SUGGESTION = 'ai_suggestion',
  USER_APPROVED = 'user_approved',
  NONE = 'none',
}

export enum ConfidenceLevel {
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export const QuestionOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().default(''),
  text: z.string(),
});

export const QuestionSourceSchema = z.object({
  page: z.number().int().min(1).default(1),
  excerpt: z.string().default(''),
  hasVisualDependency: z.boolean().optional().default(false),
  visualDescription: z.string().optional().default(''),
});

export const ExtractedQuestionSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().min(1),
  type: z.enum([
    QuestionType.SINGLE_CHOICE,
    QuestionType.MULTIPLE_SELECT,
    QuestionType.TRUE_FALSE,
    QuestionType.SHORT_ANSWER,
    QuestionType.PARAGRAPH,
    QuestionType.DROPDOWN,
    QuestionType.UNKNOWN,
  ]),
  text: z.string(),
  options: z.array(QuestionOptionSchema).default([]),
  correctOptionIds: z.array(z.string()).default([]),
  acceptedAnswers: z.array(z.string()).default([]),
  answerStatus: z.enum([
    AnswerStatus.SOURCE_CONFIRMED,
    AnswerStatus.AI_SUGGESTED,
    AnswerStatus.UNKNOWN,
  ]).default(AnswerStatus.UNKNOWN),
  answerSource: z.enum([
    AnswerSource.ANSWER_KEY,
    AnswerSource.INLINE_MARK,
    AnswerSource.SOLUTION_NOTE,
    AnswerSource.AI_SUGGESTION,
    AnswerSource.USER_APPROVED,
    AnswerSource.NONE,
  ]).default(AnswerSource.NONE),
  explanation: z.string().optional().default(''),
  points: z.number().min(0).default(1),
  required: z.boolean().default(false),
  sectionTitle: z.string().optional().default(''),
  sectionDescription: z.string().optional().default(''),
  croppedImageDataUrl: z.string().optional().default(''),
  source: QuestionSourceSchema,
  confidence: z.enum([
    ConfidenceLevel.HIGH,
    ConfidenceLevel.MEDIUM,
    ConfidenceLevel.LOW,
  ]).default(ConfidenceLevel.HIGH),
  warnings: z.array(z.string()).default([]),
});

export const DocumentMetadataSchema = z.object({
  title: z.string().default('اختبار بدون عنوان'),
  description: z.string().default(''),
  language: z.string().default('ar'),
  totalPages: z.number().int().min(1).default(1),
  documentWarnings: z.array(z.string()).default([]),
});

export const ExtractionResultSchema = z.object({
  document: DocumentMetadataSchema,
  questions: z.array(ExtractedQuestionSchema),
});

export const QuizSettingsSchema = z.object({
  formTitle: z.string().min(1, 'عنوان النموذج مطلوب'),
  formDescription: z.string().default(''),
  introInstructions: z.string().default(''),
  isQuiz: z.boolean().default(true),
  autoGrading: z.boolean().default(true),
  defaultPoints: z.number().int().min(0).default(1),
  acceptingResponses: z.boolean().default(false),
  includeExplanationsInFeedback: z.boolean().default(true),
  exportAllAsOptional: z.boolean().default(true),
  shuffleOptions: z.boolean().default(false),
});

export type QuestionOption = z.infer<typeof QuestionOptionSchema>;
export type QuestionSource = z.infer<typeof QuestionSourceSchema>;
export type ExtractedQuestion = z.infer<typeof ExtractedQuestionSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;
export type QuizSettings = z.infer<typeof QuizSettingsSchema>;

export interface ExtractionReportStats {
  totalQuestions: number;
  highConfidenceCount: number;
  mediumConfidenceCount: number;
  lowConfidenceCount: number;
  needsReviewCount: number;
  unextractableCount: number;
  lowOrUnextractableCount?: number;
  sourceConfirmedCount: number;
  aiSuggestedCount: number;
  unknownAnswerCount: number;
  visualDependencyCount: number;
  totalPages: number;
  typeDistribution: Record<QuestionType, number>;
  documentWarnings: string[];
}

export interface ValidationIssue {
  id: string;
  questionId: string;
  questionNumber: number;
  severity: 'error' | 'warning';
  message: string;
  category:
    | 'empty_text'
    | 'empty_option'
    | 'duplicate_option'
    | 'missing_options'
    | 'invalid_correct_option'
    | 'unapproved_ai_answer'
    | 'missing_quiz_answer'
    | 'unknown_type'
    | 'duplicate_question'
    | 'visual_dependency';
}

export interface ValidationChecklistResult {
  canExportAsQuiz: boolean;
  canExportAsStandardForm: boolean;
  blockingErrors: ValidationIssue[];
  warnings: ValidationIssue[];
  totalPoints: number;
  gradedQuestionsCount: number;
  ungradedQuestionsCount: number;
}

export interface ExportStageStatus {
  formCreated: boolean;
  quizConfigured: boolean;
  questionsAdded: boolean;
  responderUrlRetrieved: boolean;
  publishedStateConfigured: boolean;
}

export interface GoogleFormExportResult {
  success: boolean;
  partialSuccess?: boolean;
  formId?: string;
  formTitle: string;
  editUrl?: string;
  responderUrl?: string;
  totalQuestionsCreated: number;
  questionsWithAnswerKeys: number;
  totalPossiblePoints: number;
  stages: ExportStageStatus;
  warnings: string[];
  error?: string;
}

const CHOICE_TYPES = new Set<QuestionType>([
  QuestionType.SINGLE_CHOICE,
  QuestionType.MULTIPLE_SELECT,
  QuestionType.TRUE_FALSE,
  QuestionType.DROPDOWN,
]);

const SINGLE_ANSWER_CHOICE_TYPES = new Set<QuestionType>([
  QuestionType.SINGLE_CHOICE,
  QuestionType.TRUE_FALSE,
  QuestionType.DROPDOWN,
]);

/**
 * Validates and normalizes raw Gemini JSON output into a strict, reliable ExtractionResult.
 * Ensures stable IDs, checks option ID references, prevents single-choice from silently
 * having multiple correct answers, and enforces answerStatus rules.
 */
export function validateAndNormalizeExtraction(raw: unknown): {
  valid: boolean;
  data?: ExtractionResult;
  errors: string[];
} {
  const parsed = ExtractionResultSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join('.') || 'root'}: ${i.message}`
    );
    return { valid: false, errors: issues };
  }

  const data = parsed.data;
  const usedQuestionIds = new Set<string>();

  const normalizedQuestions: ExtractedQuestion[] = data.questions.map((q, idx) => {
    const warnings = [...(q.warnings || [])];
    let qId = q.id?.trim() || `q_${String(idx + 1).padStart(3, '0')}`;
    if (usedQuestionIds.has(qId)) {
      qId = `q_${String(idx + 1).padStart(3, '0')}_${idx}`;
    }
    usedQuestionIds.add(qId);

    const usedOptionIds = new Set<string>();
    const defaultLabelsAr = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
    const options: QuestionOption[] = (q.options || []).map((opt, oIdx) => {
      let optId = opt.id?.trim() || `${qId}_opt_${oIdx + 1}`;
      if (usedOptionIds.has(optId)) {
        optId = `${qId}_opt_${oIdx + 1}_${oIdx}`;
      }
      usedOptionIds.add(optId);
      return {
        id: optId,
        label: opt.label?.trim() || defaultLabelsAr[oIdx] || String.fromCharCode(65 + oIdx),
        text: (opt.text ?? '').trim(),
      };
    });

    // If True/False has no options provided, populate standard Arabic/English options based on question text
    if (q.type === QuestionType.TRUE_FALSE && options.length === 0) {
      const isEnglish = /^[A-Za-z0-9\s.,?!'"()-]+$/.test(q.text.trim());
      options.push(
        { id: `${qId}_opt_true`, label: isEnglish ? 'T' : 'صواب', text: isEnglish ? 'True' : 'صح' },
        { id: `${qId}_opt_false`, label: isEnglish ? 'F' : 'خطأ', text: isEnglish ? 'False' : 'خطأ' }
      );
      usedOptionIds.add(`${qId}_opt_true`);
      usedOptionIds.add(`${qId}_opt_false`);
    }

    // Filter correctOptionIds so only existing option IDs are kept
    const validCorrectOptionIds = (q.correctOptionIds || []).filter((id) => {
      const exists = usedOptionIds.has(id);
      if (!exists) {
        warnings.push(`تم استبعاد معرف خيار غير موجود (${id}) من الإجابات الصحيحة.`);
      }
      return exists;
    });

    let finalCorrectOptionIds = validCorrectOptionIds;
    let confidence = q.confidence;

    // Validate that single-choice / true-false / dropdown do not contain multiple correct answers
    if (SINGLE_ANSWER_CHOICE_TYPES.has(q.type) && finalCorrectOptionIds.length > 1) {
      warnings.push(
        'سؤال اختيار فردي يحتوي على أكثر من إجابة صحيحة في المصدر؛ يرجى مراجعته أو تحويله إلى متعدد الإجابات.'
      );
      confidence = ConfidenceLevel.LOW;
    }

    // Clean acceptedAnswers for short_answer
    const acceptedAnswers = (q.acceptedAnswers || [])
      .map((a) => a.trim())
      .filter((a) => a.length > 0);

    // Determine accurate answerStatus
    let answerStatus = q.answerStatus;
    const hasIdentifiableAnswer = CHOICE_TYPES.has(q.type)
      ? finalCorrectOptionIds.length > 0
      : q.type === QuestionType.SHORT_ANSWER
      ? acceptedAnswers.length > 0
      : false;

    if (!hasIdentifiableAnswer) {
      if (answerStatus === AnswerStatus.SOURCE_CONFIRMED || answerStatus === AnswerStatus.AI_SUGGESTED) {
        answerStatus = AnswerStatus.UNKNOWN;
      }
    }

    // Never treat an AI suggestion as source_confirmed automatically
    if (q.answerSource === AnswerSource.AI_SUGGESTION && answerStatus === AnswerStatus.SOURCE_CONFIRMED) {
      answerStatus = AnswerStatus.AI_SUGGESTED;
    }

    if (q.source?.hasVisualDependency) {
      const visualMsg = 'يعتمد هذا السؤال على شكل أو رسم أو جدول في المستند الأصلي — يرجى التحقق منه قبل التصدير.';
      if (!warnings.includes(visualMsg)) {
        warnings.push(visualMsg);
      }
    }

    if (q.type === QuestionType.UNKNOWN) {
      confidence = ConfidenceLevel.LOW;
      const unknownMsg = 'لم يتم التعرف على بنية هذا السؤال تلقائياً — يتطلب تحديد النوع والمراجعة اليدوية.';
      if (!warnings.includes(unknownMsg)) {
        warnings.push(unknownMsg);
      }
    }

    return {
      ...q,
      id: qId,
      number: idx + 1,
      text: (q.text ?? '').trim(),
      options,
      correctOptionIds: finalCorrectOptionIds,
      acceptedAnswers,
      answerStatus,
      confidence,
      points: typeof q.points === 'number' && q.points >= 0 ? q.points : 1,
      warnings,
      source: {
        page: q.source?.page || 1,
        excerpt: q.source?.excerpt || '',
        hasVisualDependency: Boolean(q.source?.hasVisualDependency),
        visualDescription: q.source?.visualDescription || '',
      },
    };
  });

  return {
    valid: true,
    data: {
      document: {
        title: data.document.title?.trim() || 'اختبار مستخلص',
        description: data.document.description?.trim() || '',
        language: data.document.language || 'ar',
        totalPages: Math.max(1, data.document.totalPages || 1),
        documentWarnings: data.document.documentWarnings || [],
      },
      questions: normalizedQuestions,
    },
    errors: [],
  };
}

/**
 * Computes real extraction statistics from an ExtractionResult.
 */
export function computeExtractionReport(result: ExtractionResult): ExtractionReportStats {
  const typeDistribution: Record<QuestionType, number> = {
    [QuestionType.SINGLE_CHOICE]: 0,
    [QuestionType.MULTIPLE_SELECT]: 0,
    [QuestionType.TRUE_FALSE]: 0,
    [QuestionType.SHORT_ANSWER]: 0,
    [QuestionType.PARAGRAPH]: 0,
    [QuestionType.DROPDOWN]: 0,
    [QuestionType.UNKNOWN]: 0,
  };

  let highConfidenceCount = 0;
  let mediumConfidenceCount = 0;
  let lowConfidenceCount = 0;
  let needsReviewCount = 0;
  let unextractableCount = 0;
  let lowOrUnextractableCount = 0;
  let sourceConfirmedCount = 0;
  let aiSuggestedCount = 0;
  let unknownAnswerCount = 0;
  let visualDependencyCount = 0;

  for (const q of result.questions) {
    typeDistribution[q.type] = (typeDistribution[q.type] || 0) + 1;

    const isLow = q.confidence === ConfidenceLevel.LOW;
    const isUnextractable = q.type === QuestionType.UNKNOWN || !q.text.trim();

    if (q.confidence === ConfidenceLevel.HIGH) highConfidenceCount++;
    else if (q.confidence === ConfidenceLevel.MEDIUM) mediumConfidenceCount++;
    else lowConfidenceCount++;

    if (isUnextractable) {
      unextractableCount++;
    }
    if (isLow || isUnextractable) {
      lowOrUnextractableCount++;
    }

    if (q.answerStatus === AnswerStatus.SOURCE_CONFIRMED) sourceConfirmedCount++;
    else if (q.answerStatus === AnswerStatus.AI_SUGGESTED) aiSuggestedCount++;
    else unknownAnswerCount++;

    if (q.source?.hasVisualDependency) {
      visualDependencyCount++;
    }

    const questionNeedsReview =
      q.confidence !== ConfidenceLevel.HIGH ||
      q.warnings.length > 0 ||
      q.type === QuestionType.UNKNOWN ||
      q.answerStatus === AnswerStatus.AI_SUGGESTED ||
      Boolean(q.source?.hasVisualDependency);

    if (questionNeedsReview) {
      needsReviewCount++;
    }
  }

  return {
    totalQuestions: result.questions.length,
    highConfidenceCount,
    mediumConfidenceCount,
    lowConfidenceCount,
    needsReviewCount,
    unextractableCount,
    lowOrUnextractableCount,
    sourceConfirmedCount,
    aiSuggestedCount,
    unknownAnswerCount,
    visualDependencyCount,
    totalPages: result.document.totalPages,
    typeDistribution,
    documentWarnings: result.document.documentWarnings || [],
  };
}

/**
 * Deduplicates overlapping questions produced when multi-chunk PDF extraction
 * appends the final answer-key page to earlier chunks.
 * Keeps the version with stronger answer confirmation / richer options.
 */
export function deduplicateOverlappingQuestions(
  questions: ExtractedQuestion[]
): ExtractedQuestion[] {
  const result: ExtractedQuestion[] = [];
  const indexByNormalizedText = new Map<string, number>();

  const normalizeKey = (text: string): string =>
    text
      .trim()
      .toLowerCase()
      .replace(/[\s\u0640]+/g, ' ')
      .replace(/[.,،؛:?؟!()[\]{}"'«»]/g, '');

  const scoreQuestion = (q: ExtractedQuestion): number => {
    let score = 0;
    if (q.answerStatus === AnswerStatus.SOURCE_CONFIRMED) score += 10;
    if (q.correctOptionIds.length > 0 || q.acceptedAnswers.length > 0) score += 5;
    if (q.explanation?.trim()) score += 2;
    if (q.options.length > 0) score += Math.min(4, q.options.length);
    if (q.confidence === ConfidenceLevel.HIGH) score += 2;
    else if (q.confidence === ConfidenceLevel.MEDIUM) score += 1;
    return score;
  };

  for (const q of questions) {
    const key = normalizeKey(q.text);
    if (!key) {
      result.push(q);
      continue;
    }

    const existingIdx = indexByNormalizedText.get(key);
    if (existingIdx === undefined) {
      indexByNormalizedText.set(key, result.length);
      result.push(q);
    } else {
      const existing = result[existingIdx];
      if (scoreQuestion(q) > scoreQuestion(existing)) {
        result[existingIdx] = {
          ...q,
          source: existing.source.page <= q.source.page ? existing.source : q.source,
        };
      } else if (
        existing.answerStatus !== AnswerStatus.SOURCE_CONFIRMED &&
        q.answerStatus === AnswerStatus.SOURCE_CONFIRMED
      ) {
        result[existingIdx] = q;
      }
    }
  }

  return result;
}

/**
 * Validates the question set before export and generates an interactive checklist.
 * Note: Does NOT block exporting a standard non-quiz form just because questions lack answers.
 */
export function validateQuestionsForExport(
  questions: ExtractedQuestion[],
  quizSettings: QuizSettings
): ValidationChecklistResult {
  const blockingErrors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const seenQuestionTexts = new Map<string, number>();
  let totalPoints = 0;
  let gradedQuestionsCount = 0;
  let ungradedQuestionsCount = 0;

  questions.forEach((q, idx) => {
    const qNum = q.number || idx + 1;
    const normalizedText = q.text.trim();

    // 1. Empty question text
    if (!normalizedText) {
      blockingErrors.push({
        id: `${q.id}_empty_text`,
        questionId: q.id,
        questionNumber: qNum,
        severity: 'error',
        category: 'empty_text',
        message: `السؤال رقم ${qNum} لا يحتوي على نص للسؤال.`,
      });
    } else {
      const lowerText = normalizedText.toLowerCase();
      if (seenQuestionTexts.has(lowerText)) {
        warnings.push({
          id: `${q.id}_dup_q`,
          questionId: q.id,
          questionNumber: qNum,
          severity: 'warning',
          category: 'duplicate_question',
          message: `السؤال رقم ${qNum} مكرر مع السؤال رقم ${seenQuestionTexts.get(lowerText)}.`,
        });
      } else {
        seenQuestionTexts.set(lowerText, qNum);
      }
    }

    // 2. Unresolved unknown question type
    if (q.type === QuestionType.UNKNOWN) {
      blockingErrors.push({
        id: `${q.id}_unknown_type`,
        questionId: q.id,
        questionNumber: qNum,
        severity: 'error',
        category: 'unknown_type',
        message: `السؤال رقم ${qNum} ذو بنية غير معروفة؛ يرجى اختيار نوع السؤال قبل التصدير.`,
      });
    }

    // 3. Choice-based question validations
    if (CHOICE_TYPES.has(q.type)) {
      if (q.options.length < 2) {
        blockingErrors.push({
          id: `${q.id}_missing_options`,
          questionId: q.id,
          questionNumber: qNum,
          severity: 'error',
          category: 'missing_options',
          message: `السؤال رقم ${qNum} يجب أن يحتوي على خيارين على الأقل.`,
        });
      }

      const seenOptionTexts = new Set<string>();
      const validOptIds = new Set<string>();

      for (const opt of q.options) {
        validOptIds.add(opt.id);
        const optText = opt.text.trim();
        if (!optText) {
          blockingErrors.push({
            id: `${q.id}_empty_opt_${opt.id}`,
            questionId: q.id,
            questionNumber: qNum,
            severity: 'error',
            category: 'empty_option',
            message: `السؤال رقم ${qNum} يحتوي على خيار فارغ (${opt.label}).`,
          });
        } else {
          const normalizedOpt = optText.toLowerCase();
          if (seenOptionTexts.has(normalizedOpt)) {
            blockingErrors.push({
              id: `${q.id}_dup_opt_${opt.id}`,
              questionId: q.id,
              questionNumber: qNum,
              severity: 'error',
              category: 'duplicate_option',
              message: `السؤال رقم ${qNum} يحتوي على خيارات متكررة ("${optText}") — نماذج Google ترفض الخيارات المتطابقة.`,
            });
          }
          seenOptionTexts.add(normalizedOpt);
        }
      }

      // Check invalid correctOptionIds
      const invalidRefs = q.correctOptionIds.filter((id) => !validOptIds.has(id));
      if (invalidRefs.length > 0) {
        blockingErrors.push({
          id: `${q.id}_invalid_ref`,
          questionId: q.id,
          questionNumber: qNum,
          severity: 'error',
          category: 'invalid_correct_option',
          message: `السؤال رقم ${qNum} يشير إلى خيار إجابة غير موجود.`,
        });
      }

      if (SINGLE_ANSWER_CHOICE_TYPES.has(q.type) && q.correctOptionIds.length > 1) {
        blockingErrors.push({
          id: `${q.id}_multi_in_single`,
          questionId: q.id,
          questionNumber: qNum,
          severity: 'error',
          category: 'invalid_correct_option',
          message: `السؤال رقم ${qNum} من نوع اختيار فردي ولكنه يحتوي على أكثر من إجابة صحيحة واحدة.`,
        });
      }
    }

    // 4. Visual dependency warning
    if (q.source?.hasVisualDependency) {
      warnings.push({
        id: `${q.id}_visual_dep`,
        questionId: q.id,
        questionNumber: qNum,
        severity: 'warning',
        category: 'visual_dependency',
        message: `السؤال رقم ${qNum} مرتبط بشكل أو رسم في الصفحة ${q.source.page}.`,
      });
    }

    // 5. Quiz & Grading checks
    const canQuestionBeAutoGraded =
      quizSettings.isQuiz &&
      quizSettings.autoGrading &&
      q.type !== QuestionType.PARAGRAPH &&
      q.type !== QuestionType.UNKNOWN &&
      q.answerStatus === AnswerStatus.SOURCE_CONFIRMED &&
      ((CHOICE_TYPES.has(q.type) && q.correctOptionIds.length > 0) ||
        (q.type === QuestionType.SHORT_ANSWER && q.acceptedAnswers.length > 0));

    if (canQuestionBeAutoGraded) {
      gradedQuestionsCount++;
      totalPoints += q.points;
    } else {
      ungradedQuestionsCount++;
      if (quizSettings.isQuiz && quizSettings.autoGrading) {
        if (q.answerStatus === AnswerStatus.AI_SUGGESTED) {
          warnings.push({
            id: `${q.id}_unapproved_ai`,
            questionId: q.id,
            questionNumber: qNum,
            severity: 'warning',
            category: 'unapproved_ai_answer',
            message: `السؤال رقم ${qNum} يحتوي على إجابة مقترحة بالذكاء الاصطناعي لم يتم اعتمادها بعد؛ سيُترك بدون تصحيح تلقائي ما لم تعتمدها.`,
          });
        } else if (q.type === QuestionType.PARAGRAPH) {
          warnings.push({
            id: `${q.id}_essay_manual`,
            questionId: q.id,
            questionNumber: qNum,
            severity: 'warning',
            category: 'missing_quiz_answer',
            message: `السؤال رقم ${qNum} مقالي؛ يتم تقييم الأسئلة المقالية يدوياً في نماذج Google.`,
          });
        } else {
          warnings.push({
            id: `${q.id}_ungraded_quiz`,
            questionId: q.id,
            questionNumber: qNum,
            severity: 'warning',
            category: 'missing_quiz_answer',
            message: `السؤال رقم ${qNum} لا يحتوي على مفتاح إجابة معتمد؛ سيُضاف كسؤال غير مُقيّم آلياً (0 نقطة في التصحيح التلقائي).`,
          });
        }
      }
    }
  });

  if (questions.length === 0) {
    blockingErrors.push({
      id: 'no_questions',
      questionId: '',
      questionNumber: 0,
      severity: 'error',
      category: 'empty_text',
      message: 'لا توجد أسئلة للتصدير.',
    });
  }

  return {
    canExportAsQuiz: blockingErrors.length === 0,
    canExportAsStandardForm: blockingErrors.length === 0,
    blockingErrors,
    warnings,
    totalPoints,
    gradedQuestionsCount,
    ungradedQuestionsCount,
  };
}

/**
 * Pure builder that constructs the official Google Forms API v1 `batchUpdate` requests
 * for setting form description, quiz mode, and creating all question items in order.
 */
export function buildGoogleFormsBatchRequests(
  questions: ExtractedQuestion[],
  quizSettings: QuizSettings
): {
  requests: Array<Record<string, unknown>>;
  questionsWithAnswerKeys: number;
  totalPossiblePoints: number;
} {
  const requests: Array<Record<string, unknown>> = [];

  // 1. Update Form Info (description)
  const fullDescription = [
    quizSettings.formDescription.trim(),
    quizSettings.introInstructions.trim()
      ? `تعليمات الاختبار:\n${quizSettings.introInstructions.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (fullDescription) {
    requests.push({
      updateFormInfo: {
        info: {
          description: fullDescription,
        },
        updateMask: 'description',
      },
    });
  }

  // 2. Configure Quiz Settings if enabled
  if (quizSettings.isQuiz) {
    requests.push({
      updateSettings: {
        settings: {
          quizSettings: {
            isQuiz: true,
          },
        },
        updateMask: 'quizSettings.isQuiz',
      },
    });
  }

  let questionsWithAnswerKeys = 0;
  let totalPossiblePoints = 0;
  let lastSectionTitle = '';
  let itemIndex = 0;
  const exportAllAsOptional = quizSettings.exportAllAsOptional ?? true;
  const shuffleOptionsEnabled = quizSettings.shuffleOptions ?? false;

  const ORDER_LOCKED_OPTION_PHRASES = [
    'جميع ما سبق',
    'كل ما سبق',
    'لا شيء مما سبق',
    'أ و ب',
    'all of the above',
    'none of the above',
  ];

  const shouldShuffleQuestionOptions = (q: ExtractedQuestion): boolean => {
    if (!shuffleOptionsEnabled) return false;
    if (
      q.type !== QuestionType.SINGLE_CHOICE &&
      q.type !== QuestionType.MULTIPLE_SELECT &&
      q.type !== QuestionType.DROPDOWN
    ) {
      return false;
    }
    const hasLockedPhrase = q.options.some((opt) => {
      const normalized = opt.text.trim().toLowerCase();
      return ORDER_LOCKED_OPTION_PHRASES.some((phrase) =>
        normalized.includes(phrase)
      );
    });
    return !hasLockedPhrase;
  };

  // 3. Create Section Breaks and Question Items in exact order
  questions.forEach((q, idx) => {
    const sectionTitle = (q.sectionTitle || '').trim();
    const sectionDescription = (q.sectionDescription || '').trim();
    if (sectionTitle && sectionTitle !== lastSectionTitle) {
      lastSectionTitle = sectionTitle;
      requests.push({
        createItem: {
          item: {
            title: sectionTitle,
            description: sectionDescription,
            pageBreakItem: {},
          },
          location: {
            index: itemIndex,
          },
        },
      });
      itemIndex++;
    }

    const itemTitle = q.text.trim() || `سؤال ${idx + 1}`;
    const itemDescriptionParts: string[] = [];

    if (q.source?.hasVisualDependency) {
      itemDescriptionParts.push(
        `[ملاحظة: يرتبط هذا السؤال بشكل أو جدول في المستند الأصلي (صفحة ${q.source.page})${
          q.source.visualDescription ? ` — ${q.source.visualDescription}` : ''
        }]`
      );
    }

    const questionObject: Record<string, unknown> = {
      required: exportAllAsOptional ? false : Boolean(q.required),
    };

    // Map question type to Google Forms API v1 representation
    if (
      q.type === QuestionType.SINGLE_CHOICE ||
      q.type === QuestionType.MULTIPLE_SELECT ||
      q.type === QuestionType.TRUE_FALSE ||
      q.type === QuestionType.DROPDOWN
    ) {
      const choiceTypeMap: Record<string, string> = {
        [QuestionType.SINGLE_CHOICE]: 'RADIO',
        [QuestionType.MULTIPLE_SELECT]: 'CHECKBOX',
        [QuestionType.TRUE_FALSE]: 'RADIO',
        [QuestionType.DROPDOWN]: 'DROP_DOWN',
      };

      const optionsList = q.options.map((opt) => ({
        value: opt.text.trim(),
      }));

      questionObject.choiceQuestion = {
        type: choiceTypeMap[q.type] || 'RADIO',
        options: optionsList,
        shuffle: shouldShuffleQuestionOptions(q),
      };
    } else if (q.type === QuestionType.SHORT_ANSWER) {
      questionObject.textQuestion = {
        paragraph: false,
      };
    } else {
      // Paragraph / Essay
      questionObject.textQuestion = {
        paragraph: true,
      };
    }

    // Add Automatic Grading ONLY if:
    // - Quiz mode and autoGrading are enabled
    // - Question type is officially supported for auto-grading (NOT paragraph/unknown)
    // - Answer status is strictly SOURCE_CONFIRMED (source-confirmed or explicitly user-approved)
    const isAutoGradableType =
      q.type !== QuestionType.PARAGRAPH && q.type !== QuestionType.UNKNOWN;

    if (
      quizSettings.isQuiz &&
      quizSettings.autoGrading &&
      isAutoGradableType &&
      q.answerStatus === AnswerStatus.SOURCE_CONFIRMED
    ) {
      let correctAnswerValues: Array<{ value: string }> = [];

      if (CHOICE_TYPES.has(q.type)) {
        const optionMap = new Map(q.options.map((o) => [o.id, o.text.trim()]));
        correctAnswerValues = q.correctOptionIds
          .map((id) => optionMap.get(id))
          .filter((val): val is string => Boolean(val && val.length > 0))
          .map((value) => ({ value }));
      } else if (q.type === QuestionType.SHORT_ANSWER) {
        correctAnswerValues = q.acceptedAnswers
          .map((a) => a.trim())
          .filter((a) => a.length > 0)
          .map((value) => ({ value }));
      }

      if (correctAnswerValues.length > 0 && q.points > 0) {
        const gradingObj: Record<string, unknown> = {
          pointValue: Math.round(q.points),
          correctAnswers: {
            answers: correctAnswerValues,
          },
        };

        if (quizSettings.includeExplanationsInFeedback && q.explanation?.trim()) {
          gradingObj.whenRight = { text: q.explanation.trim() };
          gradingObj.whenWrong = { text: q.explanation.trim() };
        }

        questionObject.grading = gradingObj;
        questionsWithAnswerKeys++;
        totalPossiblePoints += Math.round(q.points);
      }
    }

    const createItemPayload: Record<string, unknown> = {
      title: itemTitle,
      questionItem: {
        question: questionObject,
      },
    };

    if (itemDescriptionParts.length > 0) {
      createItemPayload.description = itemDescriptionParts.join('\n');
    }

    requests.push({
      createItem: {
        item: createItemPayload,
        location: {
          index: itemIndex,
        },
      },
    });
    itemIndex++;
  });

  return {
    requests,
    questionsWithAnswerKeys,
    totalPossiblePoints,
  };
}
