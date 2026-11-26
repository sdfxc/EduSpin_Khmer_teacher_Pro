import { Student } from '../types';

interface StudentProfileMeta {
  avatarUrl?: string;
  gender?: 'ប្រុស' | 'ស្រី';
  studentId?: string;
  emoji?: string;
}

// In-memory registry of known student profile photos & metadata
const profileRegistry = new Map<string, StudentProfileMeta>();

// Custom user overrides saved in browser
const CUSTOM_PROFILES_KEY = 'khmer_teacher_student_profiles_registry';

/**
 * Normalizes Khmer text to improve matching accuracy across subtle vowel differences or spaces
 */
export function normalizeStudentName(name: string): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // remove zero-width spaces
    .replace(/\s+/g, ' ')
    .replace(/ស៊ាង/g, 'សាំង') // common alternate spelling for Kim Seang
    .replace(/សាំង/g, 'ស៊ាង'); // bi-directional match key
}

function getLookupKeys(name: string): string[] {
  if (!name) return [];
  const trimmed = name.trim();
  const normalized = normalizeStudentName(name);
  const keys = [trimmed, normalized];
  
  // also add specific variant
  if (trimmed.includes('សាំង')) {
    keys.push(trimmed.replace(/សាំង/g, 'ស៊ាង'));
  }
  if (trimmed.includes('ស៊ាង')) {
    keys.push(trimmed.replace(/ស៊ាង/g, 'សាំង'));
  }
  return Array.from(new Set(keys));
}

// Load custom profiles from localStorage
function loadSavedCustomProfiles(): void {
  try {
    const raw = localStorage.getItem(CUSTOM_PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [name, meta] of Object.entries(parsed)) {
          if (name && meta && typeof meta === 'object') {
            for (const key of getLookupKeys(name)) {
              profileRegistry.set(key, meta as StudentProfileMeta);
            }
          }
        }
      }
    }
  } catch (e) {
    console.warn('Failed to load custom profiles registry from localStorage:', e);
  }
}

// Save newly uploaded student profile to registry and localStorage
export function recordStudentProfileInRegistry(name: string, meta: Partial<Student>): void {
  if (!name) return;
  const entry: StudentProfileMeta = {
    avatarUrl: meta.avatarUrl,
    gender: meta.gender,
    studentId: meta.studentId,
    emoji: meta.emoji,
  };

  for (const key of getLookupKeys(name)) {
    profileRegistry.set(key, entry);
  }

  try {
    const raw = localStorage.getItem(CUSTOM_PROFILES_KEY);
    const store = raw ? JSON.parse(raw) : {};
    store[name.trim()] = entry;
    localStorage.setItem(CUSTOM_PROFILES_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('Failed to persist student profile to registry:', e);
  }
}

let isInitialized = false;
let initPromise: Promise<void> | null = null;

/**
 * Initializes the student profile database by fetching known avatars and loading local overrides.
 */
export async function initStudentProfileService(): Promise<void> {
  if (isInitialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    loadSavedCustomProfiles();

    // Fetch the backup map of student avatars asynchronously
    try {
      const res = await fetch('/studentAvatarsMap.json');
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          for (const [name, meta] of Object.entries(data)) {
            if (name && meta && typeof meta === 'object') {
              for (const key of getLookupKeys(name)) {
                // Do not overwrite existing user-edited profiles
                if (!profileRegistry.has(key)) {
                  profileRegistry.set(key, meta as StudentProfileMeta);
                }
              }
            }
          }
          console.log(`[StudentProfileService] Loaded ${profileRegistry.size} student profile entries`);
        }
      }
    } catch (err) {
      console.warn('Could not load studentAvatarsMap.json:', err);
    } finally {
      isInitialized = true;
    }
  })();

  return initPromise;
}

/**
 * Looks up known profile information for a student by name
 */
export function getKnownStudentProfile(name: string): StudentProfileMeta | undefined {
  if (!name) return undefined;
  for (const key of getLookupKeys(name)) {
    const found = profileRegistry.get(key);
    if (found && found.avatarUrl) {
      return found;
    }
  }
  return undefined;
}

/**
 * Enriches a student with their avatar and profile metadata if missing
 */
export function enrichStudentWithProfile(student: Student): Student {
  if (!student || !student.name) return student;

  const known = getKnownStudentProfile(student.name);
  if (!known) return student;

  let hasChanges = false;
  let effectiveAvatar = student.avatarUrl;
  let effectiveGender = student.gender;
  let effectiveStudentId = student.studentId;
  let effectiveEmoji = student.emoji;

  if ((!effectiveAvatar || effectiveAvatar.trim() === '') && known.avatarUrl) {
    effectiveAvatar = known.avatarUrl;
    hasChanges = true;
  }

  if (!effectiveGender && known.gender) {
    effectiveGender = known.gender;
    hasChanges = true;
  }

  if (!effectiveStudentId && known.studentId) {
    effectiveStudentId = known.studentId;
    hasChanges = true;
  }

  if (!effectiveEmoji && known.emoji) {
    effectiveEmoji = known.emoji;
    hasChanges = true;
  }

  if (!hasChanges) return student;

  return {
    ...student,
    avatarUrl: effectiveAvatar,
    gender: effectiveGender,
    studentId: effectiveStudentId,
    emoji: effectiveEmoji,
  };
}

/**
 * Batch enriches a list of students with known profile photos and details
 */
export function enrichStudentsWithProfiles(students: Student[]): Student[] {
  if (!Array.isArray(students)) return students;
  return students.map(s => enrichStudentWithProfile(s));
}
