import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import DOMPurify from 'dompurify';
import {
  Search,
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  ZoomIn,
  ZoomOut,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  FileText,
  Check,
  Loader2,
  ArrowLeft,
  HelpCircle,
  Undo2,
  Redo2,
  GripVertical,
  Crop,
  Upload,
  X,
  Sigma,
  FolderKanban,
} from 'lucide-react';
import {
  ExtractedQuestion,
  QuestionType,
  AnswerStatus,
  AnswerSource,
  ConfidenceLevel,
  QuizSettings,
  validateQuestionsForExport,
} from '../shared/schema';
import { SessionDocumentAsset } from '../services/storageService';
import { apiFetch, formatClientErrorMessage } from '../services/apiClient';
import {
  applyUnicodeMathToQuestions,
  tokenizeMathSegments,
} from '../utils/mathFormatter';
import { ReviewFilterType } from './ExtractionReportView';

interface ReviewWorkspaceViewProps {
  questions: ExtractedQuestion[];
  onChangeQuestions: (updated: ExtractedQuestion[]) => void;
  documentAsset?: SessionDocumentAsset;
  quizSettings: QuizSettings;
  activeFilter: ReviewFilterType;
  onChangeFilter: (filter: ReviewFilterType) => void;
  onProceedToQuizSettings: () => void;
  onBackToReport: () => void;
  onNotify?: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
}

type StatusFilter =
  | 'all'
  | 'needs_review'
  | 'source_confirmed'
  | 'ai_suggested'
  | 'unknown_answer';
type TypeFilter = 'all' | QuestionType;
type ConfidenceFilter = 'all' | ConfidenceLevel;

const STATUS_PILLS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'needs_review', label: 'تحتاج مراجعة' },
  { id: 'source_confirmed', label: 'مؤكدة' },
  { id: 'ai_suggested', label: 'مقترحة AI' },
  { id: 'unknown_answer', label: 'بدون إجابة' },
];

const TYPE_FILTER_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'كل الأنواع' },
  { value: QuestionType.SINGLE_CHOICE, label: 'اختيار من متعدد' },
  { value: QuestionType.MULTIPLE_SELECT, label: 'تحديد متعدد' },
  { value: QuestionType.TRUE_FALSE, label: 'صح أو خطأ' },
  { value: QuestionType.DROPDOWN, label: 'قائمة منسدلة' },
  { value: QuestionType.SHORT_ANSWER, label: 'إجابة قصيرة' },
  { value: QuestionType.PARAGRAPH, label: 'مقالي / فقرة' },
  { value: QuestionType.UNKNOWN, label: 'غير معروف' },
];

const CONFIDENCE_FILTER_OPTIONS: Array<{ value: ConfidenceFilter; label: string }> = [
  { value: 'all', label: 'كل مستويات الثقة' },
  { value: ConfidenceLevel.HIGH, label: 'ثقة عالية' },
  { value: ConfidenceLevel.MEDIUM, label: 'ثقة متوسطة' },
  { value: ConfidenceLevel.LOW, label: 'ثقة منخفضة / غير مكتمل' },
];

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: QuestionType.SINGLE_CHOICE, label: 'اختيار من متعدد (إجابة واحدة)' },
  { value: QuestionType.MULTIPLE_SELECT, label: 'تحديد متعدد (عدة إجابات)' },
  { value: QuestionType.TRUE_FALSE, label: 'صح أو خطأ' },
  { value: QuestionType.DROPDOWN, label: 'قائمة منسدلة' },
  { value: QuestionType.SHORT_ANSWER, label: 'إجابة قصيرة' },
  { value: QuestionType.PARAGRAPH, label: 'مقالي / فقرة' },
  { value: QuestionType.UNKNOWN, label: 'غير معروف (يحتاج تحديد)' },
];

const MAX_UNDO_HISTORY = 30;
const SAFE_IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

function isSafeImageDataUrl(value: string | undefined): boolean {
  return Boolean(value && SAFE_IMAGE_DATA_URL.test(value));
}

function renderMathText(text: string): React.ReactNode {
  const segments = tokenizeMathSegments(text);
  return segments.map((seg, idx) =>
    seg.type === 'math' ? (
      <span key={idx} className="math-chip">
        {seg.value}
      </span>
    ) : (
      <React.Fragment key={idx}>{seg.value}</React.Fragment>
    )
  );
}

export const ReviewWorkspaceView: React.FC<ReviewWorkspaceViewProps> = ({
  questions,
  onChangeQuestions,
  documentAsset,
  quizSettings,
  activeFilter,
  onChangeFilter,
  onProceedToQuizSettings,
  onBackToReport,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilter>('all');
  const lastSyncedFilterRef = useRef<ReviewFilterType | null>(null);

  const [activePage, setActivePage] = useState<number>(1);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    questions[0]?.id || null
  );
  const [mobileTab, setMobileTab] = useState<'questions' | 'document'>('questions');
  const [showChecklist, setShowChecklist] = useState<boolean>(false);
  const [suggestingForId, setSuggestingForId] = useState<string | null>(null);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);

  // Undo / Redo stacks
  const [past, setPast] = useState<ExtractedQuestion[][]>([]);
  const [future, setFuture] = useState<ExtractedQuestion[][]>([]);

  // Math chip preview toggle
  const [showMathPreview, setShowMathPreview] = useState<boolean>(true);

  // Progressive disclosure panel open state per question id
  const [expandedDetailsIds, setExpandedDetailsIds] = useState<Set<string>>(new Set());

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPoints, setBulkPoints] = useState<number>(quizSettings.defaultPoints || 1);

  // Drag & drop reorder state
  const [draggedQuestionId, setDraggedQuestionId] = useState<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);

  // Resizable split pane (desktop)
  const [editorWidthPct, setEditorWidthPct] = useState<number>(56);
  const [isResizingPane, setIsResizingPane] = useState<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  // Visual dependency cropper state
  const [cropTargetQuestionId, setCropTargetQuestionId] = useState<string | null>(null);
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropCurrent, setCropCurrent] = useState<{ x: number; y: number } | null>(null);
  const viewerImageRef = useRef<HTMLImageElement | null>(null);
  const snippetUploadInputRef = useRef<HTMLInputElement | null>(null);
  const snippetUploadTargetIdRef = useRef<string | null>(null);

  const totalPages = Math.max(1, documentAsset?.totalPages || 1);

  // Sanitize DOCX HTML strictly before dangerouslySetInnerHTML
  const sanitizedDocxHtml = useMemo(() => {
    if (!documentAsset?.docxPreviewHtml) return '';
    return DOMPurify.sanitize(documentAsset.docxPreviewHtml, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
    });
  }, [documentAsset?.docxPreviewHtml]);

  // Sync incoming activeFilter prop (e.g. deep links from ExtractionReportView)
  useEffect(() => {
    if (lastSyncedFilterRef.current === activeFilter) return;
    lastSyncedFilterRef.current = activeFilter;

    switch (activeFilter) {
      case 'needs_review':
      case 'source_confirmed':
      case 'ai_suggested':
      case 'unknown_answer':
        setStatusFilter(activeFilter);
        setTypeFilter('all');
        setConfidenceFilter('all');
        break;
      case 'high_confidence':
        setStatusFilter('all');
        setTypeFilter('all');
        setConfidenceFilter(ConfidenceLevel.HIGH);
        break;
      case 'low_confidence':
        setStatusFilter('all');
        setTypeFilter('all');
        setConfidenceFilter(ConfidenceLevel.LOW);
        break;
      case 'single_choice':
        setStatusFilter('all');
        setTypeFilter(QuestionType.SINGLE_CHOICE);
        setConfidenceFilter('all');
        break;
      case 'multiple_select':
        setStatusFilter('all');
        setTypeFilter(QuestionType.MULTIPLE_SELECT);
        setConfidenceFilter('all');
        break;
      case 'true_false':
        setStatusFilter('all');
        setTypeFilter(QuestionType.TRUE_FALSE);
        setConfidenceFilter('all');
        break;
      case 'dropdown':
        setStatusFilter('all');
        setTypeFilter(QuestionType.DROPDOWN);
        setConfidenceFilter('all');
        break;
      case 'short_answer':
        setStatusFilter('all');
        setTypeFilter(QuestionType.SHORT_ANSWER);
        setConfidenceFilter('all');
        break;
      case 'paragraph':
        setStatusFilter('all');
        setTypeFilter(QuestionType.PARAGRAPH);
        setConfidenceFilter('all');
        break;
      default:
        setStatusFilter('all');
        setTypeFilter('all');
        setConfidenceFilter('all');
        break;
    }
  }, [activeFilter]);

  const commitQuestions = useCallback(
    (next: ExtractedQuestion[], recordUndo = true) => {
      if (recordUndo) {
        setPast((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), questions]);
        setFuture([]);
      }
      onChangeQuestions(next);
    },
    [onChangeQuestions, questions]
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [questions, ...prev.slice(0, MAX_UNDO_HISTORY - 1)]);
    onChangeQuestions(previous);
    onNotify?.('تم التراجع عن التعديل الأخير.', 'info');
  }, [past, questions, onChangeQuestions, onNotify]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), questions]);
    onChangeQuestions(next);
    onNotify?.('تمت إعادة التعديل.', 'info');
  }, [future, questions, onChangeQuestions, onNotify]);

  const validation = useMemo(
    () => validateQuestionsForExport(questions, quizSettings),
    [questions, quizSettings]
  );

  const selectedQuestion = useMemo(
    () => questions.find((q) => q.id === selectedQuestionId) || questions[0] || null,
    [questions, selectedQuestionId]
  );

  // Filter & search questions using the 3 compact controls
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (searchQuery.trim()) {
        const term = searchQuery.trim().toLowerCase();
        const inQuestion = q.text.toLowerCase().includes(term);
        const inOptions = q.options.some((o) => o.text.toLowerCase().includes(term));
        const inAccepted = q.acceptedAnswers.some((a) => a.toLowerCase().includes(term));
        const inSection = (q.sectionTitle || '').toLowerCase().includes(term);
        if (!inQuestion && !inOptions && !inAccepted && !inSection) return false;
      }

      if (statusFilter === 'needs_review') {
        const needsReview =
          q.confidence !== ConfidenceLevel.HIGH ||
          q.warnings.length > 0 ||
          q.type === QuestionType.UNKNOWN ||
          q.answerStatus === AnswerStatus.AI_SUGGESTED ||
          Boolean(q.source?.hasVisualDependency);
        if (!needsReview) return false;
      } else if (statusFilter === 'source_confirmed') {
        if (q.answerStatus !== AnswerStatus.SOURCE_CONFIRMED) return false;
      } else if (statusFilter === 'ai_suggested') {
        if (q.answerStatus !== AnswerStatus.AI_SUGGESTED) return false;
      } else if (statusFilter === 'unknown_answer') {
        if (q.answerStatus !== AnswerStatus.UNKNOWN) return false;
      }

      if (typeFilter !== 'all' && q.type !== typeFilter) return false;

      if (confidenceFilter === ConfidenceLevel.LOW) {
        if (
          q.confidence !== ConfidenceLevel.LOW &&
          q.type !== QuestionType.UNKNOWN &&
          q.text.trim().length > 0
        ) {
          return false;
        }
      } else if (confidenceFilter !== 'all' && q.confidence !== confidenceFilter) {
        return false;
      }

      return true;
    });
  }, [questions, searchQuery, statusFilter, typeFilter, confidenceFilter]);

  // Keep selectedIds clean if questions are deleted
  useEffect(() => {
    const validIds = new Set(questions.map((q) => q.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [questions]);

  // Keyboard shortcuts: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, J/K navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isEditingField) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isEditingField) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isEditingField || e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if ((key === 'j' || key === 'k') && filteredQuestions.length > 0) {
        e.preventDefault();
        const currentIdx = filteredQuestions.findIndex(
          (q) => q.id === selectedQuestionId
        );
        const nextIdx =
          key === 'j'
            ? currentIdx < 0
              ? 0
              : Math.min(filteredQuestions.length - 1, currentIdx + 1)
            : currentIdx < 0
            ? 0
            : Math.max(0, currentIdx - 1);
        const targetQ = filteredQuestions[nextIdx];
        if (targetQ) {
          setSelectedQuestionId(targetQ.id);
          if (
            targetQ.source?.page &&
            targetQ.source.page >= 1 &&
            targetQ.source.page <= totalPages
          ) {
            setActivePage(targetQ.source.page);
          }
          const el = document.getElementById(`question-card-${targetQ.id}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredQuestions, selectedQuestionId, totalPages, handleUndo, handleRedo]);

  // Resizable split pane pointer handling
  useEffect(() => {
    if (!isResizingPane) return;

    const handleMouseMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      // In RTL layout, editor is on the right edge (distance from rect.right)
      const isRtl = getComputedStyle(container).direction === 'rtl';
      const rawPct = isRtl
        ? ((rect.right - e.clientX) / rect.width) * 100
        : ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(42, Math.min(72, rawPct));
      setEditorWidthPct(Number(clamped.toFixed(1)));
    };

    const handleMouseUp = () => setIsResizingPane(false);

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingPane]);

  const renumberQuestions = (list: ExtractedQuestion[]): ExtractedQuestion[] =>
    list.map((q, index) => ({
      ...q,
      number: index + 1,
    }));

  const updateQuestion = (
    questionId: string,
    updater: (q: ExtractedQuestion) => ExtractedQuestion
  ) => {
    const next = questions.map((q) => (q.id === questionId ? updater(q) : q));
    commitQuestions(next);
  };

  const resetAllFilters = () => {
    setStatusFilter('all');
    setTypeFilter('all');
    setConfidenceFilter('all');
    setSearchQuery('');
    lastSyncedFilterRef.current = 'all';
    onChangeFilter('all');
  };

  const handleSelectQuestionCard = (q: ExtractedQuestion) => {
    setSelectedQuestionId(q.id);
    if (q.source?.page && q.source.page >= 1 && q.source.page <= totalPages) {
      setActivePage(q.source.page);
    }
  };

  const handleJumpToQuestion = (questionId: string) => {
    resetAllFilters();
    setSelectedQuestionId(questionId);
    const targetQ = questions.find((q) => q.id === questionId);
    if (targetQ?.source?.page) setActivePage(targetQ.source.page);
    setTimeout(() => {
      document
        .getElementById(`question-card-${questionId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const toggleDetailsExpanded = (qId: string) => {
    setExpandedDetailsIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  // Editing handlers
  const handleQuestionTypeChange = (qId: string, newType: QuestionType) => {
    updateQuestion(qId, (q) => {
      let nextOptions = [...q.options];
      let nextCorrectIds = [...q.correctOptionIds];

      if (newType === QuestionType.TRUE_FALSE) {
        nextOptions = [
          { id: `${q.id}_tf_1`, label: 'صواب', text: 'صح' },
          { id: `${q.id}_tf_2`, label: 'خطأ', text: 'خطأ' },
        ];
        nextCorrectIds = [];
      } else if (
        (newType === QuestionType.SINGLE_CHOICE ||
          newType === QuestionType.MULTIPLE_SELECT ||
          newType === QuestionType.DROPDOWN) &&
        nextOptions.length < 2
      ) {
        nextOptions = [
          { id: `${q.id}_opt_1`, label: 'أ', text: 'الخيار الأول' },
          { id: `${q.id}_opt_2`, label: 'ب', text: 'الخيار الثاني' },
        ];
      } else if (
        newType === QuestionType.SHORT_ANSWER ||
        newType === QuestionType.PARAGRAPH
      ) {
        nextCorrectIds = [];
      }

      if (
        (newType === QuestionType.SINGLE_CHOICE ||
          newType === QuestionType.TRUE_FALSE ||
          newType === QuestionType.DROPDOWN) &&
        nextCorrectIds.length > 1
      ) {
        nextCorrectIds = [nextCorrectIds[0]];
      }

      return {
        ...q,
        type: newType,
        options: nextOptions,
        correctOptionIds: nextCorrectIds,
      };
    });
  };

  const handleToggleCorrectOption = (qId: string, optionId: string) => {
    updateQuestion(qId, (q) => {
      const isMulti = q.type === QuestionType.MULTIPLE_SELECT;
      let nextCorrectIds: string[];
      if (isMulti) {
        nextCorrectIds = q.correctOptionIds.includes(optionId)
          ? q.correctOptionIds.filter((id) => id !== optionId)
          : [...q.correctOptionIds, optionId];
      } else {
        nextCorrectIds = q.correctOptionIds.includes(optionId) ? [] : [optionId];
      }

      const nextStatus =
        nextCorrectIds.length > 0
          ? AnswerStatus.SOURCE_CONFIRMED
          : AnswerStatus.UNKNOWN;

      return {
        ...q,
        correctOptionIds: nextCorrectIds,
        answerStatus: nextStatus,
        answerSource:
          nextCorrectIds.length > 0 ? AnswerSource.USER_APPROVED : AnswerSource.NONE,
      };
    });
  };

  const handleAddOption = (qId: string) => {
    const labelsAr = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];
    updateQuestion(qId, (q) => {
      const idx = q.options.length;
      const newOptId = `${q.id}_opt_${Date.now()}_${idx + 1}`;
      return {
        ...q,
        options: [
          ...q.options,
          {
            id: newOptId,
            label: labelsAr[idx] || String.fromCharCode(65 + idx),
            text: `خيار ${idx + 1}`,
          },
        ],
      };
    });
  };

  const handleDeleteOption = (qId: string, optionId: string) => {
    updateQuestion(qId, (q) => ({
      ...q,
      options: q.options.filter((o) => o.id !== optionId),
      correctOptionIds: q.correctOptionIds.filter((id) => id !== optionId),
    }));
  };

  const handleMoveOption = (qId: string, index: number, direction: 'up' | 'down') => {
    updateQuestion(qId, (q) => {
      const targetIdx = direction === 'up' ? index - 1 : index + 1;
      if (targetIdx < 0 || targetIdx >= q.options.length) return q;
      const nextOpts = [...q.options];
      const temp = nextOpts[index];
      nextOpts[index] = nextOpts[targetIdx];
      nextOpts[targetIdx] = temp;
      return { ...q, options: nextOpts };
    });
  };

  const handleApproveAiSuggestion = (qId: string) => {
    updateQuestion(qId, (q) => ({
      ...q,
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.USER_APPROVED,
      warnings: q.warnings.filter((w) => !w.includes('تم اقتراح الإجابة')),
    }));
    onNotify?.('تم اعتماد الإجابة كمفتاح تصحيح رسمي.', 'success');
  };

  const handleSuggestAnswerWithAI = async (question: ExtractedQuestion) => {
    setSuggestingForId(question.id);
    setSuggestionError(null);
    try {
      const res = await apiFetch(
        '/api/suggest-answer',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question }),
        },
        3
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر اقتراح إجابة حالياً.');
      }

      const { suggestion } = data;
      updateQuestion(question.id, (q) => ({
        ...q,
        correctOptionIds:
          Array.isArray(suggestion.correctOptionIds) &&
          suggestion.correctOptionIds.length > 0
            ? suggestion.correctOptionIds
            : q.correctOptionIds,
        acceptedAnswers:
          Array.isArray(suggestion.acceptedAnswers) &&
          suggestion.acceptedAnswers.length > 0
            ? suggestion.acceptedAnswers
            : q.acceptedAnswers,
        explanation: suggestion.explanation || q.explanation,
        answerStatus: AnswerStatus.AI_SUGGESTED,
        answerSource: AnswerSource.AI_SUGGESTION,
      }));
      onNotify?.('تم اقتراح إجابة جديدة — راجعها ثم اعتمدها.', 'info');
    } catch (err: unknown) {
      setSuggestionError(
        formatClientErrorMessage(err, 'فشل اقتراح الإجابة بالذكاء الاصطناعي.')
      );
    } finally {
      setSuggestingForId(null);
    }
  };

  const handleMoveQuestion = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const copy = [...questions];
    const temp = copy[index];
    copy[index] = copy[targetIdx];
    copy[targetIdx] = temp;
    commitQuestions(renumberQuestions(copy));
  };

  const handleDropReorder = (targetQuestionId: string) => {
    if (!draggedQuestionId || draggedQuestionId === targetQuestionId) {
      setDraggedQuestionId(null);
      setDragOverQuestionId(null);
      return;
    }
    const fromIdx = questions.findIndex((q) => q.id === draggedQuestionId);
    const toIdx = questions.findIndex((q) => q.id === targetQuestionId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...questions];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitQuestions(renumberQuestions(next));
    setDraggedQuestionId(null);
    setDragOverQuestionId(null);
    onNotify?.('تم تحديث ترتيب الأسئلة.', 'info');
  };

  const handleDuplicateQuestion = (index: number) => {
    const sourceQ = questions[index];
    const newQId = `q_dup_${Date.now()}`;
    const optIdMap = new Map<string, string>();
    const newOptions = sourceQ.options.map((opt, oIdx) => {
      const newOptId = `${newQId}_opt_${oIdx + 1}`;
      optIdMap.set(opt.id, newOptId);
      return { ...opt, id: newOptId };
    });
    const newCorrectIds = sourceQ.correctOptionIds
      .map((id) => optIdMap.get(id))
      .filter((id): id is string => Boolean(id));

    const duplicated: ExtractedQuestion = {
      ...sourceQ,
      id: newQId,
      text: `${sourceQ.text} (نسخة)`,
      options: newOptions,
      correctOptionIds: newCorrectIds,
    };

    const next = [...questions];
    next.splice(index + 1, 0, duplicated);
    commitQuestions(renumberQuestions(next));
    setSelectedQuestionId(newQId);
    onNotify?.('تم نسخ السؤال بنجاح.', 'success');
  };

  const handleDeleteQuestion = (qId: string) => {
    commitQuestions(renumberQuestions(questions.filter((q) => q.id !== qId)));
    onNotify?.('تم حذف السؤال (يمكنك التراجع عبر Ctrl+Z).', 'info');
  };

  const handleAddManualQuestion = () => {
    const newId = `q_manual_${Date.now()}`;
    const newQuestion: ExtractedQuestion = {
      id: newId,
      number: questions.length + 1,
      type: QuestionType.SINGLE_CHOICE,
      text: 'اكتب نص السؤال الجديد هنا...',
      options: [
        { id: `${newId}_opt_1`, label: 'أ', text: 'الخيار الأول' },
        { id: `${newId}_opt_2`, label: 'ب', text: 'الخيار الثاني' },
        { id: `${newId}_opt_3`, label: 'ج', text: 'الخيار الثالث' },
        { id: `${newId}_opt_4`, label: 'د', text: 'الخيار الرابع' },
      ],
      correctOptionIds: [`${newId}_opt_1`],
      acceptedAnswers: [],
      answerStatus: AnswerStatus.SOURCE_CONFIRMED,
      answerSource: AnswerSource.USER_APPROVED,
      explanation: '',
      points: quizSettings.defaultPoints || 1,
      required: false,
      sectionTitle: selectedQuestion?.sectionTitle || '',
      sectionDescription: '',
      croppedImageDataUrl: '',
      source: {
        page: activePage,
        excerpt: 'سؤال مضاف يدوياً من قِبل المستخدم',
        hasVisualDependency: false,
        visualDescription: '',
      },
      confidence: ConfidenceLevel.HIGH,
      warnings: [],
    };

    commitQuestions(renumberQuestions([...questions, newQuestion]));
    setSelectedQuestionId(newId);
    setTimeout(() => {
      document
        .getElementById(`question-card-${newId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  // Convert LaTeX to Unicode across all questions
  const handleConvertAllMathToUnicode = () => {
    const converted = applyUnicodeMathToQuestions(questions);
    const changed = converted.some(
      (q, i) =>
        q.text !== questions[i].text ||
        q.explanation !== questions[i].explanation ||
        q.options.some((o, oi) => o.text !== questions[i].options[oi]?.text) ||
        q.acceptedAnswers.some((a, ai) => a !== questions[i].acceptedAnswers[ai])
    );
    if (!changed) {
      onNotify?.('لا توجد رموز LaTeX إضافية تحتاج تحويل إلى Unicode.', 'info');
      return;
    }
    commitQuestions(converted);
    onNotify?.('تم تحويل المعادلات والرموز الرياضية إلى صيغة Unicode نظيفة.', 'success');
  };

  // Bulk Actions
  const allVisibleSelected =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => selectedIds.has(q.id));

  const toggleSelectVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredQuestions.forEach((q) => next.delete(q.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredQuestions.forEach((q) => next.add(q.id));
        return next;
      });
    }
  };

  const toggleSelectOne = (qId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  const handleBulkApproveAi = () => {
    let approved = 0;
    const next = questions.map((q) => {
      if (selectedIds.has(q.id) && q.answerStatus === AnswerStatus.AI_SUGGESTED) {
        approved++;
        return {
          ...q,
          answerStatus: AnswerStatus.SOURCE_CONFIRMED,
          answerSource: AnswerSource.USER_APPROVED,
          warnings: q.warnings.filter((w) => !w.includes('تم اقتراح الإجابة')),
        };
      }
      return q;
    });
    if (approved === 0) {
      onNotify?.('لا توجد إجابات مقترحة بالذكاء الاصطناعي ضمن التحديد الحالي.', 'info');
      return;
    }
    commitQuestions(next);
    onNotify?.(`تم اعتماد ${approved} إجابة مقترحة.`, 'success');
  };

  const handleBulkSetPoints = () => {
    const pts = Math.max(0, Number(bulkPoints) || 0);
    commitQuestions(
      questions.map((q) => (selectedIds.has(q.id) ? { ...q, points: pts } : q))
    );
    onNotify?.(`تم تعيين ${pts} نقطة لـ ${selectedIds.size} سؤال.`, 'success');
  };

  const handleBulkSetRequired = (required: boolean) => {
    commitQuestions(
      questions.map((q) => (selectedIds.has(q.id) ? { ...q, required } : q))
    );
    onNotify?.(
      required
        ? `تم تعيين ${selectedIds.size} سؤال كإلزامي.`
        : `تم تعيين ${selectedIds.size} سؤال كاختياري.`,
      'success'
    );
  };

  const handleBulkDelete = () => {
    const count = selectedIds.size;
    commitQuestions(renumberQuestions(questions.filter((q) => !selectedIds.has(q.id))));
    setSelectedIds(new Set());
    onNotify?.(`تم حذف ${count} سؤال (يمكنك التراجع عبر Ctrl+Z).`, 'warning');
  };

  // Visual Dependency Cropper (Image drag crop + PDF/DOCX snippet upload)
  const startCropForQuestion = (q: ExtractedQuestion) => {
    setSelectedQuestionId(q.id);
    if (q.source?.page && q.source.page >= 1 && q.source.page <= totalPages) {
      setActivePage(q.source.page);
    }
    setMobileTab('document');
    if (documentAsset?.format === 'image' && documentAsset.dataUrl) {
      setCropTargetQuestionId(q.id);
      setCropStart(null);
      setCropCurrent(null);
      onNotify?.('اسحب لتحديد مستطيل الشكل على الصورة في عارض المستند.', 'info');
    } else {
      snippetUploadTargetIdRef.current = q.id;
      snippetUploadInputRef.current?.click();
    }
  };

  const handleSnippetFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = snippetUploadTargetIdRef.current;
    e.target.value = '';
    if (!file || !targetId) return;

    if (!file.type.startsWith('image/')) {
      onNotify?.('يرجى اختيار ملف صورة صالح (PNG / JPG / WEBP).', 'error');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onNotify?.('حجم لقطة الشكل كبير جداً (الحد الأقصى 4 ميجابايت).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!isSafeImageDataUrl(dataUrl)) {
        onNotify?.('صيغة بيانات الصورة غير مدعومة.', 'error');
        return;
      }
      updateQuestion(targetId, (q) => ({ ...q, croppedImageDataUrl: dataUrl }));
      onNotify?.('تم إرفاق لقطة الشكل بالسؤال بنجاح.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleCropPointerDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropTargetQuestionId || !viewerImageRef.current) return;
    const rect = viewerImageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setCropStart({ x, y });
    setCropCurrent({ x, y });
  };

  const handleCropPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropTargetQuestionId || !cropStart || !viewerImageRef.current) return;
    const rect = viewerImageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setCropCurrent({ x, y });
  };

  const handleCropPointerUp = () => {
    if (!cropTargetQuestionId || !cropStart || !cropCurrent || !viewerImageRef.current) {
      return;
    }
    const img = viewerImageRef.current;
    const rect = img.getBoundingClientRect();
    const x1 = Math.min(cropStart.x, cropCurrent.x);
    const y1 = Math.min(cropStart.y, cropCurrent.y);
    const w = Math.abs(cropCurrent.x - cropStart.x);
    const h = Math.abs(cropCurrent.y - cropStart.y);

    setCropStart(null);
    setCropCurrent(null);

    if (w < 16 || h < 16) return;

    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scaleX);
    canvas.height = Math.round(h * scaleY);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(
      img,
      x1 * scaleX,
      y1 * scaleY,
      w * scaleX,
      h * scaleY,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const dataUrl = canvas.toDataURL('image/png');
    if (isSafeImageDataUrl(dataUrl)) {
      const targetId = cropTargetQuestionId;
      updateQuestion(targetId, (q) => ({ ...q, croppedImageDataUrl: dataUrl }));
      onNotify?.('تم قص الشكل وإرفاقه بالسؤال بنجاح.', 'success');
    }
    setCropTargetQuestionId(null);
  };

  const cropRectStyle =
    cropStart && cropCurrent
      ? {
          left: Math.min(cropStart.x, cropCurrent.x),
          top: Math.min(cropStart.y, cropCurrent.y),
          width: Math.abs(cropCurrent.x - cropStart.x),
          height: Math.abs(cropCurrent.y - cropStart.y),
        }
      : null;

  let lastRenderedSection = '';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-4">
      <input
        ref={snippetUploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleSnippetFileChange}
        className="hidden"
        aria-label="رفع لقطة شكل للسؤال"
      />

      {/* Workspace Action Bar */}
      <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToReport}
            className="px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            العودة إلى التقرير
          </button>
          <div>
            <h1 className="text-base font-bold text-stone-900 dark:text-stone-50">
              ورشة مراجعة وتدقيق الأسئلة التفاعلية
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              <span className="tabular-nums">{questions.length} سؤال إجمالاً</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                {validation.gradedQuestionsCount} بمفتاح إجابة معتمد
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                مجموع النقاط: {validation.totalPoints} درجة
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline text-[11px] text-stone-400 dark:text-stone-500">
                اختصارات: J / K للتنقل · Ctrl+Z للتراجع
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Undo / Redo */}
          <div className="inline-flex items-center rounded-lg border border-[#E7E5E4] dark:border-stone-700 bg-[#FAFAF9] dark:bg-stone-800 p-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={past.length === 0}
              aria-label="تراجع (Ctrl+Z)"
              title="تراجع (Ctrl+Z)"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 rounded-md disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              aria-label="إعادة (Ctrl+Shift+Z)"
              title="إعادة (Ctrl+Shift+Z)"
              className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 rounded-md disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Unicode Math Formatter */}
          <button
            type="button"
            onClick={handleConvertAllMathToUnicode}
            title="تحويل رموز LaTeX مثل \sqrt{} و ^2 و \frac{}{} إلى Unicode"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FAFAF9] dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sigma className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
            <span>تنسيق المعادلات (Unicode)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowChecklist((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              validation.blockingErrors.length > 0
                ? 'bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-950/50'
                : validation.warnings.length > 0
                ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-900/60 hover:bg-amber-100 dark:hover:bg-amber-950/50'
                : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-950/50'
            }`}
          >
            {validation.blockingErrors.length > 0 ? (
              <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            ) : validation.warnings.length > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="tabular-nums">
              التحقق ({validation.blockingErrors.length} أخطاء ·{' '}
              {validation.warnings.length} تنبيهات)
            </span>
          </button>

          <button
            type="button"
            onClick={handleAddManualQuestion}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة سؤال</span>
          </button>

          <button
            type="button"
            onClick={onProceedToQuizSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>إعدادات الاختبار والتصدير</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Pre-Export Validation Checklist Drawer */}
      {showChecklist && (
        <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              قائمة فحص جاهزية التصدير (انقر على أي عنصر للانتقال إلى السؤال مباشرة)
            </h2>
            <button
              type="button"
              onClick={() => setShowChecklist(false)}
              className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
            >
              إغلاق القائمة
            </button>
          </div>

          {validation.blockingErrors.length === 0 &&
          validation.warnings.length === 0 ? (
            <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>جميع الأسئلة مكتملة وخالية من الأخطاء أو التنبيهات.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
              {validation.blockingErrors.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() =>
                    issue.questionId && handleJumpToQuestion(issue.questionId)
                  }
                  className="text-right p-2.5 bg-red-50/70 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/60 rounded-lg flex items-start gap-2 hover:bg-red-100/70 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                >
                  <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span className="text-xs text-red-900 dark:text-red-200">
                    {issue.message}
                  </span>
                </button>
              ))}
              {validation.warnings.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() =>
                    issue.questionId && handleJumpToQuestion(issue.questionId)
                  }
                  className="text-right p-2.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg flex items-start gap-2 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span className="text-xs text-amber-900 dark:text-amber-200">
                    {issue.message}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {suggestionError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200 rounded-xl px-4 py-3 text-xs flex items-center justify-between">
          <span>{suggestionError}</span>
          <button
            type="button"
            onClick={() => setSuggestionError(null)}
            className="text-red-600 dark:text-red-400 hover:underline cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="flex lg:hidden bg-stone-200/80 dark:bg-stone-800 p-1 rounded-lg">
        <button
          type="button"
          onClick={() => setMobileTab('questions')}
          className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            mobileTab === 'questions'
              ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
              : 'text-stone-600 dark:text-stone-400'
          }`}
        >
          الأسئلة المستخلصة ({filteredQuestions.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('document')}
          className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            mobileTab === 'document'
              ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
              : 'text-stone-600 dark:text-stone-400'
          }`}
        >
          المستند الأصلي (صفحة {activePage})
        </button>
      </div>

      {/* Main Split Workspace (Desktop: Resizable flex layout) */}
      <div
        ref={splitContainerRef}
        className="flex flex-col lg:flex-row gap-4 lg:gap-0 items-start"
      >
        {/* Questions Editor Column */}
        <div
          style={{ ['--editor-w' as string]: `${editorWidthPct}%` }}
          className={`w-full lg:w-[var(--editor-w)] lg:shrink-0 space-y-4 ${
            mobileTab === 'document' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Compact Search + 3 Filter Controls */}
          <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في الأسئلة أو الخيارات أو الأقسام..."
                  aria-label="ابحث في نص الأسئلة أو خيارات الإجابة"
                  className="w-full pr-9 pl-3 py-2 text-xs bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg focus:outline-none focus:border-[#0F766E] dark:focus:border-teal-500 text-stone-900 dark:text-stone-100"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowMathPreview((prev) => !prev)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showMathPreview
                    ? 'bg-teal-50 dark:bg-teal-950/40 text-[#0F766E] dark:text-teal-300 border-teal-200 dark:border-teal-800'
                    : 'bg-[#FAFAF9] dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-[#E7E5E4] dark:border-stone-700'
                }`}
              >
                معاينة المعادلات: {showMathPreview ? 'مفعّلة' : 'موقفة'}
              </button>
            </div>

            {/* 3 Compact Filter Controls: Status pills, Question Type dropdown, Confidence dropdown */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                className="flex flex-wrap items-center gap-1"
                role="tablist"
                aria-label="تصفية حسب الحالة"
              >
                {STATUS_PILLS.map((pill) => {
                  const active = statusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setStatusFilter(pill.id);
                        lastSyncedFilterRef.current = pill.id;
                        onChangeFilter(pill.id);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#0F766E] dark:bg-teal-600 text-white'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="تصفية حسب نوع السؤال"
                  value={typeFilter}
                  onChange={(e) => {
                    const val = e.target.value as TypeFilter;
                    setTypeFilter(val);
                    if (val !== 'all' && val !== QuestionType.UNKNOWN) {
                      lastSyncedFilterRef.current = val;
                      onChangeFilter(val);
                    }
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[#FAFAF9] dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-200 focus:outline-none focus:border-[#0F766E]"
                >
                  {TYPE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="تصفية حسب مستوى الثقة"
                  value={confidenceFilter}
                  onChange={(e) => setConfidenceFilter(e.target.value as ConfidenceFilter)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[#FAFAF9] dark:bg-stone-800 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-200 focus:outline-none focus:border-[#0F766E]"
                >
                  {CONFIDENCE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Select All Visible Row */}
            {filteredQuestions.length > 0 && (
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectVisible}
                    className="rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                  />
                  <span className="tabular-nums">
                    تحديد الكل المعروض ({filteredQuestions.length})
                  </span>
                </label>

                {(statusFilter !== 'all' ||
                  typeFilter !== 'all' ||
                  confidenceFilter !== 'all' ||
                  searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="text-[#0F766E] dark:text-teal-400 hover:underline font-medium cursor-pointer"
                  >
                    إعادة ضبط الفلاتر
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bulk Actions Contextual Toolbar */}
          {selectedIds.size > 0 && (
            <div className="bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-950 dark:text-teal-200 tabular-nums">
                <span>تم تحديد {selectedIds.size} سؤال</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs font-normal text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                >
                  إلغاء التحديد
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBulkApproveAi}
                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg cursor-pointer"
                >
                  اعتماد مقترحات AI
                </button>

                <div className="inline-flex items-center gap-1 bg-white dark:bg-stone-900 border border-teal-200 dark:border-teal-800 rounded-lg px-1.5 py-0.5">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={bulkPoints}
                    onChange={(e) => setBulkPoints(Math.max(0, Number(e.target.value) || 0))}
                    aria-label="نقاط جماعية"
                    className="w-12 text-xs text-center tabular-nums bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleBulkSetPoints}
                    className="px-2 py-1 text-xs font-medium text-[#0F766E] dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-stone-800 rounded cursor-pointer"
                  >
                    تعيين النقاط
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleBulkSetRequired(false)}
                  className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                >
                  جعلها اختيارية
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkSetRequired(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
                >
                  جعلها إلزامية
                </button>

                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 bg-white dark:bg-stone-900 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  حذف المحدد
                </button>
              </div>
            </div>
          )}

          {/* Question Cards List */}
          {filteredQuestions.length === 0 ? (
            <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                لا توجد أسئلة تطابق الفلتر أو عبارة البحث الحالية.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-950/60 transition-colors cursor-pointer"
              >
                عرض جميع الأسئلة
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredQuestions.map((q) => {
                const actualIdx = questions.findIndex((item) => item.id === q.id);
                const isSelected = selectedQuestion?.id === q.id;
                const isChecked = selectedIds.has(q.id);
                const detailsOpen = expandedDetailsIds.has(q.id);
                const isChoiceType =
                  q.type === QuestionType.SINGLE_CHOICE ||
                  q.type === QuestionType.MULTIPLE_SELECT ||
                  q.type === QuestionType.TRUE_FALSE ||
                  q.type === QuestionType.DROPDOWN;

                const section = (q.sectionTitle || '').trim();
                const showSectionHeader =
                  Boolean(section) && section !== lastRenderedSection;
                if (section) lastRenderedSection = section;

                // Soft tinted borders instead of heavy red/amber frames
                let cardBorder =
                  'border-[#E7E5E4] dark:border-stone-800';
                if (dragOverQuestionId === q.id && draggedQuestionId !== q.id) {
                  cardBorder = 'border-[#0F766E] dark:border-teal-400 border-dashed';
                } else if (isSelected) {
                  cardBorder = 'border-teal-500/70 dark:border-teal-500/60';
                } else if (q.type === QuestionType.UNKNOWN || !q.text.trim()) {
                  cardBorder = 'border-red-200 dark:border-red-900/70';
                }

                return (
                  <React.Fragment key={q.id}>
                    {showSectionHeader && (
                      <div className="flex items-center gap-2 pt-2 px-1">
                        <FolderKanban className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400 shrink-0" />
                        <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                          {section}
                        </span>
                        <div className="h-px flex-1 bg-[#E7E5E4] dark:bg-stone-800" />
                      </div>
                    )}

                    <article
                      id={`question-card-${q.id}`}
                      draggable
                      onDragStart={() => setDraggedQuestionId(q.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverQuestionId !== q.id) setDragOverQuestionId(q.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverQuestionId === q.id) setDragOverQuestionId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropReorder(q.id);
                      }}
                      onDragEnd={() => {
                        setDraggedQuestionId(null);
                        setDragOverQuestionId(null);
                      }}
                      onClick={() => handleSelectQuestionCard(q)}
                      className={`bg-white dark:bg-stone-900 border ${cardBorder} rounded-xl p-5 space-y-4 transition-all ${
                        isSelected ? 'ring-1 ring-[#0F766E]/20 dark:ring-teal-500/20 shadow-xs' : ''
                      } ${draggedQuestionId === q.id ? 'opacity-60' : ''}`}
                    >
                      {/* Card Top Metadata & Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                          <span
                            className="text-stone-300 dark:text-stone-600 hover:text-stone-500 cursor-grab active:cursor-grabbing"
                            title="اسحب لإعادة ترتيب السؤال"
                            aria-hidden="true"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleSelectOne(q.id)}
                            aria-label={`تحديد السؤال رقم ${q.number}`}
                            className="rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                          />

                          <span className="font-bold text-stone-900 dark:text-stone-100 tabular-nums text-sm">
                            سؤال #{q.number}
                          </span>
                          <span aria-hidden="true">·</span>

                          {/* Soft tinted status indicators */}
                          {q.answerStatus === AnswerStatus.SOURCE_CONFIRMED && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>مؤكدة</span>
                            </span>
                          )}
                          {q.answerStatus === AnswerStatus.AI_SUGGESTED && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50/80 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 font-medium">
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>مقترحة AI</span>
                            </span>
                          )}
                          {q.answerStatus === AnswerStatus.UNKNOWN && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                              <HelpCircle className="w-3.5 h-3.5" />
                              <span>بدون إجابة</span>
                            </span>
                          )}

                          <span aria-hidden="true">·</span>
                          <span>
                            الثقة:{' '}
                            <strong
                              className={
                                q.confidence === ConfidenceLevel.HIGH
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : q.confidence === ConfidenceLevel.MEDIUM
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                              }
                            >
                              {q.confidence === ConfidenceLevel.HIGH
                                ? 'عالية'
                                : q.confidence === ConfidenceLevel.MEDIUM
                                ? 'متوسطة'
                                : 'منخفضة'}
                            </strong>
                          </span>

                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActivePage(q.source?.page || 1);
                              setMobileTab('document');
                            }}
                            className="text-[#0F766E] dark:text-teal-400 hover:underline tabular-nums cursor-pointer"
                          >
                            ص {q.source?.page || 1}
                          </button>
                        </div>

                        {/* Reorder, Duplicate, Delete Controls */}
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQuestion(actualIdx, 'up');
                            }}
                            disabled={actualIdx <= 0}
                            aria-label={`تحريك السؤال ${q.number} لأعلى`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-md disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQuestion(actualIdx, 'down');
                            }}
                            disabled={actualIdx >= questions.length - 1}
                            aria-label={`تحريك السؤال ${q.number} لأسفل`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-md disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDuplicateQuestion(actualIdx);
                            }}
                            aria-label={`تكرار السؤال ${q.number}`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-md cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteQuestion(q.id);
                            }}
                            aria-label={`حذف السؤال ${q.number}`}
                            className="p-1.5 text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Question Type, Points & Required Settings Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-6">
                          <label
                            htmlFor={`q-type-${q.id}`}
                            className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1"
                          >
                            نوع السؤال
                          </label>
                          <select
                            id={`q-type-${q.id}`}
                            value={q.type}
                            onChange={(e) =>
                              handleQuestionTypeChange(
                                q.id,
                                e.target.value as QuestionType
                              )
                            }
                            className="w-full px-3 py-1.5 text-xs font-medium bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                          >
                            {QUESTION_TYPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label
                            htmlFor={`q-points-${q.id}`}
                            className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1"
                          >
                            الدرجة
                          </label>
                          <input
                            id={`q-points-${q.id}`}
                            type="number"
                            min={0}
                            max={100}
                            value={q.points}
                            onChange={(e) =>
                              updateQuestion(q.id, (item) => ({
                                ...item,
                                points: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full px-3 py-1.5 text-xs font-medium tabular-nums bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-3 pt-4">
                          <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={(e) =>
                                updateQuestion(q.id, (item) => ({
                                  ...item,
                                  required: e.target.checked,
                                }))
                              }
                              className="rounded border-stone-300 text-[#0F766E] focus:ring-[#0F766E]"
                            />
                            <span>إجباري</span>
                          </label>
                        </div>
                      </div>

                      {/* Compact Optional Section Header Controls */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-6">
                          <label
                            htmlFor={`q-section-inline-${q.id}`}
                            className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1"
                          >
                            عنوان القسم (اختياري)
                          </label>
                          <div className="relative flex items-center">
                            <input
                              id={`q-section-inline-${q.id}`}
                              type="text"
                              value={q.sectionTitle || ''}
                              onChange={(e) =>
                                updateQuestion(q.id, (item) => ({
                                  ...item,
                                  sectionTitle: e.target.value,
                                }))
                              }
                              placeholder="مثال: اختيار من متعدد"
                              className="w-full px-3 py-1.5 pl-7 text-xs bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                            />
                            {q.sectionTitle && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuestion(q.id, (item) => ({
                                    ...item,
                                    sectionTitle: '',
                                    sectionDescription: '',
                                  }))
                                }
                                aria-label="مسح عنوان القسم"
                                title="مسح القسم"
                                className="absolute left-2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="sm:col-span-6">
                          <label
                            htmlFor={`q-section-desc-inline-${q.id}`}
                            className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1"
                          >
                            وصف القسم (اختياري)
                          </label>
                          <input
                            id={`q-section-desc-inline-${q.id}`}
                            type="text"
                            value={q.sectionDescription || ''}
                            onChange={(e) =>
                              updateQuestion(q.id, (item) => ({
                                ...item,
                                sectionDescription: e.target.value,
                              }))
                            }
                            placeholder="وصف يظهر أسفل عنوان القسم..."
                            disabled={!q.sectionTitle?.trim()}
                            className="w-full px-3 py-1.5 text-xs bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E] disabled:opacity-50"
                          />
                        </div>
                      </div>

                      {/* Question Text Editor + Math Chip Preview */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`q-text-${q.id}`}
                          className="block text-[11px] text-stone-500 dark:text-stone-400"
                        >
                          نص السؤال
                        </label>
                        <textarea
                          id={`q-text-${q.id}`}
                          rows={2}
                          value={q.text}
                          onChange={(e) =>
                            updateQuestion(q.id, (item) => ({
                              ...item,
                              text: e.target.value,
                            }))
                          }
                          className="w-full p-3 text-sm text-stone-900 dark:text-stone-100 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-700 rounded-lg focus:outline-none focus:border-[#0F766E] focus:bg-white dark:focus:bg-stone-900 math-content leading-relaxed"
                        />
                        {showMathPreview &&
                          tokenizeMathSegments(q.text).some((s) => s.type === 'math') && (
                            <div className="text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/70 rounded-lg px-3 py-1.5 leading-relaxed">
                              {renderMathText(q.text)}
                            </div>
                          )}
                      </div>

                      {/* Attached Cropped Visual Snippet Preview */}
                      {isSafeImageDataUrl(q.croppedImageDataUrl) && (
                        <div className="p-3 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                              لقطة الشكل المرفقة بالسؤال:
                            </span>
                            <img
                              src={q.croppedImageDataUrl}
                              alt={`شكل السؤال رقم ${q.number}`}
                              referrerPolicy="no-referrer"
                              className="max-h-40 rounded-md border border-[#E7E5E4] dark:border-stone-700 bg-white"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, (item) => ({
                                ...item,
                                croppedImageDataUrl: '',
                              }))
                            }
                            aria-label="إزالة لقطة الشكل"
                            className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Choice Options Editor */}
                      {isChoiceType && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
                              خيارات الإجابة (انقر لتحديد الإجابة الصحيحة)
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddOption(q.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>إضافة خيار</span>
                            </button>
                          </div>

                          <div className="space-y-2">
                            {q.options.map((opt, optIdx) => {
                              const isCorrect = q.correctOptionIds.includes(opt.id);
                              return (
                                <div
                                  key={opt.id}
                                  className={`flex items-center gap-2 p-2 rounded-lg border transition-colors min-w-0 ${
                                    isCorrect
                                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300/80 dark:border-emerald-800'
                                      : 'bg-[#FAFAF9] dark:bg-stone-950/40 border-[#E7E5E4] dark:border-stone-800'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleCorrectOption(q.id, opt.id)
                                    }
                                    aria-label={`تحديد الخيار ${opt.label} كإجابة صحيحة للسؤال ${q.number}`}
                                    className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 transition-colors cursor-pointer ${
                                      isCorrect
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-600 text-transparent hover:border-emerald-500'
                                    }`}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>

                                  <input
                                    type="text"
                                    value={opt.label}
                                    aria-label={`رمز الخيار ${optIdx + 1} للسؤال ${q.number}`}
                                    onChange={(e) =>
                                      updateQuestion(q.id, (item) => ({
                                        ...item,
                                        options: item.options.map((o) =>
                                          o.id === opt.id
                                            ? { ...o, label: e.target.value }
                                            : o
                                        ),
                                      }))
                                    }
                                    className="w-10 shrink-0 px-1.5 py-1 text-xs font-semibold text-center bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-md text-stone-800 dark:text-stone-100"
                                  />

                                  <input
                                    type="text"
                                    value={opt.text}
                                    aria-label={`نص الخيار ${opt.label} للسؤال ${q.number}`}
                                    onChange={(e) =>
                                      updateQuestion(q.id, (item) => ({
                                        ...item,
                                        options: item.options.map((o) =>
                                          o.id === opt.id
                                            ? { ...o, text: e.target.value }
                                            : o
                                        ),
                                      }))
                                    }
                                    className="flex-1 min-w-0 px-3 py-1 text-sm bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-md text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E] math-content"
                                  />

                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleMoveOption(q.id, optIdx, 'up')
                                      }
                                      disabled={optIdx === 0}
                                      aria-label={`تحريك الخيار ${opt.label} لأعلى`}
                                      className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleMoveOption(q.id, optIdx, 'down')
                                      }
                                      disabled={optIdx === q.options.length - 1}
                                      aria-label={`تحريك الخيار ${opt.label} لأسفل`}
                                      className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteOption(q.id, opt.id)}
                                      aria-label={`حذف الخيار ${opt.label}`}
                                      className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Short Answer Accepted Answers Editor */}
                      {q.type === QuestionType.SHORT_ANSWER && (
                        <div className="space-y-1.5 bg-[#FAFAF9] dark:bg-stone-950/60 p-3 rounded-lg border border-[#E7E5E4] dark:border-stone-800">
                          <label
                            htmlFor={`short-ans-${q.id}`}
                            className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                          >
                            الإجابات النصية المعتمدة للتصحيح التلقائي (افصل بفاصلة &quot;,&quot;)
                          </label>
                          <input
                            id={`short-ans-${q.id}`}
                            type="text"
                            value={q.acceptedAnswers.join(' , ')}
                            onChange={(e) => {
                              const vals = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              updateQuestion(q.id, (item) => ({
                                ...item,
                                acceptedAnswers: vals,
                                answerStatus:
                                  vals.length > 0
                                    ? AnswerStatus.SOURCE_CONFIRMED
                                    : AnswerStatus.UNKNOWN,
                                answerSource:
                                  vals.length > 0
                                    ? AnswerSource.USER_APPROVED
                                    : AnswerSource.NONE,
                              }));
                            }}
                            placeholder="مثال: H2SO4, حمض الكبريتيك"
                            className="w-full px-3 py-1.5 text-sm bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-md text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>
                      )}

                      {q.type === QuestionType.PARAGRAPH && (
                        <div className="text-xs text-stone-500 dark:text-stone-400 bg-[#FAFAF9] dark:bg-stone-950/60 px-3 py-2 rounded-lg border border-[#E7E5E4] dark:border-stone-800">
                          سؤال مقالي (فقرة)؛ يتم تقييمه يدوياً داخل نماذج Google.
                        </div>
                      )}

                      {/* AI Suggested Answer Approval Banner */}
                      {q.answerStatus === AnswerStatus.AI_SUGGESTED && (
                        <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="text-xs text-amber-950 dark:text-amber-200 space-y-0.5">
                            <div className="font-semibold flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>إجابة مقترحة بالذكاء الاصطناعي (بانتظار الاعتماد)</span>
                            </div>
                            <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                              {q.explanation ||
                                'راجع الإجابة المحددة أعلاه ثم اضغط «اعتماد الإجابة».'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApproveAiSuggestion(q.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>اعتماد الإجابة</span>
                          </button>
                        </div>
                      )}

                      {q.answerStatus === AnswerStatus.UNKNOWN &&
                        q.type !== QuestionType.PARAGRAPH && (
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <span className="text-xs text-stone-500 dark:text-stone-400">
                              لا توجد إجابة مسجلة في المصدر. حددها يدوياً أو اطلب اقتراحاً ذكياً.
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSuggestAnswerWithAI(q)}
                              disabled={suggestingForId === q.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-950/60 transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
                            >
                              {suggestingForId === q.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>اقتراح إجابة بالذكاء الاصطناعي</span>
                            </button>
                          </div>
                        )}

                      {/* Warnings List (compact tinted notices) */}
                      {q.warnings.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {q.warnings.map((w, wIdx) => (
                            <div
                              key={wIdx}
                              className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 rounded-md px-3 py-1.5 flex items-center gap-2"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span>{w}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Visual Dependency Quick Action */}
                      {q.source?.hasVisualDependency && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-stone-600 dark:text-stone-400">
                            {q.source.visualDescription ||
                              'يرتبط هذا السؤال بشكل أو رسم بياني في المستند الأصلي.'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startCropForQuestion(q);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-950/60 cursor-pointer"
                          >
                            {documentAsset?.format === 'image' ? (
                              <Crop className="w-3.5 h-3.5" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {documentAsset?.format === 'image'
                                ? 'قص الشكل من المستند'
                                : 'إرفاق لقطة الشكل'}
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Progressive Disclosure: Section, Explanation, Source, Visual */}
                      <div className="border-t border-stone-100 dark:border-stone-800 pt-2.5">
                        <button
                          type="button"
                          aria-expanded={detailsOpen}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleDetailsExpanded(q.id);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              detailsOpen ? 'rotate-180' : ''
                            }`}
                          />
                          <span>التفاصيل والمصدر والقسم</span>
                        </button>

                        {detailsOpen && (
                          <div className="mt-3 space-y-3 bg-[#FAFAF9] dark:bg-stone-950/60 border border-[#E7E5E4] dark:border-stone-800 rounded-lg p-3.5">
                            <div>
                              <label
                                htmlFor={`q-section-${q.id}`}
                                className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
                              >
                                عنوان القسم (يضيف فاصل صفحات تلقائياً في Google Forms)
                              </label>
                              <input
                                id={`q-section-${q.id}`}
                                type="text"
                                value={q.sectionTitle || ''}
                                onChange={(e) =>
                                  updateQuestion(q.id, (item) => ({
                                    ...item,
                                    sectionTitle: e.target.value,
                                  }))
                                }
                                placeholder="مثال: القسم الأول — الجبر"
                                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-md text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor={`q-exp-${q.id}`}
                                className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
                              >
                                الشرح / التغذية الراجعة للطالب
                              </label>
                              <textarea
                                id={`q-exp-${q.id}`}
                                rows={2}
                                value={q.explanation || ''}
                                onChange={(e) =>
                                  updateQuestion(q.id, (item) => ({
                                    ...item,
                                    explanation: e.target.value,
                                  }))
                                }
                                placeholder="أضف تعليلاً أو شرحاً يظهر عند مراجعة الإجابة..."
                                className="w-full px-3 py-1.5 text-xs bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-700 rounded-md text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#0F766E]"
                              />
                            </div>

                            <div className="text-[11px] text-stone-600 dark:text-stone-400 space-y-1">
                              <div className="font-medium text-stone-700 dark:text-stone-300">
                                المقتطف المصدري (صفحة {q.source?.page || 1}):
                              </div>
                              <p className="italic leading-relaxed">
                                «{q.source?.excerpt || q.text}»
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop Resizable Divider */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="تغيير عرض لوحة المراجعة وعارض المستند"
          onMouseDown={() => setIsResizingPane(true)}
          className="hidden lg:flex w-4 shrink-0 self-stretch items-start justify-center pt-40 cursor-col-resize group select-none"
        >
          <div
            className={`w-1 h-16 rounded-full transition-colors ${
              isResizingPane
                ? 'bg-[#0F766E] dark:bg-teal-400'
                : 'bg-stone-200 dark:bg-stone-700 group-hover:bg-[#0F766E]/60 dark:group-hover:bg-teal-500/60'
            }`}
          />
        </div>

        {/* Original Document Preview Column (Full-viewport sticky on Desktop) */}
        <aside
          className={`w-full lg:flex-1 lg:min-w-0 lg:sticky lg:top-20 lg:h-[calc(100vh-7.5rem)] flex flex-col bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-xl overflow-hidden ${
            mobileTab === 'questions' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Document Viewer Toolbar */}
          <div className="px-4 py-3 bg-[#FAFAF9] dark:bg-stone-950/60 border-b border-[#E7E5E4] dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />
              <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 truncate">
                {documentAsset?.fileName || 'المستند الأصلي'}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                disabled={activePage <= 1}
                aria-label="الصفحة السابقة"
                className="p-1 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800 rounded disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium text-stone-700 dark:text-stone-300 tabular-nums px-1">
                {activePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
                disabled={activePage >= totalPages}
                aria-label="الصفحة التالية"
                className="p-1 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800 rounded disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span aria-hidden="true" className="text-stone-300 dark:text-stone-700 mx-1">
                |
              </span>

              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(60, z - 20))}
                aria-label="تصغير العرض"
                className="p-1 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800 rounded cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs text-stone-600 dark:text-stone-400 tabular-nums w-9 text-center">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(180, z + 20))}
                aria-label="تكبير العرض"
                className="p-1 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800 rounded cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Crop Mode Banner */}
          {cropTargetQuestionId && (
            <div className="px-4 py-2 bg-teal-50 dark:bg-teal-950/40 border-b border-teal-200 dark:border-teal-800 flex items-center justify-between gap-2 text-xs text-teal-950 dark:text-teal-200 shrink-0">
              <span>وضع القص مفعّل — اسحب لتحديد مستطيل الشكل على الصورة.</span>
              <button
                type="button"
                onClick={() => {
                  setCropTargetQuestionId(null);
                  setCropStart(null);
                  setCropCurrent(null);
                }}
                className="font-semibold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                إلغاء القص
              </button>
            </div>
          )}

          {/* Highlighted Source Excerpt for Active Question */}
          {selectedQuestion && (
            <div className="px-4 py-2.5 bg-teal-50/50 dark:bg-teal-950/20 border-b border-[#E7E5E4] dark:border-stone-800 text-xs space-y-1 shrink-0">
              <div className="text-[#0F766E] dark:text-teal-400 font-medium">
                المقتطف المصدري للسؤال #{selectedQuestion.number} (ص{' '}
                {selectedQuestion.source?.page || 1}):
              </div>
              <p className="text-stone-700 dark:text-stone-300 italic line-clamp-2">
                «{selectedQuestion.source?.excerpt || selectedQuestion.text}»
              </p>
            </div>
          )}

          {/* Document Content Viewport */}
          <div className="flex-1 min-h-[420px] overflow-auto bg-stone-100/70 dark:bg-stone-950 p-4">
            {documentAsset?.format === 'pdf' && documentAsset.dataUrl ? (
              <iframe
                key={`${documentAsset.fileName}_p${activePage}`}
                src={`${documentAsset.dataUrl}#page=${activePage}`}
                title="معاينة ملف PDF الأصلي"
                className="w-full h-full rounded-lg border border-[#E7E5E4] dark:border-stone-800 bg-white"
              />
            ) : documentAsset?.format === 'image' && documentAsset.dataUrl ? (
              <div className="flex justify-center items-start min-h-full overflow-auto">
                <div
                  className={`relative inline-block ${
                    cropTargetQuestionId ? 'cursor-crosshair select-none' : ''
                  }`}
                  onMouseDown={handleCropPointerDown}
                  onMouseMove={handleCropPointerMove}
                  onMouseUp={handleCropPointerUp}
                  onMouseLeave={handleCropPointerUp}
                >
                  <img
                    ref={viewerImageRef}
                    src={documentAsset.dataUrl}
                    alt={documentAsset.fileName}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    style={{
                      width: `${zoomPercent}%`,
                      maxWidth: 'none',
                    }}
                    className="rounded-lg border border-[#E7E5E4] dark:border-stone-800 shadow-xs bg-white block"
                  />
                  {cropRectStyle && (
                    <div
                      style={{
                        left: `${cropRectStyle.left}px`,
                        top: `${cropRectStyle.top}px`,
                        width: `${cropRectStyle.width}px`,
                        height: `${cropRectStyle.height}px`,
                      }}
                      className="absolute border-2 border-[#0F766E] bg-teal-500/20 pointer-events-none"
                    />
                  )}
                </div>
              </div>
            ) : sanitizedDocxHtml ? (
              <div
                style={{ fontSize: `${Math.round((zoomPercent / 100) * 14)}px` }}
                className="bg-white border border-[#E7E5E4] rounded-lg p-5 shadow-2xs leading-relaxed space-y-3 text-stone-900"
                dangerouslySetInnerHTML={{ __html: sanitizedDocxHtml }}
              />
            ) : (
              <div className="bg-white dark:bg-stone-900 border border-[#E7E5E4] dark:border-stone-800 rounded-lg p-5 space-y-4">
                <div className="text-xs text-stone-500 dark:text-stone-400 border-b border-stone-100 dark:border-stone-800 pb-2">
                  معاينة المقتطفات النصية للصفحة {activePage}
                </div>
                {questions
                  .filter((q) => (q.source?.page || 1) === activePage)
                  .map((q) => (
                    <div
                      key={q.id}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${
                        selectedQuestion?.id === q.id
                          ? 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-300 dark:border-teal-800'
                          : 'bg-[#FAFAF9] dark:bg-stone-950/60 border-[#E7E5E4] dark:border-stone-800'
                      }`}
                    >
                      <div className="font-bold text-stone-800 dark:text-stone-100">
                        سؤال #{q.number}
                      </div>
                      <div className="text-stone-700 dark:text-stone-300">
                        {q.source?.excerpt || q.text}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
