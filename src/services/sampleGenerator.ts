import {
  QuestionType,
  AnswerStatus,
  AnswerSource,
  ConfidenceLevel,
  ExtractionResult,
  computeExtractionReport,
} from '../shared/schema';
import { SavedProject } from './storageService';

/**
 * Generates a real PNG image File containing Arabic & mathematical exam questions
 * so the user can test actual multipart upload + real Gemini multimodal extraction in 1 click.
 */
export async function generateSampleExamImageFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1550;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء لوحة الرسم للملف التجريبي.');
  }

  // White paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header border
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 40, 1120, 1470);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('اختبار الفيزياء والرياضيات التطبيقي — الفصل الدراسي الأول', 1110, 110);

  ctx.font = '22px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('الدرجة الكلية: 10 درجات · الزمن: 45 دقيقة · أجب عن جميع الأسئلة التالية', 1110, 155);

  ctx.beginPath();
  ctx.moveTo(70, 185);
  ctx.lineTo(1130, 185);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.stroke();

  const lines = [
    { y: 245, bold: true, text: 'السؤال الأول (درجتان): إذا كانت المعادلة التربيعية x² - 7x + 12 = 0، فما جذرا المعادلة؟' },
    { y: 295, bold: false, text: 'أ) {3, 4}          ب) {-3, -4}          ج) {2, 6}          د) {1, 12}' },

    { y: 380, bold: true, text: 'السؤال الثاني (درجتان): أي من الوحدات التالية تُعد من الوحدات الأساسية في النظام الدولي (SI)؟ (اختر إجابتين)' },
    { y: 430, bold: false, text: 'أ) المتر (m)       ب) النيوتن (N)       ج) الكيلوجرام (kg)       د) الجول (J)' },

    { y: 515, bold: true, text: 'السؤال الثالث (درجة واحدة): ضع علامة صح أو خطأ:' },
    { y: 560, bold: false, text: 'التسارع هو معدل التغير في السرعة المتجهة بالنسبة للزمن (a = Δv / Δt). [ صواب / خطأ ]' },

    { y: 645, bold: true, text: 'السؤال الرابع (درجتان): اكتب الصيغة الكيميائية لحمض الكبريتيك.' },
    { y: 690, bold: false, text: 'الإجابة القصيرة: ................................................' },

    { y: 775, bold: true, text: 'السؤال الخامس (3 درجات — سؤال مقالي):' },
    { y: 820, bold: false, text: 'اشرح القانون الثاني لنيوتن في الحركة (F = m · a) مع ذكر مثال تطبيقي من الحياة اليومية.' },
  ];

  for (const item of lines) {
    ctx.font = item.bold
      ? 'bold 25px "IBM Plex Sans Arabic", sans-serif'
      : '24px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillStyle = item.bold ? '#0f172a' : '#1e293b';
    ctx.fillText(item.text, 1110, item.y);
  }

  // Answer key box at the bottom of the page
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(70, 1120, 1060, 320);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.strokeRect(70, 1120, 1060, 320);

  ctx.font = 'bold 26px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('نموذج الإجابة المعتمد (Answer Key):', 1090, 1175);

  ctx.font = '23px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#1e293b';
  ctx.fillText('• السؤال 1: الإجابة الصحيحة (أ) {3, 4} لأن (x-3)(x-4) = 0', 1090, 1230);
  ctx.fillText('• السؤال 2: الإجابتان الصحيحتان هما (أ) المتر و (ج) الكيلوجرام', 1090, 1280);
  ctx.fillText('• السؤال 3: الإجابة الصحيحة (صواب)', 1090, 1330);
  ctx.fillText('• السؤال 4: الإجابة المعتمدة: H2SO4', 1090, 1380);
  ctx.fillText('• السؤال 5: يصحح يدوياً من قبل المعلم (3 درجات)', 1090, 1420);

  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('تعذر توليد ملف الصورة التجريبي.'));
    }, 'image/png');
  });

  return new File([blob], 'اختبار_الفيزياء_والرياضيات_نموذج_تجريبي.png', {
    type: 'image/png',
  });
}

/**
 * Creates a comprehensive, realistic multi-page Arabic & English STEM project
 * with an embedded document preview so users can immediately inspect and test
 * all review features, filters, validation rules, and Google Forms export.
 */
export function createBenchmarkSampleProject(): SavedProject {
  const extraction: ExtractionResult = {
    document: {
      title: 'اختبار الفيزياء والرياضيات والحاسب — التقييم الفصلي الشامل',
      description:
        'بنك أسئلة تقييمي يضم أسئلة اختيار من متعدد، وتحديد متعدد، وصح وخطأ، وإجابات قصيرة، وأسئلة مقالية باللغتين العربية والإنجليزية مع نموذج إجابة مرفق.',
      language: 'ar',
      totalPages: 3,
      documentWarnings: [
        'السؤال رقم 6 لم يرد له مفتاح إجابة في جدول الإجابات بنهاية المستند (مقترح بالذكاء الاصطناعي بانتظار اعتمادك).',
        'السؤال رقم 7 يعتمد على منحنى السرعة-الزمن في الصفحة 2 — يرجى مراجعة الملاحظة البصرية.',
      ],
    },
    questions: [
      {
        id: 'q_001',
        number: 1,
        type: QuestionType.SINGLE_CHOICE,
        text: 'إذا كانت المعادلة التربيعية x² - 7x + 12 = 0، فما مجموعة حل المعادلة في مجموعة الأعداد الحقيقية ℝ؟',
        options: [
          { id: 'q_001_opt_1', label: 'أ', text: '{3, 4}' },
          { id: 'q_001_opt_2', label: 'ب', text: '{-3, -4}' },
          { id: 'q_001_opt_3', label: 'ج', text: '{2, 6}' },
          { id: 'q_001_opt_4', label: 'د', text: '{1, 12}' },
        ],
        correctOptionIds: ['q_001_opt_1'],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.SOURCE_CONFIRMED,
        answerSource: AnswerSource.ANSWER_KEY,
        explanation: 'بتحليل المقدار الثلاثي: (x - 3)(x - 4) = 0، ومنه x = 3 أو x = 4.',
        points: 2,
        required: false,
        sectionTitle: 'القسم الأول: الجبر والفيزياء الميكانيكية',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 1,
          excerpt: 'إذا كانت المعادلة التربيعية x² - 7x + 12 = 0، فما مجموعة حل المعادلة',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.HIGH,
        warnings: [],
      },
      {
        id: 'q_002',
        number: 2,
        type: QuestionType.MULTIPLE_SELECT,
        text: 'أيٌّ من الكميات الفيزيائية التالية تُصنف ضمن الكميات المتجهة (Vector Quantities) التي تتطلب مقداراً واتجاهاً؟',
        options: [
          { id: 'q_002_opt_1', label: 'أ', text: 'الإزاحة (Displacement)' },
          { id: 'q_002_opt_2', label: 'ب', text: 'الكتلة (Mass)' },
          { id: 'q_002_opt_3', label: 'ج', text: 'القوة المحصلة (Net Force)' },
          { id: 'q_002_opt_4', label: 'د', text: 'درجة الحرارة (Temperature)' },
        ],
        correctOptionIds: ['q_002_opt_1', 'q_002_opt_3'],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.SOURCE_CONFIRMED,
        answerSource: AnswerSource.ANSWER_KEY,
        explanation: 'الإزاحة والقوة كميتان متجهتان، بينما الكتلة ودرجة الحرارة كميات قياسية.',
        points: 2,
        required: false,
        sectionTitle: 'القسم الأول: الجبر والفيزياء الميكانيكية',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 1,
          excerpt: 'أي من الكميات الفيزيائية التالية تصنف ضمن الكميات المتجهة',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.HIGH,
        warnings: [],
      },
      {
        id: 'q_003',
        number: 3,
        type: QuestionType.TRUE_FALSE,
        text: 'التسارع (a) هو معدل التغير في السرعة المتجهة بالنسبة للزمن ويُعطى بالعلاقة a = Δv / Δt وتُقاس وحدته بـ m/s².',
        options: [
          { id: 'q_003_opt_1', label: 'صواب', text: 'صح' },
          { id: 'q_003_opt_2', label: 'خطأ', text: 'خطأ' },
        ],
        correctOptionIds: ['q_003_opt_1'],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.SOURCE_CONFIRMED,
        answerSource: AnswerSource.ANSWER_KEY,
        explanation: 'عبارة صحيحة؛ وحدة التسارع في النظام الدولي هي متر لكل ثانية مربعة (m/s²).',
        points: 1,
        required: false,
        sectionTitle: 'القسم الأول: الجبر والفيزياء الميكانيكية',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 1,
          excerpt: 'التسارع (a) هو معدل التغير في السرعة المتجهة بالنسبة للزمن',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.HIGH,
        warnings: [],
      },
      {
        id: 'q_004',
        number: 4,
        type: QuestionType.SINGLE_CHOICE,
        text: 'Which data structure operates on a Last-In, First-Out (LIFO) principle and has O(1) time complexity for push and pop operations?',
        options: [
          { id: 'q_004_opt_1', label: 'A', text: 'Queue' },
          { id: 'q_004_opt_2', label: 'B', text: 'Stack' },
          { id: 'q_004_opt_3', label: 'C', text: 'Binary Search Tree' },
          { id: 'q_004_opt_4', label: 'D', text: 'Min-Heap' },
        ],
        correctOptionIds: ['q_004_opt_2'],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.SOURCE_CONFIRMED,
        answerSource: AnswerSource.ANSWER_KEY,
        explanation: 'A Stack follows Last-In, First-Out (LIFO) order with O(1) push and pop.',
        points: 2,
        required: false,
        sectionTitle: 'القسم الثاني: علوم الحاسب والكيمياء والتفاضل',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 2,
          excerpt: 'Which data structure operates on a Last-In, First-Out (LIFO) principle',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.HIGH,
        warnings: [],
      },
      {
        id: 'q_005',
        number: 5,
        type: QuestionType.SHORT_ANSWER,
        text: 'اكتب الصيغة الكيميائية الجزيئية لحمض الكبريتيك (Sulfuric Acid).',
        options: [],
        correctOptionIds: [],
        acceptedAnswers: ['H2SO4', 'H₂SO₄'],
        answerStatus: AnswerStatus.SOURCE_CONFIRMED,
        answerSource: AnswerSource.ANSWER_KEY,
        explanation: 'الصيغة الكيميائية لحمض الكبريتيك هي H2SO4.',
        points: 2,
        required: false,
        sectionTitle: 'القسم الثاني: علوم الحاسب والكيمياء والتفاضل',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 2,
          excerpt: 'اكتب الصيغة الكيميائية الجزيئية لحمض الكبريتيك',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.HIGH,
        warnings: [],
      },
      {
        id: 'q_006',
        number: 6,
        type: QuestionType.SINGLE_CHOICE,
        text: 'ما قيمة المشتقة الأولى للدالة f(x) = 3x³ - 4x + 9 عند النقطة x = 2؟',
        options: [
          { id: 'q_006_opt_1', label: 'أ', text: '32' },
          { id: 'q_006_opt_2', label: 'ب', text: '28' },
          { id: 'q_006_opt_3', label: 'ج', text: '24' },
          { id: 'q_006_opt_4', label: 'د', text: '36' },
        ],
        correctOptionIds: ['q_006_opt_1'],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.AI_SUGGESTED,
        answerSource: AnswerSource.AI_SUGGESTION,
        explanation: 'مشتقة الدالة هي f\'(x) = 9x² - 4، وعند التعويض بـ x = 2 نحصل على 9(4) - 4 = 32.',
        points: 2,
        required: false,
        sectionTitle: 'القسم الثاني: علوم الحاسب والكيمياء والتفاضل',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 2,
          excerpt: 'ما قيمة المشتقة الأولى للدالة f(x) = 3x³ - 4x + 9 عند النقطة x = 2',
          hasVisualDependency: false,
          visualDescription: '',
        },
        confidence: ConfidenceLevel.MEDIUM,
        warnings: [
          'لم يرد هذا السؤال في جدول الإجابات بنهاية المستند؛ تم اقتراح الإجابة (32) بواسطة الذكاء الاصطناعي وتحتاج إلى اعتمادك الصريح.',
        ],
      },
      {
        id: 'q_007',
        number: 7,
        type: QuestionType.PARAGRAPH,
        text: 'بالاستعانة بمنحنى (السرعة - الزمن) الموضح في الصفحة 2، اشرح كيف يمكن حساب الإزاحة الكلية للجسم خلال الفترة من t = 0s إلى t = 10s.',
        options: [],
        correctOptionIds: [],
        acceptedAnswers: [],
        answerStatus: AnswerStatus.UNKNOWN,
        answerSource: AnswerSource.NONE,
        explanation: '',
        points: 4,
        required: false,
        sectionTitle: 'القسم الثاني: علوم الحاسب والكيمياء والتفاضل',
        sectionDescription: '',
        croppedImageDataUrl: '',
        source: {
          page: 2,
          excerpt: 'بالاستعانة بمنحنى (السرعة - الزمن) الموضح، اشرح كيف يمكن حساب الإزاحة الكلية',
          hasVisualDependency: true,
          visualDescription: 'رسم بياني لمنحنى السرعة المتجهة (v) مقابل الزمن (t) يمثل شبه منحرف.',
        },
        confidence: ConfidenceLevel.MEDIUM,
        warnings: [
          'يعتمد هذا السؤال على شكل أو رسم أو جدول في المستند الأصلي — يرجى التحقق منه قبل التصدير.',
        ],
      },
    ],
  };

  const sampleDocHtml = `
    <div dir="rtl" style="font-family: 'IBM Plex Sans Arabic', sans-serif; line-height: 1.8; color: #0f172a;">
      <div style="border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px;">
        <h2 style="font-size: 18px; font-weight: 700; margin: 0 0 4px 0;">الصفحة 1: أسئلة الجبر والفيزياء الميكانيكية</h2>
        <p style="font-size: 13px; color: #475569; margin: 0;">اختبار الفيزياء والرياضيات والحاسب — التقييم الفصلي الشامل</p>
      </div>
      <p><strong>س1 (درجتان):</strong> إذا كانت المعادلة التربيعية <code>x² - 7x + 12 = 0</code>، فما مجموعة حل المعادلة في مجموعة الأعداد الحقيقية ℝ؟</p>
      <ul>
        <li>(أ) {3, 4}</li>
        <li>(ب) {-3, -4}</li>
        <li>(ج) {2, 6}</li>
        <li>(د) {1, 12}</li>
      </ul>
      <p><strong>س2 (درجتان):</strong> أيٌّ من الكميات الفيزيائية التالية تُصنف ضمن الكميات المتجهة (Vector Quantities) التي تتطلب مقداراً واتجاهاً؟</p>
      <ul>
        <li>(أ) الإزاحة (Displacement)</li>
        <li>(ب) الكتلة (Mass)</li>
        <li>(ج) القوة المحصلة (Net Force)</li>
        <li>(د) درجة الحرارة (Temperature)</li>
      </ul>
      <p><strong>س3 (درجة واحدة):</strong> التسارع (a) هو معدل التغير في السرعة المتجهة بالنسبة للزمن ويُعطى بالعلاقة <code>a = Δv / Δt</code> وتُقاس وحدته بـ <code>m/s²</code>. [ صواب / خطأ ]</p>
      <hr style="margin: 20px 0; border-color: #e2e8f0;" />
      <h2 style="font-size: 18px; font-weight: 700; margin: 0 0 8px 0;">الصفحة 2: علوم الحاسب والكيمياء والتفاضل</h2>
      <p dir="ltr" style="text-align: left;"><strong>Q4 (2 pts):</strong> Which data structure operates on a Last-In, First-Out (LIFO) principle and has O(1) time complexity for push and pop operations?<br/>A) Queue &nbsp;&nbsp; B) Stack &nbsp;&nbsp; C) Binary Search Tree &nbsp;&nbsp; D) Min-Heap</p>
      <p><strong>س5 (درجتان):</strong> اكتب الصيغة الكيميائية الجزيئية لحمض الكبريتيك (Sulfuric Acid).</p>
      <p><strong>س6 (درجتان):</strong> ما قيمة المشتقة الأولى للدالة <code>f(x) = 3x³ - 4x + 9</code> عند النقطة <code>x = 2</code>؟<br/>(أ) 32 &nbsp;&nbsp; (ب) 28 &nbsp;&nbsp; (ج) 24 &nbsp;&nbsp; (د) 36</p>
      <p><strong>س7 (4 درجات — مقالي):</strong> بالاستعانة بمنحنى (السرعة - الزمن) الموضح في الصفحة 2، اشرح كيف يمكن حساب الإزاحة الكلية للجسم خلال الفترة من <code>t = 0s</code> إلى <code>t = 10s</code>.</p>
      <hr style="margin: 20px 0; border-color: #e2e8f0;" />
      <h2 style="font-size: 18px; font-weight: 700; margin: 0 0 8px 0;">الصفحة 3: جدول نموذج الإجابة المعتمد (Answer Key)</h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #cbd5e1;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #cbd5e1; padding: 8px;">رقم السؤال</th>
            <th style="border: 1px solid #cbd5e1; padding: 8px;">الإجابة الصحيحة المعتمدة</th>
            <th style="border: 1px solid #cbd5e1; padding: 8px;">الدرجة</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">1</td><td style="border: 1px solid #cbd5e1; padding: 8px;">(أ) {3, 4}</td><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td><td style="border: 1px solid #cbd5e1; padding: 8px;">(أ) الإزاحة + (ج) القوة المحصلة</td><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">3</td><td style="border: 1px solid #cbd5e1; padding: 8px;">صواب (صح)</td><td style="border: 1px solid #cbd5e1; padding: 8px;">1</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">4</td><td style="border: 1px solid #cbd5e1; padding: 8px;">(B) Stack</td><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">5</td><td style="border: 1px solid #cbd5e1; padding: 8px;">H2SO4 / H₂SO₄</td><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">6</td><td style="border: 1px solid #cbd5e1; padding: 8px;">غير مذكور في الجدول</td><td style="border: 1px solid #cbd5e1; padding: 8px;">2</td></tr>
          <tr><td style="border: 1px solid #cbd5e1; padding: 8px;">7</td><td style="border: 1px solid #cbd5e1; padding: 8px;">يُقيّم يدوياً (حساب المساحة تحت المنحنى)</td><td style="border: 1px solid #cbd5e1; padding: 8px;">4</td></tr>
        </tbody>
      </table>
    </div>
  `;

  return {
    id: 'project_sample_stem_01',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    fileName: 'اختبار_الفيزياء_والرياضيات_الشامل.docx',
    fileFormat: 'docx',
    fileSize: 48620,
    extraction,
    report: computeExtractionReport(extraction),
    quizSettings: {
      formTitle: extraction.document.title,
      formDescription: extraction.document.description,
      introInstructions:
        'يرجى قراءة كل سؤال بعناية قبل اختيار الإجابة. الأسئلة الموضوعية تُصحح تلقائياً والأسئلة المقالية تراجع من قِبل المعلم.',
      isQuiz: true,
      autoGrading: true,
      defaultPoints: 2,
      acceptingResponses: false,
      includeExplanationsInFeedback: true,
      exportAllAsOptional: true,
      shuffleOptions: false,
    },
    documentAsset: {
      fileName: 'اختبار_الفيزياء_والرياضيات_الشامل.docx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSize: 48620,
      format: 'docx',
      totalPages: 3,
      docxPreviewHtml: sampleDocHtml,
    },
  };
}
