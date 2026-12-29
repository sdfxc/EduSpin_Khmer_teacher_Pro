import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

// =========================================================================
// SHARED SERVER-SIDE GEMINI CLIENT & DOCUMENT EXTRACTION HELPERS
// =========================================================================

export function createGeminiClient(): GoogleGenAI {
  const activeApiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ""
  ).trim();
  if (!activeApiKey) {
    const err = new Error(
      "ម៉ាស៊ីនមេ (Server) មិនទាន់បានកំណត់ GEMINI_API_KEY នៅឡើយទេ។ សូមកំណត់ GEMINI_API_KEY នៅក្នុង Settings > Secrets ឬ Vercel Environment Variables។"
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey: activeApiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getModelThinkingConfig(modelName: string) {
  if (modelName === "gemini-3.1-flash-lite") {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  if (modelName === "gemini-4-hydrogen") {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  return undefined;
}

function parseRetryDelayMs(err: any): number | null {
  const raw = String(err?.message || err || "");
  const secMatch =
    raw.match(/retry\s+in\s+([\d.]+)s/i) ||
    raw.match(/"retryDelay"\s*:\s*"([\d.]+)s"/i);
  if (secMatch && secMatch[1]) {
    const secs = parseFloat(secMatch[1]);
    if (!Number.isNaN(secs) && secs > 0) {
      return Math.min(Math.max(Math.ceil(secs * 1000) + 600, 1500), 15000);
    }
  }
  return null;
}

function isRateLimitError(err: any): boolean {
  const raw = String(err?.message || err || "").toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  return status === 429 || raw.includes("429") || raw.includes("resource_exhausted") || raw.includes("quota");
}

function isTransientOverloadError(err: any): boolean {
  const raw = String(err?.message || err || "").toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  return (
    status === 503 ||
    status === 500 ||
    raw.includes("503") ||
    raw.includes("unavailable") ||
    raw.includes("high demand") ||
    raw.includes("overloaded") ||
    raw.includes("deadline_exceeded") ||
    raw.includes("timeout")
  );
}

function isInvalidArgumentError(err: any): boolean {
  const raw = String(err?.message || err || "").toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  return status === 400 || raw.includes("invalid_argument") || raw.includes("invalid argument");
}

function formatGeminiError(err: any): { statusCode: number; message: string } {
  const raw = String(err?.message || err || "");
  const lower = raw.toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);

  if (status === 401 || status === 403 || lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("api key not valid")) {
    return {
      statusCode: 403,
      message: "GEMINI_API_KEY មិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិប្រើប្រាស់។ សូមពិនិត្យមើល GEMINI_API_KEY នៅក្នុង Settings > Secrets ឬ Environment Variables។",
    };
  }
  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit")) {
    return {
      statusCode: 429,
      message: "ប្រព័ន្ធ AI កំពុងមមាញឹក ឬដល់កម្រិតកូតាបណ្ដោះអាសន្ន (429)។ សូមរង់ចាំបន្តិច ហើយសាកល្បងម្ដងទៀត។",
    };
  }
  if (status === 503 || lower.includes("unavailable") || lower.includes("high demand") || lower.includes("overloaded")) {
    return {
      statusCode: 503,
      message: "ម៉ាស៊ីនមេ AI កំពុងមានតម្រូវការប្រើប្រាស់ខ្ពស់បណ្ដោះអាសន្ន (503)។ សូមរង់ចាំបន្តិច ហើយសាកល្បងម្ដងទៀត។",
    };
  }
  if (lower.includes("timeout")) {
    return {
      statusCode: 504,
      message: "ការតភ្ជាប់ទៅកាន់ AI ចំណាយពេលយូរពេក (Timeout)។ សូមសាកល្បងម្ដងទៀត ឬកាត់បន្ថយចំនួនសំណួរ។",
    };
  }
  if (status === 404 || lower.includes("not_found")) {
    return {
      statusCode: 502,
      message: "ម៉ូដែល AI ដែលបានស្នើសុំមិនអាចប្រើបានទេ។ សូមព្យាយាមម្ដងទៀត។",
    };
  }
  return {
    statusCode: status >= 400 && status < 600 ? status : 500,
    message: raw || "មានបញ្ហាក្នុងការបង្កើតខ្លឹមសារ AI សូមព្យាយាមម្ដងទៀត។",
  };
}

// Core function to extract content from .docx
export async function extractTextFromDocx(base64Data: string): Promise<string> {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");

  const jszipMod: any = await import("jszip");
  const JSZipLib = jszipMod?.default || jszipMod;
  const zip = await JSZipLib.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    return "";
  }

  const xmlText = await docXmlFile.async("string");
  const paragraphs: string[] = [];

  const wPRegex = /<w:p(?:\s+[^>]*)?>([\s\S]*?)<\/w:p>/g;
  let match;
  while ((match = wPRegex.exec(xmlText)) !== null) {
    const paragraphXml = match[1];
    const wTRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let textMatch;
    let paragraphText = "";
    while ((textMatch = wTRegex.exec(paragraphXml)) !== null) {
      let runText = textMatch[1];
      runText = runText
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
      paragraphText += runText;
    }
    if (paragraphText.trim()) {
      paragraphs.push(paragraphText.trim());
    }
  }

  if (paragraphs.length === 0) {
    const wTRegexDirect = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let tMatch;
    while ((tMatch = wTRegexDirect.exec(xmlText)) !== null) {
      paragraphs.push(
        tMatch[1]
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
      );
    }
  }

  return paragraphs.join("\n");
}

// Core function to extract content from .pptx
export async function extractTextFromPptx(base64Data: string): Promise<string> {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");

  const jszipMod: any = await import("jszip");
  const JSZipLib = jszipMod?.default || jszipMod;
  const zip = await JSZipLib.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files).filter(
    (p) => p.startsWith("ppt/slides/slide") && p.endsWith(".xml")
  );

  slideFiles.sort((a, b) => {
    const numA = parseInt(a.replace(/[^0-9]/g, "")) || 0;
    const numB = parseInt(b.replace(/[^0-9]/g, "")) || 0;
    return numA - numB;
  });

  let extractedText = "";
  for (const slidePath of slideFiles) {
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const xmlText = await slideFile.async("string");
    const slideNumber = slidePath.replace(/[^0-9]/g, "");
    extractedText += `\n--- Slide ${slideNumber} ---\n`;

    const aTRegex = /<a:t(?:\s+[^>]*)?>([\s\S]*?)<\/a:t>/g;
    let match;
    const slideTexts: string[] = [];
    while ((match = aTRegex.exec(xmlText)) !== null) {
      const tText = match[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
      if (tText.trim()) {
        slideTexts.push(tText.trim());
      }
    }
    extractedText += slideTexts.join("  ") + "\n";
  }

  return extractedText;
}

// Core function to extract Excel and CSV content
export async function extractTextFromExcel(base64Data: string): Promise<string> {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");

  const xlsxMod: any = await import("xlsx");
  const XLSXLib = xlsxMod?.default || xlsxMod;
  const workbook = XLSXLib.read(buffer, { type: "buffer" });
  let extractedText = "";

  workbook.SheetNames.forEach((sheetName: string) => {
    const worksheet = workbook.Sheets[sheetName];
    const csv = XLSXLib.utils.sheet_to_csv(worksheet);
    if (csv && csv.trim()) {
      extractedText += `\n--- Sheet: ${sheetName} ---\n${csv}\n`;
    }
  });

  return extractedText;
}

// Fallback pattern parsing for binary Office blobs (.doc, .ppt, .xls)
export function extractCleanTextFromBinary(buffer: Buffer): string {
  const textUtf16 = buffer.toString("utf16le");
  const textUtf8 = buffer.toString("utf8");
  const cleanRegex = /[\u1780-\u17FFa-zA-Z0-9\s.,!?()\-+=]{4,}/g;

  const matches16 = textUtf16.match(cleanRegex) || [];
  const matches8 = textUtf8.match(cleanRegex) || [];

  const words16 = matches16.filter((w) => w.trim().length > 6).join(" ");
  const words8 = matches8.filter((w) => w.trim().length > 6).join("\n");

  return words16.length > words8.length ? words16 : words8;
}

// Robust JSON parser supporting markdown fences and truncated JSON arrays
export function cleanAndParseJson<T = any>(rawText: string, fallback: T): T {
  if (!rawText || !rawText.trim()) return fallback;
  const trimmed = rawText.trim();
  const cleaned = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {}
    }
    const arrayStart = cleaned.indexOf("[");
    if (arrayStart !== -1) {
      const arrayBody = cleaned.slice(arrayStart);
      let cutIdx = arrayBody.lastIndexOf("}");
      while (cutIdx > 0) {
        const candidate = arrayBody.slice(0, cutIdx + 1) + "]";
        try {
          const parsed = JSON.parse(candidate);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed as unknown as T;
          }
        } catch {}
        cutIdx = arrayBody.lastIndexOf("}", cutIdx - 1);
      }
    }
    return fallback;
  }
}

function extractQuestionsArray(parsed: any): any[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") {
    if (Array.isArray(parsed.questions)) return parsed.questions;
    if (Array.isArray(parsed.items)) return parsed.items;
    if (Array.isArray(parsed.data)) return parsed.data;
  }
  return [];
}

function normalizeMoeysFormulaText(input: string): string {
  if (!input || typeof input !== "string") return input;
  let text = input;
  text = text.replace(/\b[Tt]\s*\(\s*(?:K|Kelvin)\s*\)/g, "T");
  text = text.replace(/\b[Tt]_\{\s*K\s*\}/g, "T");
  text = text.replace(/\b[Tt]_K\b/g, "T");
  text = text.replace(/\b[Tt]\s*\(\s*(?:[°º]\s*C|\^\{?\\?(?:circ|o)\}?\s*C|C)\s*\)/g, "t");
  text = text.replace(/\b[Tt]_\{\s*(?:[°º]\s*C|\^\{?\\?(?:circ|o)\}?\s*C|C)\s*\}/g, "t");
  text = text.replace(/\b[Tt]_C\b/g, "t");
  text = text.replace(/\b[TtFf]\s*\(\s*(?:[°º]\s*F|\^\{?\\?(?:circ|o)\}?\s*F|F)\s*\)/g, "F");
  text = text.replace(/\b[Tt]_\{\s*(?:[°º]\s*F|\^\{?\\?(?:circ|o)\}?\s*F|F)\s*\}/g, "F");
  text = text.replace(/\b[Tt]_F\b/g, "F");
  text = text.replace(/\bF\s*=\s*1\.8\s*(?:[×*·]|\\times|\\cdot)\s*t\s*\+\s*32\b/g, "F = 1.8t + 32");
  text = text.replace(/\bF\s*=\s*(?:\(\s*9\s*\/\s*5\s*\)|\\frac\{9\}\{5\}|9\s*\/\s*5)\s*(?:[×*·]|\\times|\\cdot)?\s*t\s*\+\s*32\b/g, "F = 1.8t + 32");
  text = text.replace(/\bt\s*=\s*(?:\(\s*F\s*[-−]\s*32\s*\)\s*(?:\/|÷)\s*1\.8|\\frac\{\s*F\s*[-−]\s*32\s*\}\{\s*1\.8\s*\})/g, "t = (F - 32) / 1.8");
  text = text.replace(/\bT\s*=\s*t\s*\+\s*273\.15\b/g, "T = t + 273");
  text = text.replace(/\bt\s*=\s*T\s*[-−]\s*273\.15\b/g, "t = T - 273");
  return text;
}

async function extractOfficeFilesText(officeFiles: any[] = []): Promise<string> {
  let extractedOfficeText = "";
  for (const file of officeFiles) {
    const fileName = file.name || "Document";
    const mimeType = file.mimeType || "";
    const base64Data = file.data || "";

    try {
      if (fileName.toLowerCase().endsWith(".docx") || mimeType.includes("wordprocessingml") || mimeType === "application/docx") {
        const text = await extractTextFromDocx(base64Data);
        extractedOfficeText += `\n[Extracted from Word: ${fileName}]\n${text}\n`;
      } else if (fileName.toLowerCase().endsWith(".pptx") || mimeType.includes("presentationml") || mimeType === "application/pptx") {
        const text = await extractTextFromPptx(base64Data);
        extractedOfficeText += `\n[Extracted from PowerPoint: ${fileName}]\n${text}\n`;
      } else if (
        fileName.toLowerCase().endsWith(".xlsx") ||
        fileName.toLowerCase().endsWith(".xls") ||
        fileName.toLowerCase().endsWith(".csv") ||
        mimeType.includes("spreadsheet") ||
        mimeType.includes("excel") ||
        mimeType.includes("csv")
      ) {
        const text = await extractTextFromExcel(base64Data);
        extractedOfficeText += `\n[Extracted from Sheet: ${fileName}]\n${text}\n`;
      } else {
        const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
        const buffer = Buffer.from(cleanBase64, "base64");

        if (fileName.toLowerCase().endsWith(".txt")) {
          const text = buffer.toString("utf8");
          extractedOfficeText += `\n[Extracted from Text File: ${fileName}]\n${text}\n`;
        } else {
          const text = extractCleanTextFromBinary(buffer);
          if (text.trim().length > 10) {
            extractedOfficeText += `\n[Extracted from Doc File: ${fileName}]\n${text}\n`;
          }
        }
      }
    } catch (err) {
      console.error(`Failed to extract text from ${fileName}:`, err);
    }
  }
  return extractedOfficeText;
}

// =========================================================================
// 1. GENERATE QUESTIONS HANDLER (SUPPORTS UP TO 200 QUESTIONS & CHUNKING)
// =========================================================================

export async function handleGenerateQuestions(body: any): Promise<{ status: number; payload: any }> {
  const {
    lessonText = "",
    count = 25,
    images,
    pdfs,
    officeFiles,
    questionType = "general",
    pisaLanguage = "khmer",
    categoryCounts,
    grade = "",
    subject = "",
    chapter = "",
    lesson = "",
    topic = "",
    bloomLevel = "all",
    difficulty = "medium",
    points = 2,
    includeExplanation = true,
    customInstructions = "",
    batchOffset = 0,
    avoidQuestions = [],
  } = body || {};

  let activeAi: GoogleGenAI;
  try {
    activeAi = createGeminiClient();
  } catch (err: any) {
    return { status: err?.statusCode || 500, payload: { error: err?.message } };
  }

  const hasText = lessonText && String(lessonText).trim().length > 0;
  const hasImages = Array.isArray(images) && images.length > 0;
  const hasPdfs = Array.isArray(pdfs) && pdfs.length > 0;
  const hasOffice = Array.isArray(officeFiles) && officeFiles.length > 0;

  if (!hasText && !hasImages && !hasPdfs && !hasOffice && !subject && !topic && !lesson && !chapter) {
    return {
      status: 400,
      payload: {
        error:
          "ខ្លឹមសារមេរៀន មុខវិជ្ជា រូបភាព ឯកសារ PDF ឬឯកសារការិយាល័យតម្រូវឱ្យបញ្ចូលយ៉ាងហោចណាស់មួយ (Please provide lesson topic, text, images, PDF, or Office files)",
      },
    };
  }

  const extractedOfficeText = hasOffice ? await extractOfficeFilesText(officeFiles) : "";

  const isBilingual = pisaLanguage === "bilingual";
  const isEnglish = pisaLanguage === "english";

  let languagePrompt = `The language of the output questions and options must be in Khmer language, matching the Cambodian MoEYS curriculum context.`;
  if (isEnglish) {
    languagePrompt = `CRITICAL LANGUAGE REQUIREMENT: Your output questions, options, and explanations MUST be written entirely in English language. Everything must be clear, accurate academic English.`;
  } else if (isBilingual) {
    languagePrompt = `CRITICAL LANGUAGE REQUIREMENT: Your output questions, options, and explanations MUST have both Khmer and English side-by-side. Write the Khmer text first, immediately followed by the English translation in parentheses.`;
  }

  const bloomPrompt =
    bloomLevel && bloomLevel !== "all"
      ? `BLOOM'S TAXONOMY LEVEL: Strictly target Bloom's Level: ${String(bloomLevel).toUpperCase()}.`
      : `BLOOM'S TAXONOMY LEVEL: Provide a balanced progression across Bloom's Taxonomy Levels (Remember, Understand, Apply, Analyze, Evaluate, Create).`;

  const questionTypeDescription =
    questionType === "all_mixed" || questionType === "mixed" || questionType === "all"
      ? "ចម្រុះគ្រប់ប្រភេទទាំងអស់ (Mixed Assessment Types: QCM/MCQ, True/False, Short Answer, Problem Solving, Application, HOTS, PISA-style)"
      : questionType;

  const mediaParts: any[] = [];
  if (hasText || extractedOfficeText.trim()) {
    let textMaterial = "";
    if (hasText) {
      textMaterial += `Lesson Text Notes:\n${String(lessonText).slice(0, 14000)}\n\n`;
    }
    if (extractedOfficeText.trim()) {
      textMaterial += `Extracted Content from Documents:\n${extractedOfficeText.slice(0, 14000)}\n`;
    }
    mediaParts.push({ text: textMaterial.slice(0, 16000) });
  }

  if (hasImages) {
    images.slice(0, 6).forEach((img: { mimeType: string; data: string }) => {
      let base64 = img.data || "";
      if (base64.includes(";base64,")) {
        base64 = base64.split(";base64,").pop() || "";
      }
      if (base64) {
        mediaParts.push({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: base64,
          },
        });
      }
    });
  }

  if (hasPdfs) {
    pdfs.forEach((pdf: { mimeType: string; data: string; name?: string }) => {
      let base64 = pdf.data || "";
      if (base64.includes(";base64,")) {
        base64 = base64.split(";base64,").pop() || "";
      }
      if (!base64) return;
      if (base64.length > 5_000_000) {
        const buf = Buffer.from(base64, "base64");
        const fallbackTxt = extractCleanTextFromBinary(buf).slice(0, 20000);
        if (fallbackTxt.trim().length > 20) {
          mediaParts.push({ text: `\n[Extracted Content from PDF ${pdf.name || "Document"}]:\n${fallbackTxt}\n` });
        }
      } else {
        mediaParts.push({
          inlineData: {
            mimeType: "application/pdf",
            data: base64,
          },
        });
      }
    });
  }

  const batchFocusAngles = [
    "និយមន័យគោល និងគំនិតមូលដ្ឋាន (Core definitions & fundamental concepts)",
    "លក្ខណៈ លក្ខខណ្ឌ និងការប្រៀបធៀប (Properties, conditions & comparisons)",
    "រូបមន្ត ខ្នាត និងការគណនាបឋម (Formulas, units & basic calculations)",
    "លំហាត់អនុវត្តលេខផ្សេងៗគ្នា (Varied numerical practice exercises)",
    "ការអនុវត្តជាក់ស្ដែងក្នុងជីវភាពប្រចាំថ្ងៃ (Real-life applications & scenarios)",
    "ការវិភាគបាតុភូត ហេតុ និងផល (Cause-and-effect analysis & reasoning)",
    "សំណួរត្រិះរិះកម្រិតខ្ពស់ និងការវាយតម្លៃ (HOTS & critical evaluation)",
    "ឧទាហរណ៍ពិសោធន៍ និងការបកស្រាយទិន្នន័យ (Experiments & data interpretation)",
    "បញ្ហាចម្រុះ និងលំហាត់ពហុជំហាន (Multi-step synthesis problems)",
    "ការពង្រឹងចំណេះដឹង និងកំហុសដែលសិស្សឧស្សាហ៍ភាន់ច្រឡំ (Common misconceptions & mastery check)",
  ];

  const avoidListText =
    Array.isArray(avoidQuestions) && avoidQuestions.length > 0
      ? `\n# DO NOT DUPLICATE THESE ALREADY-GENERATED QUESTIONS:\n${avoidQuestions
          .slice(-35)
          .map((q: string, idx: number) => `${idx + 1}. ${String(q).slice(0, 110)}`)
          .join("\n")}\nCreate 100% NEW, DISTINCT questions with fresh scenarios, numbers, and angles.\n`
      : "";

  const buildBatchPrompt = (
    batchCount: number,
    batchCats?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number },
    subBatchIndex: number = 0
  ) => {
    const globalBatchNum = Number(batchOffset || 0) + subBatchIndex;
    const focusAngle = batchFocusAngles[globalBatchNum % batchFocusAngles.length];

    let catPrompt = "";
    if (batchCats) {
      const { choice = 0, matching = 0, fill_blank = 0, theory = 0, exercise = 0 } = batchCats;
      catPrompt = `
CRITICAL QUANTITY AND CATEGORY REQUIREMENTS:
Generate ONLY the following exact quantities of questions in this batch:
${choice > 0 ? `- Category "choice" (Multiple choice / សំណួរពហុជ្រើសរើស): ${choice} questions. "options" MUST contain 4 distinct choices (no letter prefixes like ក. or A.). "correctIndex" is 0, 1, 2, or 3.` : ""}
${matching > 0 ? `- Category "matching" (Matching columns A & B / សំណួរផ្គូផ្គង): ${matching} questions. "options" MUST contain 4 strings: [Column A Item 1, Column A Item 2, Column B Item 1, Column B Item 2]. "explanation" MUST state the matching key (e.g. "១ ➔ ខ, ២ ➔ ក").` : ""}
${fill_blank > 0 ? `- Category "fill_blank" (Fill in blanks / សំណួរបំពេញចន្លោះ): ${fill_blank} questions. "text" MUST contain "............." inside the sentence. "options" MUST contain 4 choices where options[0] is the correct word/phrase ("correctIndex": 0) and options[1..3] are distractors.` : ""}
${theory > 0 ? `- Category "theory" (General theory / សំណួរទ្រឹស្ដី): ${theory} questions. "options" MUST contain 1 string where options[0] is the complete model answer in Khmer ("correctIndex": 0).` : ""}
${exercise > 0 ? `- Category "exercise" (Calculations or exercises / លំហាត់): ${exercise} questions. "options" MUST contain 1 string where options[0] is the complete step-by-step model solution (បម្រាប់, រូបមន្ត, ជំនួសលេខ, ចម្លើយ និងឯកតា) ("correctIndex": 0).` : ""}
Set each item's "category" field strictly to: "choice", "matching", "fill_blank", "theory", or "exercise".`;
    } else {
      catPrompt = `
CRITICAL FORMAT REQUIREMENTS:
- Every question MUST have 4 distinct options in "options" (or 2 options ['ត្រូវ', 'ខុស'] if questionType is true_false) with no letter prefixes (no ក., ខ., A., B.).
- Set "category" to "${questionType === "fill_blank" ? "fill_blank" : "choice"}".
- Randomize "correctIndex" across 0, 1, 2, 3.
- ${includeExplanation ? 'Keep "explanation" concise (1-2 clear sentences explaining why the answer is correct, including formula steps if numeric).' : 'Keep "explanation" very brief (under 15 words).'}`;
    }

    return `# SYSTEM IDENTITY & ROLE:
អ្នកគឺជា "AI Educational Assessment Expert សម្រាប់កម្មវិធីសិក្សាកម្ពុជា" (Cambodian MoEYS Curriculum Assessment Expert).
បង្កើតសំណួរ-ចម្លើយ និងលំហាត់ ស្របតាមកម្មវិធីសិក្សាផ្លូវការរបស់ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS Cambodia).

# INPUT CONTEXT:
- ថ្នាក់ទី (Grade): ${grade || "គ្រប់កម្រិតថ្នាក់ MoEYS"}
- មុខវិជ្ជា (Subject): ${subject || "មុខវិជ្ជាទូទៅ"}
- ជំពូក (Chapter): ${chapter || "ជំពូកពាក់ព័ន្ធ"}
- មេរៀន (Lesson): ${lesson || "មេរៀនពាក់ព័ន្ធ"}
- ប្រធានបទ (Topic): ${topic || "ប្រធានបទគោល"}
- ចំនួនសំណួរក្នុងផ្នែកនេះ (Count): ${batchCount} សំណួរ (Batch #${globalBatchNum + 1} — Focus: ${focusAngle})
- ប្រភេទសំណួរ (Question Type): ${questionTypeDescription}
- កម្រិតលំបាក (Difficulty): ${difficulty}
${customInstructions ? `- ការណែនាំបន្ថែមពីគ្រូ: ${customInstructions}` : ""}

${bloomPrompt}
${avoidListText}
# NATURAL KHMER TEACHER STYLE & OFFICIAL MoEYS FORMULA NOTATION:
- សរសេរភាសាខ្មែរឱ្យដូចគ្រូបង្រៀនកម្ពុជាពិតប្រាកដ៖ ប្រើឃ្លាសំណួរផ្លូវការ ("តើ...", "ចូរគណនា...", "ចូររក...", "ហេតុអ្វីបានជា...") ខ្លី ខ្លឹម ច្បាស់ ត្រឹមត្រូវតាមវចនានុក្រមសម្តេចព្រះសង្ឃរាជ ជួន ណាត និងសៀវភៅពុម្ព MoEYS។
- ស្វ័យគុណប្រើ "^" (ឧ. "$x^2$"), សន្ទស្សន៍ប្រើ "_" (ឧ. "$H_2O$"), ប្រភាគប្រើ "\\frac{a}{b}", ឫសប្រើ "\\sqrt{x}"។
- STRICT MoEYS CAMBODIA PHYSICS TEMPERATURE NOTATION:
  * Celsius (°C) to Kelvin (K): MUST strictly write "T = t + 273" and "t = T - 273".
  * Celsius (°C) to Fahrenheit (°F): MUST strictly write "F = 1.8t + 32" and "t = (F - 32) / 1.8".
  * NEVER write T(K), T(°C), T(°F), T_K, T_C, or T_F. Always use clean single-letter MoEYS symbols: T for absolute temperature in Kelvin (K), t for temperature in Celsius (°C), and F for temperature in Fahrenheit (°F).
- សំណួរទាំងអស់ក្នុងផ្នែកនេះត្រូវខុសគ្នាទាំងស្រុង មិនជាន់គ្នាឡើយ។

${languagePrompt}
${catPrompt}

Generate exactly ${batchCount} unique structured questions in JSON array format.`;
  };

  try {
    let lastBatchError: any = null;

    const questionResponseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: {
            type: Type.STRING,
            description: "Question text in natural Khmer academic style aligned with MoEYS curriculum",
          },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Array of 4 options for choice/matching/fill_blank (or 1 model solution string for theory/exercise)",
          },
          correctIndex: { type: Type.INTEGER, description: "0-based index of the correct option" },
          category: { type: Type.STRING, description: "Category: choice, matching, fill_blank, theory, or exercise" },
          explanation: {
            type: Type.STRING,
            description: "Concise 1-sentence explanation (or step-by-step calculation for exercise)",
          },
        },
        required: ["text", "options", "correctIndex", "category", "explanation"],
      },
    };

    const callModelOnce = async (
      model: string,
      contentsPayload: any,
      useSchema: boolean,
      useThinking: boolean,
      timeoutMs: number
    ): Promise<any[]> => {
      const thinkingConfig = useThinking ? getModelThinkingConfig(model) : undefined;
      const configObj: Record<string, any> = {
        responseMimeType: "application/json",
      };
      if (thinkingConfig) {
        configObj.thinkingConfig = thinkingConfig;
      }
      if (useSchema) {
        configObj.responseSchema = questionResponseSchema;
      }

      const result = await Promise.race([
        activeAi.models.generateContent({
          model,
          contents: contentsPayload,
          config: configObj,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
        ),
      ]);

      if (result.text && result.text.trim()) {
        const parsed = cleanAndParseJson<any>(result.text, []);
        const list = extractQuestionsArray(parsed);
        if (list.length > 0) {
          return list;
        }
      }
      return [];
    };

    const runBatchGeneration = async (
      batchCount: number,
      batchCats?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number },
      subBatchIndex: number = 0
    ): Promise<any[]> => {
      if (batchCount <= 0) return [];
      const promptText = buildBatchPrompt(batchCount, batchCats, subBatchIndex);
      const contentsPayload =
        mediaParts.length > 0 ? { parts: [{ text: promptText }, ...mediaParts] } : promptText;

      // Two rounds of cross-model failover: try fast flash-lite and gemini-4-hydrogen (ThinkingLevel.LOW)
      const attempts: Array<{ model: string; timeoutMs: number }> = [
        { model: "gemini-3.1-flash-lite", timeoutMs: 45000 },
        { model: "gemini-4-hydrogen", timeoutMs: 55000 },
      ];

      for (let round = 0; round < 2; round++) {
        let shouldBackoffBeforeNextRound = false;
        let roundWaitMs = 3000;

        for (const { model, timeoutMs } of attempts) {
          try {
            const list = await callModelOnce(model, contentsPayload, true, true, timeoutMs);
            if (list.length > 0) return list;
          } catch (err: any) {
            lastBatchError = err;

            // If 400 INVALID_ARGUMENT (e.g. schema/thinking combination), retry this model immediately with plain JSON mode
            if (isInvalidArgumentError(err)) {
              try {
                const fallbackList = await callModelOnce(model, contentsPayload, false, false, timeoutMs);
                if (fallbackList.length > 0) return fallbackList;
              } catch (innerErr: any) {
                lastBatchError = innerErr;
                console.warn(`Batch ${subBatchIndex} fallback JSON-only (${model}) failed:`, innerErr?.message || innerErr);
              }
              continue;
            }

            if (isRateLimitError(err)) {
              shouldBackoffBeforeNextRound = true;
              roundWaitMs = Math.max(roundWaitMs, parseRetryDelayMs(err) ?? 5000);
            } else if (isTransientOverloadError(err)) {
              shouldBackoffBeforeNextRound = true;
              roundWaitMs = Math.max(roundWaitMs, 3000);
            }

            console.warn(`Batch ${subBatchIndex} round ${round + 1} (${model}) failed:`, err?.message || err);
          }
        }

        if (round === 0 && shouldBackoffBeforeNextRound) {
          await new Promise((r) => setTimeout(r, roundWaitMs));
        } else if (round === 0) {
          break;
        }
      }

      return [];
    };

    let jsonParsed: any[] = [];
    let totalRequestedCount = Math.min(Math.max(Number(count) || 25, 1), 200);

    if (categoryCounts) {
      const cChoice = Number(categoryCounts.choice) || 0;
      const cMatching = Number(categoryCounts.matching) || 0;
      const cFill = Number(categoryCounts.fill_blank) || 0;
      const cTheory = Number(categoryCounts.theory) || 0;
      const cExercise = Number(categoryCounts.exercise) || 0;
      totalRequestedCount = cChoice + cMatching + cFill + cTheory + cExercise;
      if (totalRequestedCount <= 0) totalRequestedCount = 10;

      if (totalRequestedCount > 20 && cChoice + cMatching > 0 && cFill + cTheory + cExercise > 0) {
        const batch1Count = cChoice + cMatching;
        const batch2Count = cFill + cTheory + cExercise;
        const res1 = await runBatchGeneration(
          batch1Count,
          { choice: cChoice, matching: cMatching, fill_blank: 0, theory: 0, exercise: 0 },
          0
        );
        const res2 = await runBatchGeneration(
          batch2Count,
          { choice: 0, matching: 0, fill_blank: cFill, theory: cTheory, exercise: cExercise },
          1
        );
        jsonParsed = [...res1, ...res2];
      } else {
        jsonParsed = await runBatchGeneration(
          totalRequestedCount,
          {
            choice: cChoice,
            matching: cMatching,
            fill_blank: cFill,
            theory: cTheory,
            exercise: cExercise,
          },
          0
        );
      }
    } else {
      // Up to 20 questions per Gemini call keeps latency fast (10-20s) while staying well under Free Tier 15 RPM quotas
      const MAX_PER_SUBBATCH = 20;
      const batchSizes: number[] = [];
      let remaining = totalRequestedCount;
      while (remaining > 0) {
        const size = Math.min(remaining, MAX_PER_SUBBATCH);
        batchSizes.push(size);
        remaining -= size;
      }

      const allBatchResults: any[] = [];
      for (let bIdx = 0; bIdx < batchSizes.length; bIdx++) {
        if (bIdx > 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
        const batchRes = await runBatchGeneration(batchSizes[bIdx], undefined, bIdx);
        allBatchResults.push(...batchRes);
      }
      jsonParsed = allBatchResults;
    }

    if (!Array.isArray(jsonParsed) || jsonParsed.length === 0) {
      const formatted = formatGeminiError(lastBatchError);
      return {
        status: formatted.statusCode,
        payload: { error: formatted.message },
      };
    }

    const expectedCategoryQueue: string[] = [];
    if (categoryCounts) {
      const counts = categoryCounts as {
        choice?: number;
        matching?: number;
        fill_blank?: number;
        theory?: number;
        exercise?: number;
      };
      for (let i = 0; i < (counts.choice || 0); i++) expectedCategoryQueue.push("choice");
      for (let i = 0; i < (counts.matching || 0); i++) expectedCategoryQueue.push("matching");
      for (let i = 0; i < (counts.fill_blank || 0); i++) expectedCategoryQueue.push("fill_blank");
      for (let i = 0; i < (counts.theory || 0); i++) expectedCategoryQueue.push("theory");
      for (let i = 0; i < (counts.exercise || 0); i++) expectedCategoryQueue.push("exercise");
    }

    const validCategories = new Set(["choice", "matching", "fill_blank", "theory", "exercise"]);

    const mappedQuestions = jsonParsed.map((q: any, idx: number) => {
      const rawCat = typeof q.category === "string" ? q.category.trim().toLowerCase() : "";
      let category: string;
      if (!categoryCounts) {
        category = questionType === "fill_blank" ? "fill_blank" : "choice";
      } else {
        category = validCategories.has(rawCat)
          ? rawCat
          : expectedCategoryQueue[idx] || (questionType === "fill_blank" ? "fill_blank" : "choice");
      }

      let cleanText = normalizeMoeysFormulaText(
        String(q.text || q.question || `សំណួរទី ${idx + 1}`).trim()
      );
      cleanText = cleanText.replace(/^([០-៩0-9]+[\.\)]\s*|សំណួរទី\s*[០-៩0-9]+\s*[:៖\.]?\s*)/, "");

      if (category === "fill_blank" && !cleanText.includes("....") && !cleanText.includes("___")) {
        cleanText = `${cleanText} .............`;
      }

      const rawOptions = Array.isArray(q.options) ? q.options : [];
      let cleanOptions = rawOptions
        .map((opt: any) =>
          normalizeMoeysFormulaText(
            String(opt || "").trim().replace(/^([កខគឃA-Da-d1-4១-៤][\.\)]\s*)/, "")
          )
        )
        .filter((opt: string) => opt.length > 0);

      const solutionText = normalizeMoeysFormulaText(String(q.solutionStepByStep || "").trim());
      const explanationText = normalizeMoeysFormulaText(String(q.explanation || "").trim());
      const combinedSolution = [solutionText, explanationText].filter(Boolean).join("\n");

      let correctIndex = typeof q.correctIndex === "number" && q.correctIndex >= 0 ? q.correctIndex : 0;

      if (category === "theory" || category === "exercise") {
        if (cleanOptions.length === 0) {
          cleanOptions = [combinedSolution || "ចម្លើយគំរូតាមស្តង់ដារក្រសួងអប់រំ យុវជន និងកីឡា"];
        } else if (cleanOptions.length === 1 && combinedSolution && cleanOptions[0].length < combinedSolution.length) {
          cleanOptions[0] = combinedSolution;
        }
        correctIndex = 0;
      } else if (category === "matching") {
        while (cleanOptions.length < 4) {
          const pos = cleanOptions.length;
          cleanOptions.push(pos < 2 ? `ធាតុជួរ A ទី ${pos + 1}` : `ធាតុជួរ B ទី ${pos - 1}`);
        }
        cleanOptions = cleanOptions.slice(0, 4);
        correctIndex = 0;
      } else if (questionType === "true_false" && !categoryCounts) {
        cleanOptions = ["ត្រូវ", "ខុស"];
        if (correctIndex > 1) correctIndex = 0;
      } else {
        while (cleanOptions.length < 4) {
          cleanOptions.push(`ជម្រើសទី ${cleanOptions.length + 1}`);
        }
        if (cleanOptions.length > 4) {
          cleanOptions = cleanOptions.slice(0, 4);
        }
        if (correctIndex >= cleanOptions.length) {
          correctIndex = 0;
        }
      }

      const defaultPoints =
        category === "exercise" ? 10 : category === "theory" ? 5 : category === "matching" ? 4 : points || 2;

      return {
        ...q,
        text: cleanText,
        question: cleanText,
        options: cleanOptions,
        correctIndex,
        questionType: questionType || "general",
        category,
        grade: grade || q.grade || "",
        subject: subject || q.subject || "",
        chapter: chapter || q.chapter || "",
        lesson: lesson || q.lesson || "",
        topic: topic || q.topic || "",
        points: typeof q.points === "number" && q.points > 0 ? q.points : defaultPoints,
        bloomLevel: q.bloomLevel || "apply",
        difficulty: q.difficulty || difficulty || "medium",
        explanation:
          explanationText ||
          solutionText ||
          (category === "matching" ? "១ ➔ ក, ២ ➔ ខ" : "ចម្លើយត្រឹមត្រូវតាមខ្លឹមសារមេរៀន"),
        solutionStepByStep: solutionText || explanationText || cleanOptions[correctIndex] || "",
      };
    });

    return { status: 200, payload: { questions: mappedQuestions } };
  } catch (error: any) {
    console.error("Error generating questions from Gemini API:", error);
    const formatted = formatGeminiError(error);
    return { status: formatted.statusCode, payload: { error: formatted.message } };
  }
}

// =========================================================================
// 2. GENERATE 5-STEP LESSON PLAN HANDLER
// =========================================================================

export async function handleGenerateLessonPlan(body: any): Promise<{ status: number; payload: any }> {
  const {
    subject = "រូបវិទ្យា",
    grade = "ថ្នាក់ទី ៩",
    chapter = "",
    lessonTitle = "ច្បាប់អូម",
    duration = "៥០ នាទី",
    schoolName = "ក្រសួងអប់រំ យុវជន និងកីឡា",
    teacherName = "លោកគ្រូ / អ្នកគ្រូ",
    extraInstructions = "",
  } = body || {};

  let activeAi: GoogleGenAI;
  try {
    activeAi = createGeminiClient();
  } catch (err: any) {
    return { status: err?.statusCode || 500, payload: { error: err?.message } };
  }

  const prompt = `អ្នកជាអ្នកជំនាញរៀបចំកិច្ចតែងការបង្រៀនគរុកោសល្យខ្មែរ (MoEYS Standard Lesson Plan Expert) ប្រចាំប្រទេសកម្ពុជា។
សូមរៀបចំកិច្ចតែងការបង្រៀនស្តង់ដារ ៥ ជំហាន ឱ្យបានលម្អិត ត្រឹមត្រូវ និងទាក់ទាញបំផុត ដូចខាងក្រោម៖

ព័ត៌មានមេរៀន៖
- សាលារៀន៖ ${schoolName}
- មុខវិជ្ជា៖ ${subject}
- ថ្នាក់ទី៖ ${grade}
- ជំពូក៖ ${chapter || "ជំពូកពាក់ព័ន្ធ"}
- ចំណងជើងមេរៀន៖ ${lessonTitle}
- រយៈពេល៖ ${duration}
- គ្រូបង្រៀន៖ ${teacherName}
${extraInstructions ? `- សេចក្តីណែនាំបន្ថែម៖ ${extraInstructions}` : ""}

រូបមន្តស្តង់ដារ MoEYS (រូបវិទ្យាសីតុណ្ហភាព)៖ ត្រូវប្រើតែ T = t + 273, t = T - 273, F = 1.8t + 32, t = (F - 32) / 1.8 (ហាមប្រើ T(K), T(°C), T(°F))។

សូមបង្កើតជាទម្រង់ JSON ត្រឹមត្រូវ 100% តាមរចនាសម្ព័ន្ធខាងក្រោម (ជាភាសាខ្មែរទាំងអស់ ហាមសរសេរអក្សរឡាតាំង លើកលែងរូបមន្ត ឬពាក្យបច្ចេកទេស)៖
{
  "title": "កិច្ចតែងការបង្រៀន៖ ${lessonTitle}",
  "objectives": {
    "knowledge": ["ចំណេះដឹងទី១...", "ចំណេះដឹងទី២..."],
    "skills": ["បំណិនទី១...", "បំណិនទី២..."],
    "attitude": ["ឥរិយាបថទី១...", "ឥរិយាបថទី២..."]
  },
  "teachingAids": {
    "teacher": "សម្ភារឧបទេសគ្រូ (សៀវភៅពុម្ព, ស្លាយ, ឧបករណ៍ពិសោធន៍...)",
    "student": "សម្ភារឧបទេសសិស្ស (សៀវភៅសរសេរ, ប៊ិច, បន្ទាត់...)"
  },
  "steps": {
    "step1Admin": { "teacherActivity": "...", "studentActivity": "...", "duration": "៥ នាទី" },
    "step2Review": { "teacherActivity": "...", "content": "...", "studentActivity": "...", "duration": "៥ នាទី" },
    "step3NewLesson": { "teacherActivity": "...", "content": "...", "studentActivity": "...", "duration": "២៥ នាទី" },
    "step4Strengthen": { "teacherActivity": "...", "content": "...", "studentActivity": "...", "duration": "១០ នាទី" },
    "step5Homework": { "teacherActivity": "...", "content": "...", "studentActivity": "...", "duration": "៥ នាទី" }
  },
  "evaluation": "ការវាយតម្លៃលទ្ធផលការបង្រៀនរំពឹងទុក...",
  "selfReflection": "ការកែលម្អផ្ទាល់ខ្លួនសម្រាប់ម៉ោងបង្រៀនបន្ទាប់..."
}`;

  try {
    const modelsToTry = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let rawText = "";
    let lastError: any = null;

    for (const modelName of modelsToTry) {
      try {
        const thinkingConfig = getModelThinkingConfig(modelName);
        const result = await activeAi.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            ...(thinkingConfig ? { thinkingConfig } : {}),
            responseMimeType: "application/json",
          },
        });
        rawText = result.text || "";
        if (rawText.trim()) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!rawText.trim()) {
      const formatted = formatGeminiError(lastError);
      return { status: formatted.statusCode, payload: { error: formatted.message } };
    }

    const parsed: any = cleanAndParseJson(rawText, null);
    if (!parsed || typeof parsed !== "object") {
      return { status: 500, payload: { error: "Unable to parse generated lesson plan JSON" } };
    }

    const toStrArray = (val: any, fallback: string): string[] => {
      if (Array.isArray(val)) return val.map((item) => String(item || "").trim()).filter(Boolean);
      if (typeof val === "string" && val.trim()) return [val.trim()];
      return [fallback];
    };

    const normalizeStep = (step: any, defaultDuration: string) => ({
      teacherActivity: String(step?.teacherActivity || ""),
      content: String(step?.content || ""),
      studentActivity: String(step?.studentActivity || ""),
      duration: String(step?.duration || defaultDuration),
    });

    const safePlan = {
      title: String(parsed.title || `កិច្ចតែងការបង្រៀន៖ ${lessonTitle}`),
      objectives: {
        knowledge: toStrArray(parsed.objectives?.knowledge, `ប្រាប់បានពីខ្លឹមសារសំខាន់នៃមេរៀន ${lessonTitle}`),
        skills: toStrArray(
          parsed.objectives?.skills || parsed.objectives?.skill,
          `អនុវត្ត និងដោះស្រាយលំហាត់ក្នុងមេរៀន ${lessonTitle} បានត្រឹមត្រូវ`
        ),
        attitude: toStrArray(parsed.objectives?.attitude, "មានស្មារតីយកចិត្តទុកដាក់ និងសហការល្អក្នុងការសិក្សា"),
      },
      teachingAids: {
        teacher: String(
          parsed.teachingAids?.teacher || parsed.teachingAids?.teacherRefs || `សៀវភៅសិក្សាគោលមុខវិជ្ជា ${subject} ${grade}`
        ),
        student: String(
          parsed.teachingAids?.student || parsed.teachingAids?.materials || "សៀវភៅសិក្សាគោល សៀវភៅសរសេរ និងសម្ភារៈសិក្សា"
        ),
      },
      steps: {
        step1Admin: normalizeStep(parsed.steps?.step1Admin || parsed.steps?.step1, "៥ នាទី"),
        step2Review: normalizeStep(parsed.steps?.step2Review || parsed.steps?.step2, "៥ នាទី"),
        step3NewLesson: normalizeStep(parsed.steps?.step3NewLesson || parsed.steps?.step3, "២៥ នាទី"),
        step4Strengthen: normalizeStep(parsed.steps?.step4Strengthen || parsed.steps?.step4, "១០ នាទី"),
        step5Homework: normalizeStep(parsed.steps?.step5Homework || parsed.steps?.step5, "៥ នាទី"),
      },
      evaluation: String(parsed.evaluation || "សិស្សយល់ដឹង និងធ្វើលំហាត់បានត្រឹមត្រូវតាមវត្ថុបំណងមេរៀន។"),
      selfReflection: String(parsed.selfReflection || "ពិនិត្យ និងជួយបំប៉នសិស្សដែលរៀនយឺតនៅម៉ោងបន្ទាប់។"),
    };

    return { status: 200, payload: safePlan };
  } catch (error: any) {
    console.error("Error generating lesson plan:", error);
    const formatted = formatGeminiError(error);
    return { status: formatted.statusCode, payload: { error: formatted.message } };
  }
}

// =========================================================================
// 3. GENERATE LESSON ARTICLE & SUMMARY HANDLER
// =========================================================================

export async function handleGenerateLessonArticle(body: any): Promise<{ status: number; payload: any }> {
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
    schoolName = "ក្រសួងអប់រំ យុវជន និងកីឡា",
    teacherName = "លោកគ្រូ / អ្នកគ្រូ",
  } = body || {};

  let activeAi: GoogleGenAI;
  try {
    activeAi = createGeminiClient();
  } catch (err: any) {
    return { status: err?.statusCode || 500, payload: { error: err?.message } };
  }

  const hasText = lessonText && String(lessonText).trim().length > 0;
  const hasImages = Array.isArray(images) && images.length > 0;
  const hasPdfs = Array.isArray(pdfs) && pdfs.length > 0;
  const hasOffice = Array.isArray(officeFiles) && officeFiles.length > 0;

  if (!hasText && !hasImages && !hasPdfs && !hasOffice && !lessonTitle && !subject) {
    return {
      status: 400,
      payload: { error: "សូមបញ្ចូលចំណងជើងមេរៀន ខ្លឹមសារ ឬឯកសារ (រូបភាព/PDF/Word) ជាមុនសិន" },
    };
  }

  const extractedOfficeText = hasOffice ? await extractOfficeFilesText(officeFiles) : "";

  const masterPromptText = `
# SYSTEM IDENTITY & ROLE:
អ្នកគឺជា "AI MoEYS Curriculum Lesson Content & Teaching Expert" (អ្នកឯកទេសសរសេរអត្ថបទមេរៀនបង្រៀន និងសង្ខេបមេរៀន ស្របតាមកម្មវិធីសិក្សាថ្មីរបស់ក្រសួងអប់រំ យុវជន និងកីឡាកម្ពុជា)។

# ព័ត៌មានមេរៀន (LESSON CONTEXT):
- គ្រឹះស្ថានសិក្សា / សាលារៀន៖ ${schoolName}
- គ្រូបង្រៀន៖ ${teacherName}
- មុខវិជ្ជា៖ ${subject}
- ថ្នាក់ទី៖ ${grade}
- ជំពូក៖ ${chapter || "ជំពូកពាក់ព័ន្ធ"}
- ចំណងជើងមេរៀន / ប្រធានបទ៖ ${lessonTitle || "មេរៀនប្រចាំថ្នាក់"}
${customInstructions ? `- ការណែនាំបន្ថែមពិសេសពីគ្រូ៖ ${customInstructions}` : ""}
- រូបមន្តសីតុណ្ហភាពផ្លូវការ MoEYS៖ ត្រូវប្រើតែ T = t + 273, t = T - 273, F = 1.8t + 32, t = (F - 32) / 1.8 (ហាមប្រើ T(K), T(°C), T(°F))។

# ទម្រង់លទ្ធផល (OUTPUT FORMAT - JSON STRICT):
{
  "title": "ចំណងជើងមេរៀនផ្លូវការ",
  "subject": "${subject}",
  "grade": "${grade}",
  "chapter": "${chapter || "ជំពូកពាក់ព័ន្ធ"}",
  "objectives": {
    "knowledge": ["ចំណេះដឹងទី១...", "ចំណេះដឹងទី២..."],
    "skills": ["បំណិនទី១...", "បំណិនទី២..."],
    "attitude": ["ឥរិយាបថទី១...", "ឥរិយាបថទី២..."]
  },
  "introduction": "សេចក្តីផ្តើមទាក់ទាញចំណាប់អារម្មណ៍...",
  "detailedContent": "អត្ថបទមេរៀនលម្អិតជាទម្រង់ Markdown...",
  "summaryContent": "ខ្លឹមសារមេរៀនសង្ខេបនៅខាងក្រោយជាទម្រង់ Markdown...",
  "keyTakeaways": ["ចំណុចគន្លឹះទី១...", "ចំណុចគន្លឹះទី២..."],
  "exercises": [
    { "question": "សំណួរ ឬលំហាត់ទី១...", "answerOrSolution": "ចម្លើយលម្អិត...", "points": 2 }
  ]
}`;

  const parts: any[] = [{ text: masterPromptText }];

  if (hasText || extractedOfficeText.trim()) {
    let textMaterial = "";
    if (hasText) textMaterial += `\n[Input Lesson Text Notes]:\n${lessonText}\n\n`;
    if (extractedOfficeText.trim()) textMaterial += `\n[Extracted Material from Uploaded Documents]:\n${extractedOfficeText}\n`;
    parts.push({ text: textMaterial });
  }

  if (hasImages) {
    images.forEach((img: { mimeType: string; data: string }) => {
      let base64 = img.data || "";
      if (base64.includes(";base64,")) base64 = base64.split(";base64,").pop() || "";
      if (base64) parts.push({ inlineData: { mimeType: img.mimeType || "image/jpeg", data: base64 } });
    });
  }

  if (hasPdfs) {
    pdfs.forEach((pdf: { mimeType: string; data: string }) => {
      let base64 = pdf.data || "";
      if (base64.includes(";base64,")) base64 = base64.split(";base64,").pop() || "";
      if (base64) parts.push({ inlineData: { mimeType: "application/pdf", data: base64 } });
    });
  }

  try {
    const modelsToTry = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let rawText = "";
    let lastError: any = null;

    const contentsPayload = parts.length === 1 ? masterPromptText : { parts };

    for (const modelName of modelsToTry) {
      try {
        const thinkingConfig = getModelThinkingConfig(modelName);
        const result = await activeAi.models.generateContent({
          model: modelName,
          contents: contentsPayload,
          config: {
            ...(thinkingConfig ? { thinkingConfig } : {}),
            responseMimeType: "application/json",
          },
        });
        rawText = result.text || "";
        if (rawText.trim()) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!rawText.trim()) {
      const formatted = formatGeminiError(lastError);
      return { status: formatted.statusCode, payload: { error: formatted.message } };
    }

    const parsed: any = cleanAndParseJson(rawText, null);
    if (!parsed || typeof parsed !== "object") {
      return { status: 500, payload: { error: "Unable to parse generated lesson article JSON" } };
    }

    const toStrArray = (val: any): string[] => {
      if (Array.isArray(val)) return val.map((item) => String(item || "").trim()).filter(Boolean);
      if (typeof val === "string" && val.trim()) return [val.trim()];
      return [];
    };

    const safeArticle = {
      title: String(parsed.title || lessonTitle || "មេរៀនប្រចាំថ្នាក់"),
      subject: String(parsed.subject || subject || ""),
      grade: String(parsed.grade || grade || ""),
      chapter: String(parsed.chapter || chapter || ""),
      objectives: {
        knowledge: toStrArray(parsed.objectives?.knowledge),
        skills: toStrArray(parsed.objectives?.skills || parsed.objectives?.skill),
        attitude: toStrArray(parsed.objectives?.attitude),
      },
      introduction: String(parsed.introduction || ""),
      detailedContent: String(parsed.detailedContent || ""),
      summaryContent: String(parsed.summaryContent || ""),
      keyTakeaways: toStrArray(parsed.keyTakeaways),
      exercises: Array.isArray(parsed.exercises)
        ? parsed.exercises.map((ex: any) => ({
            question: String(ex?.question || ""),
            answerOrSolution: String(ex?.answerOrSolution || ex?.answer || ""),
            points: typeof ex?.points === "number" ? ex.points : 2,
          }))
        : [],
    };

    return { status: 200, payload: safeArticle };
  } catch (error: any) {
    console.error("Error generating lesson article:", error);
    const formatted = formatGeminiError(error);
    return { status: formatted.statusCode, payload: { error: formatted.message } };
  }
}
