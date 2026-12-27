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
  isAdmin?: boolean;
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
  sessionVersion?: number; // Incremented on password reset to revoke old sessions
  isAdmin?: boolean; // Server-authoritative admin flag — NEVER writable by regular client profile updates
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

let cachedEphemeralSessionSecret: string | null = null;
function getSessionSecret(): string {
  const envSeed =
    process.env.ACCOUNT_SESSION_SECRET?.trim() ||
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim() ||
    process.env.TURNSTILE_SECRET?.trim() ||
    process.env.VERCEL_PROJECT_ID?.trim() ||
    "";
  if (envSeed.length >= 12) {
    return crypto.createHash("sha256").update(`eduspin-session-v1:${envSeed}`).digest("hex");
  }
  if (!cachedEphemeralSessionSecret) {
    cachedEphemeralSessionSecret = crypto.randomBytes(32).toString("hex");
  }
  return cachedEphemeralSessionSecret;
}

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

export function createSessionToken(accountId: string, sessionVersion = 1): string {
  const safeVersion = Math.max(1, Math.floor(Number(sessionVersion) || 1));
  const payload = {
    sub: normalizeKey(accountId),
    sv: safeVersion,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    jti: crypto.randomBytes(8).toString("hex"),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encodedPayload).digest();
  return `${encodedPayload}.${base64UrlEncode(sig)}`;
}

export function verifySessionToken(
  token: string | null | undefined
): { accountId: string; sessionVersion: number } | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encodedPayload).digest();
    const providedSig = Buffer.from(
      encodedSig.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encodedSig.length + 3) % 4),
      "base64"
    );
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    const sv =
      typeof payload.sv === "number" && Number.isFinite(payload.sv) && payload.sv >= 1
        ? Math.floor(payload.sv)
        : 1;
    return { accountId: payload.sub, sessionVersion: sv };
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
  if (!password || password.length > 200) return false;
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
  // Allow safe http(s), relative /assets, and raster data:image/* (up to 800KB; SVG excluded)
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/assets/") ||
    (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) && trimmed.length <= 850_000)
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

function getConfiguredAdminEmail(): string {
  return normalizeKey(process.env.ADMIN_EMAIL || "");
}

function isAccountAdminRecord(rec: StoredAccountRecord | null | undefined): boolean {
  if (!rec) return false;
  const configuredEmail = getConfiguredAdminEmail();
  if (configuredEmail && rec.normalizedEmail && rec.normalizedEmail === configuredEmail) {
    return true;
  }
  return rec.isAdmin === true;
}

function withCanonicalAccountId(profile: TeacherProfileRecord, normId: string): TeacherProfileRecord {
  const safeBase: TeacherProfileRecord = { ...profile };
  delete safeBase.isAdmin;
  if (!normId || normalizeKey(safeBase.id) === normId) return safeBase;
  return { ...safeBase, id: normId };
}

function withServerAccountMeta(profile: TeacherProfileRecord, rec: StoredAccountRecord): TeacherProfileRecord {
  return {
    ...withCanonicalAccountId(profile, rec.normalizedId),
    isAdmin: isAccountAdminRecord(rec),
  };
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
let remoteIndexHydratedAt = 0;
const ACCOUNTS_INDEX_TTL_MS = 15_000;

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

/**
 * Keep the shared accounts index compact so it never hits Cloudflare D1's single-row size limit.
 * Full base64 avatars/logos remain persisted inside each teacher's dedicated eduspin_user_data row.
 */
function compactAccountRecordForIndex(rec: StoredAccountRecord): StoredAccountRecord {
  const prof = rec.profile ? { ...rec.profile } : ({ id: rec.id, name: rec.id, schoolName: "" } as TeacherProfileRecord);
  if (typeof prof.avatarUrl === "string" && prof.avatarUrl.startsWith("data:") && prof.avatarUrl.length > 4096) {
    delete prof.avatarUrl;
  }
  if (typeof prof.schoolLogoUrl === "string" && prof.schoolLogoUrl.startsWith("data:") && prof.schoolLogoUrl.length > 4096) {
    delete prof.schoolLogoUrl;
  }
  return {
    ...rec,
    profile: prof,
  };
}

async function hydrateAccountsFromCloudflareIfNeeded(forceRefresh = true): Promise<Record<string, StoredAccountRecord>> {
  const local = loadAccountsIndexFromDisk();
  const cfg = getCloudflareConfig();
  if (cfg.mode === "local-cloud-server") {
    return local;
  }
  if (!forceRefresh && remoteIndexHydrated && Date.now() - remoteIndexHydratedAt < ACCOUNTS_INDEX_TTL_MS) {
    return local;
  }
  remoteIndexHydrated = true;
  remoteIndexHydratedAt = Date.now();
  let remote = await cloudflareGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
  if ((!remote || !remote.accounts) && cfg.mode === "cloudflare-d1" && cfg.kvNamespaceId) {
    remote = await cloudflareKvGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
  }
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
      accountsCache = local;
      try {
        atomicWriteJson(INDEX_FILE, { accounts: local, updatedAt: new Date().toISOString() });
      } catch {}
    }
  }
  return local;
}

async function persistAccountsIndex(
  accounts: Record<string, StoredAccountRecord>,
  options?: { deletedIds?: string[] }
): Promise<void> {
  return withAccountLock("__accounts_index__", async () => {
    const deletedSet = new Set((options?.deletedIds || []).map((id) => normalizeKey(id)).filter(Boolean));
    const cfg = getCloudflareConfig();

    // Merge with latest remote accounts before writing so warm serverless instances never overwrite each other
    if (cfg.mode !== "local-cloud-server") {
      const remote = await cloudflareGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
      if (remote && remote.accounts && typeof remote.accounts === "object") {
        for (const [k, remoteRec] of Object.entries(remote.accounts)) {
          const normKey = normalizeKey(k);
          if (deletedSet.has(normKey) || deletedSet.has(normalizeKey(remoteRec.normalizedId))) {
            continue;
          }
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

    for (const delId of deletedSet) {
      delete accounts[delId];
    }

    const compactAccounts: Record<string, StoredAccountRecord> = {};
    for (const [k, rec] of Object.entries(accounts)) {
      compactAccounts[k] = compactAccountRecordForIndex(rec);
    }

    accountsCache = compactAccounts;
    const payload: AccountIndexFile = {
      accounts: compactAccounts,
      updatedAt: new Date().toISOString(),
    };

    if (cfg.mode !== "local-cloud-server") {
      let ok = await cloudflarePutJson("eduspin:accounts:index:v1", payload);
      if (!ok) {
        await new Promise((r) => setTimeout(r, 250));
        ok = await cloudflarePutJson("eduspin:accounts:index:v1", payload);
      }
      if (!ok) {
        console.error(`[CloudAccounts] Failed to persist accounts index to ${cfg.mode}`);
        throw new Error(`Failed to persist accounts index to ${cfg.mode}`);
      }
      if (cfg.mode === "cloudflare-d1" && cfg.kvNamespaceId) {
        void cloudflareKvPutJson("eduspin:accounts:index:v1", payload);
      }
    }

    try {
      atomicWriteJson(INDEX_FILE, payload);
    } catch {}
  });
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

export async function verifyActiveAccountSession(
  accountId: string,
  tokenSessionVersion: number,
  options?: { forceRefresh?: boolean }
): Promise<{ valid: boolean; account?: StoredAccountRecord }> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded(options?.forceRefresh ?? false);
  const rec = findAccountRecord(accounts, accountId);
  if (!rec) return { valid: false };
  const currentVersion = Math.max(1, Math.floor(Number(rec.sessionVersion) || 1));
  if (tokenSessionVersion !== currentVersion) {
    return { valid: false };
  }
  return { valid: true, account: rec };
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
  if (!password || password.length < 6) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ (Password min 6 chars)" };
  }
  if (password.length > 200) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់វែងពេក (Password max 200 chars)" };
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
    sessionVersion: 1,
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
    account: withServerAccountMeta(profile, accounts[accountId]),
    token: createSessionToken(accountId, accounts[accountId].sessionVersion || 1),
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
  if (!identifier || !password || password.length > 200) {
    return { ok: false, status: 400, error: "សូមបំពេញឈ្មោះគណនី និងលេខសម្ងាត់!" };
  }

  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  let rec = findAccountRecord(accounts, identifier);

  // Seamless migration for an account that ALREADY signed up locally before server sync was added
  if (!rec && params.legacyLocalAccount && typeof params.legacyLocalAccount === "object") {
    const legacyId = normalizeKey(
      params.legacyLocalAccount.id || params.legacyLocalAccount.username || identifier
    );
    const legacyEmail = normalizeKey(params.legacyLocalAccount.email || "");
    const legacyPassword = params.legacyLocalAccount.password;
    const legacyMatches =
      Boolean(legacyPassword) && String(legacyPassword) === password && password.length >= 4;
    const emailConflict = Boolean(legacyEmail && findAccountRecord(accounts, legacyEmail));

    if (legacyMatches && legacyId && !emailConflict) {
      const now = new Date().toISOString();
      const profile = sanitizeProfile(params.legacyLocalAccount, legacyId);
      rec = {
        id: profile.id,
        normalizedId: legacyId,
        normalizedUsername: normalizeKey(profile.username || legacyId),
        normalizedEmail: legacyEmail,
        profile,
        passwordHash: hashPassword(password),
        sessionVersion: 1,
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

  if (!rec.passwordHash) {
    return {
      ok: false,
      status: 401,
      error: "គណនីនេះត្រូវបានបង្កើតតាម Google/Facebook/Telegram ឬមិនទាន់មានលេខសម្ងាត់ — សូមចូលតាមវិធីដើម ឬសុំ Admin កំណត់លេខសម្ងាត់!",
    };
  }

  const valid = verifyPassword(password, rec.passwordHash);
  if (!valid) {
    return { ok: false, status: 401, error: "លេខសម្ងាត់មិនត្រឹមត្រូវឡើយ។ សូមព្យាយាមម្ដងទៀត!" };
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
    account: withServerAccountMeta(rec.profile, rec),
    token: createSessionToken(rec.normalizedId, rec.sessionVersion || 1),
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

  // Security check: if this account already exists with a password hash or uses username/email auth,
  // never issue a session unless caller is already authenticated as this account or provides the matching password.
  const isAlreadyAuthed = Boolean(
    existing &&
      params.authenticatedAccountId &&
      normalizeKey(params.authenticatedAccountId) === existing.normalizedId
  );
  if (
    existing &&
    (existing.passwordHash ||
      existing.profile.authProvider === "username" ||
      existing.profile.authProvider === "email")
  ) {
    const suppliedPassword = typeof params.account?.password === "string" ? params.account.password : "";
    const passwordMatches =
      suppliedPassword && existing.passwordHash
        ? verifyPassword(suppliedPassword, existing.passwordHash)
        : false;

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
    // Prevent unauthenticated OAuth sync from altering an existing account's identity fields
    const protectedPatch: Partial<TeacherProfileRecord> = isAlreadyAuthed
      ? incomingProfile
      : {
          ...incomingProfile,
          email: existing.profile.email,
          authProvider: existing.profile.authProvider,
          username: existing.profile.username,
        };
    // Preserve richer existing profile fields (e.g. avatarUrl, schoolLogoUrl, schoolName, role, preferences)
    const mergedProfile = mergeTeacherProfileRecords(existing.profile, protectedPatch, existing.id);
    finalRecord = {
      ...existing,
      profile: mergedProfile,
      updatedAt: now,
      lastLoginAt: now,
    };
    accounts[existing.normalizedId] = finalRecord;
  } else {
    const profile = sanitizeProfile(params.account, normId);
    const initialPassword =
      typeof params.account?.password === "string" &&
      params.account.password.length >= 6 &&
      params.account.password.length <= 200
        ? hashPassword(params.account.password)
        : undefined;
    finalRecord = {
      id: profile.id,
      normalizedId: normId,
      normalizedUsername: normalizeKey(profile.username || normId),
      normalizedEmail: normalizeKey(profile.email || ""),
      profile,
      passwordHash: initialPassword,
      sessionVersion: 1,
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
    account: withServerAccountMeta(finalRecord.profile, finalRecord),
    token: createSessionToken(finalRecord.normalizedId, finalRecord.sessionVersion || 1),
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
    return withServerAccountMeta(
      mergeTeacherProfileRecords(rec.profile, ws.teacherProfile, rec.normalizedId),
      rec
    );
  }
  return withServerAccountMeta(rec.profile, rec);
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
  if (!key || newPassword.length < 6) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!" };
  }
  if (newPassword.length > 200) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ថ្មីវែងពេក!" };
  }

  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const rec = findAccountRecord(accounts, key);
  if (!rec) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីនេះក្នុងប្រព័ន្ធឡើយ។" };
  }

  // Require either authenticated owner OR exact email match (school name alone is shared across teachers)
  const isAuthedOwner =
    Boolean(params.authenticatedAccountId) &&
    normalizeKey(params.authenticatedAccountId || "") === rec.normalizedId;
  const emailVerified =
    Boolean(rec.normalizedEmail) &&
    Boolean(params.verifyEmail) &&
    normalizeKey(params.verifyEmail || "") === rec.normalizedEmail;

  if (!isAuthedOwner && !emailVerified) {
    return {
      ok: false,
      status: 403,
      error: rec.normalizedEmail
        ? "សូមបញ្ជាក់អ៊ីមែលរបស់គណនីឱ្យបានត្រឹមត្រូវ ឬទាក់ទង Admin ដើម្បីផ្លាស់ប្តូរលេខសម្ងាត់!"
        : "គណនីនេះមិនមានអ៊ីមែលសម្រាប់ផ្ទៀងផ្ទាត់ទេ — សូមទាក់ទង Admin ដើម្បីកំណត់លេខសម្ងាត់ថ្មី!",
    };
  }

  rec.passwordHash = hashPassword(newPassword);
  rec.sessionVersion = Math.max(1, Math.floor(Number(rec.sessionVersion) || 1)) + 1;
  rec.updatedAt = new Date().toISOString();
  accounts[rec.normalizedId] = rec;
  await persistAccountsIndex(accounts);

  return {
    ok: true,
    account: withServerAccountMeta(rec.profile, rec),
    token: createSessionToken(rec.normalizedId, rec.sessionVersion),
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

    return withServerAccountMeta(updated, rec);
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

// =========================================================================
// ADMIN ACCOUNT MANAGEMENT (Server-Enforced RBAC)
// =========================================================================

export interface AdminUserSummary {
  id: string;
  username: string;
  name: string;
  email?: string;
  schoolName: string;
  subjects?: string;
  gender?: "ប្រុស" | "ស្រី";
  title?: string;
  isAdmin: boolean;
  isEnvAdmin: boolean;
  authProvider?: string;
  createdAt: string;
  lastLoginAt: string;
  updatedAt: string;
}

function toAdminUserSummary(rec: StoredAccountRecord): AdminUserSummary {
  const configuredEmail = getConfiguredAdminEmail();
  const isEnvAdmin = Boolean(configuredEmail && rec.normalizedEmail && rec.normalizedEmail === configuredEmail);
  return {
    id: rec.profile.id,
    username: rec.profile.username || rec.id,
    name: rec.profile.name || rec.profile.username || rec.id,
    email: rec.profile.email || undefined,
    schoolName: rec.profile.schoolName || "",
    subjects: rec.profile.subjects || undefined,
    gender: rec.profile.gender,
    title: rec.profile.title || undefined,
    isAdmin: isAccountAdminRecord(rec),
    isEnvAdmin,
    authProvider: rec.profile.authProvider || "username",
    createdAt: rec.createdAt,
    lastLoginAt: rec.lastLoginAt,
    updatedAt: rec.updatedAt,
  };
}

function hasAnyAdminAccount(accounts: Record<string, StoredAccountRecord>): boolean {
  return Object.values(accounts).some((rec) => isAccountAdminRecord(rec));
}

export async function getAdminStatusForAccount(accountId: string): Promise<{
  isAdmin: boolean;
  hasAnyAdmin: boolean;
  canClaimAdmin: boolean;
  configuredByEnv: boolean;
  storageBackend: string;
}> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
  const rec = findAccountRecord(accounts, accountId);
  const configuredByEnv = Boolean(getConfiguredAdminEmail());
  const anyAdmin = hasAnyAdminAccount(accounts);
  const isAdmin = isAccountAdminRecord(rec);
  return {
    isAdmin,
    hasAnyAdmin: anyAdmin,
    canClaimAdmin: Boolean(rec) && !configuredByEnv && !anyAdmin,
    configuredByEnv,
    storageBackend: getActiveStorageBackend(),
  };
}

export async function claimInitialAdmin(accountId: string): Promise<
  | { ok: true; account: TeacherProfileRecord }
  | { ok: false; status: number; error: string }
> {
  return withAccountLock("__admin_claim__", async () => {
    const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
    const rec = findAccountRecord(accounts, accountId);
    if (!rec) {
      return { ok: false, status: 404, error: "រកមិនឃើញគណនីនេះឡើយ។" };
    }
    if (getConfiguredAdminEmail()) {
      if (isAccountAdminRecord(rec)) {
        return { ok: true, account: withServerAccountMeta(rec.profile, rec) };
      }
      return { ok: false, status: 403, error: "Admin ត្រូវបានកំណត់រួចហើយនៅក្នុង Server Secrets (ADMIN_EMAIL)។" };
    }
    if (hasAnyAdminAccount(accounts)) {
      if (isAccountAdminRecord(rec)) {
        return { ok: true, account: withServerAccountMeta(rec.profile, rec) };
      }
      return { ok: false, status: 403, error: "មានគណនី Admin រួចហើយនៅក្នុងប្រព័ន្ធ!" };
    }
    rec.isAdmin = true;
    rec.updatedAt = new Date().toISOString();
    accounts[rec.normalizedId] = rec;
    await persistAccountsIndex(accounts);
    return { ok: true, account: withServerAccountMeta(rec.profile, rec) };
  });
}

async function requireAdminCaller(callerId: string): Promise<
  | { ok: true; accounts: Record<string, StoredAccountRecord>; caller: StoredAccountRecord }
  | { ok: false; status: number; error: string }
> {
  const accounts = await hydrateAccountsFromCloudflareIfNeeded(true);
  const caller = findAccountRecord(accounts, callerId);
  if (!caller) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  if (!isAccountAdminRecord(caller)) {
    return { ok: false, status: 403, error: "Forbidden — Admin access required" };
  }
  return { ok: true, accounts, caller };
}

export async function adminListTeacherAccounts(callerId: string): Promise<
  | { ok: true; accounts: AdminUserSummary[]; totalAccountsCount: number; storageBackend: string }
  | { ok: false; status: number; error: string }
> {
  const authCheck = await requireAdminCaller(callerId);
  if ("error" in authCheck) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }

  const list = Object.values(authCheck.accounts)
    .map(toAdminUserSummary)
    .sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });

  return {
    ok: true,
    accounts: list,
    totalAccountsCount: list.length,
    storageBackend: getActiveStorageBackend(),
  };
}

export async function adminCreateTeacherAccount(
  callerId: string,
  params: {
    name: string;
    username: string;
    password: string;
    email?: string;
    schoolName?: string;
    subjects?: string;
    gender?: "ប្រុស" | "ស្រី";
    title?: string;
    makeAdmin?: boolean;
  }
): Promise<
  | { ok: true; account: AdminUserSummary; totalAccountsCount: number }
  | { ok: false; status: number; error: string }
> {
  const authCheck = await requireAdminCaller(callerId);
  if ("error" in authCheck) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }

  const cleanUsername = normalizeKey(params.username);
  const cleanEmail = normalizeKey(params.email || "");
  const password = String(params.password || "");
  const cleanName = sanitizeString(params.name || "", 160);

  if (!cleanName) {
    return { ok: false, status: 400, error: "សូមបំពេញឈ្មោះគ្រូបង្រៀន!" };
  }
  if (!cleanUsername || cleanUsername.length < 3 || !/^[a-z0-9._-]+$/.test(cleanUsername)) {
    return {
      ok: false,
      status: 400,
      error: "ឈ្មោះគណនីត្រូវមានយ៉ាងតិច ៣ តួអក្សរ (ប្រើបានតែ a-z, 0-9, ., _, -)!",
    };
  }
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, status: 400, error: "ទម្រង់អ៊ីមែលមិនត្រឹមត្រូវ!" };
  }
  if (password.length < 6 || password.length > 200) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ត្រូវមានចន្លោះ ៦ ដល់ ២០០ តួអក្សរ!" };
  }

  const accounts = authCheck.accounts;
  if (findAccountRecord(accounts, cleanUsername) || (cleanEmail && findAccountRecord(accounts, cleanEmail))) {
    return { ok: false, status: 409, error: "ឈ្មោះគណនី ឬអ៊ីមែលនេះមានរួចហើយនៅលើ Cloud!" };
  }

  const now = new Date().toISOString();
  const profile = sanitizeProfile(
    {
      id: cleanUsername,
      name: cleanName,
      username: sanitizeString(params.username, 120),
      email: cleanEmail || undefined,
      schoolName: sanitizeString(params.schoolName || "", 240),
      subjects: sanitizeString(params.subjects || "", 200) || undefined,
      gender: params.gender === "ស្រី" ? "ស្រី" : params.gender === "ប្រុស" ? "ប្រុស" : undefined,
      title: sanitizeString(params.title || "", 60) || undefined,
      authProvider: cleanEmail ? "email" : "username",
      profileUpdatedAt: Date.now(),
    },
    cleanUsername
  );

  const newRec: StoredAccountRecord = {
    id: cleanUsername,
    normalizedId: cleanUsername,
    normalizedUsername: cleanUsername,
    normalizedEmail: cleanEmail,
    profile,
    passwordHash: hashPassword(password),
    sessionVersion: 1,
    isAdmin: params.makeAdmin === true,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  accounts[cleanUsername] = newRec;
  await persistAccountsIndex(accounts);

  // Initialize an isolated empty workspace in D1/KV scoped strictly to the new teacher's user_id
  await saveWorkspace(cleanUsername, {
    teacherProfile: profile,
    classes: [],
    storageDump: {},
    dataCounts: computeDataCounts([], {}),
  });

  return {
    ok: true,
    account: toAdminUserSummary(newRec),
    totalAccountsCount: Object.keys(accounts).length,
  };
}

export async function adminResetTeacherPassword(
  callerId: string,
  targetAccountId: string,
  newPassword: string
): Promise<{ ok: true; account: AdminUserSummary; revokedAccountId: string } | { ok: false; status: number; error: string }> {
  const authCheck = await requireAdminCaller(callerId);
  if ("error" in authCheck) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }

  const password = String(newPassword || "");
  if (password.length < 6 || password.length > 200) {
    return { ok: false, status: 400, error: "លេខសម្ងាត់ថ្មីត្រូវមានចន្លោះ ៦ ដល់ ២០០ តួអក្សរ!" };
  }

  const target = findAccountRecord(authCheck.accounts, targetAccountId);
  if (!target) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីគ្រូនេះឡើយ។" };
  }

  target.passwordHash = hashPassword(password);
  target.sessionVersion = Math.max(1, Math.floor(Number(target.sessionVersion) || 1)) + 1;
  target.updatedAt = new Date().toISOString();
  authCheck.accounts[target.normalizedId] = target;
  await persistAccountsIndex(authCheck.accounts);

  return { ok: true, account: toAdminUserSummary(target), revokedAccountId: target.normalizedId };
}

export async function adminSetTeacherRole(
  callerId: string,
  targetAccountId: string,
  makeAdmin: boolean
): Promise<{ ok: true; account: AdminUserSummary } | { ok: false; status: number; error: string }> {
  const authCheck = await requireAdminCaller(callerId);
  if ("error" in authCheck) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }

  const target = findAccountRecord(authCheck.accounts, targetAccountId);
  if (!target) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីគ្រូនេះឡើយ។" };
  }
  if (!makeAdmin && target.normalizedId === authCheck.caller.normalizedId) {
    return { ok: false, status: 400, error: "អ្នកមិនអាចដកសិទ្ធិ Admin ពីគណនីខ្លួនឯងបានទេ!" };
  }
  const configuredEmail = getConfiguredAdminEmail();
  if (!makeAdmin && configuredEmail && target.normalizedEmail === configuredEmail) {
    return { ok: false, status: 400, error: "មិនអាចដកសិទ្ធិ Admin ពីអ៊ីមែលដែលកំណត់ក្នុង Server បានទេ!" };
  }

  target.isAdmin = Boolean(makeAdmin);
  target.updatedAt = new Date().toISOString();
  authCheck.accounts[target.normalizedId] = target;
  await persistAccountsIndex(authCheck.accounts);

  return { ok: true, account: toAdminUserSummary(target) };
}

export async function adminDeleteTeacherAccount(
  callerId: string,
  targetAccountId: string
): Promise<{ ok: true; deletedId: string; totalAccountsCount: number } | { ok: false; status: number; error: string }> {
  const authCheck = await requireAdminCaller(callerId);
  if ("error" in authCheck) {
    return { ok: false, status: authCheck.status, error: authCheck.error };
  }

  const target = findAccountRecord(authCheck.accounts, targetAccountId);
  if (!target) {
    return { ok: false, status: 404, error: "រកមិនឃើញគណនីគ្រូនេះឡើយ។" };
  }
  if (target.normalizedId === authCheck.caller.normalizedId) {
    return { ok: false, status: 400, error: "អ្នកមិនអាចលុបគណនី Admin ខ្លួនឯងបានទេ!" };
  }
  const configuredEmail = getConfiguredAdminEmail();
  if (configuredEmail && target.normalizedEmail === configuredEmail) {
    return { ok: false, status: 400, error: "មិនអាចលុបគណនី Admin ចម្បងបានទេ!" };
  }

  delete authCheck.accounts[target.normalizedId];
  await persistAccountsIndex(authCheck.accounts, { deletedIds: [target.normalizedId] });
  await deleteUserWorkspace(target.normalizedId);

  return {
    ok: true,
    deletedId: target.normalizedId,
    totalAccountsCount: Object.keys(authCheck.accounts).length,
  };
}
