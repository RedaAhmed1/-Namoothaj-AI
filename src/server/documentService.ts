import { PDFDocument } from 'pdf-lib';
import mammoth from 'mammoth';

export type SupportedDocumentFormat = 'pdf' | 'docx' | 'image';

export interface ProcessedDocumentChunk {
  startPage: number;
  endPage: number;
  mimeType: string;
  base64Data?: string;
  extractedTextOrHtml?: string;
}

export interface IngestedDocument {
  fileName: string;
  mimeType: string;
  fileSize: number;
  format: SupportedDocumentFormat;
  totalPages: number;
  docxPreviewHtml?: string;
  chunks: ProcessedDocumentChunk[];
}

// Sensible built-in defaults in source code (no secret configuration required)
export const MAX_FILE_SIZE_MB = 25;
export const MAX_PDF_PAGES_PER_CHUNK = 6;

/**
 * Verifies file magic bytes and MIME type to reject unsupported, empty, or corrupted files.
 */
export function validateUploadedFile(
  buffer: Buffer,
  originalName: string,
  declaredMimeType: string
): { valid: boolean; format?: SupportedDocumentFormat; mimeType?: string; error?: string } {
  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      error: 'الملف المرفوع فارغ (0 بايت). يرجى اختيار ملف صالح يحتوي على أسئلة.',
    };
  }

  const maxBytes = MAX_FILE_SIZE_MB * 1024 * 1024;
  if (buffer.length > maxBytes) {
    return {
      valid: false,
      error: `حجم الملف يتجاوز الحد الأقصى المسموح به (${MAX_FILE_SIZE_MB} ميجابايت). يرجى تقسيم المستند أو ضغطه.`,
    };
  }

  const ext = originalName.split('.').pop()?.toLowerCase() || '';

  // 1. Check PDF magic bytes (%PDF-)
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { valid: true, format: 'pdf', mimeType: 'application/pdf' };
  }

  // 2. Check PNG magic bytes (89 50 4E 47)
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { valid: true, format: 'image', mimeType: 'image/png' };
  }

  // 3. Check JPEG magic bytes (FF D8 FF)
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, format: 'image', mimeType: 'image/jpeg' };
  }

  // 4. Check WEBP magic bytes (RIFF....WEBP)
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, format: 'image', mimeType: 'image/webp' };
  }

  // 5. Check DOCX (ZIP container PK\x03\x04 + .docx extension or wordprocessingml mime)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    (ext === 'docx' ||
      declaredMimeType.includes('officedocument.wordprocessingml') ||
      declaredMimeType.includes('docx'))
  ) {
    return {
      valid: true,
      format: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  return {
    valid: false,
    error:
      'صيغة الملف غير مدعومة أو أن الملف تالف. الصيغ المدعومة هي: PDF، وملفات Word (DOCX)، والصور (PNG, JPG, WEBP).',
  };
}

/**
 * Ingests a validated document buffer into structured chunks for Gemini analysis.
 * Splits large multi-page PDFs into manageable page ranges while preserving page references.
 */
export async function ingestDocumentBuffer(
  buffer: Buffer,
  originalName: string,
  declaredMimeType: string
): Promise<IngestedDocument> {
  const check = validateUploadedFile(buffer, originalName, declaredMimeType);
  if (!check.valid || !check.format || !check.mimeType) {
    throw new Error(check.error || 'ملف غير صالح');
  }

  if (check.format === 'pdf') {
    let pdfDoc: PDFDocument;
    try {
      pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    } catch {
      throw new Error(
        'تعذر قراءة ملف PDF. قد يكون الملف تالفاً أو محمياً بكلمة مرور. يرجى رفع نسخة غير مشفرة.'
      );
    }

    const totalPages = pdfDoc.getPageCount();
    if (totalPages === 0) {
      throw new Error('ملف PDF لا يحتوي على أي صفحات.');
    }

    const chunks: ProcessedDocumentChunk[] = [];

    if (totalPages <= MAX_PDF_PAGES_PER_CHUNK + 2) {
      // Single chunk for compact PDFs
      chunks.push({
        startPage: 1,
        endPage: totalPages,
        mimeType: 'application/pdf',
        base64Data: buffer.toString('base64'),
      });
    } else {
      // Split into page ranges so large PDFs are processed reliably
      for (let start = 0; start < totalPages; start += MAX_PDF_PAGES_PER_CHUNK) {
        const end = Math.min(start + MAX_PDF_PAGES_PER_CHUNK, totalPages);
        const subDoc = await PDFDocument.create();
        const pageIndices: number[] = [];
        for (let i = start; i < end; i++) {
          pageIndices.push(i);
        }
        // Also attach the final page if not already included in this range so end-of-document answer keys remain visible
        if (end < totalPages && !pageIndices.includes(totalPages - 1)) {
          pageIndices.push(totalPages - 1);
        }

        const copiedPages = await subDoc.copyPages(pdfDoc, pageIndices);
        copiedPages.forEach((p) => subDoc.addPage(p));
        const subBytes = await subDoc.save();

        chunks.push({
          startPage: start + 1,
          endPage: end,
          mimeType: 'application/pdf',
          base64Data: Buffer.from(subBytes).toString('base64'),
        });
      }
    }

    return {
      fileName: originalName,
      mimeType: check.mimeType,
      fileSize: buffer.length,
      format: 'pdf',
      totalPages,
      chunks,
    };
  }

  if (check.format === 'docx') {
    let htmlResult: { value: string; messages: Array<{ message: string }> };
    let rawTextResult: { value: string };
    try {
      htmlResult = await mammoth.convertToHtml({ buffer });
      rawTextResult = await mammoth.extractRawText({ buffer });
    } catch {
      throw new Error(
        'تعذر استخلاص المحتوى من ملف Word (DOCX). يرجى التأكد من أن الملف بصيغة .docx حديثة وغير تالف.'
      );
    }

    const htmlContent = htmlResult.value?.trim() || '';
    const rawText = rawTextResult.value?.trim() || '';

    if (!htmlContent && !rawText) {
      throw new Error('ملف DOCX لا يحتوي على أي نصوص أو جداول قابلة للاستخلاص.');
    }

    // Estimate page count from character length (approx 1800 chars per page)
    const estimatedPages = Math.max(1, Math.ceil(rawText.length / 1800));

    return {
      fileName: originalName,
      mimeType: check.mimeType,
      fileSize: buffer.length,
      format: 'docx',
      totalPages: estimatedPages,
      docxPreviewHtml: htmlContent,
      chunks: [
        {
          startPage: 1,
          endPage: estimatedPages,
          mimeType: 'text/html',
          extractedTextOrHtml: `<!-- DOCX Structured HTML -->\n${htmlContent}\n\n<!-- Raw Text Backup -->\n${rawText}`,
        },
      ],
    };
  }

  // Image format (PNG, JPEG, WEBP)
  return {
    fileName: originalName,
    mimeType: check.mimeType,
    fileSize: buffer.length,
    format: 'image',
    totalPages: 1,
    chunks: [
      {
        startPage: 1,
        endPage: 1,
        mimeType: check.mimeType,
        base64Data: buffer.toString('base64'),
      },
    ],
  };
}
