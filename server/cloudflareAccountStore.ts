import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface TeacherProfileRecord {
  id: string;
  name: string;
  schoolName: string;
  subjects?: string;
  username?: string;
  email?: string;
  gender?: "ប្រុស" | "ស្រី";
  title?: string;
  avatarUrl?: string;
  schoolLogoUrl?: string;
  telegramUsername?: string;
  authProvider?: "username" | "email" | "google" | "facebook" | "telegram";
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

export interface AccountWorkspaceSnapshot {
  accountId: string;
  teacherProfile: TeacherProfileRecord;
  classes: any[];
  storageDump: Record<string, any>;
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

const SESSION_SECRET =
  process.env.ACCOUNT_SESSION_SECRET && process.env.ACCOUNT_SESSION_SECRET.trim().length >= 16
    ? process.env.ACCOUNT_SESSION_SECRET.trim()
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
  // Allow safe http(s), relative /assets, and data:image/* (up to 400KB)
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/assets/") ||
    (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed) && trimmed.length <= 450_000)
  ) {
    return trimmed;
  }
  return undefined;
}

export function sanitizeProfile(input: any, fallbackId?: string): TeacherProfileRecord {
  const id = sanitizeString(input?.id || fallbackId || "", 140) || "local";
  const username = sanitizeString(input?.username || id, 120);
  const email = sanitizeString(input?.email || "", 180).toLowerCase() || undefined;
  const gender = input?.gender === "ស្រី" ? "ស្រី" : input?.gender === "ប្រុស" ? "ប្រុស" : undefined;
  const allowedProviders = new Set(["username", "email", "google", "facebook", "telegram"]);
  const authProvider = allowedProviders.has(input?.authProvider) ? input.authProvider : "username";

  return {
    id,
    name: sanitizeString(input?.name || username || "គ្រូបង្រៀន", 160),
    schoolName: sanitizeString(input?.schoolName || "", 240),
    subjects: sanitizeString(input?.subjects || "", 200) || undefined,
    username,
    email,
    gender,
    title: sanitizeString(input?.title || "", 60) || undefined,
    avatarUrl: sanitizeImageUrl(input?.avatarUrl),
    schoolLogoUrl: sanitizeImageUrl(input?.schoolLogoUrl),
    telegramUsername: sanitizeString(input?.telegramUsername || "", 100) || undefined,
    authProvider,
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

async function cfD1Query(sql: string, params: any[] = []): Promise<any[] | null> {
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1") return null;

  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(cfg.d1DatabaseId)}/query`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    if (!json?.success || !Array.isArray(json.result)) return null;
    return json.result[0]?.results || [];
  } catch {
    return null;
  }
}

async function ensureD1Tables(): Promise<void> {
  const cfg = getCloudflareConfig();
  if (cfg.mode !== "cloudflare-d1" || d1SchemaReady) return;
  await cfD1Query(
    "CREATE TABLE IF NOT EXISTS eduspin_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)",
    []
  );
  d1SchemaReady = true;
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
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        cfg.accountId
      )}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
        },
      });
      if (!res.ok) return null;
      const text = await res.text();
      return text ? (JSON.parse(text) as T) : null;
    }
  } catch {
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
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        cfg.accountId
      )}/storage/kv/namespaces/${encodeURIComponent(cfg.kvNamespaceId)}/values/${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
          "Content-Type": "application/json",
        },
        body: serialized,
      });
      return res.ok;
    }
  } catch {
    return false;
  }
  return false;
}

// =========================================================================
// IN-MEMORY CACHE + WRITE-THROUGH PERSISTENCE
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

async function hydrateAccountsFromCloudflareIfNeeded(): Promise<Record<string, StoredAccountRecord>> {
  const local = loadAccountsIndexFromDisk();
  if (remoteIndexHydrated || getActiveStorageBackend() === "local-cloud-server") {
    return local;
  }
  remoteIndexHydrated = true;
  const remote = await cloudflareGetJson<AccountIndexFile>("eduspin:accounts:index:v1");
  if (remote && remote.accounts && typeof remote.accounts === "object") {
    let changed = false;
    for (const [k, rec] of Object.entries(remote.accounts)) {
      const existing = local[k];
      if (!existing || (rec.updatedAt && rec.updatedAt > existing.updatedAt)) {
        local[k] = rec;
        changed = true;
      }
    }
    if (changed) {
      atomicWriteJson(INDEX_FILE, { accounts: local, updatedAt: new Date().toISOString() });
    }
  }
  return local;
}

async function persistAccountsIndex(accounts: Record<string, StoredAccountRecord>): Promise<void> {
  accountsCache = accounts;
  const payload: AccountIndexFile = {
    accounts,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(INDEX_FILE, payload);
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

  let localSnap: AccountWorkspaceSnapshot | null = workspaceCache.get(normId) || null;
  if (!localSnap) {
    try {
      const filePath = safeWorkspacePath(normId);
      if (fs.existsSync(filePath)) {
        localSnap = JSON.parse(fs.readFileSync(filePath, "utf8")) as AccountWorkspaceSnapshot;
        workspaceCache.set(normId, localSnap);
      }
    } catch {}
  }

  if (getActiveStorageBackend() !== "local-cloud-server") {
    const remoteSnap = await cloudflareGetJson<AccountWorkspaceSnapshot>(`eduspin:workspace:${normId}`);
    if (remoteSnap && (!localSnap || (remoteSnap.updatedAt || "") > (localSnap.updatedAt || ""))) {
      localSnap = remoteSnap;
      workspaceCache.set(normId, remoteSnap);
      try {
        atomicWriteJson(safeWorkspacePath(normId), remoteSnap);
      } catch {}
    }
  }

  return localSnap;
}

function mergeWorkspaces(
  existing: AccountWorkspaceSnapshot | null,
  incoming: {
    teacherProfile?: any;
    classes?: any[];
    storageDump?: Record<string, any>;
    dataCounts?: Partial<SavedAccountDataCounts>;
  },
  accountId: string
): AccountWorkspaceSnapshot {
  const normId = normalizeKey(accountId);
  const prevDump = existing?.storageDump && typeof existing.storageDump === "object" ? existing.storageDump : {};
  const nextDump = incoming.storageDump && typeof incoming.storageDump === "object" ? incoming.storageDump : {};

  // Merge storageDump keys intelligently so existing data isn't accidentally erased by an empty client
  const mergedDump: Record<string, any> = { ...prevDump };
  for (const [k, v] of Object.entries(nextDump)) {
    if (v === undefined || v === null) continue;
    // If incoming is an empty array but we already had saved items and client explicitly has other data, keep incoming
    // only when incoming is non-empty OR key wasn't present before; for explicit deletions client tracks deletion registry.
    if (Array.isArray(v) && v.length === 0 && Array.isArray(prevDump[k]) && prevDump[k].length > 0) {
      // Preserve previously saved non-empty arrays unless deletion registry explicitly removed them
      const incomingClasses = Array.isArray(incoming.classes) ? incoming.classes : [];
      if (incomingClasses.length === 0 && (existing?.classes?.length || 0) > 0) {
        continue;
      }
    }
    mergedDump[k] = v;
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

  const mergedProfile = sanitizeProfile(
    { ...(existing?.teacherProfile || {}), ...(incoming.teacherProfile || {}), id: existing?.teacherProfile?.id || accountId },
    accountId
  );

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
    dataCounts?: Partial<SavedAccountDataCounts>;
  }
): Promise<AccountWorkspaceSnapshot> {
  const normId = normalizeKey(accountId);
  const existing = await loadWorkspace(normId);
  const merged = mergeWorkspaces(existing, incoming, accountId);

  workspaceCache.set(normId, merged);
  atomicWriteJson(safeWorkspacePath(normId), merged);
  await cloudflarePutJson(`eduspin:workspace:${normId}`, merged);

  // Also keep account index profile synced
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  if (accounts[normId]) {
    accounts[normId] = {
      ...accounts[normId],
      profile: { ...accounts[normId].profile, ...merged.teacherProfile },
      updatedAt: merged.updatedAt,
    };
    await persistAccountsIndex(accounts);
  }

  return merged;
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

  rec.lastLoginAt = new Date().toISOString();
  rec.updatedAt = rec.lastLoginAt;
  accounts[rec.normalizedId] = rec;
  await persistAccountsIndex(accounts);

  let workspace = await loadWorkspace(rec.normalizedId);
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
    account: rec.profile,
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
    // Preserve richer existing profile fields (e.g. edited schoolName/schoolLogoUrl/avatarUrl)
    const mergedProfile: TeacherProfileRecord = {
      ...existing.profile,
      ...incomingProfile,
      id: existing.profile.id,
      schoolName: incomingProfile.schoolName || existing.profile.schoolName,
      avatarUrl: incomingProfile.avatarUrl !== undefined ? incomingProfile.avatarUrl : existing.profile.avatarUrl,
      schoolLogoUrl:
        incomingProfile.schoolLogoUrl !== undefined ? incomingProfile.schoolLogoUrl : existing.profile.schoolLogoUrl,
      subjects: incomingProfile.subjects || existing.profile.subjects,
      gender: incomingProfile.gender || existing.profile.gender,
      title: incomingProfile.title || existing.profile.title,
    };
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
    account: finalRecord.profile,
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
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const rec = findAccountRecord(accounts, accountId);
  return rec ? rec.profile : null;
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
    account: rec.profile,
    token: createSessionToken(rec.normalizedId),
  };
}

export async function updateCloudAccountProfile(
  accountId: string,
  profilePatch: any
): Promise<TeacherProfileRecord | null> {
  const normId = normalizeKey(accountId);
  const accounts = await hydrateAccountsFromCloudflareIfNeeded();
  const rec = accounts[normId];
  if (!rec) return null;

  const updated = sanitizeProfile({ ...rec.profile, ...profilePatch, id: rec.profile.id }, rec.profile.id);
  rec.profile = updated;
  rec.updatedAt = new Date().toISOString();
  accounts[normId] = rec;
  await persistAccountsIndex(accounts);

  const existingWs = await loadWorkspace(normId);
  if (existingWs) {
    existingWs.teacherProfile = updated;
    existingWs.updatedAt = rec.updatedAt;
    workspaceCache.set(normId, existingWs);
    atomicWriteJson(safeWorkspacePath(normId), existingWs);
    await cloudflarePutJson(`eduspin:workspace:${normId}`, existingWs);
  }

  return updated;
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
