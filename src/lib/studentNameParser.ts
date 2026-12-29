export type ParsedStudentGender = 'ប្រុស' | 'ស្រី';
export type ParsedStudentStatus = 'ឆ្នើម' | 'សកម្ម' | 'កំពុងរីកចម្រើន' | 'គួរឲ្យបារម្ភ';

export interface ParsedStudentRow {
  name: string;
  gender: ParsedStudentGender;
  hasExplicitGender: boolean;
  status: ParsedStudentStatus;
}

const MALE_TOKENS = new Set([
  'ប្រុស',
  'ភេទប្រុស',
  'ប',
  'ប.',
  'm',
  'm.',
  'male',
  'boy',
  'man',
]);

const FEMALE_TOKENS = new Set([
  'ស្រី',
  'ភេទស្រី',
  'ស',
  'ស.',
  'f',
  'f.',
  'female',
  'girl',
  'woman',
]);

const HEADER_NAME_TOKENS = new Set([
  'ឈ្មោះ',
  'ឈ្មោះសិស្ស',
  'គោត្តនាម និងនាម',
  'គោត្តនាម-នាម',
  'នាម',
  'name',
  'student name',
  'full name',
]);

const HEADER_GENDER_TOKENS = new Set([
  'ភេទ',
  'gender',
  'sex',
]);

function matchGenderToken(token: string, allowSingleKhmerLetter = false): ParsedStudentGender | null {
  const cleaned = token
    .trim()
    .replace(/^[\(\[\{\-–—,:;\/|]+|[\)\]\}\-–—,:;\/|]+$/g, '')
    .trim()
    .toLowerCase();

  if (!cleaned) return null;
  if (!allowSingleKhmerLetter && (cleaned === 'ប' || cleaned === 'ប.' || cleaned === 'ស' || cleaned === 'ស.')) {
    return null;
  }
  if (MALE_TOKENS.has(cleaned)) return 'ប្រុស';
  if (FEMALE_TOKENS.has(cleaned)) return 'ស្រី';
  return null;
}

function guessGenderFromKhmerName(name: string): ParsedStudentGender {
  const lowerName = name.trim().toLowerCase();
  if (
    lowerName.includes('ស្រី') ||
    lowerName.includes('កញ្ញា') ||
    lowerName.endsWith('ណា') ||
    lowerName.endsWith('នី') ||
    lowerName.endsWith('លាភ') ||
    lowerName.endsWith('លីន') ||
    lowerName.endsWith('ទេវី') ||
    lowerName.endsWith('ម៉ា') ||
    lowerName.endsWith('ផល្លា') ||
    lowerName.endsWith('រ័ត្ន') ||
    lowerName.endsWith('ដាវី') ||
    lowerName.endsWith('នាង')
  ) {
    return 'ស្រី';
  }
  return 'ប្រុស';
}

function stripLeadingIndex(line: string): string {
  // Strip leading row numbers like "1.", "1)", "1-", "១.", "១)", "No. 1", "•", "-"
  return line
    .replace(/^\s*(?:No\.?\s*)?[0-9០-៩]+[\.\)\-:\s]+/i, '')
    .replace(/^\s*[•●▪◦\-\*]+\s+/, '')
    .trim();
}

function isIndexOnlyCell(cell: string): boolean {
  const t = cell.trim();
  return /^(?:No\.?\s*)?[0-9០-៩]+[\.\)\-:]?$/i.test(t);
}

/**
 * Parses a single pasted/typed student line that may contain both Name and Gender
 * separated by tabs, commas, pipes, parentheses, dashes, or spaces.
 * Examples:
 *   "កុសល រតនា\tប្រុស" -> { name: "កុសល រតនា", gender: "ប្រុស", hasExplicitGender: true }
 *   "សាន ស្រីរ័ត្ន ស្រី" -> { name: "សាន ស្រីរ័ត្ន", gender: "ស្រី", hasExplicitGender: true }
 *   "1\tសុខ ដារ៉ា\tM" -> { name: "សុខ ដារ៉ា", gender: "ប្រុស", hasExplicitGender: true }
 */
export function parseStudentLine(rawLine: string): ParsedStudentRow | null {
  const trimmed = rawLine.replace(/\r/g, '').trim();
  if (!trimmed) return null;

  let detectedGender: ParsedStudentGender | null = null;
  let namePart = '';

  // 1. Tab-separated columns (most common from Excel, Google Sheets, Word tables)
  if (trimmed.includes('\t')) {
    const rawCells = trimmed
      .split('\t')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);

    // Skip pure header rows like "ល.រ | ឈ្មោះ | ភេទ"
    if (
      rawCells.some((c) => HEADER_NAME_TOKENS.has(c.toLowerCase())) &&
      rawCells.some((c) => HEADER_GENDER_TOKENS.has(c.toLowerCase()))
    ) {
      return null;
    }

    const nameCells: string[] = [];
    for (let i = 0; i < rawCells.length; i++) {
      const cell = rawCells[i];
      if (i === 0 && isIndexOnlyCell(cell)) {
        continue;
      }
      const g = matchGenderToken(cell, true);
      if (g && !detectedGender && nameCells.length > 0) {
        detectedGender = g;
        continue;
      }
      // If gender already found, stop adding extra trailing columns (like score/class/notes)
      if (detectedGender) {
        break;
      }
      nameCells.push(cell);
    }

    namePart = nameCells.join(' ').replace(/\s+/g, ' ').trim();
  } else {
    // 2. Non-tab line: strip leading list numbering
    let working = stripLeadingIndex(trimmed);
    if (!working) return null;

    // Skip header row like "ឈ្មោះ, ភេទ"
    const lowerWorking = working.toLowerCase();
    if (HEADER_NAME_TOKENS.has(lowerWorking)) return null;

    // Check explicit delimiter separated gender at the end: comma, pipe, semicolon, slash, dash, or parentheses
    const delimitedMatch = working.match(
      /^(.+?)(?:\s*[,|;\/]\s*|\s+[-–—]\s*|\s*\(\s*)([^\(\),|;\/\-–—]+?)\s*\)?$/
    );
    if (delimitedMatch) {
      const candidateName = delimitedMatch[1].trim();
      const candidateGender = matchGenderToken(delimitedMatch[2], true);
      if (candidateName && candidateGender) {
        namePart = candidateName;
        detectedGender = candidateGender;
      }
    }

    // Check space-separated trailing gender word: e.g., "សាន ស្រីរ័ត្ន ស្រី" or "កុសល រតនា ប្រុស" or "Sok Dara M"
    if (!detectedGender) {
      const words = working.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        const lastWord = words[words.length - 1];
        const g = matchGenderToken(lastWord, false);
        if (g) {
          detectedGender = g;
          namePart = words.slice(0, -1).join(' ').trim();
        }
      }
    }

    if (!namePart) {
      namePart = working;
    }
  }

  // Final cleanup in case namePart still had a trailing gender word after tab cleanup (e.g. "កុសល រតនា ប្រុស\t")
  if (!detectedGender) {
    const words = namePart.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const g = matchGenderToken(words[words.length - 1], false);
      if (g) {
        detectedGender = g;
        namePart = words.slice(0, -1).join(' ').trim();
      }
    }
  }

  namePart = stripLeadingIndex(namePart).replace(/\s+/g, ' ').trim();
  if (!namePart) return null;

  return {
    name: namePart,
    gender: detectedGender || guessGenderFromKhmerName(namePart),
    hasExplicitGender: detectedGender !== null,
    status: 'សកម្ម',
  };
}

/**
 * Parses multi-line pasted text into clean student rows with auto-separated Name & Gender.
 */
export function parseBulkStudentText(text: string): ParsedStudentRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => parseStudentLine(line))
    .filter((row): row is ParsedStudentRow => row !== null);
}

/**
 * Cleans an existing student's display name so the wheel & student list never repeat
 * trailing gender labels ("ប្រុស", "ស្រី", "M", "F") inside the student's name text.
 */
export function cleanDisplayStudentName(rawName: string): {
  name: string;
  detectedGender: ParsedStudentGender | null;
} {
  const safeRaw = (rawName || '').trim();
  if (!safeRaw) return { name: '', detectedGender: null };

  const parsed = parseStudentLine(safeRaw);
  if (parsed && parsed.hasExplicitGender && parsed.name) {
    return { name: parsed.name, detectedGender: parsed.gender };
  }
  return { name: safeRaw.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim(), detectedGender: null };
}

/**
 * Grapheme-cluster-safe truncation for Khmer script so consonants, subscripts (្),
 * and dependent vowels are NEVER split or broken mid-cluster on narrow wheel slices.
 */
export function truncateKhmerSafe(text: string, maxUnits: number): string {
  const clean = text.trim();
  if (!clean || maxUnits <= 0) return clean;

  // Prefer native Intl.Segmenter for exact Unicode Khmer grapheme clusters
  try {
    const SegmenterCtor = (Intl as any)?.Segmenter;
    if (typeof SegmenterCtor === 'function') {
      const segmenter = new SegmenterCtor('km', { granularity: 'grapheme' });
      const clusters: string[] = [];
      for (const seg of segmenter.segment(clean)) {
        clusters.push(seg.segment);
      }
      if (clusters.length <= maxUnits) return clean;
      return `${clusters.slice(0, Math.max(1, maxUnits - 1)).join('').trimEnd()}…`;
    }
  } catch {
    // Fallback below for older Safari/Android WebViews
  }

  // Fallback cluster splitter preserving Khmer coeng (U+17D2) + following consonant + dependent vowels/signs (U+17B6–U+17DD)
  const clusters: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const code = ch.charCodeAt(0);
    const isKhmerCombining = (code >= 0x17b6 && code <= 0x17dd) || code === 0x200b || code === 0x200c || code === 0x200d;
    if (clusters.length > 0 && isKhmerCombining) {
      clusters[clusters.length - 1] += ch;
      // If coeng (U+17D2), also attach the following subscript consonant
      if (code === 0x17d2 && i + 1 < clean.length) {
        clusters[clusters.length - 1] += clean[i + 1];
        i++;
      }
    } else {
      clusters.push(ch);
    }
  }
  if (clusters.length <= maxUnits) return clean;
  return `${clusters.slice(0, Math.max(1, maxUnits - 1)).join('').trimEnd()}…`;
}
