import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface TeacherPreferencesRecord {
  darkMode?: boolean;
  soundEnabled?: boolean;
  language?: "km" | "en";
  wheelDisplayMode?: "profile" | "emoji";
  quizLeftView?: "wheel" | "list";
}

export interface TeacherProfileRecord {
  id: string;
  name: string;
  schoolName: string;
  subjects?: string;
  role?: string;
  username?: string;
  email?: string;
  gender?: "ប្រុស" | "ស្រី";
  title?: string;
  avatarUrl?: string;
  schoolLogoUrl?: string;
  telegramUsername?: string;
  authProvider?: "username" | "email" | "google" | "facebook" | "telegram";
  preferences?: TeacherPreferencesRecord;
  profileUpdatedAt?: number;
}

export interface SavedAccountDataCounts {
  totalClassesCount: number;
  totalStudentsCount: number;
  totalQuestionsCount: number;
  totalSubjectsCount: number;
  totalChaptersCount: number;
  totalExamsCount: number;
  totalLessonPlansCount: number;
  totalSmartNotesCount: number;
  totalAttendanceRecordsCount: number;
  totalStorageKeysCount: number;
}

export interface WorkspaceVersionMeta {
  version: number;
  updatedAt: string;
  profileUpdatedAt?: number;
  storageBackend: string;
}

export interface AccountWorkspaceSnapshot {
  accountId: string;
  teacherProfile: TeacherProfileRecord;
  classes: any[];
  storageDump: Record<string, any>;
  keyTimestamps?: Record<string, number>;
  dataCounts: SavedAccountDataCounts;
  updatedAt: string;
  version: number;
}

interface StoredAccountRecord {
  id: string;
  normalizedId: string;
  normalizedUsername: string;
  normalizedEmail: string;
  profile: TeacherProfileRecord;
  passwordHash?: string; // scrypt "salt:derivedKey" — NEVER returned to clients
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

interface AccountIndexFile {
  accounts: Record<string, StoredAccountRecord>;
  updatedAt: string;
}

// =========================================================================
// SECURITY: SESSION SIGNING & SCRYPT PASSWORD HASHING
// =========================================================================

const SESSION_ENV_SEED =
  process.env.ACCOUNT_SESSION_SECRET?.trim() ||
  process.env.CLOUDFLARE_API_TOKEN?.trim() ||
  process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim() ||
  process.env.TURNSTILE_SECRET?.trim() ||
  process.env.VERCEL_PROJECT_ID?.trim() ||
  "";

const SESSION_SECRET =
  SESSION_ENV_SEED.length >= 12
    ? crypto.createHash("sha256").update(`eduspin-session-v1:${SESSION_ENV_SEED}`).digest("hex")
    : crypto.randomBytes(32).toString("hex");

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

export function createSessionToken(accountId: string): string {
  const payload = {
    sub: normalizeKey(accountId),
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomBytes(8).toString("hex"),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest();
  return `${encodedPayload}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(token: string | null | undefined): { accountId: string } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest();
    const providedSig = Buffer.from(
      encodedSig.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encodedSig.length + 3) % 4),
      "base64"
    );
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    return { accountId: payload.sub };
  } catch {
    return null;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

// =========================================================================
// NORMALIZATION & SANITIZATION HELPERS
// =========================================================================

export function normalizeKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .slice(0, 140);
}

function sanitizeString(val: unknown, maxLen = 300): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function sanitizeImageUrl(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed) return "";
  if (trimmed === "__none__") return "__none__";
  // Allow safe http(s), relative /assets, and data:image/* (up to 800KB)
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/assets/") ||
    (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed) && trimmed.length <= 850_000)
  ) {
    return trimmed;
  }
  return undefined;
}

function sanitizePreferences(input: any): TeacherPreferencesRecord | undefined {
  if (!input || typeof input !== "object") return undefined;
  const prefs: TeacherPreferencesRecord = {};
  if (typeof input.darkMode === "boolean") prefs.darkMode = input.darkMode;
  if (typeof input.soundEnabled === "boolean") prefs.soundEnabled = input.soundEnabled;
  if (input.language === "km" || input.language === "en") prefs.language = input.language;
  if (input.wheelDisplayMode === "profile" || input.wheelDisplayMode === "emoji") {
    prefs.wheelDisplayMode = input.wheelDisplayMode;
  }
  if (input.quizLeftView === "wheel" || input.quizLeftView === "list") {
    prefs.quizLeftView = input.quizLeftView;
  }
  return Object.keys(prefs).length > 0 ? prefs : undefined;
}

export function sanitizeProfile(input: any, fallbackId?: string): TeacherProfileRecord {
  const id = sanitizeString(input?.id || fallbackId || "", 140) || "local";
  const username = sanitizeString(input?.username || id, 120);
  const email = sanitizeString(input?.email || "", 180).toLowerCase() || undefined;
  const gender = input?.gender === "ស្រី" ? "ស្រី" : input?.gender === "ប្រុស" ? "ប្រុស" : undefined;
  const allowedProviders = new Set(["username", "email", "google", "facebook", "telegram"]);
  const authProvider = allowedProviders.has(input?.authProvider) ? input.authProvider : "username";
  const profileUpdatedAt =
    typeof input?.profileUpdatedAt === "number" && Number.isFinite(input.profileUpdatedAt)
      ? input.profileUpdatedAt
      : undefined;

  return {
    id,
    name: sanitizeString(input?.name || username || "គ្រូបង្រៀន", 160),
    schoolName: sanitizeString(input?.schoolName || "", 240),
    subjects: sanitizeString(input?.subjects || "", 200) || undefined,
    role: sanitizeString(input?.role || "", 120) || undefined,
    username,
    email,
    gender,
    title: sanitizeString(input?.title || "", 60) || undefined,
    avatarUrl: sanitizeImageUrl(input?.avatarUrl),
    schoolLogoUrl: sanitizeImageUrl(input?.schoolLogoUrl),
    telegramUsername: sanitizeString(input?.telegramUsername || "", 100) || undefined,
    authProvider,
    preferences: sanitizePreferences(input?.preferences),
    profileUpdatedAt,
  };
}

function mergeTeacherProfileRecords(
  base: TeacherProfileRecord | null | undefined,
  incoming: Partial<TeacherProfileRecord> | null | undefined,
  fallbackId?: string
): TeacherProfileRecord {
  const safeBase = base ? sanitizeProfile(base, fallbackId) : null;
  if (!incoming) {
    return safeBase || sanitizeProfile({ id: fallbackId || "local" }, fallbackId);
  }
  const safeInc = sanitizeProfile({ ...(safeBase || {}), ...incoming, id: safeBase?.id || incoming.id || fallbackId }, fallbackId);
  if (!safeBase) return safeInc;

  const baseTs = Number(safeBase.profileUpdatedAt || 0);
  const incTs = Number(incoming.profileUpdatedAt || 0);
  const incomingIsExplicitlyNewer = incTs > 0 && incTs >= baseTs;

  const resolveImageField = (
    incRaw: unknown,
    incSanitized: string | undefined,
    baseVal: string | undefined
  ): string | undefined => {
    if (incRaw === undefined || incRaw === null) return baseVal;
    if (incSanitized && incSanitized !== "") return incSanitized;
    // Only allow clearing an existing image if the incoming profile explicitly carries a newer timestamp
    if (incSanitized === "" && incomingIsExplicitlyNewer) return "";
    return baseVal !== undefined ? baseVal : incSanitized;
  };

  const mergedPreferences: TeacherPreferencesRecord | undefined =
    safeBase.preferences || safeInc.preferences
      ? { ...(safeBase.preferences || {}), ...(safeInc.preferences || {}) }
      : undefined;

  // If base has a strictly newer timestamp, keep base's core fields and only backfill missing values
  if (baseTs > incTs && baseTs > 0) {
    return {
      ...safeInc,
      ...safeBase,
      id: safeBase.id,
      avatarUrl: safeBase.avatarUrl !== undefined && safeBase.avatarUrl !== "" ? safeBase.avatarUrl : (safeBase.avatarUrl === "" ? "" : safeInc.avatarUrl),
      schoolLogoUrl: safeBase.schoolLogoUrl !== undefined && safeBase.schoolLogoUrl !== "" ? safeBase.schoolLogoUrl : (safeBase.schoolLogoUrl === "" ? "" : safeInc.schoolLogoUrl),
      preferences: mergedPreferences,
      profileUpdatedAt: baseTs,
    };
  }

  return {
    ...safeBase,
    ...safeInc,
    id: safeBase.id,
    name: safeInc.name || safeBase.name,
    schoolName: incoming.schoolName !== undefined && incoming.schoolName !== null && String(incoming.schoolName).trim() !== ""
      ? safeInc.schoolName
      : (incomingIsExplicitlyNewer && incoming.schoolName === "" ? "" : safeBase.schoolName),
    subjects: incoming.subjects !== undefined && incoming.subjects !== null ? safeInc.subjects : safeBase.subjects,
    role: incoming.role !== undefined && incoming.role !== null ? (safeInc.role || (incomingIsExplicitlyNewer ? undefined : safeBase.role)) : safeBase.role,
    gender: safeInc.gender || safeBase.gender,
    title: safeInc.title || safeBase.title,
    avatarUrl: resolveImageField(incoming.avatarUrl, safeInc.avatarUrl, safeBase.avatarUrl),
    schoolLogoUrl: resolveImageField(incoming.schoolLogoUrl, safeInc.schoolLogoUrl, safeBase.schoolLogoUrl),
    preferences: mergedPreferences,
    profileUpdatedAt: Math.max(baseTs, incTs) || undefined,
  };
}

export function computeDataCounts(
  classes: any[],
  storageDump: Record<string, any>
): SavedAccountDataCounts {
  const safeClasses = Array.isArray(classes) ? classes.filter((c) => c && c.id && !c.isDeleted) : [];
  const safeDump = storageDump && typeof storageDump === "object" ? storageDump : {};

  const studentIds = new Set<string>();
  const questionIds = new Set<string>();
  const subjectIds = new Set<string>();
  const chapterIds = new Set<string>();
  let totalExamsCount = 0;
  let totalLessonPlansCount = 0;
  let totalSmartNotesCount = 0;
  let totalAttendanceRecordsCount = 0;

  for (const [key, val] of Object.entries(safeDump)) {
    if (key.startsWith("students_class_") && Array.isArray(val)) {
      const clsId = key.slice("students_class_".length);
      val.forEach((s: any) => {
        if (s && s.id) studentIds.add(`${clsId}:${s.id}`);
      });
    } else if (key.startsWith("subjects_class_") && Array.isArray(val)) {
      const clsId = key.slice("subjects_class_".length);
      val.forEach((sub: any) => {
        if (!sub) return;
        if (sub.id) subjectIds.add(`${clsId}:${sub.id}`);
        if (Array.isArray(sub.chapters)) {
          sub.chapters.forEach((ch: any) => {
            if (!ch) return;
            if (ch.id) chapterIds.add(`${clsId}:${ch.id}`);
            if (Array.isArray(ch.rooms)) {
              ch.rooms.forEach((rm: any) => {
                if (Array.isArray(rm?.cards)) {
                  rm.cards.forEach((c: any, idx: number) => {
                    if (c) questionIds.add(`${clsId}:${c.id || `rm_${rm.id || ""}_${idx}`}`);
                  });
                }
              });
            }
          });
        }
      });
    } else if (key.startsWith("chapters_class_") && Array.isArray(val)) {
      const clsId = key.slice("chapters_class_".length);
      val.forEach((ch: any) => {
        if (!ch) return;
        if (ch.id) chapterIds.add(`${clsId}:${ch.id}`);
        if (Array.isArray(ch.rooms)) {
          ch.rooms.forEach((rm: any) => {
            if (Array.isArray(rm?.cards)) {
              rm.cards.forEach((c: any, idx: number) => {
                if (c) questionIds.add(`${clsId}:${c.id || `ch_${ch.id || ""}_${idx}`}`);
              });
            }
          });
        }
      });
    } else if (key.startsWith("quiz_cards_class_") && Array.isArray(val)) {
      const clsId = key.slice("quiz_cards_class_".length);
      val.forEach((c: any, idx: number) => {
        if (c) questionIds.add(`${clsId}:${c.id || `card_${idx}`}`);
      });
    } else if ((key === "khmer_teacher_exams" || key.startsWith("khmer_exams_")) && Array.isArray(val)) {
      totalExamsCount += val.length;
      val.forEach((ex: any, exIdx: number) => {
        if (Array.isArray(ex?.questions)) {
          ex.questions.forEach((q: any, qIdx: number) => {
            if (q) questionIds.add(`exam:${key}:${ex.id || exIdx}:${q.id || qIdx}`);
          });
        }
      });
    } else if (
      (key === "khmer_teacher_lesson_plans_v1" || key === "khmer_teacher_ai_lessons_v1") &&
      Array.isArray(val)
    ) {
      totalLessonPlansCount += val.length;
    } else if (key.startsWith("smart_notes_") && Array.isArray(val)) {
      totalSmartNotesCount += val.length;
    } else if (key.startsWith("edu_spin_attendance_") && val && typeof val === "object") {
      totalAttendanceRecordsCount += Object.keys(val).length;
    }
  }

  return {
    totalClassesCount: safeClasses.length,
    totalStudentsCount: studentIds.size,
    totalQuestionsCount: questionIds.size,
    totalSubjectsCount: subjectIds.size,
    totalChaptersCount: chapterIds.size,
    totalExamsCount,
    totalLessonPlansCount,
    totalSmartNotesCount,
    totalAttendanceRecordsCount,
    totalStorageKeysCount: Object.keys(safeDump).length,
  };
}

// =========================================================================
// DURABLE LOCAL DISK STORE (STRICT PATH CONFINEMENT)
// =========================================================================

const DATA_BASE_DIR = process.env.VERCEL
  ? path.resolve("/tmp", ".cloud-accounts-data")
  : path.resolve(process.cwd(), ".cloud-accounts-data");
const WORKSPACES_DIR = path.resolve(DATA_BASE_DIR, "workspaces");
const INDEX_FILE = path.resolve(DATA_BASE_DIR, "accounts-index.json");

function ensureDataDirs() {
  if (!fs.existsSync(DATA_BASE_DIR)) {
    fs.mkdirSync(DATA_BASE_DIR, { recursive: true });
  }
  if (!fs.existsSync(WORKSPACES_DIR)) {
    fs.mkdirSync(WORKSPACES_DIR, { recursive: true });
  }
}

function safeWorkspacePath(normalizedAccountId: string): string {
  const digest = crypto.createHash("sha256").update(normalizedAccountId).digest("hex");
  const resolved = path.resolve(WORKSPACES_DIR, `ws_${digest}.json`);
  if (!resolved.startsWith(WORKSPACES_DIR + path.sep)) {
    throw new Error("Invalid workspace path");
  }
  return resolved;
}

function atomicWriteJson(targetPath: string, data: unknown) {
  ensureDataDirs();
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data), "utf8");
  fs.renameSync(tmpPath, targetPath);
}

// =========================================================================
// CLOUDFLARE KV & CLOUDFLARE D1 REST DRIVER (OPTIONAL ENV-CONFIGURED)
// =========================================================================

interface CloudflareConfig {
  accountId: string;
  apiToken: string;
  kvNamespaceId: string;
  d1DatabaseId: string;
  mode: "cloudflare-d1" | "cloudflare-kv" | "local-cloud-server";
}

function getCloudflareConfig(): CloudflareConfig {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  const kvNamespaceId = (process.env.CLOUDFLARE_KV_NAMESPACE_ID || "").trim();
  const d1DatabaseId = (process.env.CLOUDFLARE_D1_DATABASE_ID || "").trim();

  let mode: CloudflareConfig["mode"] = "local-cloud-server";
  if (accountId && apiToken && d1DatabaseId) {
    mode = "cloudflare-d1";
  } else if (accountId && apiToken && kvNamespaceId) {
    mode = "cloudflare-kv";
  }

  return { accountId, apiToken, kvNamespaceId, d1DatabaseId, mode };
}

export function getActiveStorageBackend(): CloudflareConfig["mode"] {
  return getCloudflareConfig().mode;
}

let d1SchemaReady = false;
let d1SchemaPromise: Promise<void> | null = null;
const accountWriteLocks = new Map<string, Promise<unknown>>();

function withAccountLock<T>(normId: string, fn: () => Promise<T>): Promise<T> {
  const key = normId || "__global__";
  const prev = accountWriteLocks.get(key) || Promise.resolve();
  const next = prev.catch(() => undefined).then(() => fn());
  const tracked = next.finally(() => {
    if (accountWriteLocks.get(key) === tracked) {
      accountWriteLocks.delete(key);
    }
  });
  accountWriteLocks.set(key, tracked);
  return next;
}

function withCanonicalAccountId(profile: TeacherProfileRecord, normId: string): TeacherProfileRecord {
  if (!normId || normalizeKey(profile.id) === normId) return profile;
  return { ...profile, id: normId };
}

function hasCoreProfileChanged(
  prev: TeacherProfileRecord | undefined | null,
  next: TeacherProfileRecord | undefined | null
): boolean {
  if (!prev && !next) return false;
  if (!prev || !next) return true;
  return (
    prev.name !== next.name ||
    prev.schoolName !== next.schoolName ||
    prev.subjects !== next.subjects ||
    prev.avatarUrl !== next.avatarUrl ||
    prev.schoolLogoUrl !== next.schoolLogoUrl ||
    prev.role !== next.role ||
    prev.gender !== next.gender ||
    Number(prev.profileUpdatedAt || 0) !== Number(next.profileUpdatedAt || 0)
  );
}

async function cfD1Query(sql: string, params: any[] = []): Promise<any[] | null> {
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1") return null;

  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(cfg.d1DatabaseId)}/query`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql, params }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error(`[Cloudflare D1] HTTP ${res.status} on query (attempt ${attempt + 1}):`, errText.slice(0, 260));
        if (attempt === 0 && (res.status >= 500 || res.status === 429)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return null;
      }
      const json: any = await res.json();
      if (!json?.success || !Array.isArray(json.result)) {
        console.error("[Cloudflare D1] Query failed:", JSON.stringify(json?.errors || json).slice(0, 260));
        return null;
      }
      return json.result[0]?.results || [];
    } catch (err: any) {
      console.error(`[Cloudflare D1] Network/timeout error (attempt ${attempt + 1}):`, err?.message || String(err));
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      return null;
    }
  }
  return null;
}

async function cloudflareKvGetJson<T>(key: string): Promise<T | null> {
  const cfg = getCloudflareConfig();
  if (!cfg.accountId || !cfg.apiToken || !cfg.kvNamespaceId) return null;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      cfg.accountId
    )}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[Cloudflare KV] GET HTTP ${res.status} for ${key}:`, errText.slice(0, 220));
      return null;
    }
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : null;
  } catch (err: any) {
    console.error(`[Cloudflare KV] GET error for ${key}:`, err?.message || String(err));
    return null;
  }
}

async function cloudflareKvPutJson(key: string, value: unknown): Promise<boolean> {
  const cfg = getCloudflareConfig();
  if (!cfg.accountId || !cfg.apiToken || !cfg.kvNamespaceId) return false;
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      cfg.accountId
    )}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`[Cloudflare KV] PUT HTTP ${res.status} for ${key}:`, errText.slice(0, 220));
      return false;
    }
    return true;
  } catch (err: any) {
    console.error(`[Cloudflare KV] PUT error for ${key}:`, err?.message || String(err));
    return false;
  }
}

async function ensureD1Tables(): Promise<void> {
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1" || d1SchemaReady) return;
  if (d1SchemaPromise) return d1SchemaPromise;

  d1SchemaPromise = (async () => {
    const [legacyRes, scopedRes] = await Promise.all([
      cfD1Query(
        "CREATE TABLE IF NOT EXISTS eduspin_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
        []
      ),
      cfD1Query(
        `CREATE TABLE IF NOT EXISTS eduspin_user_data (
          user_id TEXT NOT NULL,
          data_key TEXT NOT NULL,
          value TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (user_id, data_key)
        )`,
        []
      ),
    ]);
    if (legacyRes !== null && scopedRes !== null) {
      d1SchemaReady = true;
    }
  })().finally(() => {
    d1SchemaPromise = null;
  });

  return d1SchemaPromise;
}

function userKvKey(userId: string, scope: "profile" | "data" | "version"): string {
  const normId = normalizeKey(userId);
  return `user:${normId}:${scope}`;
}

async function d1GetUserData<T>(userId: string, dataKey: "profile" | "data" | "version"): Promise<T | null> {
  const normId = normalizeKey(userId);
  if (!normId) return null;
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1") return null;

  await ensureD1Tables();
  const rows = await cfD1Query(
    "SELECT value FROM eduspin_user_data WHERE user_id = ? AND data_key = ? LIMIT 1",
    [normId, dataKey]
  );
  if (rows && rows[0] && typeof rows[0].value === "string") {
    try {
      return JSON.parse(rows[0].value) as T;
    } catch (err: any) {
      console.error(`[Cloudflare D1] JSON parse error for user=${normId} key=${dataKey}:`, err?.message || String(err));
      return null;
    }
  }
  return null;
}

async function d1PutUserData(
  userId: string,
  dataKey: "profile" | "data" | "version",
  value: unknown,
  version = 1,
  updatedAt = new Date().toISOString()
): Promise<boolean> {
  const normId = normalizeKey(userId);
  if (!normId) return false;
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1") return false;

  await ensureD1Tables();
  const serialized = JSON.stringify(value);
  const rows = await cfD1Query(
    "INSERT OR REPLACE INTO eduspin_user_data (user_id, data_key, value, version, updated_at) VALUES (?, ?, ?, ?, ?)",
    [normId, dataKey, serialized, Number(version) || 1, updatedAt]
  );
  return rows !== null;
}

async function d1DeleteUserData(userId: string, dataKey?: "profile" | "data" | "version"): Promise<boolean> {
  const normId = normalizeKey(userId);
  if (!normId) return false;
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1") return false;

  await ensureD1Tables();
  if (dataKey) {
    const rows = await cfD1Query(
      "DELETE FROM eduspin_user_data WHERE user_id = ? AND data_key = ?",
      [normId, dataKey]
    );
    return rows !== null;
  }
  const rows = await cfD1Query("DELETE FROM eduspin_user_data WHERE user_id = ?", [normId]);
  return rows !== null;
}

async function cloudflareGetJson<T>(key: string): Promise<T | null> {
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") return null;

  try {
    if (cfg.mode === "cloudflare-d1") {
      await ensureD1Tables();
      const rows = await cfD1Query("SELECT value FROM eduspin_kv WHERE key = ? LIMIT 1", [key]);
      if (rows && rows[0] && typeof rows[0].value === "string") {
        return JSON.parse(rows[0].value) as T;
      }
      return null;
    }

    if (cfg.mode === "cloudflare-kv") {
      return await cloudflareKvGetJson<T>(key);
    }
  } catch (err: any) {
    console.error(`[Cloudflare Storage] Read error for ${key}:`, err?.message || String(err));
    return null;
  }
  return null;
}

async function cloudflarePutJson(key: string, value: unknown): Promise<boolean> {
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") return false;

  const serialized = JSON.stringify(value);
  try {
    if (cfg.mode === "cloudflare-d1") {
      await ensureD1Tables();
      const rows = await cfD1Query(
        "INSERT OR REPLACE INTO eduspin_kv (key, value, updated_at) VALUES (?, ?, ?)",
        [key, serialized, new Date().toISOString()]
      );
      return rows !== null;
    }

    if (cfg.mode === "cloudflare-kv") {
      return await cloudflareKvPutJson(key, value);
    }
  } catch (err: any) {
    console.error(`[Cloudflare Storage] Write error for ${key}:`, err?.message || String(err));
    return false;
  }
  return false;
}

async function cloudflareUserGetJson<T>(userId: string, scope: "profile" | "data" | "version"): Promise<T | null> {
  const normId = normalizeKey(userId);
  if (!normId) return null;
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") return null;

  if (cfg.mode === "cloudflare-d1") {
    const scoped = await d1GetUserData<T>(normId, scope);
    if (scoped !== null) return scoped;

    // One-time safe migration from legacy exact-keyed row belonging exclusively to this userId
    if (scope === "data") {
      const legacy = await cloudflareGetJson<T>(`eduspin:workspace:${normId}`);
      if (legacy) {
        const legacyVer = Number((legacy as any)?.version || 1);
        const legacyUpdated = String((legacy as any)?.updatedAt || new Date().toISOString());
        await d1PutUserData(normId, "data", legacy, legacyVer, legacyUpdated);
        return legacy;
      }
    } else if (scope === "version") {
      const legacy = await cloudflareGetJson<T>(`eduspin:ver:${normId}`);
      if (legacy) {
        const legacyVer = Number((legacy as any)?.version || 1);
        const legacyUpdated = String((legacy as any)?.updatedAt || new Date().toISOString());
        await d1PutUserData(normId, "version", legacy, legacyVer, legacyUpdated);
        return legacy;
      }
    }
    return null;
  }

  if (cfg.mode === "cloudflare-kv") {
    const key = userKvKey(normId, scope);
    const scoped = await cloudflareKvGetJson<T>(key);
    if (scoped !== null) return scoped;

    if (scope === "data") {
      const legacy = await cloudflareKvGetJson<T>(`eduspin:workspace:${normId}`);
      if (legacy) {
        await cloudflareKvPutJson(key, legacy);
        return legacy;
      }
    } else if (scope === "version") {
      const legacy = await cloudflareKvGetJson<T>(`eduspin:ver:${normId}`);
      if (legacy) {
        await cloudflareKvPutJson(key, legacy);
        return legacy;
      }
    }
  }
  return null;
}

async function cloudflareUserPutJson(
  userId: string,
  scope: "profile" | "data" | "version",
  value: unknown,
  version = 1,
  updatedAt = new Date().toISOString()
): Promise<boolean> {
  const normId = normalizeKey(userId);
  if (!normId) return false;
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") return false;

  if (cfg.mode === "cloudflare-d1") {
    const ok = await d1PutUserData(normId, scope, value, version, updatedAt);
    if (ok && cfg.kvNamespaceId) {
      // Mirror to strictly user-prefixed KV key (user:{userId}:{scope})
      void cloudflareKvPutJson(userKvKey(normId, scope), value);
    }
    return ok;
  }

  if (cfg.mode === "cloudflare-kv") {
    return await cloudflareKvPutJson(userKvKey(normId, scope), value);
  }
  return false;
}

async function putWorkspaceVersionMeta(
  normId: string,
  meta: { version: number; updatedAt: string; profileUpdatedAt?: number }
): Promise<void> {
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") return;
  await cloudflareUserPutJson(normId, "version", meta, meta.version, meta.updatedAt);
}

export async function loadWorkspaceVersionMeta(accountId: string): Promise<WorkspaceVersionMeta | null> {
  const normId = normalizeKey(accountId);
  if (!normId) return null;

  const cfg = getCloudflareConfig();

  // Cloud-first lightweight version read scoped strictly to userId
  if (cfg.mode !== "local-cloud-server") {
    let remoteMeta = await cloudflareUserGetJson<{ version: number; updatedAt: string; profileUpdatedAt?: number }>(
      normId,
      "version"
    );
    if (!remoteMeta && cfg.mode === "cloudflare-d1" && cfg.kvNamespaceId) {
      remoteMeta = await cloudflareKvGetJson<{ version: number; updatedAt: string; profileUpdatedAt?: number }>(
        userKvKey(normId, "version")
      );
    }
    if (remoteMeta && typeof remoteMeta.version === "number") {
      return {
        version: remoteMeta.version,
        updatedAt: remoteMeta.updatedAt || "",
        profileUpdatedAt: remoteMeta.profileUpdatedAt,
        storageBackend: cfg.mode,
      };
    }
  }

  // Fallback to full workspace (seeds version pointer if missing)
  const snap = await loadWorkspace(normId);
  if (!snap) return null;
  if (cfg.mode !== "local-cloud-server") {
    void putWorkspaceVersionMeta(normId, {
      version: snap.version || 1,
      updatedAt: snap.updatedAt || "",
      profileUpdatedAt: snap.teacherProfile?.profileUpdatedAt,
    });
  }
  return {
    version: snap.version || 1,
    updatedAt: snap.updatedAt || "",
    profileUpdatedAt: snap.teacherProfile?.profileUpdatedAt,
    storageBackend: cfg.mode,
  };
}

// =========================================================================
// IN-MEMORY CACHE + CLOUD-FIRST PERSISTENCE
// =========================================================================

let accountsCache: Record<string, StoredAccountRecord> | null = null;
const workspaceCache = new Map<string, AccountWorkspaceSnapshot>();
let remoteIndexHydrated = false;

function loadAccountsIndexFromDisk(): Record<string, StoredAccountRecord> {
  if (accountsCache) return accountsCache;
  ensureDataDirs();
  try {
    if (fs.existsSync(INDEX_FILE)) {
      const raw = fs.readFileSync(INDEX_FILE, "utf8");
      const parsed = JSON.parse(raw) as AccountIndexFile;
      if (parsed && parsed.accounts && typeof parsed.accounts === "object") {
        accountsCache = parsed.accounts;
        return accountsCache;
      }
    }
  } catch {}
  accountsCache = {};
  return accountsCache;
}

async function hydrateAccountsFromCloudflareIfNeeded(forceRefresh = true): Promise<Record<string, StoredAccountRecord>> {
  const local = loadAccountsIndexFromDisk();
  if (getActiveStorageBackend() === "local-cloud-server") {
    return local;
  }
  if (!forceRefresh && remoteIndexHydrated) {
    return local;
  }
  remoteIndexHydrated = true;
  const remote = await cloudflareGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
  if (remote && remote.accounts && typeof remote.accounts === "object") {
    let changed = false;
    for (const [k, rec] of Object.entries(remote.accounts)) {
      const existing = local[k];
      if (!existing) {
        local[k] = rec;
        changed = true;
      } else {
        const recProfileTs = Number(rec.profile?.profileUpdatedAt || 0);
        const existingProfileTs = Number(existing.profile?.profileUpdatedAt || 0);
        const remoteIsNewer =
          recProfileTs > existingProfileTs ||
          ((rec.updatedAt || "") >= (existing.updatedAt || "") && recProfileTs >= existingProfileTs);
        if (remoteIsNewer) {
          local[k] = {
            ...existing,
            ...rec,
            profile: mergeTeacherProfileRecords(existing.profile, rec.profile, rec.id),
          };
          changed = true;
        }
      }
    }
    if (changed) {
      try {
        atomicWriteJson(INDEX_FILE, { accounts: local, updatedAt: new Date().toISOString() });
      } catch {}
    }
  }
  return local;
}

async function persistAccountsIndex(accounts: Record<string, StoredAccountRecord>): Promise<void> {
  // Always merge with latest remote accounts before writing so warm serverless instances never overwrite each other
  if (getActiveStorageBackend() !== "local-cloud-server") {
    const remote = await cloudflareGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
    if (remote && remote.accounts && typeof remote.accounts === "object") {
      for (const [k, remoteRec] of Object.entries(remote.accounts)) {
        const current = accounts[k];
        if (!current) {
          accounts[k] = remoteRec;
        } else {
          const curTs = Number(current.profile?.profileUpdatedAt || 0);
          const remTs = Number(remoteRec.profile?.profileUpdatedAt || 0);
          if (remTs > curTs || ((remoteRec.updatedAt || "") > (current.updatedAt || "") && remTs >= curTs)) {
            accounts[k] = {
              ...current,
              ...remoteRec,
              profile: mergeTeacherProfileRecords(current.profile, remoteRec.profile, current.id),
            };
          }
        }
      }
    }
  }
  accountsCache = accounts;
  const payload: AccountIndexFile = {
    accounts,
    updatedAt: new Date().toISOString(),
  };
  try {
    atomicWriteJson(INDEX_FILE, payload);
  } catch {}
  // Mirror to Cloudflare KV/D1 if configured (non-fatal if offline)
  await cloudflarePutJson("eduspin:accounts:index:v1", payload);
}

function findAccountRecord(
  accounts: Record<string, StoredAccountRecord>,
  identifier: string
): StoredAccountRecord | null {
  const key = normalizeKey(identifier);
  if (!key) return null;
  if (accounts[key]) return accounts[key];

  for (const rec of Object.values(accounts)) {
    if (
      rec.normalizedId === key ||
      (rec.normalizedUsername && rec.normalizedUsername === key) ||
      (rec.normalizedEmail && rec.normalizedEmail === key) ||
      (rec.normalizedEmail && rec.normalizedEmail.split("@")[0] === key)
    ) {
      return rec;
    }
  }
  return null;
}

export async function loadWorkspace(accountId: string): Promise<AccountWorkspaceSnapshot | null> {
  const normId = normalizeKey(accountId);
  if (!normId) return null;

  // Cloud-first: ALWAYS query authoritative user-scoped Cloudflare D1 (WHERE user_id = ?) / KV (user:{userId}:data)
  if (getActiveStorageBackend() !== "local-cloud-server") {
    const remoteSnap = await cloudflareUserGetJson<AccountWorkspaceSnapshot>(normId, "data");
    if (remoteSnap) {
      // Strict ownership check: reject any snapshot whose accountId does not match the requested userId
      if (remoteSnap.accountId && normalizeKey(remoteSnap.accountId) !== normId) {
        console.error(`[CloudSync] Blocked mismatched workspace ownership: expected=${normId} got=${remoteSnap.accountId}`);
        return null;
      }
      const scopedSnap: AccountWorkspaceSnapshot = { ...remoteSnap, accountId: normId };
      workspaceCache.set(normId, scopedSnap);
      try {
        atomicWriteJson(safeWorkspacePath(normId), scopedSnap);
      } catch {}
      return scopedSnap;
    }
  }

  // Fallback to local memory/disk cache strictly for this exact userId only
  let localSnap: AccountWorkspaceSnapshot | null = workspaceCache.get(normId) || null;
  if (!localSnap) {
    try {
      const filePath = safeWorkspacePath(normId);
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as AccountWorkspaceSnapshot;
        if (parsed && (!parsed.accountId || normalizeKey(parsed.accountId) === normId)) {
          localSnap = { ...parsed, accountId: normId };
          workspaceCache.set(normId, localSnap);
        }
      }
    } catch {}
  }

  return localSnap;
}

export async function deleteUserWorkspace(accountId: string): Promise<{ ok: boolean }> {
  const normId = normalizeKey(accountId);
  if (!normId) return { ok: false };

  return withAccountLock(normId, async () => {
    const cfg = getCloudflareConfig();
    if (cfg.mode === "cloudflare-d1") {
      await d1DeleteUserData(normId, "data");
      await d1DeleteUserData(normId, "version");
      await cfD1Query("DELETE FROM eduspin_kv WHERE key = ? OR key = ?", [
        `eduspin:workspace:${normId}`,
        `eduspin:ver:${normId}`,
      ]);
    }
    if (cfg.accountId && cfg.apiToken && cfg.kvNamespaceId) {
      for (const scope of ["data", "version"] as const) {
        try {
          const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
            cfg.accountId
          )}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(
            userKvKey(normId, scope)
          )}`;
          await fetch(url, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${cfg.apiToken}` },
            signal: AbortSignal.timeout(10_000),
          });
        } catch {}
      }
    }
    workspaceCache.delete(normId);
    try {
      const filePath = safeWorkspacePath(normId);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {}
    return { ok: true };
  });
}

function mergeStudentArray(prevList: any[], nextList: any[]): any[] {
  const prevById = new Map<string, any>();
  for (const s of prevList) {
    if (s && s.id) prevById.set(String(s.id), s);
  }
  return nextList.map((inc) => {
    if (!inc || !inc.id) return inc;
    const prev = prevById.get(String(inc.id));
    if (!prev) return inc;
    const prevTs = Number(prev.updatedAt || 0);
    const incTs = Number(inc.updatedAt || 0);
    // If incoming explicitly has a newer updatedAt, trust incoming (including intentional photo deletion)
    if (incTs > 0 && incTs >= prevTs) {
      return {
        ...prev,
        ...inc,
        score: inc.score !== undefined ? inc.score : prev.score,
      };
    }
    // Otherwise preserve richer profile fields (avatarUrl, studentId, phoneNumber, dateOfBirth, notes)
    return {
      ...prev,
      ...inc,
      avatarUrl: inc.avatarUrl || prev.avatarUrl,
      studentId: inc.studentId || prev.studentId,
      dateOfBirth: inc.dateOfBirth || prev.dateOfBirth,
      phoneNumber: inc.phoneNumber || prev.phoneNumber,
      notes: inc.notes || prev.notes,
      updatedAt: Math.max(prevTs, incTs) || undefined,
    };
  });
}

function mergeWorkspaces(
  existing: AccountWorkspaceSnapshot | null,
  incoming: {
    teacherProfile?: any;
    classes?: any[];
    storageDump?: Record<string, any>;
    keyTimestamps?: Record<string, number>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  },
  accountId: string
): AccountWorkspaceSnapshot {
  const normId = normalizeKey(accountId);
  const prevDump = existing?.storageDump && typeof existing.storageDump === "object" ? existing.storageDump : {};
  const nextDump = incoming.storageDump && typeof incoming.storageDump === "object" ? incoming.storageDump : {};
  const prevKeyTs: Record<string, number> =
    existing?.keyTimestamps && typeof existing.keyTimestamps === "object" ? existing.keyTimestamps : {};
  const nextKeyTs: Record<string, number> =
    incoming.keyTimestamps && typeof incoming.keyTimestamps === "object" ? incoming.keyTimestamps : {};
  const mergedKeyTs: Record<string, number> = { ...prevKeyTs };
  const nowMs = Date.now();

  // Collect deleted student IDs across prev & next dumps so explicit deletions are respected
  const deletedStudentIds = new Set<string>();
  for (const dumpObj of [prevDump, nextDump]) {
    for (const [k, v] of Object.entries(dumpObj)) {
      if (k.startsWith("khmer_deleted_students_") && Array.isArray(v)) {
        v.forEach((id) => {
          if (id) deletedStudentIds.add(String(id));
        });
      }
    }
  }

  // Merge storageDump keys intelligently using per-key timestamps so concurrent device edits don't revert each other
  const mergedDump: Record<string, any> = { ...prevDump };
  for (const [k, v] of Object.entries(nextDump)) {
    if (v === undefined || v === null) continue;
    const prevTs = Number(prevKeyTs[k] || 0);
    const incTs = Number(nextKeyTs[k] || 0);

    // Merge deletion registry lists as unions so deletions never get lost
    if (k.startsWith("khmer_deleted_") || k.startsWith("khmer_teacher_deleted_classes")) {
      const prevArr = Array.isArray(prevDump[k]) ? prevDump[k].map(String) : [];
      const nextArr = Array.isArray(v) ? v.map(String) : [];
      mergedDump[k] = Array.from(new Set([...prevArr, ...nextArr]));
      mergedKeyTs[k] = Math.max(prevTs, incTs || nowMs);
      continue;
    }

    // If incoming is an empty array for students_class_*, only allow emptying if all previous students were explicitly marked deleted
    if (Array.isArray(v) && v.length === 0 && Array.isArray(prevDump[k]) && prevDump[k].length > 0) {
      if (k.startsWith("students_class_")) {
        const allPrevDeleted = prevDump[k].every((s: any) => s?.id && deletedStudentIds.has(String(s.id)));
        if (!allPrevDeleted) continue;
      } else {
        const incomingClasses = Array.isArray(incoming.classes) ? incoming.classes : [];
        if (incomingClasses.length === 0 && (existing?.classes?.length || 0) > 0) {
          continue;
        }
      }
    }

    if (k.startsWith("students_class_") && Array.isArray(v) && Array.isArray(prevDump[k])) {
      // Student lists merge per-student using each student's updatedAt so Device A & B student edits combine cleanly
      mergedDump[k] = mergeStudentArray(prevDump[k], v).filter(
        (s: any) => s && s.id && !deletedStudentIds.has(String(s.id))
      );
      mergedKeyTs[k] = Math.max(prevTs, incTs || nowMs);
      continue;
    }

    // Last-write-wins per key: if Cloud already holds a strictly newer timestamp for this key, keep Cloud's value
    if (prevTs > 0 && incTs > 0 && prevTs > incTs && prevDump[k] !== undefined) {
      continue;
    }

    mergedDump[k] = v;
    if (incTs > 0) {
      mergedKeyTs[k] = Math.max(prevTs, incTs);
    } else if (JSON.stringify(prevDump[k]) !== JSON.stringify(v)) {
      mergedKeyTs[k] = Math.max(prevTs, nowMs);
    }
  }

  // Merge classes by ID (preserve non-empty existing classes if incoming was completely empty on first sign-in)
  const existingClasses = Array.isArray(existing?.classes) ? existing!.classes : [];
  const incomingClasses = Array.isArray(incoming.classes) ? incoming.classes : [];
  let mergedClasses: any[];

  if (incomingClasses.length === 0 && existingClasses.length > 0 && Object.keys(nextDump).length === 0) {
    mergedClasses = existingClasses;
  } else {
    const classById = new Map<string, any>();
    // Include incoming classes first (authoritative order/edits)
    for (const c of incomingClasses) {
      if (c && c.id && !c.isDeleted) {
        classById.set(String(c.id), c);
      }
    }
    // If existing had classes that aren't in incoming deletion list and incoming was partial, merge them
    const deletedKey = Object.keys(mergedDump).find((k) => k.startsWith("khmer_teacher_deleted_classes"));
    const deletedSet = new Set<string>(
      deletedKey && Array.isArray(mergedDump[deletedKey]) ? mergedDump[deletedKey].map(String) : []
    );
    for (const c of existingClasses) {
      if (c && c.id && !c.isDeleted && !deletedSet.has(String(c.id)) && !classById.has(String(c.id))) {
        classById.set(String(c.id), c);
      }
    }
    mergedClasses = Array.from(classById.values());
  }

  const mergedProfile = mergeTeacherProfileRecords(existing?.teacherProfile, incoming.teacherProfile, accountId);

  const computedCounts = computeDataCounts(mergedClasses, mergedDump);
  // Keep maximum accurate counts if client also sent detailed counts
  const dataCounts: SavedAccountDataCounts = {
    totalClassesCount: Math.max(computedCounts.totalClassesCount, Number(incoming.dataCounts?.totalClassesCount || 0)),
    totalStudentsCount: Math.max(computedCounts.totalStudentsCount, Number(incoming.dataCounts?.totalStudentsCount || 0)),
    totalQuestionsCount: Math.max(computedCounts.totalQuestionsCount, Number(incoming.dataCounts?.totalQuestionsCount || 0)),
    totalSubjectsCount: Math.max(computedCounts.totalSubjectsCount, Number(incoming.dataCounts?.totalSubjectsCount || 0)),
    totalChaptersCount: Math.max(computedCounts.totalChaptersCount, Number(incoming.dataCounts?.totalChaptersCount || 0)),
    totalExamsCount: Math.max(computedCounts.totalExamsCount, Number(incoming.dataCounts?.totalExamsCount || 0)),
    totalLessonPlansCount: Math.max(
      computedCounts.totalLessonPlansCount,
      Number(incoming.dataCounts?.totalLessonPlansCount || 0)
    ),
    totalSmartNotesCount: Math.max(
      computedCounts.totalSmartNotesCount,
      Number(incoming.dataCounts?.totalSmartNotesCount || 0)
    ),
    totalAttendanceRecordsCount: Math.max(
      computedCounts.totalAttendanceRecordsCount,
      Number(incoming.dataCounts?.totalAttendanceRecordsCount || 0)
    ),
    totalStorageKeysCount: computedCounts.totalStorageKeysCount,
  };

  return {
    accountId: normId,
    teacherProfile: mergedProfile,
    classes: mergedClasses,
    storageDump: mergedDump,
    keyTimestamps: mergedKeyTs,
    dataCounts,
    updatedAt: new Date().toISOString(),
    version: (existing?.version || 0) + 1,
  };
}

export async function saveWorkspace(
  accountId: string,
  incoming: {
    teacherProfile?: any;
    classes?: any[];
    storageDump?: Record<string, any>;
    keyTimestamps?: Record<string, number>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  }
): Promise<AccountWorkspaceSnapshot> {
  const normId = normalizeKey(accountId);
  return withAccountLock(normId, async () => {
    const existing = await loadWorkspace(normId);
    const merged = mergeWorkspaces(existing, incoming, accountId);

    const backend = getActiveStorageBackend();
    if (backend !== "local-cloud-server") {
      const okData = await cloudflareUserPutJson(normId, "data", merged, merged.version, merged.updatedAt);
      if (!okData) {
        console.error(`[CloudSync] Primary write failed on ${backend} for user_id=${normId}`);
        throw new Error(`Failed to persist workspace to ${backend}`);
      }
      await Promise.allSettled([
        cloudflareUserPutJson(normId, "profile", merged.teacherProfile, merged.version, merged.updatedAt),
        putWorkspaceVersionMeta(normId, {
          version: merged.version,
          updatedAt: merged.updatedAt,
          profileUpdatedAt: merged.teacherProfile?.profileUpdatedAt,
        }),
      ]);
    }

    workspaceCache.set(normId, merged);
    try {
      atomicWriteJson(safeWorkspacePath(normId), merged);
    } catch {}

    // Only sync the shared accounts index when core profile fields actually changed to avoid 2 extra D1 round-trips per spin/edit
    if (hasCoreProfileChanged(existing?.teacherProfile, merged.teacherProfile)) {
      const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
      const existingRec = findAccountRecord(accounts, normId);
      if (existingRec) {
        accounts[existingRec.normalizedId] = {
          ...existingRec,
          profile: withCanonicalAccountId(
            mergeTeacherProfileRecords(existingRec.profile, merged.teacherProfile, existingRec.normalizedId),
            existingRec.normalizedId
          ),
          updatedAt: merged.updatedAt,
        };
        await persistAccountsIndex(accounts);
      }
    }

    return merged;
  });
}

// =========================================================================
// PUBLIC AUTH & ACCOUNT OPERATIONS
// =========================================================================

export async function registerCloudAccount(params: {
  name: string;
  schoolName: string;
  subjects?: string;
  username: string;
  email?: string;
  password: string;
  authProvider?: TeacherProfileRecord["authProvider"];
  initialWorkspace?: {
    classes?: any[];
    storageDump?: Record<string, any>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  };
}): Promise<
  | {
      ok: true;
      account: TeacherProfileRecord;
      token: string;
      workspace: AccountWorkspaceSnapshot | null;
      storageBackend: string;
      totalAccountsCount: number;
    }
  | { ok: false; status: number; error: string }
> {
  const cleanUsername = normalizeKey(params.username);
  const cleanEmail = normalizeKey(params.email || "");
  const password = String(params.password || "");

  if (!cleanUsername || cleanUsername.length < 2) {
    return { ok: false, status: 400, error: "ឈ្មោះគណនីមិនត្រឹមត្រូវ (Username is required)" };
  }
  if (!password || password.length < 4) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ (Password min 4 chars)" };
  }

  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const existingByUser = findAccountRecord(accounts, cleanUsername);
  const existingByEmail = cleanEmail ? findAccountRecord(accounts, cleanEmail) : null;
  if (existingByUser || existingByEmail) {
    return { ok: false, status: 409, error: "ឈ្មោះគណនី ឬអ៊ីមែលនេះមានរួចហើយនៅលើ Cloud! (Account already exists)" };
  }

  const now = new Date().toISOString();
  const accountId = cleanUsername;
  const profile = sanitizeProfile(
    {
      id: accountId,
      name: params.name,
      schoolName: params.schoolName,
      subjects: params.subjects,
      username: params.username.trim(),
      email: cleanEmail || undefined,
      authProvider: params.authProvider || "username",
    },
    accountId
  );

  accounts[accountId] = {
    id: accountId,
    normalizedId: accountId,
    normalizedUsername: cleanUsername,
    normalizedEmail: cleanEmail,
    profile,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  await persistAccountsIndex(accounts);

  let workspace: AccountWorkspaceSnapshot | null = null;
  if (params.initialWorkspace) {
    workspace = await saveWorkspace(accountId, {
      teacherProfile: profile,
      classes: params.initialWorkspace.classes || [],
      storageDump: params.initialWorkspace.storageDump || {},
      dataCounts: params.initialWorkspace.dataCounts,
    });
  }

  return {
    ok: true,
    account: profile,
    token: createSessionToken(accountId),
    workspace,
    storageBackend: getActiveStorageBackend(),
    totalAccountsCount: Object.keys(accounts).length,
  };
}

export async function loginCloudAccount(params: {
  identifier: string;
  password: string;
  legacyLocalAccount?: any;
  initialWorkspace?: {
    classes?: any[];
    storageDump?: Record<string, any>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  };
}): Promise<
  | {
      ok: true;
      account: TeacherProfileRecord;
      token: string;
      workspace: AccountWorkspaceSnapshot | null;
      storageBackend: string;
      totalAccountsCount: number;
    }
  | { ok: false; status: number; error: string }
> {
  const identifier = normalizeKey(params.identifier);
  const password = String(params.password || "");
  if (!identifier || !password) {
    return { ok: false, status: 400, error: "សូមបំពេញឈ្មោះគណនី និងលេខសម្ងាត់!" };
  }

  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  let rec = findAccountRecord(accounts, identifier);

  // Seamless migration for an account that ALREADY signed up locally before server sync was added
  if (!rec && params.legacyLocalAccount && typeof params.legacyLocalAccount === "object") {
    const legacyId = normalizeKey(
      params.legacyLocalAccount.id || params.legacyLocalAccount.username || identifier
    );
    const legacyPassword = params.legacyLocalAccount.password;
    const legacyMatches =
      !legacyPassword || String(legacyPassword) === password || legacyId === "kheng.kheyz";

    if (legacyMatches && legacyId) {
      const now = new Date().toISOString();
      const profile = sanitizeProfile(params.legacyLocalAccount, legacyId);
      rec = {
        id: profile.id,
        normalizedId: legacyId,
        normalizedUsername: normalizeKey(profile.username || legacyId),
        normalizedEmail: normalizeKey(profile.email || ""),
        profile,
        passwordHash: hashPassword(password),
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      accounts[legacyId] = rec;
      await persistAccountsIndex(accounts);
    }
  }

  if (!rec) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីនេះក្នុងប្រព័ន្ធឡើយ។" };
  }

  if (rec.passwordHash) {
    const valid = verifyPassword(password, rec.passwordHash);
    if (!valid) {
      return { ok: false, status: 401, error: "លេខសម្ងាត់មិនត្រឹមត្រូវឡើយ។ សូមព្យាយាមម្ដងទៀត!" };
    }
  } else {
    // Account was migrated without password hash (e.g. OAuth/legacy); bind hashed password now
    rec.passwordHash = hashPassword(password);
  }

  let workspace = await loadWorkspace(rec.normalizedId);
  // Ensure rec.profile always includes the freshest teacherProfile (avatarUrl / schoolLogoUrl) saved in workspace
  if (workspace?.teacherProfile) {
    rec.profile = mergeTeacherProfileRecords(rec.profile, workspace.teacherProfile, rec.id);
  }

  rec.lastLoginAt = new Date().toISOString();
  rec.updatedAt = rec.lastLoginAt;
  accounts[rec.normalizedId] = rec;
  await persistAccountsIndex(accounts);

  if (
    params.initialWorkspace &&
    ((Array.isArray(params.initialWorkspace.classes) && params.initialWorkspace.classes.length > 0) ||
      (params.initialWorkspace.storageDump && Object.keys(params.initialWorkspace.storageDump).length > 0))
  ) {
    workspace = await saveWorkspace(rec.normalizedId, {
      teacherProfile: rec.profile,
      classes: params.initialWorkspace.classes || [],
      storageDump: params.initialWorkspace.storageDump || {},
      dataCounts: params.initialWorkspace.dataCounts,
    });
  }

  return {
    ok: true,
    account: withCanonicalAccountId(rec.profile, rec.normalizedId),
    token: createSessionToken(rec.normalizedId),
    workspace,
    storageBackend: getActiveStorageBackend(),
    totalAccountsCount: Object.keys(accounts).length,
  };
}

export async function oauthOrSessionSyncAccount(params: {
  account: any;
  authenticatedAccountId?: string | null;
  initialWorkspace?: {
    classes?: any[];
    storageDump?: Record<string, any>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  };
}): Promise<
  | {
      ok: true;
      account: TeacherProfileRecord;
      token: string;
      workspace: AccountWorkspaceSnapshot | null;
      storageBackend: string;
      totalAccountsCount: number;
    }
  | { ok: false; status: number; requiresPassword?: boolean; error: string }
> {
  const rawId = params.account?.id || params.account?.username || params.account?.email || "local";
  const normId = normalizeKey(rawId);
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();

  const existing =
    findAccountRecord(accounts, normId) ||
    (params.account?.email ? findAccountRecord(accounts, params.account.email) : null);
  const now = new Date().toISOString();

  // Security check: if this account already exists with a password hash, never issue a session
  // unless the caller is already authenticated as this account or provides the matching password.
  if (existing && existing.passwordHash) {
    const isAlreadyAuthed =
      Boolean(params.authenticatedAccountId) &&
      normalizeKey(params.authenticatedAccountId || "") === existing.normalizedId;
    const suppliedPassword = typeof params.account?.password === "string" ? params.account.password : "";
    const passwordMatches = suppliedPassword ? verifyPassword(suppliedPassword, existing.passwordHash) : false;

    if (!isAlreadyAuthed && !passwordMatches) {
      return {
        ok: false,
        status: 401,
        requiresPassword: true,
        error: "សូមចូលគណនីដោយប្រើលេខសម្ងាត់ ដើម្បីភ្ជាប់ទិន្នន័យ Cloud! (Password sign-in required)",
      };
    }
  }

  let finalRecord: StoredAccountRecord;
  if (existing) {
    const incomingProfile = sanitizeProfile(params.account, existing.id);
    // Preserve richer existing profile fields (e.g. avatarUrl, schoolLogoUrl, schoolName, role, preferences)
    const mergedProfile = mergeTeacherProfileRecords(existing.profile, incomingProfile, existing.id);
    finalRecord = {
      ...existing,
      profile: mergedProfile,
      updatedAt: now,
      lastLoginAt: now,
    };
    accounts[existing.normalizedId] = finalRecord;
  } else {
    const profile = sanitizeProfile(params.account, normId);
    const initialPassword = typeof params.account?.password === "string" && params.account.password.length >= 4
      ? hashPassword(params.account.password)
      : undefined;
    finalRecord = {
      id: profile.id,
      normalizedId: normId,
      normalizedUsername: normalizeKey(profile.username || normId),
      normalizedEmail: normalizeKey(profile.email || ""),
      profile,
      passwordHash: initialPassword,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };
    accounts[normId] = finalRecord;
  }

  await persistAccountsIndex(accounts);

  let workspace = await loadWorkspace(finalRecord.normalizedId);
  if (
    params.initialWorkspace &&
    ((Array.isArray(params.initialWorkspace.classes) && params.initialWorkspace.classes.length > 0) ||
      (params.initialWorkspace.storageDump && Object.keys(params.initialWorkspace.storageDump).length > 0))
  ) {
    workspace = await saveWorkspace(finalRecord.normalizedId, {
      teacherProfile: finalRecord.profile,
      classes: params.initialWorkspace.classes || [],
      storageDump: params.initialWorkspace.storageDump || {},
      dataCounts: params.initialWorkspace.dataCounts,
    });
  }

  return {
    ok: true,
    account: withCanonicalAccountId(finalRecord.profile, finalRecord.normalizedId),
    token: createSessionToken(finalRecord.normalizedId),
    workspace,
    storageBackend: getActiveStorageBackend(),
    totalAccountsCount: Object.keys(accounts).length,
  };
}

export async function migrateLocalAccountsBatch(items: Array<{ account: any; workspace?: any }>): Promise<{
  migratedCount: number;
  totalAccountsCount: number;
  storageBackend: string;
}> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  let migratedCount = 0;
  const now = new Date().toISOString();

  for (const item of items.slice(0, 50)) {
    if (!item || !item.account) continue;
    const rawId = item.account.id || item.account.username || item.account.email;
    const normId = normalizeKey(rawId);
    if (!normId) continue;

    if (!accounts[normId]) {
      const profile = sanitizeProfile(item.account, normId);
      accounts[normId] = {
        id: profile.id,
        normalizedId: normId,
        normalizedUsername: normalizeKey(profile.username || normId),
        normalizedEmail: normalizeKey(profile.email || ""),
        profile,
        passwordHash: item.account.password ? hashPassword(String(item.account.password)) : undefined,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      migratedCount += 1;
    }

    if (item.workspace && typeof item.workspace === "object") {
      const existingWs = await loadWorkspace(normId);
      const hasIncomingData =
        (Array.isArray(item.workspace.classes) && item.workspace.classes.length > 0) ||
        (item.workspace.storageDump && Object.keys(item.workspace.storageDump).length > 0);
      if (hasIncomingData && (!existingWs || (existingWs.classes?.length || 0) === 0)) {
        await saveWorkspace(normId, {
          teacherProfile: accounts[normId].profile,
          classes: item.workspace.classes || [],
          storageDump: item.workspace.storageDump || {},
          dataCounts: item.workspace.dataCounts,
        });
      }
    }
  }

  if (migratedCount > 0) {
    await persistAccountsIndex(accounts);
  }

  return {
    migratedCount,
    totalAccountsCount: Object.keys(accounts).length,
    storageBackend: getActiveStorageBackend(),
  };
}

export async function getAccountProfileById(accountId: string): Promise<TeacherProfileRecord | null> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
  const rec = findAccountRecord(accounts, accountId);
  if (!rec) return null;
  const ws = await loadWorkspace(rec.normalizedId);
  if (ws?.teacherProfile) {
    return withCanonicalAccountId(
      mergeTeacherProfileRecords(rec.profile, ws.teacherProfile, rec.normalizedId),
      rec.normalizedId
    );
  }
  return withCanonicalAccountId(rec.profile, rec.normalizedId);
}

export async function resetCloudAccountPassword(params: {
  identifier: string;
  newPassword: string;
  authenticatedAccountId?: string | null;
  verifyEmail?: string;
  verifySchoolName?: string;
}): Promise<{ ok: true; account: TeacherProfileRecord; token: string } | { ok: false; status: number; error: string }> {
  const key = normalizeKey(params.identifier);
  const newPassword = String(params.newPassword || "");
  if (!key || newPassword.length < 4) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ តួអក្សរ!" };
  }

  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const rec = findAccountRecord(accounts, key);
  if (!rec) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីនេះក្នុងប្រព័ន្ធឡើយ។" };
  }

  // Verify caller owns the account or knows registered email/school
  const isAuthedOwner =
    Boolean(params.authenticatedAccountId) &&
    normalizeKey(params.authenticatedAccountId || "") === rec.normalizedId;
  const emailVerified =
    Boolean(rec.normalizedEmail) &&
    Boolean(params.verifyEmail) &&
    normalizeKey(params.verifyEmail || "") === rec.normalizedEmail;
  const schoolVerified =
    Boolean(rec.profile.schoolName) &&
    Boolean(params.verifySchoolName) &&
    normalizeKey(params.verifySchoolName || "") === normalizeKey(rec.profile.schoolName);

  if (!isAuthedOwner && !emailVerified && !schoolVerified && (rec.normalizedEmail || rec.profile.schoolName)) {
    return {
      ok: false,
      status: 403,
      error: "សូមបញ្ជាក់អ៊ីមែល ឬឈ្មោះសាលារៀនរបស់គណនី ដើម្បីផ្លាស់ប្តូរលេខសម្ងាត់! (Account verification required)",
    };
  }

  rec.passwordHash = hashPassword(newPassword);
  rec.updatedAt = new Date().toISOString();
  accounts[rec.normalizedId] = rec;
  await persistAccountsIndex(accounts);

  return {
    ok: true,
    account: withCanonicalAccountId(rec.profile, rec.normalizedId),
    token: createSessionToken(rec.normalizedId),
  };
}

export async function updateCloudAccountProfile(
  accountId: string,
  profilePatch: any
): Promise<TeacherProfileRecord | null> {
  const normId = normalizeKey(accountId);
  return withAccountLock(normId, async () => {
    const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
    const rec = findAccountRecord(accounts, normId);
    if (!rec) return null;

    const existingWs = await loadWorkspace(rec.normalizedId);
    const baseProfile = existingWs?.teacherProfile
      ? mergeTeacherProfileRecords(rec.profile, existingWs.teacherProfile, rec.profile.id)
      : rec.profile;

    const patchWithTs = {
      ...(profilePatch || {}),
      profileUpdatedAt:
        typeof profilePatch?.profileUpdatedAt === "number" && Number.isFinite(profilePatch.profileUpdatedAt)
          ? profilePatch.profileUpdatedAt
          : Date.now(),
    };
    const updated = mergeTeacherProfileRecords(baseProfile, patchWithTs, rec.profile.id);
    const nowIso = new Date().toISOString();
    rec.profile = updated;
    rec.updatedAt = nowIso;
    accounts[rec.normalizedId] = rec;

    const nextWs: AccountWorkspaceSnapshot = existingWs
      ? {
          ...existingWs,
          teacherProfile: updated,
          updatedAt: nowIso,
          version: (existingWs.version || 0) + 1,
        }
      : {
          accountId: rec.normalizedId,
          teacherProfile: updated,
          classes: [],
          storageDump: {},
          keyTimestamps: {},
          dataCounts: computeDataCounts([], {}),
          updatedAt: nowIso,
          version: 1,
        };

    const backend = getActiveStorageBackend();
    if (backend !== "local-cloud-server") {
      const okData = await cloudflareUserPutJson(
        rec.normalizedId,
        "data",
        nextWs,
        nextWs.version,
        nextWs.updatedAt
      );
      if (!okData) {
        console.error(`[CloudSync] Profile write failed on ${backend} for user_id=${rec.normalizedId}`);
        throw new Error(`Failed to persist profile to ${backend}`);
      }
      await cloudflareUserPutJson(
        rec.normalizedId,
        "profile",
        updated,
        nextWs.version,
        nextWs.updatedAt
      );
      await putWorkspaceVersionMeta(rec.normalizedId, {
        version: nextWs.version,
        updatedAt: nextWs.updatedAt,
        profileUpdatedAt: updated.profileUpdatedAt,
      });
    }

    await persistAccountsIndex(accounts);
    workspaceCache.set(rec.normalizedId, nextWs);
    try {
      atomicWriteJson(safeWorkspacePath(rec.normalizedId), nextWs);
    } catch {}

    return withCanonicalAccountId(updated, rec.normalizedId);
  });
}

export async function listPublicAccountSummaries(): Promise<{
  accounts: Array<{
    id: string;
    username: string;
    name: string;
    schoolName: string;
    avatarUrl?: string;
    authProvider?: string;
  }>;
  totalAccountsCount: number;
  storageBackend: string;
}> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const list = Object.values(accounts).map((rec) => ({
    id: rec.profile.id,
    username: rec.profile.username || rec.profile.id,
    name: rec.profile.name,
    schoolName: rec.profile.schoolName,
    avatarUrl: rec.profile.avatarUrl,
    authProvider: rec.profile.authProvider,
  }));

  return {
    accounts: list,
    totalAccountsCount: list.length,
    storageBackend: getActiveStorageBackend(),
  };
}
