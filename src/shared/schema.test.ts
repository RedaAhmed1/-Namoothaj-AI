import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QuestionType,
  AnswerStatus,
  AnswerSource,
  ConfidenceLevel,
  ExtractedQuestionSchema,
  QuizSettingsSchema,
  validateAndNormalizeExtraction,
  computeExtractionReport,
  validateQuestionsForExport,
  buildGoogleFormsBatchRequests,
  deduplicateOverlappingQuestions,
} from './schema';
import { convertLatexToUnicode } from '../utils/mathFormatter';
import { generateCsvExport, generateGiftExport } from '../utils/exportFormats';

test('validateAndNormalizeExtraction preserves Arabic & math text and validates option IDs', () => {
  const raw = {
    document: {
      title: 'اختبار الفيزياء والرياضيات — الفصل الأول',
      description: 'أسئلة مراجعة قوانين الحركة والمعادلات التربيعية',
      language: 'ar',
      totalPages: 3,
      documentWarnings: [],
    },
    questions: [
      {
        id: 'q_1',
        number: 1,
        type: 'single_choice',
        text: 'إذا كانت المعادلة x² - 5x + 6 = 0، فما مجموعة الحل؟',
        options: [
          { id: 'opt_1', label: 'أ', text: '{2, 3}' },
          { id: 'opt_2', label: 'ب', text: '{-2, -3}' },
          { id: 'opt_3', label: 'ج', text: '{1, 6}' },
        ],
        correctOptionIds: ['opt_1', 'non_existent_id'],
        acceptedAnswers: [],
        answerStatus: 'source_confirmed',
        answerSource: 'answer_key',
        points: 2,
        source: {
          page: 1,
          excerpt: 'إذا كانت المعادلة x² - 5x + 6 = 0',
          hasVisualDependency: false,
        },
        confidence: 'high',
        warnings: [],
      },
    ],
  };

  const res = validateAndNormalizeExtraction(raw);
  assert.equal(res.valid, true);
  assert.ok(res.data);
  const q1 = res.data.questions[0];
  assert.equal(q1.text, 'إذا كانت المعادلة x² - 5x + 6 = 0، فما مجموعة الحل؟');
  assert.equal(q1.required, false);
  assert.deepEqual(q1.correctOptionIds, ['opt_1']);
  assert.equal(q1.warnings.length, 1);
  assert.equal(q1.answerStatus, AnswerStatus.SOURCE_CONFIRMED);
});

test('ExtractedQuestionSchema defaults required to false and QuizSettingsSchema defaults exportAllAsOptional to true', () => {
  const q = ExtractedQuestionSchema.parse({
    id: 'q_def',
    number: 1,
    type: QuestionType.SHORT_ANSWER,
    text: 'سؤال افتراضي',
    source: { page: 1 },
  });
  assert.equal(q.required, false);
  assert.equal(q.sectionTitle, '');
  assert.equal(q.sectionDescription, '');
  assert.equal(q.croppedImageDataUrl, '');

  const settings = QuizSettingsSchema.parse({ formTitle: 'اختبار' });
  assert.equal(settings.exportAllAsOptional, true);
  assert.equal(settings.shuffleOptions, false);
});

test('validateAndNormalizeExtraction prevents AI suggestions from being treated as source_confirmed', () => {
  const raw = {
    document: {
      title: 'اختبار تجريبي',
      description: '',
      language: 'ar',
      totalPages: 1,
    },
    questions: [
      {
        id: 'q_1',
        number: 1,
        type: 'single_choice',
        text: 'ما عاصمة المملكة العربية السعودية؟',
        options: [
          { id: 'opt_a', label: 'أ', text: 'الرياض' },
          { id: 'opt_b', label: 'ب', text: 'جدة' },
        ],
        correctOptionIds: ['opt_a'],
        acceptedAnswers: [],
        answerStatus: 'source_confirmed',
        answerSource: 'ai_suggestion',
        points: 1,
        source: { page: 1, excerpt: 'ما عاصمة المملكة العربية السعودية؟' },
        confidence: 'high',
        warnings: [],
      },
    ],
  };

  const res = validateAndNormalizeExtraction(raw);
  assert.equal(res.valid, true);
  assert.equal(res.data?.questions[0].answerStatus, AnswerStatus.AI_SUGGESTED);
});

test('computeExtractionReport tracks dropdown counts and deduplicates low/unknown counts', () => {
  const normalized = validateAndNormalizeExtraction({
    document: {
      title: 'بنك أسئلة الكيمياء',
      description: '',
      language: 'ar',
      totalPages: 4,
      documentWarnings: ['تم رصد جدول دوري في الصفحة 4'],
    },
    questions: [
      {
        id: 'q1',
        number: 1,
        type: 'dropdown',
        text: 'اختر الرمز الكيميائي للذهب:',
        options: [
          { id: 'o1', label: 'A', text: 'Au' },
          { id: 'o2', label: 'B', text: 'Ag' },
        ],
        correctOptionIds: ['o1'],
        acceptedAnswers: [],
        answerStatus: 'source_confirmed',
        answerSource: 'answer_key',
        points: 1,
        source: { page: 1, excerpt: 'الذهب Au' },
        confidence: 'high',
        warnings: [],
      },
      {
        id: 'q2',
        number: 2,
        type: 'unknown',
        text: 'سؤال مشوه من المسح الضوئي',
        options: [],
        correctOptionIds: [],
        acceptedAnswers: [],
        answerStatus: 'unknown',
        answerSource: 'none',
        points: 1,
        source: { page: 2, excerpt: 'سؤال مشوه' },
        confidence: 'low',
        warnings: [],
      },
      {
        id: 'q3',
        number: 3,
        type: 'short_answer',
        text: 'اكتب الصيغة الكيميائية للماء.',
        options: [],
        correctOptionIds: [],
        acceptedAnswers: ['H2O'],
        answerStatus: 'ai_suggested',
        answerSource: 'ai_suggestion',
        points: 2,
        source: { page: 2, excerpt: 'الصيغة الكيميائية للماء' },
        confidence: 'low',
        warnings: [],
      },
      {
        id: 'q4',
        number: 4,
        type: 'paragraph',
        text: 'اشرح مبدأ لوشاتلييه في الاتزان الكيميائي.',
        options: [],
        correctOptionIds: [],
        acceptedAnswers: [],
        answerStatus: 'unknown',
        answerSource: 'none',
        points: 5,
        source: { page: 3, excerpt: 'مبدأ لوشاتلييه', hasVisualDependency: true },
        confidence: 'high',
        warnings: [],
      },
    ],
  });

  assert.ok(normalized.data);
  const report = computeExtractionReport(normalized.data);
  assert.equal(report.totalQuestions, 4);
  assert.equal(report.typeDistribution[QuestionType.DROPDOWN], 1);
  assert.equal(report.lowConfidenceCount, 2); // q2 and q3
  assert.equal(report.unextractableCount, 1); // q2 only
  assert.equal(report.lowOrUnextractableCount, 2); // deduplicated (q2 counted once, NOT 3!)
  assert.equal(report.visualDependencyCount, 1);
  assert.equal(report.needsReviewCount, 3);
});

test('validateQuestionsForExport detects duplicate options', () => {
  const questions = [
    {
      id: 'q1',
      number: 1,
      type: QuestionType.SINGLE_CHOICE,
      text: 'سؤال يحتوي على خيارات مكررة',
      options: [
        { id: 'o1', label: 'أ', text: 'خيار مكرر' },
        { id: 'o2', label: 'ب', text: 'خيار مكرر' },
      ],
      correctOptionIds: ['o1'],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.ANSWER_KEY,
      explanation: '',
      points: 1,
      required: false,
      sectionTitle: '',
      sectionDescription: '',
      croppedImageDataUrl: '',
      source: { page: 1, excerpt: '', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    },
  ];

  const quizSettings = {
    formTitle: 'اختبار',
    formDescription: '',
    introInstructions: '',
    isQuiz: true,
    autoGrading: true,
    defaultPoints: 1,
    acceptingResponses: false,
    includeExplanationsInFeedback: true,
    exportAllAsOptional: true,
    shuffleOptions: false,
  };

  const validation = validateQuestionsForExport(questions, quizSettings);
  assert.equal(validation.canExportAsQuiz, false);
  assert.equal(validation.blockingErrors.length, 1);
  assert.equal(validation.blockingErrors[0].category, 'duplicate_option');
});

test('buildGoogleFormsBatchRequests honors exportAllAsOptional and emits pageBreakItem on section changes', () => {
  const questions = [
    {
      id: 'q1',
      number: 1,
      type: QuestionType.SINGLE_CHOICE,
      text: 'ما ناتج 3 × 4؟',
      options: [
        { id: 'o1', label: 'أ', text: '12' },
        { id: 'o2', label: 'ب', text: '15' },
      ],
      correctOptionIds: ['o1'],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.ANSWER_KEY,
      explanation: 'حاصل ضرب 3 في 4 يساوي 12',
      points: 2,
      required: true,
      sectionTitle: 'القسم الأول: الجبر',
      sectionDescription: 'اختر الإجابة الصحيحة',
      croppedImageDataUrl: '',
      source: { page: 1, excerpt: '3 × 4', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    },
    {
      id: 'q2',
      number: 2,
      type: QuestionType.SINGLE_CHOICE,
      text: 'سؤال بإجابة مقترحة لم تُعتمد بعد',
      options: [
        { id: 'o3', label: 'أ', text: 'خيار 1' },
        { id: 'o4', label: 'ب', text: 'خيار 2' },
      ],
      correctOptionIds: ['o3'],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.AI_SUGGESTED,
      answerSource: AnswerSource.AI_SUGGESTION,
      explanation: '',
      points: 2,
      required: true,
      sectionTitle: 'القسم الأول: الجبر',
      sectionDescription: '',
      croppedImageDataUrl: '',
      source: { page: 1, excerpt: '', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    },
    {
      id: 'q3',
      number: 3,
      type: QuestionType.PARAGRAPH,
      text: 'اشرح بالتفصيل أهمية الطاقة المتجددة.',
      options: [],
      correctOptionIds: [],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.USER_APPROVED,
      explanation: '',
      points: 5,
      required: false,
      sectionTitle: 'القسم الثاني: المقالي',
      sectionDescription: 'أجب بإيجاز',
      croppedImageDataUrl: '',
      source: { page: 2, excerpt: '', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    },
  ];

  // Case 1: exportAllAsOptional = true overrides q.required = true
  const optionalBuilt = buildGoogleFormsBatchRequests(questions, {
    formTitle: 'اختبار العلوم',
    formDescription: 'وصف الاختبار',
    introInstructions: 'أجب عن جميع الأسئلة',
    isQuiz: true,
    autoGrading: true,
    defaultPoints: 1,
    acceptingResponses: false,
    includeExplanationsInFeedback: true,
    exportAllAsOptional: true,
    shuffleOptions: false,
  });

  assert.equal(optionalBuilt.questionsWithAnswerKeys, 1);
  assert.equal(optionalBuilt.totalPossiblePoints, 2);
  // 1 updateFormInfo + 1 updateSettings + 2 pageBreakItems + 3 createItem = 7
  assert.equal(optionalBuilt.requests.length, 7);

  const createItems = optionalBuilt.requests.filter((r) => 'createItem' in r) as Array<{
    createItem: {
      item: {
        title?: string;
        description?: string;
        pageBreakItem?: unknown;
        questionItem?: { question: { required: boolean } };
      };
      location: { index: number };
    };
  }>;
  assert.deepEqual(
    createItems.map((ci) => ci.createItem.location.index),
    [0, 1, 2, 3, 4]
  );
  assert.ok('pageBreakItem' in createItems[0].createItem.item);
  assert.equal(createItems[0].createItem.item.title, 'القسم الأول: الجبر');
  assert.equal(createItems[0].createItem.item.description, 'اختر الإجابة الصحيحة');
  assert.equal(createItems[1].createItem.item.questionItem?.question.required, false);
  assert.equal(createItems[2].createItem.item.questionItem?.question.required, false);
  assert.ok('pageBreakItem' in createItems[3].createItem.item);
  assert.equal(createItems[3].createItem.item.title, 'القسم الثاني: المقالي');
  assert.equal(createItems[3].createItem.item.description, 'أجب بإيجاز');
  assert.equal(createItems[4].createItem.item.questionItem?.question.required, false);

  // Case 2: exportAllAsOptional = false respects per-question required flag
  const perQuestionBuilt = buildGoogleFormsBatchRequests(questions, {
    formTitle: 'اختبار العلوم',
    formDescription: '',
    introInstructions: '',
    isQuiz: true,
    autoGrading: true,
    defaultPoints: 1,
    acceptingResponses: false,
    includeExplanationsInFeedback: true,
    exportAllAsOptional: false,
    shuffleOptions: false,
  });
  const qItems = perQuestionBuilt.requests
    .filter((r) => 'createItem' in r)
    .map((r) => (r as { createItem: { item: { questionItem?: { question: { required: boolean } } } } }).createItem.item.questionItem)
    .filter(Boolean);
  assert.equal(qItems[0]?.question.required, true);
  assert.equal(qItems[1]?.question.required, true);
  assert.equal(qItems[2]?.question.required, false);
});

test('buildGoogleFormsBatchRequests applies smart option shuffling rules', () => {
  const mkQ = (id: string, type: QuestionType, optionTexts: string[]) =>
    ExtractedQuestionSchema.parse({
      id,
      number: 1,
      type,
      text: `سؤال ${id}`,
      options: optionTexts.map((text, i) => ({ id: `${id}_${i}`, label: String(i + 1), text })),
      source: { page: 1 },
    });

  const questions = [
    mkQ('normal_single', QuestionType.SINGLE_CHOICE, ['الرياض', 'جدة', 'الدمام', 'مكة']),
    mkQ('tf_q', QuestionType.TRUE_FALSE, ['صح', 'خطأ']),
    mkQ('locked_ar', QuestionType.SINGLE_CHOICE, ['خيار 1', 'خيار 2', 'جميع ما سبق']),
    mkQ('locked_en', QuestionType.MULTIPLE_SELECT, ['Option A', 'Option B', 'All of the above']),
    mkQ('locked_ab', QuestionType.DROPDOWN, ['أولاً', 'ثانياً', 'أ و ب معاً']),
  ];

  const built = buildGoogleFormsBatchRequests(questions, {
    formTitle: 'اختبار الخلط الذكي',
    formDescription: '',
    introInstructions: '',
    isQuiz: true,
    autoGrading: true,
    defaultPoints: 1,
    acceptingResponses: false,
    includeExplanationsInFeedback: true,
    exportAllAsOptional: true,
    shuffleOptions: true,
  });

  const shuffleFlags = built.requests
    .filter((r) => 'createItem' in r)
    .map(
      (r) =>
        (
          r as {
            createItem: {
              item: { questionItem: { question: { choiceQuestion: { shuffle: boolean } } } };
            };
          }
        ).createItem.item.questionItem.question.choiceQuestion.shuffle
    );

  assert.deepEqual(shuffleFlags, [true, false, false, false, false]);
});

test('deduplicateOverlappingQuestions keeps stronger confirmed entry', () => {
  const deduped = deduplicateOverlappingQuestions([
    {
      id: 'q_1',
      number: 1,
      type: QuestionType.SINGLE_CHOICE,
      text: 'ما قيمة x في المعادلة x + 2 = 5؟',
      options: [
        { id: 'a', label: 'أ', text: '3' },
        { id: 'b', label: 'ب', text: '4' },
      ],
      correctOptionIds: [],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.UNKNOWN,
      answerSource: AnswerSource.NONE,
      explanation: '',
      points: 1,
      required: false,
      sectionTitle: '',
      sectionDescription: '',
      croppedImageDataUrl: '',
      source: { page: 1, excerpt: '', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.MEDIUM,
      warnings: [],
    },
    {
      id: 'q_9',
      number: 9,
      type: QuestionType.SINGLE_CHOICE,
      text: 'ما قيمة x في المعادلة x + 2 = 5؟',
      options: [
        { id: 'a', label: 'أ', text: '3' },
        { id: 'b', label: 'ب', text: '4' },
      ],
      correctOptionIds: ['a'],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.ANSWER_KEY,
      explanation: 'x = 3',
      points: 1,
      required: false,
      sectionTitle: '',
      sectionDescription: '',
      croppedImageDataUrl: '',
      source: { page: 7, excerpt: '', hasVisualDependency: false, visualDescription: '' },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    },
  ]);

  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].answerStatus, AnswerStatus.SOURCE_CONFIRMED);
  assert.equal(deduped[0].source.page, 1);
});

test('convertLatexToUnicode and CSV/GIFT exports work cleanly', () => {
  assert.equal(
    convertLatexToUnicode('$x^2 + \\sqrt{16} + \\frac{a}{b} \\ge \\pi$'),
    'x² + √(16) + a/b ≥ π'
  );

  const settings = QuizSettingsSchema.parse({ formTitle: 'Quiz', exportAllAsOptional: true });
  const sampleQ = ExtractedQuestionSchema.parse({
    id: 'q1',
    number: 1,
    type: QuestionType.SINGLE_CHOICE,
    text: '=SUM(1,2) ما ناتج 2+2؟',
    options: [
      { id: 'o1', label: 'أ', text: '4' },
      { id: 'o2', label: 'ب', text: '5' },
    ],
    correctOptionIds: ['o1'],
    answerStatus: AnswerStatus.SOURCE_CONFIRMED,
    answerSource: AnswerSource.ANSWER_KEY,
    sectionTitle: 'الجبر',
    source: { page: 1 },
  });

  const csv = generateCsvExport([sampleQ], settings);
  assert.ok(csv.startsWith('\uFEFFNumber,Section,Type'));
  assert.ok(csv.includes("'=SUM(1,2)")); // formula neutralized

  const gift = generateGiftExport([sampleQ], settings);
  assert.ok(gift.includes('$CATEGORY: الجبر'));
  assert.ok(gift.includes('=4'));
  assert.ok(gift.includes('~5'));
});
