import { Question } from "../types";
import { GeneratedLessonArticleData } from "./lessonWordExporter";
import { normalizeQuestionMoeys } from "./moeysFormulaUtils";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Ensure PDF.js worker is configured for fast client-side PDF preprocessing
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
} catch {}

export interface FileData {
  mimeType: string;
  data: string; // base64 encoded
  name?: string;
}

/**
 * Preprocesses uploaded PDF files on the client so large textbook PDFs (e.g. 15MB+ books)
 * don't stall or timeout the Gemini request:
 * 1. Extracts text from up to 35 pages in < 1 second using pdfjs-dist.
 * 2. If the PDF has selectable text, appends it to lessonText and skips uploading the huge raw PDF binary.
 * 3. If the PDF is a scanned image PDF (very little selectable text) and is large (> 3.5MB base64),
 *    renders the first 6 pages as lightweight JPEG images so Gemini Vision processes it quickly.
 */
export async function preprocessPdfFilesForFastGeneration(
  pdfs: FileData[] = [],
  existingImages: FileData[] = [],
  existingText: string = ""
): Promise<{
  lessonText: string;
  pdfs: FileData[];
  images: FileData[];
}> {
  if (!pdfs || pdfs.length === 0) {
    return { lessonText: existingText, pdfs: [], images: existingImages };
  }

  let combinedText = existingText || "";
  const remainingPdfs: FileData[] = [];
  const extraImages: FileData[] = [...existingImages];

  for (const pdfFile of pdfs) {
    try {
      const rawData = pdfFile.data || "";
      const base64Clean = rawData.includes(";base64,")
        ? rawData.split(";base64,").pop() || ""
        : rawData;

      if (!base64Clean) continue;

      const processSinglePdf = async (): Promise<void> => {
        let bytes: Uint8Array;
        if (rawData.startsWith("data:")) {
          const res = await fetch(rawData);
          const buf = await res.arrayBuffer();
          bytes = new Uint8Array(buf);
        } else {
          const binaryStr = atob(base64Clean);
          const len = binaryStr.length;
          bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
        }

        const loadingTask = pdfjsLib.getDocument({ data: bytes });
        const pdfDoc = await loadingTask.promise;
        const maxPagesToRead = Math.min(pdfDoc.numPages, 12);
        const pageTexts: string[] = [];

        for (let pageNum = 1; pageNum <= maxPagesToRead; pageNum++) {
          const page = await pdfDoc.getPage(pageNum);
          const textContent = await page.getTextContent();
          const pageStr = (textContent.items as any[])
            .map((item) => item?.str || "")
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
          if (pageStr.length > 0) {
            pageTexts.push(`[ទំព័រទី ${pageNum}]: ${pageStr}`);
          }
        }

        const fullExtractedPdfText = pageTexts.join("\n");

        if (fullExtractedPdfText.length >= 100) {
          // Digital PDF with selectable text: send extracted text (capped at 14,000 chars) instead of raw multi-MB binary
          const clippedText = fullExtractedPdfText.slice(0, 14000);
          combinedText += `\n\n[ខ្លឹមសារដកស្រង់ពីឯកសារ PDF "${pdfFile.name || "Document.pdf"}" (${pdfDoc.numPages} ទំព័រ)]:\n${clippedText}`;
        } else if (base64Clean.length > 3_000_000) {
          // Large scanned PDF without text layer: render up to 3 key pages as compressed JPEG images
          const maxScanPages = Math.min(pdfDoc.numPages, 3);
          for (let pageNum = 1; pageNum <= maxScanPages; pageNum++) {
            const page = await pdfDoc.getPage(pageNum);
            const viewport = page.getViewport({ scale: 0.8 });
            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
              const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.65);
              extraImages.push({
                name: `${pdfFile.name || "PDF"}_page_${pageNum}.jpg`,
                mimeType: "image/jpeg",
                data: jpegDataUrl
              });
            }
          }
        } else {
          // Small scanned PDF (< ~2.2MB): safe to send directly
          remainingPdfs.push(pdfFile);
        }
      };

      // Strict 3.5-second timeout per PDF so PDF.js worker never blocks question generation
      await Promise.race([
        processSinglePdf(),
        new Promise<void>((_, reject) =>
          setTimeout(() => reject(new Error("PDF preprocessing timeout")), 3500)
        )
      ]);
    } catch (err) {
      console.warn("PDF client preprocessing fallback:", err);
      if ((pdfFile.data?.length || 0) < 4_500_000) {
        remainingPdfs.push(pdfFile);
      } else {
        combinedText += `\n[ឯកសារយោង៖ ${pdfFile.name || "PDF Document"}]`;
      }
    }
  }

  return {
    lessonText: combinedText.trim(),
    pdfs: remainingPdfs,
    images: extraImages
  };
}

// =========================================================================
// 1. GENERATE QUESTIONS (QUIZ & EXAMS)
// =========================================================================

export interface GenerateQuestionsOptions {
  lessonText?: string;
  count?: number;
  images?: FileData[];
  pdfs?: FileData[];
  officeFiles?: FileData[];
  questionType?: string;
  pisaLanguage?: 'khmer' | 'english' | 'bilingual';
  categoryCounts?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number };
  grade?: string;
  subject?: string;
  chapter?: string;
  lesson?: string;
  topic?: string;
  bloomLevel?: string;
  difficulty?: string;
  points?: number;
  includeExplanation?: boolean;
  customInstructions?: string;
  signal?: AbortSignal;
  onProgress?: (generated: number, total: number) => void;
}

let activeQuestionsAbortController: AbortController | null = null;

export function stopGenerateQuestions(): void {
  if (activeQuestionsAbortController) {
    activeQuestionsAbortController.abort();
    activeQuestionsAbortController = null;
  }
}

export async function generateQuestions(
  lessonTextOrOptions: string | GenerateQuestionsOptions,
  count: number = 25,
  images: FileData[] = [],
  pdfs: FileData[] = [],
  officeFiles: FileData[] = [],
  questionType: string = 'general',
  pisaLanguage: 'khmer' | 'english' | 'bilingual' = 'khmer',
  categoryCounts?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number }
): Promise<Question[]> {
  const options: GenerateQuestionsOptions =
    typeof lessonTextOrOptions === 'string' || !lessonTextOrOptions
      ? {
          lessonText: typeof lessonTextOrOptions === 'string' ? lessonTextOrOptions : '',
          count,
          images,
          pdfs,
          officeFiles,
          questionType,
          pisaLanguage,
          categoryCounts
        }
      : lessonTextOrOptions;

  const {
    lessonText = '',
    count: rawReqCount = 25,
    images: reqImages = [],
    pdfs: reqPdfs = [],
    officeFiles: reqOfficeFiles = [],
    questionType: reqQuestionType = 'general',
    pisaLanguage: reqPisaLanguage = 'khmer',
    categoryCounts: reqCategoryCounts,
    grade = '',
    subject = '',
    chapter = '',
    lesson = '',
    topic = '',
    bloomLevel = 'all',
    difficulty = 'medium',
    points = 2,
    includeExplanation = true,
    customInstructions = '',
    signal: externalSignal,
    onProgress
  } = options;

  const reqCount = Math.min(Math.max(Number(rawReqCount) || 25, 1), 200);
  const controller = new AbortController();
  activeQuestionsAbortController = controller;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  // Preprocess PDFs on the client so large textbook PDFs process in seconds instead of hanging
  let onPreprocessAbort: (() => void) | null = null;
  const preprocessed = await Promise.race([
    preprocessPdfFilesForFastGeneration(reqPdfs, reqImages, lessonText),
    new Promise<never>((_, reject) => {
      if (controller.signal.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      onPreprocessAbort = () => reject(new DOMException("Aborted", "AbortError"));
      controller.signal.addEventListener("abort", onPreprocessAbort, { once: true });
    })
  ]).finally(() => {
    if (onPreprocessAbort) {
      controller.signal.removeEventListener("abort", onPreprocessAbort);
      onPreprocessAbort = null;
    }
  });

  if (controller.signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  const basePayload = {
    lessonText: preprocessed.lessonText,
    images: preprocessed.images,
    pdfs: preprocessed.pdfs,
    officeFiles: reqOfficeFiles,
    questionType: reqQuestionType,
    pisaLanguage: reqPisaLanguage,
    grade,
    subject,
    chapter,
    lesson,
    topic,
    bloomLevel,
    difficulty,
    points,
    includeExplanation,
    customInstructions
  };

  const fetchChunk = async (
    chunkCount: number,
    batchOffset: number,
    avoidQuestions: string[],
    catCounts?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number }
  ): Promise<any[]> => {
    let lastErrMsg = "";
    let lastStatus = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (controller.signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      if (attempt > 0) {
        const delayMs = lastStatus === 429 ? 7000 : lastStatus === 503 ? 4000 : 1200;
        await new Promise((r) => setTimeout(r, delayMs));
      }

      const chunkAbort = new AbortController();
      const onMainAbort = () => chunkAbort.abort();
      controller.signal.addEventListener("abort", onMainAbort, { once: true });
      const chunkTimeout = setTimeout(() => chunkAbort.abort(), 90000);

      try {
        const response = await fetch("/api/generate-questions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          signal: chunkAbort.signal,
          body: JSON.stringify({
            ...basePayload,
            count: chunkCount,
            categoryCounts: catCounts,
            batchOffset,
            avoidQuestions
          })
        });

        lastStatus = response.status;
        const data = await response.json().catch(() => null);
        if (response.ok && data && Array.isArray(data.questions) && data.questions.length > 0) {
          return data.questions;
        }

        if (response.status === 404) {
          throw new Error(
            "រកមិនឃើញសេវា AI Backend (/api/generate-questions — HTTP 404)។ សូម Deploy កំណែថ្មីដែលមាន /api ឡើងវិញ ឬបើកប្រើលើ AI Studio។"
          );
        }

        if (response.status === 401 || response.status === 403) {
          throw new Error(
            data?.error || "GEMINI_API_KEY មិនត្រឹមត្រូវ ឬមិនទាន់បានកំណត់នៅលើ Server។"
          );
        }

        lastErrMsg = data?.error || `មិនអាចបង្កើតសំណួរ AI បានទេ (HTTP ${response.status})`;
      } catch (err: any) {
        if (controller.signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        if (
          err?.message?.includes("HTTP 404") ||
          err?.message?.includes("GEMINI_API_KEY")
        ) {
          throw err;
        }
        lastErrMsg = err?.name === "AbortError"
          ? "ការបង្កើតសំណួរចំណាយពេលយូរពេក (Timeout) សូមព្យាយាមម្តងទៀត។"
          : (err?.message || lastErrMsg);
      } finally {
        clearTimeout(chunkTimeout);
        controller.signal.removeEventListener("abort", onMainAbort);
      }
    }

    throw new Error(lastErrMsg || "មិនទទួលបានសំណួរត្រឡប់មកវិញទេ សូមព្យាយាមម្តងទៀត។");
  };

  let rawQuestions: any[] = [];

  try {
    if (reqCategoryCounts || reqCount <= 20) {
      onProgress?.(0, reqCount);
      rawQuestions = await fetchChunk(reqCount, 0, [], reqCategoryCounts);
      onProgress?.(rawQuestions.length, reqCount);
    } else {
      // Sequential 20-question chunks (max 10 calls for 200 questions) for fast responses while staying well under Gemini Free Tier 15 RPM quota
      const CHUNK_SIZE = 20;
      const chunks: number[] = [];
      let remaining = reqCount;
      while (remaining > 0) {
        const size = Math.min(remaining, CHUNK_SIZE);
        chunks.push(size);
        remaining -= size;
      }

      const seenNormalized = new Set<string>();
      const collected: any[] = [];
      onProgress?.(0, reqCount);

      let lastChunkError: Error | null = null;

      for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
        if (controller.signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }

        if (chunkIdx > 0) {
          await new Promise((r) => setTimeout(r, 600));
        }

        const avoidSnapshot = collected.slice(-35).map((q) => String(q?.text || ""));

        try {
          const chunkItems = await fetchChunk(chunks[chunkIdx], chunkIdx, avoidSnapshot);
          for (const q of chunkItems) {
            const norm = String(q?.text || "")
              .toLowerCase()
              .replace(/\s+/g, " ")
              .trim();
            if (!norm || seenNormalized.has(norm)) continue;
            seenNormalized.add(norm);
            collected.push(q);
          }
          onProgress?.(Math.min(collected.length, reqCount), reqCount);
        } catch (err: any) {
          const errorObj = err instanceof Error ? err : new Error(String(err));
          if (errorObj.name === "AbortError" || controller.signal.aborted) {
            throw new DOMException("Aborted", "AbortError");
          }
          if (
            (errorObj.message.includes("HTTP 404") || errorObj.message.includes("GEMINI_API_KEY")) &&
            collected.length === 0
          ) {
            throw errorObj;
          }
          lastChunkError = errorObj;
        }
      }

      // Top up once if deduplication or a single chunk left us short of the requested count
      const shortfall = reqCount - collected.length;
      if (shortfall >= 5 && collected.length > 0 && !controller.signal.aborted) {
        try {
          await new Promise((r) => setTimeout(r, 600));
          const topUpCount = Math.min(shortfall, CHUNK_SIZE);
          const extra = await fetchChunk(
            topUpCount,
            chunks.length + 1,
            collected.slice(-35).map((q) => String(q?.text || ""))
          );
          for (const q of extra) {
            const norm = String(q?.text || "")
              .toLowerCase()
              .replace(/\s+/g, " ")
              .trim();
            if (!norm || seenNormalized.has(norm)) continue;
            seenNormalized.add(norm);
            collected.push(q);
          }
          onProgress?.(Math.min(collected.length, reqCount), reqCount);
        } catch {
          // Keep already generated questions if top-up fails
        }
      }

      if (collected.length === 0 && lastChunkError) {
        throw lastChunkError;
      }

      rawQuestions = collected.slice(0, reqCount);
    }
  } finally {
    if (activeQuestionsAbortController === controller) {
      activeQuestionsAbortController = null;
    }
  }

  if (rawQuestions.length === 0) {
    throw new Error("មិនទទួលបានសំណួរត្រឡប់មកវិញទេ សូមព្យាយាមម្តងទៀត។");
  }

  return rawQuestions.map((rawQ: any, i: number) => {
    const q = normalizeQuestionMoeys(rawQ || {});
    return {
      text: q.text,
      options:
        Array.isArray(q.options) && q.options.length > 0
          ? q.options
          : ['ក. ត្រឹមត្រូវ', 'ខ. មិនត្រឹមត្រូវ', 'គ. មិនច្បាស់លាស់', 'ឃ. គ្មានចម្លើយ'],
      correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
      id: `q-${i}-${Date.now()}`,
      questionType: q.questionType || reqQuestionType,
      category: q.category || 'choice',
      explanation: q.explanation || "",
      grade: q.grade || grade,
      subject: q.subject || subject,
      chapter: q.chapter || chapter,
      lesson: q.lesson || lesson,
      topic: q.topic || topic,
      bloomLevel: q.bloomLevel || bloomLevel,
      difficulty: q.difficulty || difficulty,
      learningObjective: q.learningObjective || '',
      solutionStepByStep: q.solutionStepByStep || '',
      points: q.points || points
    };
  });
}

interface FallbackParams {
  subject: string;
  grade: string;
  chapter?: string;
  lessonTitle: string;
  count: number;
  categoryCounts?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number };
  points?: number;
}

function generateCurriculumFallbackQuestions(params: FallbackParams): Question[] {
  const { subject, grade, chapter = '', lessonTitle, count, categoryCounts, points = 2 } = params;
  const questions: Question[] = [];

  // Determine how many questions per category to generate
  const counts = categoryCounts ? {
    choice: categoryCounts.choice ?? 5,
    matching: categoryCounts.matching ?? 0,
    fill_blank: categoryCounts.fill_blank ?? 0,
    theory: categoryCounts.theory ?? 0,
    exercise: categoryCounts.exercise ?? 0
  } : {
    choice: count,
    matching: 0,
    fill_blank: 0,
    theory: 0,
    exercise: 0
  };

  const isMath = subject.includes('គណិត');
  const isPhysics = subject.includes('រូប');
  const isChemistry = subject.includes('គីមី');
  const isBiology = subject.includes('ជីវ');
  const isKhmer = subject.includes('ខ្មែរ');
  const isHistory = subject.includes('ប្រវត្តិ');
  const isGeo = subject.includes('ភូមិ');
  const isCivics = subject.includes('សីលធម៌') || subject.includes('ពលរដ្ឋ');

  let qIndex = 1;

  // 1. Choice questions
  for (let i = 0; i < counts.choice; i++) {
    const correctIdx = i % 4;
    let text = `${qIndex}. សំណួរពហុជ្រើសរើសស្ដីពី «${lessonTitle}» នៃមុខវិជ្ជា ${subject} (${grade})៖`;
    let opts = [
      `ក. អនុវត្តតាមទ្រឹស្តីបទ និងនិយមន័យគោលរបស់មេរៀន ${lessonTitle}`,
      `ខ. មិនពាក់ព័ន្ធនឹងខ្លឹមសារគោលនៃមុខវិជ្ជា ${subject}`,
      `គ. ផ្ទុយពីគោលការណ៍គរុកោសល្យ និងការពិសោធន៍ជាក់ស្តែង`,
      `ឃ. គ្មានចម្លើយណាមួយសមស្របឡើយ`
    ];

    if (isMath) {
      text = `${qIndex}. ក្នុងមេរៀន ${lessonTitle} (${grade}) តើកន្សោម ឬរូបមន្តគណិតវិទ្យាខាងក្រោមមួយណាត្រឹមត្រូវ?`;
      opts = [
        `ក. រូបមន្តគណនាត្រូវតាមទ្រឹស្តីបទ៖ f(x) = ax + b`,
        `ខ. ផលគុណកត្តាមិនផ្ទៀងផ្ទាត់សមីការ`,
        `គ. ផលចែកដោយសូន្យមាននិយមន័យក្នុងសំណុំ R`,
        `ឃ. គ្មានចម្លើយត្រឹមត្រូវ`
      ];
    } else if (isPhysics) {
      text = `${qIndex}. សំណួររូបវិទ្យា (${grade}) ស្តីពី ${lessonTitle}៖ តើខ្នាតអន្តរជាតិ (SI) និងរូបមន្តត្រឹមត្រូវគឺអ្វី?`;
      opts = [
        `ក. រូបមន្តទំនាក់ទំនងត្រឹមត្រូវតាមច្បាប់រូបវិទ្យា និងខ្នាតគិតជា (SI)`,
        `ខ. ខ្នាតគិតជាក្រាម និងមិនអាស្រ័យលើកម្លាំង`,
        `គ. ថាមពលគិតជាវ៉ាត់ (W) និងមិនគោរពច្បាប់រក្សាថាមពល`,
        `ឃ. សម្ពាធមិនអាស្រ័យលើផ្ទៃរងកម្លាំង`
      ];
    } else if (isChemistry) {
      text = `${qIndex}. ក្នុងមុខវិជ្ជាគីមីវិទ្យា ${grade} ស្ដីពី ${lessonTitle}៖ តើការបញ្ជាក់មួយណាស្របតាមសមីការគីមីត្រឹមត្រូវ?`;
      opts = [
        `ក. ចំនួនអាតូមនៃធាតុទាំងសងខាងសមីការត្រូវមានតុល្យភាពស្មើគ្នា`,
        `ខ. ម៉ាស់សារធាតុប្រតិករមិនស្មើនឹងម៉ាស់កកើត`,
        `គ. អុកស៊ីតកម្មមិនពាក់ព័ន្ធនឹងការបាត់បង់អេឡិចត្រុង`,
        `ឃ. ទឹកសុទ្ធមានកំហាប់ pH = 0`
      ];
    }

    // Rotate options so correctIdx is truly correct
    const targetCorrect = opts[0];
    opts.splice(0, 1);
    opts.splice(correctIdx, 0, targetCorrect);

    questions.push({
      id: `q-choice-${qIndex}-${Date.now()}`,
      text,
      options: opts,
      correctIndex: correctIdx,
      category: 'choice',
      questionType: 'qcm',
      explanation: `ចម្លើយត្រឹមត្រូវគឺជម្រើសទី ${correctIdx + 1} ពីព្រោះវាឆ្លុះបញ្ចាំងពីខ្លឹមសារគោលនៃមេរៀន ${lessonTitle} ក្នុងកម្មវិធីសិក្សា ${grade} របស់ក្រសួងអប់រំ យុវជន និងកីឡា។`,
      grade,
      subject,
      chapter,
      lesson: lessonTitle,
      topic: lessonTitle,
      bloomLevel: 'understand',
      difficulty: 'medium',
      learningObjective: `សិស្សយល់ដឹងច្បាស់ពីខ្លឹមសារគោលនៃមេរៀន ${lessonTitle}`,
      solutionStepByStep: `ជំហានទី១៖ អានសំណួរដោយយកចិត្តទុកដាក់ -> ជំហានទី២៖ ផ្ទៀងផ្ទាត់ទ្រឹស្តី -> ជំហានទី៣៖ ជ្រើសរើសចម្លើយត្រឹមត្រូវ`,
      points
    });
    qIndex++;
  }

  // 2. Matching questions
  for (let i = 0; i < counts.matching; i++) {
    questions.push({
      id: `q-matching-${qIndex}-${Date.now()}`,
      text: `${qIndex}. សំណួរផ្គូផ្គង (Matching)៖ ចូរផ្គូផ្គងធាតុនៅជួរ ក ទៅនឹងនិយមន័យ ឬលក្ខណៈត្រឹមត្រូវនៅជួរ ខ អំពី «${lessonTitle}» (${subject} ${grade})៖\n- ជួរ ក៖ (១) គោលការណ៍គ្រឹះ, (២) រូបមន្ត/ច្បាប់, (៣) ខ្នាត/លក្ខខណ្ឌ\n- ជួរ ខ៖ (A) ស្របតាម MoEYS, (B) កំណត់តម្លៃច្បាស់លាស់, (C) អនុវត្តជាក់ស្ដែង`,
      options: [
        'ក. (១)-(A), (២)-(B), (៣)-(C)',
        'ខ. (១)-(B), (២)-(C), (៣)-(A)',
        'គ. (១)-(C), (២)-(A), (៣)-(B)',
        'ឃ. (១)-(B), (២)-(A), (៣)-(C)'
      ],
      correctIndex: 0,
      category: 'matching',
      questionType: 'general',
      explanation: `ការផ្គូផ្គងត្រឹមត្រូវគឺជម្រើស (ក) ដោយផ្អែកលើនិយមន័យ និងទ្រឹស្តីបទផ្លូវការនៃមេរៀន ${lessonTitle}។`,
      grade,
      subject,
      chapter,
      lesson: lessonTitle,
      topic: lessonTitle,
      bloomLevel: 'apply',
      difficulty: 'medium',
      learningObjective: `សិស្សចេះផ្គូផ្គងទំនាក់ទំនងរវាងពាក្យគន្លឹះ និងអត្ថន័យនៃមេរៀន ${lessonTitle}`,
      solutionStepByStep: `ជំហានទី១៖ ពិនិត្យធាតុនីមួយៗនៅជួរ ក -> ជំហានទី២៖ ស្វែងរកនិយមន័យដែលត្រូវគ្នានៅជួរ ខ -> ជំហានទី៣៖ ផ្គូផ្គងជាគូៗ`,
      points
    });
    qIndex++;
  }

  // 3. Fill in the blanks
  for (let i = 0; i < counts.fill_blank; i++) {
    questions.push({
      id: `q-fill-${qIndex}-${Date.now()}`,
      text: `${qIndex}. សំណួរបំពេញចន្លោះ៖ ចូរជ្រើសរើសពាក្យគន្លឹះត្រឹមត្រូវដើម្បីបំពេញក្នុងចន្លោះ «...» នៃរបះខាងក្រោម៖\n«នៅក្នុងមេរៀន ${lessonTitle} នៃមុខវិជ្ជា ${subject} កាលណាមានលក្ខខណ្ឌសមស្រប នោះតម្លៃទំហំដែលទទួលបានត្រូវតែ [...] ជានិច្ច។»`,
      options: [
        'ក. មានតុល្យភាព និងត្រឹមត្រូវតាមក្បួនខ្នាត',
        'ខ. ថយចុះដល់សូន្យដោយគ្មានមូលហេតុ',
        'គ. ផ្លាស់ប្តូរទិសដៅផ្ទុយពីទ្រឹស្តីបទ',
        'ឃ. គ្មានចម្លើយណាមួយសមស្រប'
      ],
      correctIndex: 0,
      category: 'fill_blank',
      questionType: 'general',
      explanation: `ពាក្យគន្លឹះត្រឹមត្រូវសម្រាប់បំពេញចន្លោះគឺ «មានតុល្យភាព និងត្រឹមត្រូវតាមក្បួនខ្នាត» ដើម្បីឱ្យរបះមានន័យពេញលេញស្របតាមខ្លឹមសារមេរៀន។`,
      grade,
      subject,
      chapter,
      lesson: lessonTitle,
      topic: lessonTitle,
      bloomLevel: 'remember',
      difficulty: 'easy',
      learningObjective: `សិស្សចងចាំពាក្យគន្លឹះ និងរបះសំខាន់ក្នុងមេរៀន ${lessonTitle}`,
      solutionStepByStep: `ជំហានទី១៖ អានរបះទាំងមូល -> ជំហានទី២៖ កំណត់បរិបទនៃពាក្យដែលខ្វះ -> ជំហានទី៣៖ បំពេញពាក្យត្រឹមត្រូវ`,
      points
    });
    qIndex++;
  }

  // 4. Theory & Concept questions
  for (let i = 0; i < counts.theory; i++) {
    questions.push({
      id: `q-theory-${qIndex}-${Date.now()}`,
      text: `${qIndex}. សំណួរទ្រឹស្ដី & ការយល់ដឹង៖ ចូរពន្យល់ពីសារៈសំខាន់នៃ «${lessonTitle}» ក្នុងមុខវិជ្ជា ${subject} (${grade}) និងលើកឧទាហរណ៍ជាក់ស្តែងក្នុងជីវភាពរស់នៅប្រចាំថ្ងៃ?`,
      options: [
        `ក. ជួយពន្យល់បាតុភូតធម្មជាតិ និងយកទៅអនុវត្តដោះស្រាយបញ្ហាក្នុងជីវភាពរស់នៅជាក់ស្តែង`,
        `ខ. គ្មានទំនាក់ទំនងនឹងការរស់នៅប្រចាំថ្ងៃរបស់មនុស្សឡើយ`,
        `គ. គ្រាន់តែជាទ្រឹស្តីលើក្រដាស និងមិនអាចអនុវត្តជាក់ស្តែងបាន`,
        `ឃ. ផ្ទុយពីគោលការណ៍វិទ្យាសាស្ត្រទំនើប`
      ],
      correctIndex: 0,
      category: 'theory',
      questionType: 'short_answer',
      explanation: `ទ្រឹស្តីនៃមេរៀន ${lessonTitle} ផ្តល់មូលដ្ឋានគ្រឹះក្នុងការយល់ដឹង និងជួយឱ្យសិស្សមានសមត្ថភាពវិភាគ វាយតម្លៃ និងអនុវត្តក្នុងជីវភាពជាក់ស្តែង។`,
      grade,
      subject,
      chapter,
      lesson: lessonTitle,
      topic: lessonTitle,
      bloomLevel: 'analyze',
      difficulty: 'medium',
      learningObjective: `សិស្សមានសមត្ថភាពវិភាគ និងពន្យល់ទ្រឹស្តីផ្សារភ្ជាប់នឹងការរស់នៅ`,
      solutionStepByStep: `ជំហានទី១៖ លើកនិយមន័យគោល -> ជំហានទី២៖ បង្ហាញហេតុផល និងសារៈសំខាន់ -> ជំហានទី៣៖ លើកឧទាហរណ៍ជាក់ស្តែង`,
      points: points + 1
    });
    qIndex++;
  }

  // 5. Exercise / Problem solving
  for (let i = 0; i < counts.exercise; i++) {
    let exText = `${qIndex}. លំហាត់អនុវត្ត (${subject} ${grade})៖ អំពី ${lessonTitle}៖ ចូរគណនាតម្លៃទំហំ និងបង្ហាញដំណោះស្រាយលម្អិត (បម្រាប់, រូបមន្ត, ជំនួសលេខ, ចម្លើយ)?`;
    if (isMath) {
      exText = `${qIndex}. លំហាត់គណិតវិទ្យា (${grade})៖ ដោះស្រាយសមីការ ឬគណនាតម្លៃកន្សោមក្នុងមេរៀន ${lessonTitle}៖\nគេឱ្យ f(x) = 2x + 4 ។ ចូររកតម្លៃ x កាលណា f(x) = 10?`;
    } else if (isPhysics) {
      exText = `${qIndex}. លំហាត់រូបវិទ្យា (${grade})៖ ក្នុងមេរៀន ${lessonTitle}៖ គេឱ្យចរន្តអគ្គិសនី I = 2A ឆ្លងកាត់រេស៊ីស្តង់ R = 10\\ \\Omega។ ចូរគណនាតង់ស្យុង U រវាងគោលទាំងពីរនៃរេស៊ីស្តង់?`;
    } else if (isChemistry) {
      exText = `${qIndex}. លំហាត់គីមីវិទ្យា (${grade})៖ ក្នុងមេរៀន ${lessonTitle}៖ ចូរថ្លឹងសមីការគីមីខាងក្រោម និងគណនាម៉ាសម៉ូលេគុលកកើត៖\n2H_2 + O_2 \\rightarrow 2H_2O។ តើត្រូវការ H_2 ប៉ុន្មានម៉ូលដើម្បីទទួលបានទឹក 4 ម៉ូល?`;
    }

    questions.push({
      id: `q-ex-${qIndex}-${Date.now()}`,
      text: exText,
      options: [
        'ក. ចម្លើយត្រឹមត្រូវតាមការគណនាមួយជំហានម្តងៗ ព្រមទាំងខ្នាតត្រឹមត្រូវ',
        'ខ. តម្លៃខុសដោយសារភ្លេចជំនួសខ្នាតស្តង់ដារ',
        'គ. លទ្ធផលគណនាខុសរូបមន្តគោល',
        'ឃ. គ្មានចម្លើយណាមួយត្រឹមត្រូវ'
      ],
      correctIndex: 0,
      category: 'exercise',
      questionType: 'problem_solving',
      explanation: `ដំណោះស្រាយលម្អិត៖\n- បម្រាប់ (Given)៖ កំណត់ទិន្នន័យច្បាស់លាស់\n- រូបមន្ត (Formula)៖ ជ្រើសរើសរូបមន្តដែលពាក់ព័ន្ធ\n- ជំនួសលេខ (Calculation)៖ អនុវត្តការគណនាលេខនព្វន្ត\n- ចម្លើយ (Answer)៖ បង្ហាញលទ្ធផលព្រមទាំងខ្នាតអន្តរជាតិ (SI)។`,
      grade,
      subject,
      chapter,
      lesson: lessonTitle,
      topic: lessonTitle,
      bloomLevel: 'apply',
      difficulty: 'hard',
      learningObjective: `សិស្សចេះអនុវត្តរូបមន្តដោះស្រាយលំហាត់បានស្ទាត់ជំនាញ`,
      solutionStepByStep: `ជំហានទី១៖ កត់បម្រាប់ -> ជំហានទី២៖ សរសេររូបមន្ត -> ជំហានទី៣៖ ជំនួសលេខ និងគណនា -> ជំហានទី៤៖ សរសេរចម្លើយនិងខ្នាត`,
      points: points + 1
    });
    qIndex++;
  }

  return questions;
}

// =========================================================================
// 2. GENERATE LESSON ARTICLE & SUMMARY (WORD DOCS)
// =========================================================================

export interface GenerateLessonArticleParams {
  subject?: string;
  grade?: string;
  chapter?: string;
  lessonTitle?: string;
  lessonText?: string;
  images?: FileData[];
  pdfs?: FileData[];
  officeFiles?: FileData[];
  customInstructions?: string;
  schoolName?: string;
  teacherName?: string;
}

export async function generateLessonArticle(params: GenerateLessonArticleParams): Promise<GeneratedLessonArticleData> {
  const {
    subject = "ភាសាខ្មែរ",
    grade = "ថ្នាក់ទី ៩",
    chapter = "",
    lessonTitle = "",
    lessonText = "",
    images = [],
    pdfs = [],
    officeFiles = [],
    customInstructions = "",
    schoolName = "សាលារៀនសុវណ្ណភូមិ",
    teacherName = "លោកគ្រូ / អ្នកគ្រូ"
  } = params;

  const preprocessed = await preprocessPdfFilesForFastGeneration(pdfs, images, lessonText);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90000);

  let response: Response;
  try {
    response = await fetch('/api/generate-lesson-article', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: controller.signal,
      body: JSON.stringify({
        subject,
        grade,
        chapter,
        lessonTitle: lessonTitle.trim() || 'មេរៀនថ្មី',
        lessonText: preprocessed.lessonText,
        images: preprocessed.images.map(f => ({ mimeType: f.mimeType, data: f.data })),
        pdfs: preprocessed.pdfs.map(f => ({ mimeType: f.mimeType, data: f.data })),
        officeFiles: officeFiles.map(f => ({ name: f.name, mimeType: f.mimeType, data: f.data })),
        customInstructions,
        schoolName,
        teacherName
      })
    });
  } catch (err: any) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new Error('ការបង្កើតអត្ថបទមេរៀនចំណាយពេលយូរពេក (Timeout) សូមព្យាយាមម្តងទៀត។');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `មិនអាចបង្កើតអត្ថបទមេរៀនបានទេ (HTTP ${response.status})`);
  }
  if (!data || !data.detailedContent || !data.summaryContent) {
    throw new Error('ទម្រង់ទិន្នន័យអត្ថបទមេរៀនមិនពេញលេញ សូមព្យាយាមម្តងទៀត។');
  }
  return data;
}

function generateCurriculumFallbackArticle(params: {
  subject: string;
  grade: string;
  chapter: string;
  lessonTitle: string;
  schoolName: string;
  teacherName: string;
}): GeneratedLessonArticleData {
  const { subject, grade, chapter, lessonTitle, schoolName, teacherName } = params;

  return {
    title: `មេរៀន៖ ${lessonTitle}`,
    subject,
    grade,
    chapter,
    objectives: {
      knowledge: [
        `កំណត់ និងយល់ដឹងច្បាស់ពីនិយមន័យ ទ្រឹស្តី និងគោលការណ៍គ្រឹះនៃ ${lessonTitle}`,
        `ចងចាំរូបមន្ត និងច្បាប់សំខាន់ៗដែលពាក់ព័ន្ធនឹងកម្មវិធីសិក្សា ${grade}`
      ],
      skills: [
        `ចេះបកស្រាយ និងអនុវត្តដោះស្រាយលំហាត់គំរូ និងបញ្ហាក្នុងជីវភាពរស់នៅជាក់ស្តែង`,
        `មានសមត្ថភាពវិភាគ និងធ្វើការងារជាក្រុមប្រកបដោយប្រសិទ្ធភាព`
      ],
      attitude: [
        `មានស្មារតីស្រាវជ្រាវ ស្រឡាញ់ការសិក្សា និងចូលរួមយ៉ាងសកម្មក្នុងម៉ោងរៀន`,
        `យកចំណេះដឹងទៅប្រើប្រាស់ជាប្រយោជន៍ក្នុងសង្គម និងការរស់នៅប្រចាំថ្ងៃ`
      ]
    },
    introduction: `មេរៀន «${lessonTitle}» គឺជាផ្នែកមួយដ៏មានសារៈសំខាន់ក្នុងមុខវិជ្ជា ${subject} សម្រាប់សិស្សានុសិស្សកម្រិត ${grade}។ ខ្លឹមសារនៃមេរៀននេះត្រូវបានរៀបចំឡើងយ៉ាងក្បោះក្បាយ ដើម្បីជួយឱ្យសិស្សងាយយល់ ចងចាំបានយូរ និងអាចផ្សារភ្ជាប់ទ្រឹស្តីទៅនឹងការអនុវត្តជាក់ស្តែង។`,
    detailedContent: `### I. ខ្លឹមសារគោល និងទ្រឹស្តីគ្រឹះ

#### ១. និយមន័យ និងសេចក្តីពន្យល់
- **ខ្លឹមសារទី ១៖** ការស្វែងយល់ពីមូលដ្ឋានគ្រឹះនៃ ${lessonTitle}។
- **ខ្លឹមសារទី ២៖** ការកំណត់លក្ខណៈ និងទំនាក់ទំនងរវាងធាតុផ្សំសំខាន់ៗ។

#### ២. រូបមន្ត និងគោលការណ៍គណនា (ប្រសិនបើមាន)
- **រូបមន្តគោល៖** $A = B \\times C$ (ឬរូបមន្តស្តង់ដារនៃ ${subject})
- **ការពន្យល់អថេរ៖**
  - $A$ ៖ តំណាងឱ្យលទ្ធផល ឬទំហំដែលត្រូវស្វែងរក
  - $B$ ៖ ទំហំទីមួយ
  - $C$ ៖ ទំហំទីពីរ

#### ៣. ឧទាហរណ៍គំរូ និងដំណោះស្រាយលម្អិត
> **ឧទាហរណ៍ទី ១៖** ចូរពន្យល់ ឬគណនាតម្លៃនៃ ${lessonTitle} ក្នុងលក្ខខណ្ឌជាក់ស្តែង។
> **ដំណោះស្រាយ៖**
> - **បម្រាប់៖** កំណត់ទិន្នន័យដែលបានផ្តល់ឱ្យ
> - **រូបមន្ត៖** ជ្រើសរើសរូបមន្តសមស្រប
> - **ជំនួសលេខ៖** អនុវត្តការគណនាជាជំហានៗ
> - **ចម្លើយ៖** បង្ហាញលទ្ធផលចុងក្រោយព្រមទាំងខ្នាតត្រឹមត្រូវ។

---

### II. សកម្មភាព និងការពិភាក្សាជាក្រុម
១. គ្រូចែកសិស្សជាក្រុមតូចៗ ដើម្បីពិភាក្សាពីចំណុចគន្លឹះនៃ ${lessonTitle}។
២. តំណាងក្រុមនីមួយៗឡើងធ្វើបទបង្ហាញសង្ខេប។`,
    summaryContent: `### ★ មេរៀនសង្ខេបនៅខាងក្រោយ (Lesson Summary Note)

#### ១. បណ្តុំចំណុចគន្លឹះខ្លីខ្លឹម
- **ចំណុចទី ១៖** និយមន័យគោលនៃ ${lessonTitle} ត្រូវចងចាំឱ្យច្បាស់លាស់។
- **ចំណុចទី ២៖** រាល់ការដោះស្រាយត្រូវផ្អែកលើបម្រាប់ និងរូបមន្តត្រឹមត្រូវ។
- **ចំណុចទី ៣៖** ផ្សារភ្ជាប់ទ្រឹស្តីទៅនឹងឧទាហរណ៍ក្នុងជីវភាពរស់នៅប្រទេសកម្ពុជា។

#### ២. តារាងសង្ខេប និងរូបមន្តចងចាំ
| លំដាប់ | ចំណុចសំខាន់ | រូបមន្ត / ច្បាប់ | ការអនុវត្ត |
| :---: | :--- | :--- | :--- |
| **១** | មូលដ្ឋានគ្រឹះ | $A = B \\times C$ | អនុវត្តដោះស្រាយលំហាត់ទី១ |
| **២** | លក្ខខណ្ឌពិសេស | ករណីជាក់ស្តែង | អនុវត្តក្នុងជីវភាពប្រចាំថ្ងៃ |

#### ៣. សំណួរស្វ័យវាយតម្លៃខ្លួនឯង
១. ចូររៀបរាប់ពីសារៈសំខាន់នៃ ${lessonTitle}?
២. តើអ្នកអាចយកចំណេះដឹងនេះទៅប្រើប្រាស់ក្នុងជីវភាពរស់នៅដោយរបៀបណា?`,
    keyTakeaways: [
      `យល់ដឹង និងចងចាំនិយមន័យគ្រឹះនៃ ${lessonTitle}`,
      `ចេះប្រើប្រាស់រូបមន្ត និងដំណោះស្រាយគំរូបានត្រឹមត្រូវ`,
      `មានសមត្ថភាពស្វ័យវាយតម្លៃ និងឆ្លើយសំណួរពង្រឹងចំណេះដឹង`
    ],
    exercises: [
      {
        question: `ចូរពន្យល់ពីអត្ថន័យ និងសារៈសំខាន់នៃ ${lessonTitle} ក្នុងមុខវិជ្ជា ${subject}?`,
        answerOrSolution: `ចម្លើយលម្អិត៖ ${lessonTitle} ជួយឱ្យសិស្សយល់ដឹងពីគោលការណ៍គ្រឹះ និងរបៀបដោះស្រាយបញ្ហាជាក់ស្តែងតាមក្បួនគរុកោសល្យ។`,
        points: 2
      },
      {
        question: `ចូរលើកឧទាហរណ៍ជាក់ស្តែងចំនួន ២ ដែលទាក់ទងនឹង ${lessonTitle}?`,
        answerOrSolution: `ឧទាហរណ៍ទី១៖ ការអនុវត្តក្នុងថ្នាក់រៀន និងលំហាត់។ ឧទាហរណ៍ទី២៖ ការអនុវត្តក្នុងជីវភាពរស់នៅប្រចាំថ្ងៃ។`,
        points: 2
      }
    ]
  };
}

// =========================================================================
// 3. GENERATE 5-STEP LESSON PLAN (កិច្ចតែងការបង្រៀន)
// =========================================================================

export interface GenerateLessonPlanParams {
  subject?: string;
  grade?: string;
  chapter?: string;
  lessonTitle?: string;
  duration?: string;
  schoolName?: string;
  teacherName?: string;
  extraInstructions?: string;
}

export async function generateLessonPlan(params: GenerateLessonPlanParams): Promise<any> {
  const {
    subject = "ភាសាខ្មែរ",
    grade = "ថ្នាក់ទី ៩",
    chapter = "",
    lessonTitle = "មេរៀនថ្មី",
    duration = "៥០ នាទី",
    schoolName = "សាលារៀនសុវណ្ណភូមិ",
    teacherName = "លោកគ្រូ / អ្នកគ្រូ",
    extraInstructions = ""
  } = params;

  const response = await fetch('/api/generate-lesson-plan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      subject,
      grade,
      chapter,
      lessonTitle,
      duration,
      schoolName,
      teacherName,
      extraInstructions
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || `មិនអាចបង្កើតកិច្ចតែងការដោយ AI បានទេ (HTTP ${response.status})`);
  }
  if (!data || !data.steps) {
    throw new Error('ទម្រង់កិច្ចតែងការបង្រៀនមិនពេញលេញ សូមព្យាយាមម្តងទៀត។');
  }
  return data;
}

function generateCurriculumFallbackLessonPlan(params: {
  subject: string;
  grade: string;
  chapter: string;
  lessonTitle: string;
  duration: string;
  schoolName: string;
  teacherName: string;
}): any {
  const { subject, grade, chapter, lessonTitle, duration } = params;

  return {
    title: `កិច្ចតែងការបង្រៀន៖ ${lessonTitle}`,
    objectives: {
      knowledge: [
        `សិស្សអាចកំណត់ និងពន្យល់ពីខ្លឹមសារគោលនៃមេរៀន ${lessonTitle} បានត្រឹមត្រូវយ៉ាងតិច ៨០%។`,
        `សិស្សចងចាំនិយមន័យ និងរូបមន្តគ្រឹះនៃ ${subject} (${grade})។`
      ],
      skills: [
        `សិស្សចេះអនុវត្តដោះស្រាយលំហាត់គំរូ និងឆ្លើយសំណួរជាក់ស្តែងបានស្ទាត់ជំនាញ។`,
        `សិស្សមានបំណិនសហការ និងធ្វើការងារជាក្រុមប្រកបដោយស្មារតីទទួលខុសត្រូវ។`
      ],
      attitude: [
        `សិស្សមានទំនុកចិត្ត ស្មារតីឧស្សាហ៍ព្យាយាម និងស្រឡាញ់ការសិក្សា។`,
        `សិស្សអនុវត្តវិន័យល្អក្នុងថ្នាក់រៀន និងជួយគ្នាទៅវិញទៅមក។`
      ]
    },
    teachingAids: {
      teacher: `សៀវភៅសិក្សាគោល ${subject} (${grade}), កុំព្យូទ័រ/ស្លាយបង្រៀន, បន្ទាត់, កាតសំណួរ, ឧបករណ៍បង្ហាញជាក់ស្តែង។`,
      student: `សៀវភៅពុម្ព, សៀវភៅសរសេរ, ប៊ិច, ខ្មៅដៃ, បន្ទាត់, សន្លឹកកិច្ចការ។`
    },
    steps: {
      step1Admin: {
        teacherActivity: `គ្រូស្វាគមន៍សិស្ស ពិនិត្យអនាម័យ សណ្ដាប់ធ្នាប់ក្នុងថ្នាក់ និងស្រង់វត្តមានសិស្ស។`,
        studentActivity: `ប្រធានថ្នាក់រាយការណ៍វត្តមានសិស្សអវត្តមាន និងសិស្សទាំងអស់អង្គុយប្រកបដោយរបៀបរៀបរយ។`,
        duration: `៥ នាទី`
      },
      step2Review: {
        teacherActivity: `គ្រូសួរសំណួររំលឹកមេរៀនចាស់៖ «ចូររំលឹកឡើងវិញពីចំណុចសំខាន់ៗនៃមេរៀនកន្លងទៅ?» ព្រមទាំងពិនិត្យកិច្ចការផ្ទះ។`,
        content: `ខ្លឹមសាររំលឹកមេរៀនចាស់៖ ទ្រឹស្តីបទ និងរូបមន្តគោលដែលបានរៀនពីម៉ោងមុន។`,
        studentActivity: `សិស្សស្ម័គ្រចិត្តលើកដៃឡើងឆ្លើយសំណួរ និងបង្ហាញកិច្ចការផ្ទះជូនគ្រូពិនិត្យ។`,
        duration: `៥ នាទី`
      },
      step3NewLesson: {
        teacherActivity: `គ្រូដឹកនាំសិស្សចូលមេរៀនថ្មី «${lessonTitle}» ដោយពន្យល់ទ្រឹស្តី លើកឧទាហរណ៍ជាក់ស្តែង បង្ហាញរូបមន្ត និងណែនាំលំហាត់គំរូ។`,
        content: `ខ្លឹមសារមេរៀនថ្មី៖ ${lessonTitle} (${chapter})
១. និយមន័យ និងគោលការណ៍គ្រឹះ
២. ការពន្យល់លម្អិត និងរូបមន្តគណនា
៣. ឧទាហរណ៍គំរូ និងវិធីដោះស្រាយជាជំហានៗ។`,
        studentActivity: `សិស្សយកចិត្តទុកដាក់ស្ដាប់ការពន្យល់ កត់ត្រាចំណុចសំខាន់ៗ និងសួរសំណួរដេញដោលនៅពេលមានចម្ងល់។`,
        duration: `២៥ នាទី`
      },
      step4Strengthen: {
        teacherActivity: `គ្រូដាក់សំណួរពង្រឹងចំណេះដឹង ឬលំហាត់អនុវត្តរហ័សឱ្យសិស្សធ្វើជាបុគ្គល ឬជាក្រុមតូចៗ ព្រមទាំងដើរសម្របសម្រួល។`,
        content: `សំណួរពង្រឹង៖ «ចូរអនុវត្តគណនា ឬពន្យល់ពីចំណុចគន្លឹះនៃ ${lessonTitle}?»`,
        studentActivity: `សិស្សសហការគ្នាពិភាក្សា និងអនុវត្តដោះស្រាយលំហាត់ រួចឡើងបង្ហាញចម្លើយលើក្តារខៀន។`,
        duration: `១០ នាទី`
      },
      step5Homework: {
        teacherActivity: `គ្រូដាក់កិច្ចការផ្ទះ និងផ្តាំផ្ញើសិស្សឱ្យរំលឹកមេរៀននៅផ្ទះ ព្រមទាំងសម្អាតថ្នាក់រៀនមុនចេញ។`,
        content: `កិច្ចការផ្ទះ៖ អានមេរៀនទំព័របន្ទាប់ និងធ្វើលំហាត់លេខ ១, ២ ក្នុងសៀវភៅពុម្ព។`,
        studentActivity: `សិស្សកត់ត្រាកិច្ចការផ្ទះចូលសៀវភៅ និងត្រៀមរៀបចំសម្ភារសម្រាប់ម៉ោងបន្ទាប់។`,
        duration: `៥ នាទី`
      }
    },
    evaluation: `សិស្សភាគច្រើន (៨៥% ឡើងទៅ) អាចយល់ដឹងពីខ្លឹមសារគោល និងដោះស្រាយលំហាត់នៃមេរៀន ${lessonTitle} បានត្រឹមត្រូវ។`,
    selfReflection: `ការគ្រប់គ្រងពេលវេលាបានល្អ សិស្សចូលរួមយ៉ាងសកម្ម។ ម៉ោងបន្ទាប់នឹងបង្កើនការអនុវត្តជាក់ស្តែងបន្ថែម។`
  };
}
