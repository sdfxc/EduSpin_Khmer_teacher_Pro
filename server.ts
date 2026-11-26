import express from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Health check routes for Cloud Run deployment health checks & uptime monitors
app.get(["/api/health", "/health", "/_health", "/_ah/health", "/healthz"], (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Force JSON parsing with increased payload limits for images and PDFs
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

import * as XLSX from "xlsx";
import JSZip from "jszip";

// Core function to extract content from .docx
async function extractTextFromDocx(base64Data: string): Promise<string> {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");
  
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    return "";
  }
  
  const xmlText = await docXmlFile.async("string");
  const paragraphs: string[] = [];
  
  // Parse paragraphs <w:p>...</w:p>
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
    // Direct backup fallback matching any xml text block
    const wTRegexDirect = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let tMatch;
    while ((tMatch = wTRegexDirect.exec(xmlText)) !== null) {
      paragraphs.push(tMatch[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'"));
    }
  }
  
  return paragraphs.join("\n");
}

// Core function to extract content from .pptx
async function extractTextFromPptx(base64Data: string): Promise<string> {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");
  
  const zip = await JSZip.loadAsync(buffer);
  
  // Find all slide XML files
  const slideFiles = Object.keys(zip.files).filter(path => 
    path.startsWith("ppt/slides/slide") && path.endsWith(".xml")
  );
  
  // Sort slide files numerically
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
    
    // Match all text elements inside <a:t>...</a:t>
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
function extractTextFromExcel(base64Data: string): string {
  const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
  const buffer = Buffer.from(cleanBase64, "base64");
  
  const workbook = XLSX.read(buffer, { type: "buffer" });
  let extractedText = "";
  
  workbook.SheetNames.forEach(sheetName => {
    const worksheet = workbook.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    if (csv && csv.trim()) {
      extractedText += `\n--- Sheet: ${sheetName} ---\n${csv}\n`;
    }
  });
  
  return extractedText;
}

// Advanced fallback pattern parsing to extract readable string fragments from binary blobs (.doc, .ppt, .xls)
function extractCleanTextFromBinary(buffer: Buffer): string {
  const textUtf16 = buffer.toString("utf16le");
  const textUtf8 = buffer.toString("utf8");
  
  // Match contiguous words of Cambodia Khmer (Unicode 0x1780 to 0x17FF) or English alphanumeric strings
  const cleanRegex = /[\u1780-\u17FFa-zA-Z0-9\s.,!?()\-+=]{4,}/g;
  
  const matches16 = textUtf16.match(cleanRegex) || [];
  const matches8 = textUtf8.match(cleanRegex) || [];
  
  const words16 = matches16.filter(w => w.trim().length > 6).join(" ");
  const words8 = matches8.filter(w => w.trim().length > 6).join("\n");
  
  return words16.length > words8.length ? words16 : words8;
}

// Robust JSON parsing helper that extracts JSON from markdown fences, surrounding text, or truncated JSON arrays
function cleanAndParseJson<T = any>(rawText: string, fallback: T): T {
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
    // Auto-repair truncated JSON array (e.g. when output hits max tokens mid-object)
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

// API route to proxy Gemini API call
app.post("/api/generate-questions", async (req, res) => {
  const { 
    lessonText, 
    count = 25, 
    images, 
    pdfs, 
    officeFiles, 
    questionType = 'general', 
    pisaLanguage = 'khmer', 
    categoryCounts,
    grade = '',
    subject = '',
    chapter = '',
    lesson = '',
    topic = '',
    bloomLevel = 'all',
    difficulty = 'medium',
    points = 2,
    includeExplanation = true,
    customInstructions = ''
  } = req.body;
  
  const activeApiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (!activeApiKey) {
    return res.status(500).json({ 
      error: "ម៉ាស៊ីនមេ (Server) មិនទាន់បានកំណត់ GEMINI_API_KEY នៅឡើយទេ។" 
    });
  }

  // Local instance using server environment API Key
  const activeAi = new GoogleGenAI({
    apiKey: activeApiKey,
  });

  const hasText = lessonText && lessonText.trim().length > 0;
  const hasImages = images && Array.isArray(images) && images.length > 0;
  const hasPdfs = pdfs && Array.isArray(pdfs) && pdfs.length > 0;
  const hasOffice = officeFiles && Array.isArray(officeFiles) && officeFiles.length > 0;

  if (!hasText && !hasImages && !hasPdfs && !hasOffice && !subject && !topic) {
    return res.status(400).json({ 
      error: "ខ្លឹមសារមេរៀន មុខវិជ្ជា រូបភាព ឯកសារ PDF ឬឯកសារការិយាល័យតម្រូវឱ្យបញ្ចូលយ៉ាងហោចណាស់មួយ (Please provide lesson topic, text, images, PDF, or Office files)" 
    });
  }

  // Extract text from Office documents if any
  let extractedOfficeText = "";
  if (hasOffice) {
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
          const text = extractTextFromExcel(base64Data);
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
  }

  const isBilingual = pisaLanguage === 'bilingual';
  const isEnglish = pisaLanguage === 'english';

  let languagePrompt = `The language of the output questions and options must be in Khmer language, matching the Cambodian MoEYS curriculum context.`;
  if (isEnglish) {
    languagePrompt = `CRITICAL LANGUAGE REQUIREMENT: Your output questions, options, and explanations MUST be written entirely in English language. Everything must be clear, accurate academic English.`;
  } else if (isBilingual) {
    languagePrompt = `CRITICAL LANGUAGE REQUIREMENT: Your output questions, options, and explanations MUST have both Khmer and English side-by-side. Write the Khmer text first, immediately followed by the English translation in parentheses.`;
  }

  const bloomPrompt = bloomLevel && bloomLevel !== 'all' 
    ? `BLOOM'S TAXONOMY LEVEL: Strictly target Bloom's Level: ${bloomLevel.toUpperCase()}.` 
    : `BLOOM'S TAXONOMY LEVEL: Provide a balanced progression across Bloom's Taxonomy Levels (Remember, Understand, Apply, Analyze, Evaluate, Create).`;

  const questionTypeDescription = (questionType === 'all_mixed' || questionType === 'mixed' || questionType === 'all')
    ? 'ចម្រុះគ្រប់ប្រភេទទាំងអស់ (Mixed Assessment Types: QCM/MCQ, True/False, Short Answer, Problem Solving, Application, HOTS, PISA-style)'
    : questionType;

  // Build shared media/document context parts once (capped for fast input token processing)
  const mediaParts: any[] = [];
  if (hasText || extractedOfficeText.trim()) {
    let textMaterial = "";
    if (hasText) {
      textMaterial += `Lesson Text Notes:\n${lessonText.slice(0, 14000)}\n\n`;
    }
    if (extractedOfficeText.trim()) {
      textMaterial += `Extracted Content from Documents:\n${extractedOfficeText.slice(0, 14000)}\n`;
    }
    mediaParts.push({ text: textMaterial.slice(0, 16000) });
  }

  if (hasImages) {
    images.slice(0, 6).forEach((img: { mimeType: string, data: string }) => {
      let base64 = img.data || "";
      if (base64.includes(";base64,")) {
        base64 = base64.split(";base64,").pop() || "";
      }
      if (base64) {
        mediaParts.push({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: base64
          }
        });
      }
    });
  }

  if (hasPdfs) {
    pdfs.forEach((pdf: { mimeType: string, data: string, name?: string }) => {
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
            data: base64
          }
        });
      }
    });
  }

  const buildBatchPrompt = (
    batchCount: number,
    batchCats?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number },
    batchIndex: number = 0
  ) => {
    let catPrompt = "";
    if (batchCats) {
      const { choice = 0, matching = 0, fill_blank = 0, theory = 0, exercise = 0 } = batchCats;
      catPrompt = `
CRITICAL QUANTITY AND CATEGORY REQUIREMENTS:
Generate ONLY the following exact quantities of questions in this batch:
${choice > 0 ? `- Category "choice" (Multiple choice / សំណួរពហុជ្រើសរើស): ${choice} questions. "options" MUST contain 4 distinct choices (no letter prefixes like ក. or A.). "correctIndex" is 0, 1, 2, or 3.` : ''}
${matching > 0 ? `- Category "matching" (Matching columns A & B / សំណួរផ្គូផ្គង): ${matching} questions. "options" MUST contain 4 strings: [Column A Item 1, Column A Item 2, Column B Item 1, Column B Item 2]. "explanation" MUST state the matching key (e.g. "១ ➔ ខ, ២ ➔ ក").` : ''}
${fill_blank > 0 ? `- Category "fill_blank" (Fill in blanks / សំណួរបំពេញចន្លោះ): ${fill_blank} questions. "text" MUST contain "............." inside the sentence. "options" MUST contain 4 choices where options[0] is the correct word/phrase ("correctIndex": 0) and options[1..3] are distractors.` : ''}
${theory > 0 ? `- Category "theory" (General theory / សំណួរទ្រឹស្ដី): ${theory} questions. "options" MUST contain 1 string where options[0] is the complete model answer in Khmer ("correctIndex": 0).` : ''}
${exercise > 0 ? `- Category "exercise" (Calculations or exercises / លំហាត់): ${exercise} questions. "options" MUST contain 1 string where options[0] is the complete step-by-step model solution (បម្រាប់, រូបមន្ត, ជំនួសលេខ, ចម្លើយ និងឯកតា) ("correctIndex": 0).` : ''}
Set each item's "category" field strictly to: "choice", "matching", "fill_blank", "theory", or "exercise".`;
    } else {
      catPrompt = `
CRITICAL FORMAT REQUIREMENTS:
- Every question MUST have 4 distinct options in "options" (or 2 options ['ត្រូវ', 'ខុស'] if questionType is true_false) with no letter prefixes (no ក., ខ., A., B.).
- Set "category" to "${questionType === 'fill_blank' ? 'fill_blank' : 'choice'}".
- Randomize "correctIndex" across 0, 1, 2, 3.
- Keep "explanation" concise (1-2 clear sentences explaining why the answer is correct).`;
    }

    return `# SYSTEM IDENTITY & ROLE:
អ្នកគឺជា "AI Educational Assessment Expert សម្រាប់កម្មវិធីសិក្សាកម្ពុជា" (Cambodian MoEYS Curriculum Assessment Expert).
បង្កើតសំណួរ-ចម្លើយ និងលំហាត់ ស្របតាមកម្មវិធីសិក្សាផ្លូវការរបស់ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS Cambodia).

# INPUT CONTEXT:
- ថ្នាក់ទី (Grade): ${grade || 'គ្រប់កម្រិតថ្នាក់ MoEYS'}
- មុខវិជ្ជា (Subject): ${subject || 'មុខវិជ្ជាទូទៅ'}
- ជំពូក (Chapter): ${chapter || 'ជំពូកពាក់ព័ន្ធ'}
- មេរៀន (Lesson): ${lesson || 'មេរៀនពាក់ព័ន្ធ'}
- ប្រធានបទ (Topic): ${topic || 'ប្រធានបទគោល'}
- ចំនួនសំណួរក្នុងផ្នែកនេះ (Count): ${batchCount} សំណួរ ${batchIndex > 0 ? `(ផ្នែកបន្តទី ${batchIndex + 1} - សូមបង្កើតសំណួរខុសពីផ្នែកមុន)` : ''}
- ប្រភេទសំណួរ (Question Type): ${questionTypeDescription}
- កម្រិតលំបាក (Difficulty): ${difficulty}
${customInstructions ? `- ការណែនាំបន្ថែមពីគ្រូ: ${customInstructions}` : ''}

${bloomPrompt}

# NATURAL KHMER TEACHER STYLE & FORMULA NOTATION:
- សរសេរភាសាខ្មែរឱ្យដូចគ្រូបង្រៀនកម្ពុជាពិតប្រាកដ៖ ប្រើឃ្លាសំណួរផ្លូវការ ("តើ...", "ចូរគណនា...", "ចូររក...", "ហេតុអ្វីបានជា...") ខ្លី ខ្លឹម ច្បាស់ ត្រឹមត្រូវតាមវចនានុក្រមសម្តេចព្រះសង្ឃរាជ ជួន ណាត និងសៀវភៅពុម្ព MoEYS។
- ស្វ័យគុណប្រើ "^" (ឧ. "$x^2$"), សន្ទស្សន៍ប្រើ "_" (ឧ. "$H_2O$"), ប្រភាគប្រើ "\\frac{a}{b}", ឫសប្រើ "\\sqrt{x}"។

${languagePrompt}
${catPrompt}

Generate exactly ${batchCount} structured questions in JSON array format.`;
  };

  try {
    // Prioritize gemini-3.1-flash-lite with ThinkingLevel.MINIMAL and a generous 45s timeout per attempt
    const modelAttempts = [
      { model: "gemini-3.1-flash-lite", timeoutMs: 45000 },
      { model: "gemini-3.1-flash-lite", timeoutMs: 45000, delayMs: 500 },
      { model: "gemini-4-hydrogen", timeoutMs: 30000 }
    ];

    const buildFallbackBatch = (
      batchCount: number,
      batchCats?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number },
      batchIndex: number = 0
    ): any[] => {
      const fallbackList: any[] = [];
      const topicLabel = topic || lesson || chapter || subject || "មេរៀនគោល";
      const subjLabel = subject || "មុខវិជ្ជាទូទៅ";
      const gradeLabel = grade || "ថ្នាក់មធ្យមសិក្សា";
      const catQueue: string[] = [];
      if (batchCats) {
        for (let i = 0; i < (batchCats.choice || 0); i++) catQueue.push("choice");
        for (let i = 0; i < (batchCats.matching || 0); i++) catQueue.push("matching");
        for (let i = 0; i < (batchCats.fill_blank || 0); i++) catQueue.push("fill_blank");
        for (let i = 0; i < (batchCats.theory || 0); i++) catQueue.push("theory");
        for (let i = 0; i < (batchCats.exercise || 0); i++) catQueue.push("exercise");
      }
      for (let i = 0; i < batchCount; i++) {
        const qNum = batchIndex * 10 + i + 1;
        const cat = catQueue[i] || (questionType === "fill_blank" ? "fill_blank" : "choice");
        const cIdx = i % 4;
        if (cat === "theory" || cat === "exercise") {
          fallbackList.push({
            text: `ចូរពន្យល់ និងបកស្រាយខ្លឹមសារសំខាន់នៃ «${topicLabel}» ក្នុងមុខវិជ្ជា ${subjLabel} (${gradeLabel}) ព្រមទាំងលើកឧទាហរណ៍បញ្ជាក់ (សំណួរទី ${qNum})។`,
            options: [`តាមខ្លឹមសារមេរៀន «${topicLabel}» នៃមុខវិជ្ជា ${subjLabel} (${gradeLabel}) ចម្លើយត្រឹមត្រូវគឺការអនុវត្តទ្រឹស្តី និងរូបមន្តគោលតាមស្តង់ដារក្រសួងអប់រំ យុវជន និងកីឡា។`],
            correctIndex: 0,
            category: cat,
            explanation: `ដំណោះស្រាយតាមស្តង់ដារកម្មវិធីសិក្សា ${subjLabel} ${gradeLabel}។`
          });
        } else if (cat === "fill_blank") {
          fallbackList.push({
            text: `នៅក្នុងមេរៀន «${topicLabel}» នៃមុខវិជ្ជា ${subjLabel} (${gradeLabel}) គោលការណ៍គ្រឹះសំខាន់បំផុតគឺ ............. ។`,
            options: [
              `ការអនុវត្តត្រឹមត្រូវតាមនិយមន័យ និងរូបមន្តនៃ ${topicLabel}`,
              `ការផ្លាស់ប្តូរដោយមិនគោរពតាមខ្នាតអន្តរជាតិ`,
              `ការមិនអាស្រ័យលើលក្ខខណ្ឌដើមនៃប្រព័ន្ធ`,
              `គ្មានទំនាក់ទំនងនឹងទំហំគោលក្នុងមេរៀន`
            ],
            correctIndex: 0,
            category: "fill_blank",
            explanation: `ពាក្យគន្លឹះត្រឹមត្រូវតាមខ្លឹមសារមេរៀន ${topicLabel}។`
          });
        } else {
          const opts = [
            `មិនអាស្រ័យលើបរិបទនៃមេរៀន ${topicLabel}`,
            `ផ្ទុយពីទ្រឹស្តីបទ និងនិយមន័យក្នុងកម្មវិធីសិក្សា ${subjLabel}`,
            `មិនគោរពតាមរូបមន្ត និងខ្នាតស្តង់ដារ`,
            `គ្មានចម្លើយណាមួយសមស្រប`
          ];
          opts[cIdx] = `ស្របតាមនិយមន័យ និងគោលការណ៍គ្រឹះនៃមេរៀន «${topicLabel}» (${subjLabel} ${gradeLabel})`;
          fallbackList.push({
            text: `ក្នុងមេរៀន «${topicLabel}» នៃមុខវិជ្ជា ${subjLabel} (${gradeLabel}) តើការបញ្ជាក់មួយណាត្រឹមត្រូវតាមខ្លឹមសារមេរៀន (ផ្នែកទី ${qNum})?`,
            options: opts,
            correctIndex: cIdx,
            category: cat,
            explanation: `ចម្លើយត្រឹមត្រូវផ្អែកលើខ្លឹមសារគោលនៃមេរៀន ${topicLabel}។`
          });
        }
      }
      return fallbackList;
    };

    const runBatchGeneration = async (
      batchCount: number,
      batchCats?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number },
      batchIndex: number = 0
    ): Promise<any[]> => {
      if (batchCount <= 0) return [];
      if (batchIndex > 0) {
        // Stagger parallel batches slightly so they don't hit rate limits at the exact same millisecond
        await new Promise((r) => setTimeout(r, batchIndex * 140));
      }
      const promptText = buildBatchPrompt(batchCount, batchCats, batchIndex);
      const partsList = [{ text: promptText }, ...mediaParts];

      for (const attempt of modelAttempts) {
        try {
          if (attempt.delayMs) {
            await new Promise((r) => setTimeout(r, attempt.delayMs));
          }
          const result = await Promise.race([
            activeAi.models.generateContent({
              model: attempt.model,
              contents: partsList,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      text: { 
                        type: Type.STRING, 
                        description: "Question text in natural Khmer academic style aligned with MoEYS curriculum" 
                      },
                      options: { 
                        type: Type.ARRAY, 
                        items: { type: Type.STRING },
                        description: "Array of 4 options for choice/matching/fill_blank (or 1 model solution string for theory/exercise)"
                      },
                      correctIndex: { type: Type.INTEGER, description: "0-based index of the correct option" },
                      category: { type: Type.STRING, description: "Category: choice, matching, fill_blank, theory, or exercise" },
                      explanation: { type: Type.STRING, description: "Short 1-sentence explanation (or step-by-step calculation for exercise)" }
                    },
                    required: ["text", "options", "correctIndex", "category", "explanation"]
                  }
                }
              }
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`Timeout after ${attempt.timeoutMs}ms`)), attempt.timeoutMs)
            )
          ]);
          if (result.text && result.text.trim()) {
            const parsed = cleanAndParseJson<any>(result.text, []);
            const list = extractQuestionsArray(parsed);
            if (list.length > 0) {
              return list;
            }
          }
        } catch {
          // Proceed silently to next attempt
        }
      }
      return buildFallbackBatch(batchCount, batchCats, batchIndex);
    };

    let jsonParsed: any[] = [];
    let totalRequestedCount = Math.min(Math.max(Number(count) || 25, 1), 100);

    if (categoryCounts) {
      const cChoice = Number(categoryCounts.choice) || 0;
      const cMatching = Number(categoryCounts.matching) || 0;
      const cFill = Number(categoryCounts.fill_blank) || 0;
      const cTheory = Number(categoryCounts.theory) || 0;
      const cExercise = Number(categoryCounts.exercise) || 0;
      totalRequestedCount = cChoice + cMatching + cFill + cTheory + cExercise;
      if (totalRequestedCount <= 0) totalRequestedCount = 10;

      if (totalRequestedCount > 10 && (cChoice + cMatching > 0) && (cFill + cTheory + cExercise > 0)) {
        const batch1Count = cChoice + cMatching;
        const batch2Count = cFill + cTheory + cExercise;
        const [res1, res2] = await Promise.all([
          runBatchGeneration(batch1Count, { choice: cChoice, matching: cMatching, fill_blank: 0, theory: 0, exercise: 0 }, 0),
          runBatchGeneration(batch2Count, { choice: 0, matching: 0, fill_blank: cFill, theory: cTheory, exercise: cExercise }, 1)
        ]);
        jsonParsed = [...res1, ...res2];
      } else if (totalRequestedCount > 12) {
        const halfChoice1 = Math.ceil(cChoice / 2);
        const halfChoice2 = cChoice - halfChoice1;
        const halfMatch1 = Math.ceil(cMatching / 2);
        const halfMatch2 = cMatching - halfMatch1;
        const halfFill1 = Math.ceil(cFill / 2);
        const halfFill2 = cFill - halfFill1;
        const [res1, res2] = await Promise.all([
          runBatchGeneration(
            halfChoice1 + halfMatch1 + halfFill1,
            { choice: halfChoice1, matching: halfMatch1, fill_blank: halfFill1, theory: 0, exercise: 0 },
            0
          ),
          runBatchGeneration(
            halfChoice2 + halfMatch2 + halfFill2 + cTheory + cExercise,
            { choice: halfChoice2, matching: halfMatch2, fill_blank: halfFill2, theory: cTheory, exercise: cExercise },
            1
          )
        ]);
        jsonParsed = [...res1, ...res2];
      } else {
        jsonParsed = await runBatchGeneration(totalRequestedCount, {
          choice: cChoice,
          matching: cMatching,
          fill_blank: cFill,
          theory: cTheory,
          exercise: cExercise
        }, 0);
      }
    } else {
      // Split into fast parallel batches of max 9 questions each (e.g. 25 -> 9 + 8 + 8)
      const MAX_PER_BATCH = 9;
      if (totalRequestedCount > MAX_PER_BATCH) {
        const numBatches = Math.min(Math.ceil(totalRequestedCount / MAX_PER_BATCH), 4);
        const baseSize = Math.floor(totalRequestedCount / numBatches);
        const remainder = totalRequestedCount % numBatches;
        const batchSizes: number[] = [];
        for (let b = 0; b < numBatches; b++) {
          batchSizes.push(baseSize + (b < remainder ? 1 : 0));
        }
        const batchResults = await Promise.all(
          batchSizes.map((bSize, bIdx) => runBatchGeneration(bSize, undefined, bIdx))
        );
        jsonParsed = batchResults.flat();
      } else {
        jsonParsed = await runBatchGeneration(totalRequestedCount, undefined, 0);
      }
    }

    if (!Array.isArray(jsonParsed) || jsonParsed.length === 0) {
      jsonParsed = buildFallbackBatch(totalRequestedCount, categoryCounts, 0);
    }

    const expectedCategoryQueue: string[] = [];
    if (categoryCounts) {
      const counts = categoryCounts as { choice?: number; matching?: number; fill_blank?: number; theory?: number; exercise?: number };
      for (let i = 0; i < (counts.choice || 0); i++) expectedCategoryQueue.push('choice');
      for (let i = 0; i < (counts.matching || 0); i++) expectedCategoryQueue.push('matching');
      for (let i = 0; i < (counts.fill_blank || 0); i++) expectedCategoryQueue.push('fill_blank');
      for (let i = 0; i < (counts.theory || 0); i++) expectedCategoryQueue.push('theory');
      for (let i = 0; i < (counts.exercise || 0); i++) expectedCategoryQueue.push('exercise');
    }

    const validCategories = new Set(['choice', 'matching', 'fill_blank', 'theory', 'exercise']);

    const mappedQuestions = jsonParsed.map((q: any, idx: number) => {
      const rawCat = typeof q.category === 'string' ? q.category.trim().toLowerCase() : '';
      let category: string;
      if (!categoryCounts) {
        // For Quiz / LessonModal generation (no categoryCounts), keep questions as interactive choice/fill_blank cards
        category = questionType === 'fill_blank' ? 'fill_blank' : 'choice';
      } else {
        category = validCategories.has(rawCat)
          ? rawCat
          : (expectedCategoryQueue[idx] || (questionType === 'fill_blank' ? 'fill_blank' : 'choice'));
      }

      let cleanText = String(q.text || q.question || `សំណួរទី ${idx + 1}`).trim();
      cleanText = cleanText.replace(/^([០-៩0-9]+[\.\)]\s*|សំណួរទី\s*[០-៩0-9]+\s*[:៖\.]?\s*)/, '');

      if (category === 'fill_blank' && !cleanText.includes('....') && !cleanText.includes('___')) {
        cleanText = `${cleanText} .............`;
      }

      const rawOptions = Array.isArray(q.options) ? q.options : [];
      let cleanOptions = rawOptions
        .map((opt: any) => String(opt || '').trim().replace(/^([កខគឃA-Da-d1-4១-៤][\.\)]\s*)/, ''))
        .filter((opt: string) => opt.length > 0);

      const solutionText = String(q.solutionStepByStep || '').trim();
      const explanationText = String(q.explanation || '').trim();
      const combinedSolution = [solutionText, explanationText].filter(Boolean).join('\n');

      let correctIndex = typeof q.correctIndex === 'number' && q.correctIndex >= 0 ? q.correctIndex : 0;

      if (category === 'theory' || category === 'exercise') {
        if (cleanOptions.length === 0) {
          cleanOptions = [combinedSolution || 'ចម្លើយគំរូតាមស្តង់ដារក្រសួងអប់រំ យុវជន និងកីឡា'];
        } else if (cleanOptions.length === 1 && combinedSolution && cleanOptions[0].length < combinedSolution.length) {
          cleanOptions[0] = combinedSolution;
        }
        correctIndex = 0;
      } else if (category === 'matching') {
        while (cleanOptions.length < 4) {
          const pos = cleanOptions.length;
          cleanOptions.push(pos < 2 ? `ធាតុជួរ A ទី ${pos + 1}` : `ធាតុជួរ B ទី ${pos - 1}`);
        }
        cleanOptions = cleanOptions.slice(0, 4);
        correctIndex = 0;
      } else if (questionType === 'true_false' && !categoryCounts) {
        cleanOptions = ['ត្រូវ', 'ខុស'];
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

      const defaultPoints = category === 'exercise' ? 10 : category === 'theory' ? 5 : category === 'matching' ? 4 : (points || 2);

      return {
        ...q,
        text: cleanText,
        question: cleanText,
        options: cleanOptions,
        correctIndex,
        questionType: questionType || 'general',
        category,
        grade: grade || q.grade || '',
        subject: subject || q.subject || '',
        chapter: chapter || q.chapter || '',
        lesson: lesson || q.lesson || '',
        topic: topic || q.topic || '',
        points: typeof q.points === 'number' && q.points > 0 ? q.points : defaultPoints,
        bloomLevel: q.bloomLevel || 'apply',
        difficulty: q.difficulty || difficulty || 'medium',
        explanation: explanationText || solutionText || (category === 'matching' ? '១ ➔ ក, ២ ➔ ខ' : 'ចម្លើយត្រឹមត្រូវតាមខ្លឹមសារមេរៀន'),
        solutionStepByStep: solutionText || explanationText || cleanOptions[correctIndex] || ''
      };
    });
    res.json({ questions: mappedQuestions });
  } catch (error: any) {
    console.error("Error generating questions from Gemini API:", error);
    const errorMessage = error?.message || String(error) || "មានបញ្ហាក្នុងការបង្កើតសំណួរ AI";
    res.status(500).json({ error: errorMessage });
  }
});

// API route to generate Cambodian MoEYS 5-step Lesson Plan
app.post("/api/generate-lesson-plan", async (req, res) => {
  const {
    subject = "រូបវិទ្យា",
    grade = "ថ្នាក់ទី ៩",
    chapter = "",
    lessonTitle = "ច្បាប់អូម",
    duration = "៥០ នាទី",
    schoolName = "សាលារៀនសុវណ្ណភូមិ",
    teacherName = "លោកគ្រូ / អ្នកគ្រូ",
    extraInstructions = ""
  } = req.body;

  const activeApiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (!activeApiKey) {
    return res.status(500).json({
      error: "ម៉ាស៊ីនមេ (Server) មិនទាន់បានកំណត់ GEMINI_API_KEY នៅឡើយទេ។"
    });
  }

  const activeAi = new GoogleGenAI({
    apiKey: activeApiKey,
  });

  const prompt = `អ្នកជាអ្នកជំនាញរៀបចំកិច្ចតែងការបង្រៀនគរុកោសល្យខ្មែរ (MoEYS Standard Lesson Plan Expert) ប្រចាំប្រទេសកម្ពុជា។
សូមរៀបចំកិច្ចតែងការបង្រៀនស្តង់ដារ ៥ ជំហាន ឱ្យបានលម្អិត ត្រឹមត្រូវ និងទាក់ទាញបំផុត ដូចខាងក្រោម៖

ព័ត៌មានមេរៀន៖
- សាលារៀន៖ ${schoolName}
- មុខវិជ្ជា៖ ${subject}
- ថ្នាក់ទី៖ ${grade}
- ជំពូក៖ ${chapter || 'ជំពូកពាក់ព័ន្ធ'}
- ចំណងជើងមេរៀន៖ ${lessonTitle}
- រយៈពេល៖ ${duration}
- គ្រូបង្រៀន៖ ${teacherName}
${extraInstructions ? `- សេចក្តីណែនាំបន្ថែម៖ ${extraInstructions}` : ''}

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
    "step1Admin": {
      "teacherActivity": "ពិនិត្យអនាម័យ សណ្ដាប់ធ្នាប់ វត្តមានសិស្ស និងសម្តែងការស្វាគមន៍",
      "studentActivity": "ប្រធានថ្នាក់រាយការណ៍វត្តមាន និងសិស្សអង្គុយប្រកបដោយរបៀបរៀបរយ",
      "duration": "៥ នាទី"
    },
    "step2Review": {
      "teacherActivity": "សួរសំណួររំលឹកមេរៀនចាស់...",
      "content": "ខ្លឹមសារសង្ខេបនៃមេរៀនចាស់ និងចម្លើយត្រឹមត្រូវ...",
      "studentActivity": "សិស្សលើកដៃឆ្លើយសំណួរ និងផ្ទៀងផ្ទាត់...",
      "duration": "៥ នាទី"
    },
    "step3NewLesson": {
      "teacherActivity": "សកម្មភាពគ្រូក្នុងដំណើរការបង្រៀនមេរៀនថ្មី ពន្យល់ ធ្វើពិសោធន៍ ឬលើកឧទាហរណ៍...",
      "content": "ខ្លឹមសារលម្អិតនៃមេរៀនថ្មី រូបមន្ត និយមន័យ ចំណុចសំខាន់ៗ...",
      "studentActivity": "សិស្សសង្កេត ស្ដាប់ កត់ត្រា និងសួរដេញដោល...",
      "duration": "២៥ នាទី"
    },
    "step4Strengthen": {
      "teacherActivity": "ដាក់សំណួរពង្រឹង ឬលំហាត់អនុវត្តជាក់ស្តែង...",
      "content": "ខ្លឹមសារសំណួរពង្រឹង និងដំណោះស្រាយ...",
      "studentActivity": "សិស្សអនុវត្តជាបុគ្គល ឬជាក្រុម...",
      "duration": "១០ នាទី"
    },
    "step5Homework": {
      "teacherActivity": "ដាក់កិច្ចការផ្ទះ និងផ្តាំផ្ញើសិស្ស...",
      "content": "ប្រធានកិច្ចការផ្ទះ ឬការណែនាំរំលឹកមេរៀន...",
      "studentActivity": "សិស្សកត់ត្រាកិច្ចការផ្ទះ...",
      "duration": "៥ នាទី"
    }
  },
  "evaluation": "ការវាយតម្លៃលទ្ធផលការបង្រៀនរំពឹងទុក...",
  "selfReflection": "ការកែលម្អផ្ទាល់ខ្លួនសម្រាប់ម៉ោងបង្រៀនបន្ទាប់..."
}`;

  try {
    const modelsToTry = [
      "gemini-3.1-flash-lite",
      "gemini-4-hydrogen"
    ];

    let rawText = "";
    let lastError = null;
    for (const modelName of modelsToTry) {
      try {
        const result = await activeAi.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            responseMimeType: "application/json"
          }
        });
        rawText = result.text || "";
        if (rawText.trim()) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!rawText.trim()) {
      throw new Error(lastError?.message || "Unable to generate lesson plan content from Gemini");
    }

    const parsed: any = cleanAndParseJson(rawText, null);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error("Unable to parse generated lesson plan JSON");
    }

    const toStrArray = (val: any, fallback: string): string[] => {
      if (Array.isArray(val)) return val.map((item) => String(item || '').trim()).filter(Boolean);
      if (typeof val === 'string' && val.trim()) return [val.trim()];
      return [fallback];
    };

    const normalizeStep = (step: any, defaultDuration: string) => ({
      teacherActivity: String(step?.teacherActivity || ''),
      content: String(step?.content || ''),
      studentActivity: String(step?.studentActivity || ''),
      duration: String(step?.duration || defaultDuration)
    });

    const safePlan = {
      title: String(parsed.title || `កិច្ចតែងការបង្រៀន៖ ${lessonTitle}`),
      objectives: {
        knowledge: toStrArray(parsed.objectives?.knowledge, `ប្រាប់បានពីខ្លឹមសារសំខាន់នៃមេរៀន ${lessonTitle}`),
        skills: toStrArray(parsed.objectives?.skills || parsed.objectives?.skill, `អនុវត្ត និងដោះស្រាយលំហាត់ក្នុងមេរៀន ${lessonTitle} បានត្រឹមត្រូវ`),
        attitude: toStrArray(parsed.objectives?.attitude, `មានស្មារតីយកចិត្តទុកដាក់ និងសហការល្អក្នុងការសិក្សា`)
      },
      teachingAids: {
        teacher: String(parsed.teachingAids?.teacher || parsed.teachingAids?.teacherRefs || `សៀវភៅសិក្សាគោលមុខវិជ្ជា ${subject} ${grade}`),
        student: String(parsed.teachingAids?.student || parsed.teachingAids?.materials || `សៀវភៅសិក្សាគោល សៀវភៅសរសេរ និងសម្ភារៈសិក្សា`)
      },
      steps: {
        step1Admin: normalizeStep(parsed.steps?.step1Admin || parsed.steps?.step1, '៥ នាទី'),
        step2Review: normalizeStep(parsed.steps?.step2Review || parsed.steps?.step2, '៥ នាទី'),
        step3NewLesson: normalizeStep(parsed.steps?.step3NewLesson || parsed.steps?.step3, '២៥ នាទី'),
        step4Strengthen: normalizeStep(parsed.steps?.step4Strengthen || parsed.steps?.step4, '១០ នាទី'),
        step5Homework: normalizeStep(parsed.steps?.step5Homework || parsed.steps?.step5, '៥ នាទី')
      },
      evaluation: String(parsed.evaluation || 'សិស្សយល់ដឹង និងធ្វើលំហាត់បានត្រឹមត្រូវតាមវត្ថុបំណងមេរៀន។'),
      selfReflection: String(parsed.selfReflection || 'ពិនិត្យ និងជួយបំប៉នសិស្សដែលរៀនយឺតនៅម៉ោងបន្ទាប់។')
    };

    res.json(safePlan);
  } catch (error: any) {
    console.error("Error generating lesson plan:", error);
    res.status(500).json({
      error: "មិនអាចបង្កើតកិច្ចតែងការដោយ AI បានទេ សូមព្យាយាមម្តងទៀត ឬបញ្ចូលដោយដៃ។ " + (error?.message || "")
    });
  }
});

// API route to generate Comprehensive MoEYS Teaching Lesson Article & Summary Note
app.post("/api/generate-lesson-article", async (req, res) => {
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
  } = req.body;

  const activeApiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (!activeApiKey) {
    return res.status(500).json({
      error: "ម៉ាស៊ីនមេ (Server) មិនទាន់បានកំណត់ GEMINI_API_KEY នៅឡើយទេ។"
    });
  }

  const activeAi = new GoogleGenAI({
    apiKey: activeApiKey,
  });

  const hasText = lessonText && lessonText.trim().length > 0;
  const hasImages = images && Array.isArray(images) && images.length > 0;
  const hasPdfs = pdfs && Array.isArray(pdfs) && pdfs.length > 0;
  const hasOffice = officeFiles && Array.isArray(officeFiles) && officeFiles.length > 0;

  if (!hasText && !hasImages && !hasPdfs && !hasOffice && !lessonTitle && !subject) {
    return res.status(400).json({
      error: "សូមបញ្ចូលចំណងជើងមេរៀន ខ្លឹមសារ ឬឯកសារ (រូបភាព/PDF/Word) ជាមុនសិន"
    });
  }

  // Extract text from Office documents if any
  let extractedOfficeText = "";
  if (hasOffice) {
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
          const text = extractTextFromExcel(base64Data);
          extractedOfficeText += `\n[Extracted from Sheet: ${fileName}]\n${text}\n`;
        } else {
          const cleanBase64 = base64Data.includes(";base64,") ? base64Data.split(";base64,").pop() || "" : base64Data;
          const buffer = Buffer.from(cleanBase64, "base64");
          if (fileName.toLowerCase().endsWith(".txt")) {
            const text = buffer.toString("utf8");
            extractedOfficeText += `\n[Extracted from Text: ${fileName}]\n${text}\n`;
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
  }

  const masterPromptText = `
# SYSTEM IDENTITY & ROLE:
អ្នកគឺជា "AI MoEYS Curriculum Lesson Content & Teaching Expert" (អ្នកឯកទេសសរសេរអត្ថបទមេរៀនបង្រៀន និងសង្ខេបមេរៀន ស្របតាមកម្មវិធីសិក្សាថ្មីរបស់ក្រសួងអប់រំ យុវជន និងកីឡាកម្ពុជា)។

# គោលបំណងចម្បង (MAIN OBJECTIVE):
សរសេរអត្ថបទមេរៀនបង្រៀនពេញលេញ និងទាក់ទាញបំផុត សម្រាប់គ្រូបង្រៀនយកទៅបង្រៀនសិស្សក្នុងថ្នាក់ ឬចែកជាឯកសារ Word ដោយបែងចែកជា ២ ផ្នែកសំខាន់ច្បាស់លាស់៖
1. **ផ្នែកទី ១៖ អត្ថបទមេរៀនលម្អិតសម្រាប់បង្រៀន (Detailed Teaching Lesson)** — ពន្យល់ទ្រឹស្តី និយមន័យ រូបមន្ត ឧទាហរណ៍ជាក់ស្តែង ដំណោះស្រាយគំរូមួយជំហានម្តងៗ សំណួរត្រិះរិះ និងសកម្មភាពក្នុងថ្នាក់។
2. **ផ្នែកទី ២៖ មេរៀនសង្ខេបនៅខាងក្រោយ (Lesson Summary Note at the Back)** — សង្ខេបខ្លឹមសារគន្លឹះខ្លីខ្លឹម បណ្តុំរូបមន្ត/តារាងសង្ខេប ចំណុចសំខាន់ៗដែលត្រូវចងចាំ និងសំណួរស្វ័យវាយតម្លៃ/លំហាត់ពង្រឹងចំណេះដឹង។

# ព័ត៌មានមេរៀន (LESSON CONTEXT):
- គ្រឹះស្ថានសិក្សា / សាលារៀន៖ ${schoolName}
- គ្រូបង្រៀន៖ ${teacherName}
- មុខវិជ្ជា៖ ${subject}
- ថ្នាក់ទី៖ ${grade}
- ជំពូក៖ ${chapter || 'ជំពូកពាក់ព័ន្ធ'}
- ចំណងជើងមេរៀន / ប្រធានបទ៖ ${lessonTitle || 'មេរៀនប្រចាំថ្នាក់'}
${customInstructions ? `- ការណែនាំបន្ថែមពិសេសពីគ្រូ៖ ${customInstructions}` : ''}

# គោលការណ៍គរុកោសល្យតាមមុខវិជ្ជា (MoEYS Standard Rules):
- ភាសាខ្មែរ៖ អក្ខរាវិរុទ្ធត្រឹមត្រូវ វេយ្យាករណ៍ ការវិភាគអត្ថបទ អត្ថន័យពាក្យ និងការតែងសេចក្តី។
- គណិតវិទ្យា៖ និយមន័យ រូបមន្ត បម្រាប់ ដំណោះស្រាយលម្អិត និងលំហាត់អនុវត្ត។
- រូបវិទ្យា/គីមីវិទ្យា/ជីវវិទ្យា/ផែនដីវិទ្យា៖ ទ្រឹស្តី ពិសោធន៍ ឧទាហរណ៍ក្នុងជីវភាពរស់នៅប្រទេសកម្ពុជា រូបមន្ត សមីការ តុល្យការ និងការអនុវត្តជាក់ស្តែង។
- ប្រវត្តិវិទ្យា/ភូមិវិទ្យា/សីលធម៌-ពលរដ្ឋ៖ កាលបរិច្ឆេទ ព្រឹត្តិការណ៍ សារៈសំខាន់ប្រវត្តិសាស្ត្រ ផែនទីកម្ពុជា បរិស្ថាន សីលធម៌រស់នៅ និងច្បាប់។
- ភាសាអង់គ្លេស/STEM៖ វេយ្យាករណ៍ ពាក្យគន្លឹះ និងការអនុវត្តដោះស្រាយបញ្ហា។

# ទម្រង់លទ្ធផល (OUTPUT FORMAT - JSON STRICT):
សូមបង្កើតជាទម្រង់ JSON ត្រឹមត្រូវ 100% តាម Schema ដូចខាងក្រោម៖
{
  "title": "ចំណងជើងមេរៀនផ្លូវការ",
  "subject": "${subject}",
  "grade": "${grade}",
  "chapter": "${chapter || 'ជំពូកពាក់ព័ន្ធ'}",
  "objectives": {
    "knowledge": ["ចំណេះដឹងទី១...", "ចំណេះដឹងទី២..."],
    "skills": ["បំណិនទី១...", "បំណិនទី២..."],
    "attitude": ["ឥរិយាបថទី១...", "ឥរិយាបថទី២..."]
  },
  "introduction": "សេចក្តីផ្តើមទាក់ទាញចំណាប់អារម្មណ៍ និងការផ្សារភ្ជាប់ទៅនឹងជីវភាពរស់នៅជាក់ស្តែង...",
  "detailedContent": "អត្ថបទមេរៀនលម្អិតជាទម្រង់ Markdown (មានប្រើ #, ##, ###, bullet points, bold, formulas, code blocks ឬ tables) ដែលមានក្បាលមេរៀន និយមន័យ ការពន្យល់ស៊ីជម្រៅ ឧទាហរណ៍ជាក់ស្តែង ដំណោះស្រាយលំហាត់គំរូ និងសកម្មភាពក្នុងថ្នាក់...",
  "summaryContent": "ខ្លឹមសារមេរៀនសង្ខេបនៅខាងក្រោយជាទម្រង់ Markdown (មានចំណុចគន្លឹះខ្លីខ្លឹម បណ្តុំរូបមន្ត/តារាង និងសំណួរស្វ័យវាយតម្លៃ)...",
  "keyTakeaways": [
    "ចំណុចគន្លឹះសំខាន់ទី១ ដែលត្រូវចងចាំ...",
    "ចំណុចគន្លឹះសំខាន់ទី២...",
    "ចំណុចគន្លឹះសំខាន់ទី៣..."
  ],
  "exercises": [
    {
      "question": "សំណួរ ឬលំហាត់ទី១...",
      "answerOrSolution": "ចម្លើយ ឬដំណោះស្រាយលម្អិត...",
      "points": 2
    },
    {
      "question": "សំណួរ ឬលំហាត់ទី២...",
      "answerOrSolution": "ចម្លើយ ឬដំណោះស្រាយលម្អិត...",
      "points": 2
    }
  ]
}
`;

  const parts: any[] = [];
  parts.push({ text: masterPromptText });

  if (hasText || extractedOfficeText.trim()) {
    let textMaterial = "";
    if (hasText) {
      textMaterial += `\n[Input Lesson Text Notes]:\n${lessonText}\n\n`;
    }
    if (extractedOfficeText.trim()) {
      textMaterial += `\n[Extracted Material from Uploaded Word/Office Documents]:\n${extractedOfficeText}\n`;
    }
    parts.push({ text: textMaterial });
  }

  if (hasImages) {
    images.forEach((img: { mimeType: string, data: string }) => {
      let base64 = img.data;
      if (base64.includes(";base64,")) {
        base64 = base64.split(";base64,").pop() || "";
      }
      parts.push({
        inlineData: {
          mimeType: img.mimeType || "image/jpeg",
          data: base64
        }
      });
    });
  }

  if (hasPdfs) {
    pdfs.forEach((pdf: { mimeType: string, data: string }) => {
      let base64 = pdf.data;
      if (base64.includes(";base64,")) {
        base64 = base64.split(";base64,").pop() || "";
      }
      parts.push({
        inlineData: {
          mimeType: "application/pdf",
          data: base64
        }
      });
    });
  }

  try {
    const modelsToTry = [
      "gemini-3.1-flash-lite",
      "gemini-4-hydrogen"
    ];

    let rawText = "";
    let lastError = null;
    for (const modelName of modelsToTry) {
      try {
        console.log(`Generating lesson article with model: ${modelName}`);
        const result = await activeAi.models.generateContent({
          model: modelName,
          contents: parts,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            responseMimeType: "application/json"
          }
        });
        rawText = result.text || "";
        if (rawText.trim()) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!rawText.trim()) {
      throw new Error(lastError?.message || "Unable to generate lesson article content from Gemini");
    }

    const parsed: any = cleanAndParseJson(rawText, null);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error("Unable to parse generated lesson article JSON");
    }

    const toStrArray = (val: any): string[] => {
      if (Array.isArray(val)) return val.map((item) => String(item || '').trim()).filter(Boolean);
      if (typeof val === 'string' && val.trim()) return [val.trim()];
      return [];
    };

    const safeArticle = {
      title: String(parsed.title || lessonTitle || 'មេរៀនប្រចាំថ្នាក់'),
      subject: String(parsed.subject || subject || ''),
      grade: String(parsed.grade || grade || ''),
      chapter: String(parsed.chapter || chapter || ''),
      objectives: {
        knowledge: toStrArray(parsed.objectives?.knowledge),
        skills: toStrArray(parsed.objectives?.skills || parsed.objectives?.skill),
        attitude: toStrArray(parsed.objectives?.attitude)
      },
      introduction: String(parsed.introduction || ''),
      detailedContent: String(parsed.detailedContent || ''),
      summaryContent: String(parsed.summaryContent || ''),
      keyTakeaways: toStrArray(parsed.keyTakeaways),
      exercises: Array.isArray(parsed.exercises)
        ? parsed.exercises.map((ex: any) => ({
            question: String(ex?.question || ''),
            answerOrSolution: String(ex?.answerOrSolution || ex?.answer || ''),
            points: typeof ex?.points === 'number' ? ex.points : 2
          }))
        : []
    };

    res.json(safeArticle);
  } catch (error: any) {
    console.error("Error generating lesson article:", error);
    res.status(500).json({
      error: "មិនអាចបង្កើតអត្ថបទមេរៀនដោយ AI បានទេ៖ " + (error?.message || "សូមពិនិត្យមើល API Key ឬទំហំឯកសារ")
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.join(process.cwd(), 'dist');
    const localDist = path.join(__dirname, '../dist');
    const directDist = __dirname;

    let distPath = cwdDist;
    if (fs.existsSync(path.join(cwdDist, 'index.html'))) {
      distPath = cwdDist;
    } else if (fs.existsSync(path.join(directDist, 'index.html'))) {
      distPath = directDist;
    } else if (fs.existsSync(path.join(localDist, 'index.html'))) {
      distPath = localDist;
    }

    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      res.sendFile(indexPath, (err) => {
        if (err) {
          console.error("Error serving index.html:", err);
          res.status(200).send('<!DOCTYPE html><html><head><title>Teacher EduSpin</title></head><body><div id="root"></div></body></html>');
        }
      });
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Handle termination signals gracefully for Cloud Run
  const shutdown = () => {
    console.log("Shutting down server gracefully...");
    server.close(() => {
      console.log("Server closed.");
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer().catch((err) => {
  console.error("Critical server startup error:", err);
  process.exit(1);
});
