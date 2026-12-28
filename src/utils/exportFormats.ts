import {
  AnswerStatus,
  ExtractedQuestion,
  QuestionType,
  QuizSettings,
} from '../shared/schema';

function escapeCsvCell(value: string | number | boolean): string {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvExport(
  questions: ExtractedQuestion[],
  quizSettings: QuizSettings
): string {
  const headers = [
    'Number',
    'Section',
    'Type',
    'Question',
    'Options',
    'CorrectAnswer',
    'AnswerStatus',
    'Points',
    'Required',
    'Explanation',
  ];

  const rows = questions.map((q) => {
    const optMap = new Map(q.options.map((o) => [o.id, o.text.trim()]));
    const optionsJoined = q.options.map((o) => `${o.label}) ${o.text}`).join(' | ');
    const correctAnswer =
      q.type === QuestionType.SHORT_ANSWER
        ? q.acceptedAnswers.join(' | ')
        : q.correctOptionIds
            .map((id) => optMap.get(id) || '')
            .filter(Boolean)
            .join(' | ');
    const effectiveRequired = quizSettings.exportAllAsOptional ? false : Boolean(q.required);

    return [
      q.number,
      q.sectionTitle || '',
      q.type,
      q.text,
      optionsJoined,
      correctAnswer,
      q.answerStatus,
      q.points,
      effectiveRequired ? 'true' : 'false',
      q.explanation || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Include UTF-8 BOM for proper Arabic rendering in Excel
  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

function escapeGiftText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/~/g, '\\~')
    .replace(/=/g, '\\=')
    .replace(/#/g, '\\#')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/:/g, '\\:');
}

export function generateGiftExport(
  questions: ExtractedQuestion[],
  quizSettings: QuizSettings
): string {
  const lines: string[] = [`// ${quizSettings.formTitle || 'Namoothaj AI Export'}`, ''];
  let currentSection = '';

  for (const q of questions) {
    const sec = (q.sectionTitle || '').trim();
    if (sec && sec !== currentSection) {
      currentSection = sec;
      lines.push(`$CATEGORY: ${sec}`, '');
    }

    const title = `Q${q.number}`;
    const stem = escapeGiftText(q.text.trim());
    const feedback = q.explanation?.trim() ? ` ####${escapeGiftText(q.explanation.trim())}` : '';
    const isConfirmed = q.answerStatus === AnswerStatus.SOURCE_CONFIRMED;

    if (q.type === QuestionType.TRUE_FALSE) {
      const firstCorrectId = q.correctOptionIds[0];
      const correctOpt = q.options.find((o) => o.id === firstCorrectId);
      const isTrue =
        correctOpt &&
        /صح|صواب|true|t/i.test(`${correctOpt.label} ${correctOpt.text}`);
      lines.push(`::${title}:: ${stem} {${isConfirmed ? (isTrue ? 'TRUE' : 'FALSE') : 'TRUE'}${feedback}}`);
    } else if (
      q.type === QuestionType.SINGLE_CHOICE ||
      q.type === QuestionType.DROPDOWN
    ) {
      lines.push(`::${title}:: ${stem} {`);
      for (const opt of q.options) {
        const isCorrect = isConfirmed && q.correctOptionIds.includes(opt.id);
        lines.push(`  ${isCorrect ? '=' : '~'}${escapeGiftText(opt.text.trim())}`);
      }
      if (feedback) lines.push(feedback.trim());
      lines.push('}');
    } else if (q.type === QuestionType.MULTIPLE_SELECT) {
      const correctCount = Math.max(1, q.correctOptionIds.length);
      const weight = Number((100 / correctCount).toFixed(2));
      lines.push(`::${title}:: ${stem} {`);
      for (const opt of q.options) {
        const isCorrect = isConfirmed && q.correctOptionIds.includes(opt.id);
        lines.push(
          `  ${isCorrect ? `~%${weight}%` : `~%-100%`}${escapeGiftText(opt.text.trim())}`
        );
      }
      if (feedback) lines.push(feedback.trim());
      lines.push('}');
    } else if (q.type === QuestionType.SHORT_ANSWER) {
      lines.push(`::${title}:: ${stem} {`);
      for (const ans of q.acceptedAnswers) {
        lines.push(`  =${escapeGiftText(ans.trim())}`);
      }
      if (q.acceptedAnswers.length === 0) {
        lines.push('  =');
      }
      if (feedback) lines.push(feedback.trim());
      lines.push('}');
    } else {
      // Paragraph / unknown -> essay question in GIFT
      lines.push(`::${title}:: ${stem} {${feedback.trim()}}`);
    }

    lines.push('');
  }

  return lines.join('\n');
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
