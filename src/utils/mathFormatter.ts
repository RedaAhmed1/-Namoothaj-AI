import { ExtractedQuestion } from '../shared/schema';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  x: 'ˣ',
  y: 'ʸ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  i: 'ᵢ',
  n: 'ₙ',
  o: 'ₒ',
  x: 'ₓ',
};

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\pi(?![a-zA-Z])/g, 'π'],
  [/\\alpha(?![a-zA-Z])/g, 'α'],
  [/\\beta(?![a-zA-Z])/g, 'β'],
  [/\\gamma(?![a-zA-Z])/g, 'γ'],
  [/\\delta(?![a-zA-Z])/g, 'δ'],
  [/\\Delta(?![a-zA-Z])/g, 'Δ'],
  [/\\theta(?![a-zA-Z])/g, 'θ'],
  [/\\lambda(?![a-zA-Z])/g, 'λ'],
  [/\\mu(?![a-zA-Z])/g, 'μ'],
  [/\\sigma(?![a-zA-Z])/g, 'σ'],
  [/\\Omega(?![a-zA-Z])/g, 'Ω'],
  [/\\omega(?![a-zA-Z])/g, 'ω'],
  [/\\infty(?![a-zA-Z])/g, '∞'],
  [/\\le(?:q)?(?![a-zA-Z])/g, '≤'],
  [/\\ge(?:q)?(?![a-zA-Z])/g, '≥'],
  [/\\ne(?:q)?(?![a-zA-Z])/g, '≠'],
  [/\\approx(?![a-zA-Z])/g, '≈'],
  [/\\equiv(?![a-zA-Z])/g, '≡'],
  [/\\pm(?![a-zA-Z])/g, '±'],
  [/\\times(?![a-zA-Z])/g, '×'],
  [/\\cdot(?![a-zA-Z])/g, '·'],
  [/\\div(?![a-zA-Z])/g, '÷'],
  [/\\degree(?![a-zA-Z])/g, '°'],
  [/\\rightarrow(?![a-zA-Z])/g, '→'],
  [/\\to(?![a-zA-Z])/g, '→'],
  [/\\Rightarrow(?![a-zA-Z])/g, '⇒'],
  [/\\leftrightarrow(?![a-zA-Z])/g, '↔'],
  [/\\in(?![a-zA-Z])/g, '∈'],
  [/\\notin(?![a-zA-Z])/g, '∉'],
  [/\\subset(?![a-zA-Z])/g, '⊂'],
  [/\\cup(?![a-zA-Z])/g, '∪'],
  [/\\cap(?![a-zA-Z])/g, '∩'],
  [/\\sum(?![a-zA-Z])/g, '∑'],
  [/\\int(?![a-zA-Z])/g, '∫'],
  [/\\partial(?![a-zA-Z])/g, '∂'],
  [/\\angle(?![a-zA-Z])/g, '∠'],
  [/\\perp(?![a-zA-Z])/g, '⊥'],
  [/\\parallel(?![a-zA-Z])/g, '∥'],
  [/\\mathbb\{R\}/g, 'ℝ'],
  [/\\mathbb\{N\}/g, 'ℕ'],
  [/\\mathbb\{Z\}/g, 'ℤ'],
  [/\\mathbb\{Q\}/g, 'ℚ'],
];

function toSuperscript(value: string): string {
  const converted = value
    .split('')
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? '')
    .join('');
  return converted.length === value.length ? converted : `^(${value})`;
}

function toSubscript(value: string): string {
  const converted = value
    .split('')
    .map((ch) => SUBSCRIPT_MAP[ch] ?? '')
    .join('');
  return converted.length === value.length ? converted : `_(${value})`;
}

/**
 * Converts basic LaTeX expressions into clean Unicode suitable for Google Forms.
 * Handles ^2, ^{...}, _2, _{...}, \sqrt{...}, \frac{a}{b}, and common math symbols.
 */
export function convertLatexToUnicode(input: string): string {
  if (!input) return input;
  let out = input;

  // Unwrap inline math delimiters ($...$ or \(...\))
  out = out.replace(/\\\((.+?)\\\)/g, '$1');
  out = out.replace(/\$\$(.+?)\$\$/g, '$1');
  out = out.replace(/\$([^$]+)\$/g, '$1');

  // \frac{a}{b} -> (a)/(b) or simple a/b when short
  out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, (_m, num: string, den: string) => {
    const a = num.trim();
    const b = den.trim();
    const aFmt = a.length <= 2 && /^[A-Za-z0-9]+$/.test(a) ? a : `(${a})`;
    const bFmt = b.length <= 2 && /^[A-Za-z0-9]+$/.test(b) ? b : `(${b})`;
    return `${aFmt}/${bFmt}`;
  });

  // \sqrt[n]{x} and \sqrt{x}
  out = out.replace(/\\sqrt\[([^{}\]]+)\]\{([^{}]+)\}/g, (_m, n: string, inner: string) => {
    return `${toSuperscript(n.trim())}√(${inner.trim()})`;
  });
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, (_m, inner: string) => {
    const trimmed = inner.trim();
    return /^[A-Za-z0-9]$/.test(trimmed) ? `√${trimmed}` : `√(${trimmed})`;
  });

  // Replace named symbols
  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    out = out.replace(pattern, replacement);
  }

  // ^{...} and ^digit/letter
  out = out.replace(/\^\{([^{}]+)\}/g, (_m, exp: string) => toSuperscript(exp.trim()));
  out = out.replace(/\^([0-9+\-nixy])/g, (_m, exp: string) => toSuperscript(exp));

  // _{...} and _digit
  out = out.replace(/_\{([^{}]+)\}/g, (_m, sub: string) => toSubscript(sub.trim()));
  out = out.replace(/([A-Za-zα-ωΑ-Ω])_([0-9])/g, (_m, base: string, sub: string) => {
    return `${base}${toSubscript(sub)}`;
  });

  return out;
}

export function applyUnicodeMathToQuestions(
  questions: ExtractedQuestion[]
): ExtractedQuestion[] {
  return questions.map((q) => ({
    ...q,
    text: convertLatexToUnicode(q.text),
    explanation: q.explanation ? convertLatexToUnicode(q.explanation) : q.explanation,
    options: q.options.map((opt) => ({
      ...opt,
      text: convertLatexToUnicode(opt.text),
    })),
    acceptedAnswers: q.acceptedAnswers.map((a) => convertLatexToUnicode(a)),
  }));
}

export interface TextSegment {
  type: 'text' | 'math';
  value: string;
}

/**
 * Splits Arabic/English prose into regular text and inline equation chips
 * for subtle monospace display inside question cards.
 */
export function tokenizeMathSegments(text: string): TextSegment[] {
  if (!text) return [];
  const mathRegex =
    /(\$[^$]+\$|\\\(.+?\\\)|\\(?:sqrt|frac|pi|le|ge|neq|times|div|pm|Delta|theta|alpha|beta)\b[^\s,،؛.]*|\b[a-zA-Z]\([^)]+\)\s*=\s*[^،؛.]+|\b(?:[a-zA-Z0-9]+\s*[\^²³⁴⁵⁶⁷⁸⁹⁰_₀₁₂₃₄₅₆₇₈₉]+\s*[a-zA-Z0-9+\-−*/=<>≤≥≠\s]*)+|\b[A-Z][a-z]?[0-9₀-₉]+(?:[A-Z][a-z]?[0-9₀-₉]*)+)/g;

  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mathRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        value: text.slice(lastIndex, match.index),
      });
    }
    const candidate = match[0].trim();
    if (candidate.length >= 2) {
      segments.push({
        type: 'math',
        value: candidate,
      });
    } else {
      segments.push({
        type: 'text',
        value: match[0],
      });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}
