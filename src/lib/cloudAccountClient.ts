import { ClassInfo, QuizCard, QuizChapter, QuizSubject, Student, TeacherAccount } from "../types";
import { getDeletedClassIds, getDeletedStudentIds } from "./deletionRegistry";
import { isDemoClassObject, isDemoStudentObject, LOCAL_ACCOUNTS_KEY } from "./firebase";
import { calculateSystemStats } from "./systemStats";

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

export interface CloudWorkspacePayload {
  accountId: string;
  teacherProfile: TeacherAccount;
  classes: ClassInfo[];
  storageDump: Record<string, any>;
  keyTimestamps?: Record<string, number>;
  dataCounts: SavedAccountDataCounts;
  updatedAt?: string;
  version?: number;
}

export interface CloudAuthResult {
  ok: boolean;
  account?: TeacherAccount;
  token?: string;
  workspace?: CloudWorkspacePayload | null;
  storageBackend?: string;
  totalAccountsCount?: number;
  requiresPassword?: boolean;
  error?: string;
}

export type CloudSyncIndicatorState = "syncing" | "synced" | "offline" | "error";

export interface CloudSyncLifecycleEvent {
  state: CloudSyncIndicatorState;
  message?: string;
  queued?: boolean;
  updatedAt?: string;
}

export interface CloudSyncStatusSnapshot {
  syncedAt: string | null;
  storageBackend: string;
  dataCounts: SavedAccountDataCounts;
  totalAccountsCount?: number;
}

// =========================================================================
// IN-MEMORY SESSION TOKEN (NEVER STORED IN localStorage OR sessionStorage)
// =========================================================================

const LEGACY_KEY_TIMESTAMPS_KEY = "eduspin_key_timestamps_v1";
const LEGACY_OFFLINE_QUEUE_KEY = "eduspin_offline_sync_queue_v1";
const USER_CACHE_PREFIX = "eduspin_cache_";
const USER_KEY_TIMESTAMPS_PREFIX = "eduspin_key_timestamps_";
const USER_OFFLINE_QUEUE_PREFIX = "eduspin_offline_queue_";

function normUserId(raw: string | undefined | null): string {
  return String(raw || "").trim().toLowerCase().replace(/^@/, "");
}

function userCacheStorageKey(userId: string): string {
  return `${USER_CACHE_PREFIX}${normUserId(userId)}`;
}

function userKeyTimestampsStorageKey(userId: string): string {
  return `${USER_KEY_TIMESTAMPS_PREFIX}${normUserId(userId)}`;
}

function userOfflineQueueStorageKey(userId: string): string {
  return `${USER_OFFLINE_QUEUE_PREFIX}${normUserId(userId)}`;
}

interface OfflineSyncQueueEntry {
  accountId: string;
  pendingWorkspace: boolean;
  pendingProfile?: TeacherAccount;
  queuedAt: number;
  attempts: number;
  lastError?: string;
}

let memoryBearerToken: string | null = null;
let activeCachedUserId = "";
let lastSyncStatus: CloudSyncStatusSnapshot | null = null;
let currentSyncIndicator: CloudSyncLifecycleEvent = {
  state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "synced",
  queued: false,
};
let lastKnownCloudVersion = 0;
let remoteSyncApplyingDepth = 0;
const keyTimestampsByUser = new Map<string, Record<string, number>>();
let offlineFlushInFlight: Promise<{
  ok: boolean;
  syncedAnything: boolean;
  workspace?: CloudWorkspacePayload;
  error?: string;
}> | null = null;

const SYNC_CLIENT_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? `dev_${crypto.randomUUID().slice(0, 12)}`
    : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

export function getSyncClientId(): string {
  return SYNC_CLIENT_ID;
}

export function setActiveCachedUserId(userId: string | null | undefined) {
  activeCachedUserId = normUserId(userId);
}

export function getActiveCachedUserId(): string {
  return activeCachedUserId;
}

function resolveUserIdForTimestamps(explicitUserId?: string): string {
  return normUserId(explicitUserId || activeCachedUserId);
}

function loadKeyTimestampsMap(explicitUserId?: string): Record<string, number> {
  const uid = resolveUserIdForTimestamps(explicitUserId);
  if (!uid) return {};
  const existing = keyTimestampsByUser.get(uid);
  if (existing) return existing;

  const map: Record<string, number> = {};
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(userKeyTimestampsStorageKey(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          for (const [k, v] of Object.entries(parsed)) {
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) map[k] = n;
          }
        }
      }
    } catch {}
  }
  keyTimestampsByUser.set(uid, map);
  return map;
}

function persistKeyTimestampsMap(explicitUserId?: string) {
  const uid = resolveUserIdForTimestamps(explicitUserId);
  if (typeof window === "undefined" || !uid) return;
  const map = keyTimestampsByUser.get(uid);
  if (!map) return;
  try {
    localStorage.setItem(userKeyTimestampsStorageKey(uid), JSON.stringify(map));
  } catch {}
}

export function recordLocalKeyTimestamp(key: string, ts = Date.now(), explicitUserId?: string) {
  if (!key || isApplyingRemoteSync()) return;
  if (
    key === LEGACY_KEY_TIMESTAMPS_KEY ||
    key === LEGACY_OFFLINE_QUEUE_KEY ||
    key.startsWith(USER_CACHE_PREFIX) ||
    key.startsWith(USER_KEY_TIMESTAMPS_PREFIX) ||
    key.startsWith(USER_OFFLINE_QUEUE_PREFIX)
  ) {
    return;
  }
  const uid = resolveUserIdForTimestamps(explicitUserId);
  if (!uid) return;
  const map = loadKeyTimestampsMap(uid);
  map[key] = Math.max(ts, (map[key] || 0) + 1);
  persistKeyTimestampsMap(uid);
}

export function syncKeyTimestampsFromRemote(remoteTs?: Record<string, number> | null, explicitUserId?: string) {
  if (!remoteTs || typeof remoteTs !== "object") return;
  const uid = resolveUserIdForTimestamps(explicitUserId);
  if (!uid) return;
  const map = loadKeyTimestampsMap(uid);
  let changed = false;
  for (const [k, v] of Object.entries(remoteTs)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > (map[k] || 0)) {
      map[k] = n;
      changed = true;
    }
  }
  if (changed) {
    persistKeyTimestampsMap(uid);
  }
}

export function getLocalKeyTimestampsForDump(
  dump: Record<string, any>,
  explicitUserId?: string
): Record<string, number> {
  const map = loadKeyTimestampsMap(explicitUserId);
  const result: Record<string, number> = {};
  for (const key of Object.keys(dump || {})) {
    if (map[key] && map[key] > 0) {
      result[key] = map[key];
    }
  }
  return result;
}

function readOfflineQueue(accountId?: string): OfflineSyncQueueEntry | null {
  if (typeof window === "undefined") return null;
  const uid = normUserId(accountId || activeCachedUserId);
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(userOfflineQueueStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSyncQueueEntry;
    if (parsed && normUserId(parsed.accountId) === uid) {
      return parsed;
    }
  } catch {}
  return null;
}

function writeOfflineQueue(accountId: string, entry: OfflineSyncQueueEntry | null) {
  if (typeof window === "undefined") return;
  const uid = normUserId(accountId);
  if (!uid) return;
  try {
    if (!entry) {
      localStorage.removeItem(userOfflineQueueStorageKey(uid));
    } else {
      localStorage.setItem(userOfflineQueueStorageKey(uid), JSON.stringify(entry));
    }
  } catch {}
}

export function hasPendingOfflineSync(accountId?: string): boolean {
  const entry = readOfflineQueue(accountId);
  if (!entry) return false;
  return Boolean(entry.pendingWorkspace || entry.pendingProfile);
}

export function enqueueOfflineSync(
  accountId: string,
  kind: "workspace" | "profile",
  profile?: TeacherAccount,
  lastError?: string
) {
  const uid = normUserId(accountId);
  if (!uid) return;
  const prev = readOfflineQueue(uid);
  const next: OfflineSyncQueueEntry = {
    accountId: uid,
    pendingWorkspace: kind === "workspace" ? true : Boolean(prev?.pendingWorkspace),
    pendingProfile:
      kind === "profile" && profile
        ? stripSensitiveAccountFields(profile)
        : prev?.pendingProfile,
    queuedAt: prev?.queuedAt || Date.now(),
    attempts: (prev?.attempts || 0) + 1,
    lastError,
  };
  writeOfflineQueue(uid, next);
}

export function clearOfflineSyncQueue(accountId?: string) {
  const uid = normUserId(accountId || activeCachedUserId);
  if (!uid) return;
  writeOfflineQueue(uid, null);
}

export function saveUserIsolatedCache(
  teacher: TeacherAccount,
  workspace: Partial<CloudWorkspacePayload>
) {
  if (typeof window === "undefined" || !teacher?.id) return;
  const uid = normUserId(teacher.id);
  if (!uid) return;
  try {
    const payload: CloudWorkspacePayload = {
      accountId: uid,
      teacherProfile: stripSensitiveAccountFields(teacher),
      classes: Array.isArray(workspace.classes) ? workspace.classes : [],
      storageDump: workspace.storageDump && typeof workspace.storageDump === "object" ? workspace.storageDump : {},
      keyTimestamps: workspace.keyTimestamps,
      dataCounts: workspace.dataCounts || {
        totalClassesCount: Array.isArray(workspace.classes) ? workspace.classes.length : 0,
        totalStudentsCount: 0,
        totalQuestionsCount: 0,
        totalSubjectsCount: 0,
        totalChaptersCount: 0,
        totalExamsCount: 0,
        totalLessonPlansCount: 0,
        totalSmartNotesCount: 0,
        totalAttendanceRecordsCount: 0,
        totalStorageKeysCount: workspace.storageDump ? Object.keys(workspace.storageDump).length : 0,
      },
      updatedAt: workspace.updatedAt || new Date().toISOString(),
      version: workspace.version || 0,
    };
    localStorage.setItem(userCacheStorageKey(uid), JSON.stringify(payload));
  } catch (err) {
    console.warn("[CloudCache] Could not persist user-scoped cache:", err);
  }
}

export function loadUserIsolatedCache(userId: string): CloudWorkspacePayload | null {
  if (typeof window === "undefined" || !userId) return null;
  const uid = normUserId(userId);
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(userCacheStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CloudWorkspacePayload;
    if (parsed && normUserId(parsed.accountId) === uid) {
      return parsed;
    }
  } catch {}
  return null;
}

/**
 * Purges ALL active shared working keys from localStorage on logout or account switch
 * so the next teacher signing in on the same laptop/iPad NEVER sees or accidentally
 * syncs the previous teacher's cached classes, students, exams, notes, or avatars.
 * Isolated per-user caches (`eduspin_cache_{userId}`) remain safely separated by userId.
 */
export function purgeActiveWorkspaceLocalStorage(options?: { clearUserCacheFor?: string }) {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;

      // Preserve strictly namespaced per-user caches & offline queues for other users
      if (
        key.startsWith(USER_CACHE_PREFIX) ||
        key.startsWith(USER_KEY_TIMESTAMPS_PREFIX) ||
        key.startsWith(USER_OFFLINE_QUEUE_PREFIX) ||
        key.startsWith("khmer_teacher_account_snapshot_") ||
        key === LOCAL_ACCOUNTS_KEY ||
        key === "edu_spin_app_language" ||
        key === "khmer_teacher_dark_mode" ||
        key === "khmer_app_sound_enabled"
      ) {
        continue;
      }

      if (
        key === "logged_in_teacher" ||
        key === "google_sheets_connected_email" ||
        key === "khmer_guest_classes_v2" ||
        key === "khmer_guest_active_class_id_v2" ||
        key === "khmer_teacher_classes" ||
        key === "khmer_teacher_active_class_id" ||
        key === LEGACY_KEY_TIMESTAMPS_KEY ||
        key === LEGACY_OFFLINE_QUEUE_KEY ||
        key.startsWith("khmer_teacher_classes_") ||
        key.startsWith("khmer_teacher_active_class_id_") ||
        key.startsWith("khmer_teacher_deleted_classes_") ||
        isSyncedWorkspaceStorageKey(key)
      ) {
        keysToRemove.push(key);
      }
    }

    withRemoteSyncGuard(() => {
      for (const k of keysToRemove) {
        try {
          localStorage.removeItem(k);
        } catch {}
      }
      if (options?.clearUserCacheFor) {
        const uid = normUserId(options.clearUserCacheFor);
        if (uid) {
          localStorage.removeItem(userCacheStorageKey(uid));
          localStorage.removeItem(userKeyTimestampsStorageKey(uid));
          localStorage.removeItem(userOfflineQueueStorageKey(uid));
        }
      }
    });
  } catch (err) {
    console.warn("[CloudCache] Failed purging active workspace keys:", err);
  }

  lastKnownCloudVersion = 0;
  lastSyncStatus = null;
  if (options?.clearUserCacheFor) {
    keyTimestampsByUser.delete(normUserId(options.clearUserCacheFor));
  }
  activeCachedUserId = "";
}

export function getCurrentCloudSyncState(): CloudSyncLifecycleEvent {
  return currentSyncIndicator;
}

export function emitCloudSyncState(state: CloudSyncIndicatorState, message?: string, queued?: boolean) {
  currentSyncIndicator = {
    state,
    message,
    queued: queued !== undefined ? queued : state === "offline" || state === "error" ? hasPendingOfflineSync() : false,
    updatedAt: state === "synced" ? new Date().toISOString() : currentSyncIndicator.updatedAt,
  };
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("cloud-sync-state", { detail: currentSyncIndicator }));
    } catch {}
  }
}

export function getLastKnownCloudVersion(): number {
  return lastKnownCloudVersion;
}

export function setLastKnownCloudVersion(version: number | undefined | null) {
  if (typeof version === "number" && version > lastKnownCloudVersion) {
    lastKnownCloudVersion = version;
  }
}

export function isApplyingRemoteSync(): boolean {
  return remoteSyncApplyingDepth > 0;
}

export function withRemoteSyncGuard<T>(fn: () => T): T {
  remoteSyncApplyingDepth += 1;
  try {
    return fn();
  } finally {
    remoteSyncApplyingDepth = Math.max(0, remoteSyncApplyingDepth - 1);
  }
}

export function setCloudSessionToken(token: string | null) {
  memoryBearerToken = token || null;
}

export function getCloudSessionToken(): string | null {
  return memoryBearerToken;
}

export function clearCloudSessionToken() {
  memoryBearerToken = null;
  lastKnownCloudVersion = 0;
  activeCachedUserId = "";
}

export function getLastCloudSyncStatus(): CloudSyncStatusSnapshot | null {
  return lastSyncStatus;
}

function updateLastSyncStatus(status: CloudSyncStatusSnapshot) {
  lastSyncStatus = status;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cloud-account-synced", { detail: status }));
  }
}

export function stripSensitiveAccountFields(account: TeacherAccount): TeacherAccount {
  const { password: _omitted, ...safe } = account as TeacherAccount & { password?: string };
  return safe;
}

/**
 * Merges two TeacherAccount profiles cleanly using profileUpdatedAt so a stale
 * record without avatarUrl / schoolLogoUrl never overwrites a newer saved photo.
 */
export function mergeTeacherProfiles(
  base: TeacherAccount | null | undefined,
  incoming: Partial<TeacherAccount> | null | undefined
): TeacherAccount {
  if (!base && !incoming) {
    return { id: "local", name: "គ្រូបង្រៀន", schoolName: "", username: "local" };
  }
  if (!base) return stripSensitiveAccountFields(incoming as TeacherAccount);
  if (!incoming) return stripSensitiveAccountFields(base);

  const safeBase = stripSensitiveAccountFields(base);
  const safeInc = stripSensitiveAccountFields(incoming as TeacherAccount);
  const baseTs = Number(safeBase.profileUpdatedAt || 0);
  const incTs = Number(safeInc.profileUpdatedAt || 0);
  const incomingIsNewer = incTs > 0 && incTs >= baseTs;

  const pickImage = (incVal: string | undefined | null, baseVal: string | undefined): string | undefined => {
    if (incVal === undefined || incVal === null) return baseVal;
    if (incVal.trim() !== "") return incVal;
    if (incomingIsNewer) return "";
    return baseVal !== undefined ? baseVal : incVal;
  };

  const mergedPreferences =
    safeBase.preferences || safeInc.preferences
      ? { ...(safeBase.preferences || {}), ...(safeInc.preferences || {}) }
      : undefined;

  if (baseTs > incTs && baseTs > 0) {
    // Base is strictly newer: only fill missing fields from incoming
    return {
      ...safeInc,
      ...safeBase,
      id: safeBase.id || safeInc.id,
      avatarUrl: safeBase.avatarUrl !== undefined && safeBase.avatarUrl !== "" ? safeBase.avatarUrl : (safeBase.avatarUrl === "" ? "" : safeInc.avatarUrl),
      schoolLogoUrl: safeBase.schoolLogoUrl !== undefined && safeBase.schoolLogoUrl !== "" ? safeBase.schoolLogoUrl : (safeBase.schoolLogoUrl === "" ? "" : safeInc.schoolLogoUrl),
      preferences: mergedPreferences,
      profileUpdatedAt: baseTs,
    };
  }

  return {
    ...safeBase,
    ...safeInc,
    id: safeBase.id || safeInc.id,
    name: (safeInc.name && safeInc.name.trim()) ? safeInc.name : safeBase.name,
    schoolName: (safeInc.schoolName && safeInc.schoolName.trim())
      ? safeInc.schoolName
      : (incomingIsNewer && safeInc.schoolName === "" ? "" : safeBase.schoolName),
    subjects: safeInc.subjects !== undefined && safeInc.subjects !== null ? safeInc.subjects : safeBase.subjects,
    role: safeInc.role !== undefined && safeInc.role !== null ? (safeInc.role || (incomingIsNewer ? undefined : safeBase.role)) : safeBase.role,
    gender: safeInc.gender || safeBase.gender,
    title: safeInc.title || safeBase.title,
    avatarUrl: pickImage(safeInc.avatarUrl, safeBase.avatarUrl),
    schoolLogoUrl: pickImage(safeInc.schoolLogoUrl, safeBase.schoolLogoUrl),
    preferences: mergedPreferences,
    profileUpdatedAt: Math.max(baseTs, incTs) || undefined,
  };
}

// =========================================================================
// FULL LOCAL WORKSPACE COLLECTION (CAPTURES ALREADY-CREATED & SIGNED-IN DATA)
// =========================================================================

const PER_CLASS_KEY_PREFIXES = [
  "students_class_",
  "quiz_cards_class_",
  "subjects_class_",
  "chapters_class_",
  "picked_students_class_",
  "manual_called_students_class_",
  "active_subject_id_",
  "active_room_id_",
  "smart_notes_",
  "groupsData_",
  "khmer_teacher_divided_groups_",
  "khmer_teacher_divided_num_groups_",
  "khmer_teacher_divided_members_",
  "khmer_teacher_divided_mode_",
  "avg_divisor_",
  "google_sheets_id_",
  "last_google_sheets_sync_",
  "edu_spin_attendance_",
  "khmer_exams_",
  "khmer_lesson_materials_",
  "attendance_class_counts_",
  "attendance_custom_subject_",
  "study_time_",
  "khmer_deleted_students_",
  "khmer_deleted_exams_",
];

const GLOBAL_DATA_KEYS = [
  "khmer_teacher_exams",
  "khmer_teacher_lesson_plans_v1",
  "khmer_teacher_ai_lessons_v1",
  "teacher_gender",
  "khmer_teacher_gender",
  "teacher_custom_logo",
  "khmer_teacher_dark_mode",
  "khmer_app_sound_enabled",
  "edu_spin_app_language",
  "khmer_teacher_wheel_display_mode",
  "khmer_teacher_quiz_left_view",
  "khmer_deleted_students_global",
  "khmer_deleted_exams_global",
  "khmer_deleted_subjects_global",
  "khmer_deleted_chapters_global",
  "khmer_deleted_rooms_global",
];

export function isSyncedWorkspaceStorageKey(key: string): boolean {
  if (!key) return false;
  if (
    key === "logged_in_teacher" ||
    key === LOCAL_ACCOUNTS_KEY ||
    key === LEGACY_KEY_TIMESTAMPS_KEY ||
    key === LEGACY_OFFLINE_QUEUE_KEY ||
    key.startsWith(USER_CACHE_PREFIX) ||
    key.startsWith(USER_KEY_TIMESTAMPS_PREFIX) ||
    key.startsWith(USER_OFFLINE_QUEUE_PREFIX)
  ) {
    return false;
  }
  if (GLOBAL_DATA_KEYS.includes(key)) return true;
  if (key.startsWith("edu_spin_")) return true;
  if (key.startsWith("khmer_teacher_classes_")) return true;
  if (key.startsWith("khmer_teacher_deleted_classes_")) return true;
  if (key.startsWith("khmer_deleted_")) return true;
  return PER_CLASS_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function safeParseJson(raw: string | null): any {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * Collects ALL already-created classes, students, questions, subjects, chapters, exams,
 * lesson plans, smart notes, attendance, groups, and accurate data counts from both
 * live React state and browser localStorage (including guest/pre-signup data).
 */
export function collectFullLocalWorkspace(
  teacher: TeacherAccount | null,
  liveState?: {
    classes?: ClassInfo[];
    activeClassId?: string;
    students?: Student[];
    subjects?: QuizSubject[];
    cards?: QuizCard[];
    chapters?: QuizChapter[];
    pickedIds?: string[];
    manualCalledIds?: string[];
  },
  includeGuestData = true
): {
  classes: ClassInfo[];
  storageDump: Record<string, any>;
  dataCounts: SavedAccountDataCounts;
} {
  if (typeof window === "undefined") {
    return {
      classes: [],
      storageDump: {},
      dataCounts: {
        totalClassesCount: 0,
        totalStudentsCount: 0,
        totalQuestionsCount: 0,
        totalSubjectsCount: 0,
        totalChaptersCount: 0,
        totalExamsCount: 0,
        totalLessonPlansCount: 0,
        totalSmartNotesCount: 0,
        totalAttendanceRecordsCount: 0,
        totalStorageKeysCount: 0,
      },
    };
  }

  const teacherId = teacher?.id || "";
  const teacherUsername = teacher?.username || "";
  const deletedClassIds = getDeletedClassIds(teacherId || undefined);
  const deletedStudentIds = getDeletedStudentIds();

  // 1. Gather ALL real classes (live state + teacher keys + guest/already-created keys)
  const classMap = new Map<string, ClassInfo>();
  const addClasses = (arr: any) => {
    if (!Array.isArray(arr)) return;
    for (const c of arr) {
      if (
        c &&
        c.id &&
        String(c.name || "").trim() !== "" &&
        !c.isDeleted &&
        !deletedClassIds.has(String(c.id)) &&
        !isDemoClassObject(c)
      ) {
        const id = String(c.id);
        const prev = classMap.get(id);
        classMap.set(id, {
          id,
          name: String(c.name).trim(),
          order: typeof c.order === "number" ? c.order : prev?.order ?? classMap.size,
          isPinned: c.isPinned !== undefined ? !!c.isPinned : prev?.isPinned ?? true,
        });
      }
    }
  };

  if (teacherId) {
    addClasses(safeParseJson(localStorage.getItem(`khmer_teacher_classes_${teacherId}`)));
  }
  if (teacherUsername && teacherUsername !== teacherId) {
    addClasses(safeParseJson(localStorage.getItem(`khmer_teacher_classes_${teacherUsername}`)));
  }
  if (includeGuestData) {
    addClasses(safeParseJson(localStorage.getItem("khmer_teacher_classes")));
    addClasses(safeParseJson(localStorage.getItem("khmer_guest_classes_v2")));
  }
  // Live React state wins for most recent edits/ordering
  if (liveState?.classes) {
    addClasses(liveState.classes);
  }

  const realClasses = Array.from(classMap.values()).sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return a.order - b.order;
  });

  // 2. Collect ALL relevant localStorage keys for these classes + global teacher data
  const storageDump: Record<string, any> = {};
  const realClassIdSet = new Set(realClasses.map((c) => c.id));

  if (teacherId) {
    storageDump[`khmer_teacher_classes_${teacherId}`] = realClasses;
    const activeCls =
      liveState?.activeClassId ||
      localStorage.getItem(`khmer_teacher_active_class_id_${teacherId}`) ||
      localStorage.getItem("khmer_teacher_active_class_id") ||
      "";
    if (activeCls) {
      storageDump[`khmer_teacher_active_class_id_${teacherId}`] = activeCls;
    }
    const delClassesArr = Array.from(deletedClassIds);
    if (delClassesArr.length > 0) {
      storageDump[`khmer_teacher_deleted_classes_${teacherId}`] = delClassesArr;
    }
  }

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;

    // Never include sensitive session, raw password registries, or sync metadata in workspace dump
    if (
      key === "logged_in_teacher" ||
      key === LOCAL_ACCOUNTS_KEY ||
      key === LEGACY_KEY_TIMESTAMPS_KEY ||
      key === LEGACY_OFFLINE_QUEUE_KEY ||
      key.startsWith(USER_CACHE_PREFIX) ||
      key.startsWith(USER_KEY_TIMESTAMPS_PREFIX) ||
      key.startsWith(USER_OFFLINE_QUEUE_PREFIX)
    ) {
      continue;
    }

    const matchedPrefix = PER_CLASS_KEY_PREFIXES.find((p) => key.startsWith(p));
    if (matchedPrefix) {
      const suffixClassId = key.slice(matchedPrefix.length);
      if (deletedClassIds.has(suffixClassId) || isDemoClassObject({ id: suffixClassId })) continue;
      // Include if it belongs to one of the real classes OR if it's a non-class edu_spin_* key
      if (realClassIdSet.size === 0 || realClassIdSet.has(suffixClassId) || includeGuestData) {
        const parsed = safeParseJson(localStorage.getItem(key));
        if (parsed !== null) {
          if (key.startsWith("students_class_") && Array.isArray(parsed)) {
            storageDump[key] = parsed.filter(
              (s: any) => s && s.id && !isDemoStudentObject(s) && !deletedStudentIds.has(String(s.id))
            );
          } else {
            storageDump[key] = parsed;
          }
        }
      }
      continue;
    }

    if (GLOBAL_DATA_KEYS.includes(key) || key.startsWith("edu_spin_")) {
      const parsed = safeParseJson(localStorage.getItem(key));
      if (parsed !== null) {
        storageDump[key] = parsed;
      }
    }
  }

  // Overlay freshest live React state for activeClassId so unsaved state is never missed,
  // while never letting an unhydrated empty live array wipe non-empty restored localStorage data.
  if (liveState?.activeClassId && realClassIdSet.has(liveState.activeClassId)) {
    const cid = liveState.activeClassId;
    if (Array.isArray(liveState.students)) {
      const cleanLiveStudents = liveState.students.filter(
        (s) => s && s.id && !isDemoStudentObject(s) && !deletedStudentIds.has(String(s.id))
      );
      const existingDumpStudents = storageDump[`students_class_${cid}`];
      if (cleanLiveStudents.length > 0 || !Array.isArray(existingDumpStudents) || existingDumpStudents.length === 0) {
        storageDump[`students_class_${cid}`] = cleanLiveStudents;
      }
    }
    if (Array.isArray(liveState.subjects) && liveState.subjects.length > 0) {
      storageDump[`subjects_class_${cid}`] = liveState.subjects;
    }
    if (Array.isArray(liveState.cards)) {
      const existingDumpCards = storageDump[`quiz_cards_class_${cid}`];
      if (liveState.cards.length > 0 || !Array.isArray(existingDumpCards) || existingDumpCards.length === 0) {
        storageDump[`quiz_cards_class_${cid}`] = liveState.cards;
      }
    }
    if (Array.isArray(liveState.chapters) && liveState.chapters.length > 0) {
      storageDump[`chapters_class_${cid}`] = liveState.chapters;
    }
    if (Array.isArray(liveState.pickedIds)) {
      storageDump[`picked_students_class_${cid}`] = liveState.pickedIds;
    }
    if (Array.isArray(liveState.manualCalledIds)) {
      storageDump[`manual_called_students_class_${cid}`] = liveState.manualCalledIds;
    }
  }

  // 3. Compute accurate comprehensive counts
  const stats = calculateSystemStats({
    classes: realClasses,
    activeClassId: liveState?.activeClassId || "",
    activeStudents: liveState?.students || [],
    activeSubjects: liveState?.subjects || [],
    activeCards: liveState?.cards || [],
    activeChapters: liveState?.chapters || [],
    teacher,
  });

  let totalExamsCount = 0;
  let totalLessonPlansCount = 0;
  let totalSmartNotesCount = 0;
  let totalAttendanceRecordsCount = 0;

  for (const [k, v] of Object.entries(storageDump)) {
    if ((k === "khmer_teacher_exams" || k.startsWith("khmer_exams_")) && Array.isArray(v)) {
      totalExamsCount += v.length;
    } else if (
      (k === "khmer_teacher_lesson_plans_v1" || k === "khmer_teacher_ai_lessons_v1") &&
      Array.isArray(v)
    ) {
      totalLessonPlansCount += v.length;
    } else if (k.startsWith("smart_notes_") && Array.isArray(v)) {
      totalSmartNotesCount += v.length;
    } else if (k.startsWith("edu_spin_attendance_") && v && typeof v === "object") {
      totalAttendanceRecordsCount += Object.keys(v).length;
    }
  }

  const dataCounts: SavedAccountDataCounts = {
    totalClassesCount: stats.totalClassesCount,
    totalStudentsCount: stats.totalStudentsCount,
    totalQuestionsCount: stats.totalQuestionsCount,
    totalSubjectsCount: stats.totalSubjectsCount,
    totalChaptersCount: stats.totalChaptersCount,
    totalExamsCount,
    totalLessonPlansCount,
    totalSmartNotesCount,
    totalAttendanceRecordsCount,
    totalStorageKeysCount: Object.keys(storageDump).length,
  };

  return { classes: realClasses, storageDump, dataCounts };
}

/**
 * Smart-merges a saved cloud workspace into localStorage without losing any newer local work,
 * preserving avatars and highest scores, and claiming pre-login classes cleanly.
 */
export function applyCloudWorkspaceToLocal(
  teacher: TeacherAccount,
  workspace: CloudWorkspacePayload | null | undefined
): { mergedClasses: ClassInfo[]; restoredKeysCount: number } {
  if (typeof window === "undefined" || !teacher?.id) {
    return { mergedClasses: [], restoredKeysCount: 0 };
  }

  const deletedClassIds = getDeletedClassIds(teacher.id);
  const deletedStudentIds = getDeletedStudentIds();
  let restoredKeysCount = 0;

  // 1. Merge classes: Cloud classes + Existing local classes (including guest classes created before sign-in!)
  const classMap = new Map<string, ClassInfo>();
  const addClasses = (arr: any) => {
    if (!Array.isArray(arr)) return;
    for (const c of arr) {
      if (
        c &&
        c.id &&
        String(c.name || "").trim() !== "" &&
        !c.isDeleted &&
        !deletedClassIds.has(String(c.id)) &&
        !isDemoClassObject(c)
      ) {
        const id = String(c.id);
        classMap.set(id, {
          id,
          name: String(c.name).trim(),
          order: typeof c.order === "number" ? c.order : classMap.size,
          isPinned: c.isPinned !== false,
        });
      }
    }
  };

  if (workspace?.classes) addClasses(workspace.classes);
  // STRICT ISOLATION: only read classes owned by this exact userId (never claim global/guest keys from another user!)
  addClasses(safeParseJson(localStorage.getItem(`khmer_teacher_classes_${teacher.id}`)));
  if (teacher.username && teacher.username !== teacher.id) {
    addClasses(safeParseJson(localStorage.getItem(`khmer_teacher_classes_${teacher.username}`)));
  }

  const mergedClasses = Array.from(classMap.values()).sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return a.order - b.order;
  });

  if (mergedClasses.length > 0) {
    localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(mergedClasses));
    if (teacher.username) {
      localStorage.setItem(`khmer_teacher_classes_${teacher.username}`, JSON.stringify(mergedClasses));
    }
  }

  // 2. Smart-merge storageDump keys
  const dump = workspace?.storageDump;
  if (dump && typeof dump === "object") {
    for (const [key, cloudVal] of Object.entries(dump)) {
      if (cloudVal === undefined || cloudVal === null) continue;
      if (key === "logged_in_teacher" || key === LOCAL_ACCOUNTS_KEY) continue;
      if (key.startsWith("khmer_teacher_classes")) continue; // Already merged above

      try {
        const existingRaw = localStorage.getItem(key);
        const existingVal = safeParseJson(existingRaw);

        // Smart-merge student lists by ID preserving newest profile edits, avatars, and highest score
        if (key.startsWith("students_class_") && Array.isArray(cloudVal)) {
          const map = new Map<string, any>();
          for (const s of cloudVal) {
            if (s && s.id && !isDemoStudentObject(s) && !deletedStudentIds.has(String(s.id))) {
              map.set(String(s.id), s);
            }
          }
          if (Array.isArray(existingVal)) {
            for (const loc of existingVal) {
              if (!loc || !loc.id || isDemoStudentObject(loc) || deletedStudentIds.has(String(loc.id))) continue;
              const prev = map.get(String(loc.id));
              if (!prev) {
                map.set(String(loc.id), loc);
              } else {
                const cloudTs = Number(prev.updatedAt || 0);
                const locTs = Number(loc.updatedAt || 0);
                const locIsStrictlyNewer = locTs > cloudTs;
                const primary = locIsStrictlyNewer ? loc : prev;
                const secondary = locIsStrictlyNewer ? prev : loc;
                const primaryAvatar =
                  typeof primary.avatarUrl === "string" && primary.avatarUrl.trim() !== ""
                    ? primary.avatarUrl
                    : locIsStrictlyNewer && primary.avatarUrl === ""
                    ? ""
                    : secondary.avatarUrl || primary.avatarUrl;
                map.set(String(loc.id), {
                  ...secondary,
                  ...primary,
                  avatarUrl: primaryAvatar,
                  studentId: primary.studentId || secondary.studentId,
                  dateOfBirth: primary.dateOfBirth || secondary.dateOfBirth,
                  phoneNumber: primary.phoneNumber || secondary.phoneNumber,
                  notes: primary.notes || secondary.notes,
                  score: Math.max(Number(prev.score || 0), Number(loc.score || 0)),
                  updatedAt: Math.max(cloudTs, locTs) || undefined,
                });
              }
            }
          }
          localStorage.setItem(key, JSON.stringify(Array.from(map.values())));
          restoredKeysCount += 1;
          continue;
        }

        // Smart-merge arrays of entities with `id` (exams, lessons, subjects, cards, notes)
        if (Array.isArray(cloudVal) && Array.isArray(existingVal) && existingVal.length > 0) {
          const hasIds =
            cloudVal.every((x) => x && typeof x === "object" && "id" in x) &&
            existingVal.every((x) => x && typeof x === "object" && "id" in x);
          if (hasIds) {
            const byId = new Map<string, any>();
            cloudVal.forEach((item) => byId.set(String(item.id), item));
            existingVal.forEach((item) => byId.set(String(item.id), item));
            localStorage.setItem(key, JSON.stringify(Array.from(byId.values())));
            restoredKeysCount += 1;
            continue;
          }
        }

        // If local doesn't have this key yet (or is empty), restore from cloud
        const localIsEmpty =
          !existingRaw ||
          existingRaw === "[]" ||
          existingRaw === "{}" ||
          (Array.isArray(existingVal) && existingVal.length === 0);

        if (localIsEmpty) {
          localStorage.setItem(key, typeof cloudVal === "string" ? cloudVal : JSON.stringify(cloudVal));
          restoredKeysCount += 1;
        }
      } catch {}
    }
  }

  return { mergedClasses, restoredKeysCount };
}

/**
 * Authoritatively applies a live remote workspace update pushed from another device
 * (PC, laptop, iPad, iPhone, Android) without triggering echo loops back to the server.
 */
export function applyRemoteWorkspaceAuthoritative(
  teacher: TeacherAccount,
  workspace: CloudWorkspacePayload
): {
  classes: ClassInfo[];
  subPanelTouched: boolean;
} {
  if (typeof window === "undefined" || !teacher?.id || !workspace) {
    return { classes: [], subPanelTouched: false };
  }

  // STRICT ISOLATION: reject any remote workspace payload whose owner does not match the signed-in teacher
  if (workspace.accountId && normUserId(workspace.accountId) !== normUserId(teacher.id)) {
    console.error(`[CloudSync] Rejected cross-account workspace payload: expected=${teacher.id} got=${workspace.accountId}`);
    return { classes: [], subPanelTouched: false };
  }

  let subPanelTouched = false;
  let updatedClasses: ClassInfo[] = [];

  withRemoteSyncGuard(() => {
    setActiveCachedUserId(teacher.id);
    setLastKnownCloudVersion(workspace.version);
    syncKeyTimestampsFromRemote(workspace.keyTimestamps, teacher.id);
    saveUserIsolatedCache(mergeTeacherProfiles(teacher, workspace.teacherProfile), workspace);

    const dump = workspace.storageDump && typeof workspace.storageDump === "object" ? workspace.storageDump : {};

    // 1. Apply remote deleted class IDs if present
    const remoteDeletedClassesKey = `khmer_teacher_deleted_classes_${teacher.id}`;
    const remoteDeletedSet = new Set<string>(
      Array.isArray(dump[remoteDeletedClassesKey])
        ? dump[remoteDeletedClassesKey].map((x: any) => String(x))
        : []
    );
    if (remoteDeletedSet.size > 0) {
      try {
        localStorage.setItem(remoteDeletedClassesKey, JSON.stringify(Array.from(remoteDeletedSet)));
      } catch {}
    }

    // 2. Authoritative class list from remote device (never overwrite non-empty local classes with empty remote list)
    if (Array.isArray(workspace.classes)) {
      updatedClasses = workspace.classes
        .filter((c) => c && c.id && String(c.name || "").trim() !== "" && !isDemoClassObject(c) && !remoteDeletedSet.has(String(c.id)))
        .map((c, idx) => ({
          id: String(c.id),
          name: String(c.name).trim(),
          order: typeof c.order === "number" ? c.order : idx,
          isPinned: c.isPinned !== false,
        }))
        .sort((a, b) => {
          if (a.isPinned && !b.isPinned) return -1;
          if (!a.isPinned && b.isPinned) return 1;
          return a.order - b.order;
        });

      if (updatedClasses.length > 0) {
        try {
          localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(updatedClasses));
          if (teacher.username) {
            localStorage.setItem(`khmer_teacher_classes_${teacher.username}`, JSON.stringify(updatedClasses));
          }
        } catch {}
      } else {
        // Preserve existing local classes if remote snapshot returned an empty list
        try {
          const existingLocalRaw = localStorage.getItem(`khmer_teacher_classes_${teacher.id}`);
          const existingLocal = safeParseJson(existingLocalRaw);
          if (Array.isArray(existingLocal) && existingLocal.length > 0) {
            updatedClasses = existingLocal.filter(
              (c: any) => c && c.id && String(c.name || "").trim() !== "" && !isDemoClassObject(c) && !remoteDeletedSet.has(String(c.id))
            );
          }
        } catch {}
      }
    }

    // 3. Authoritatively apply all synced storageDump keys from the remote device
    const SUB_PANEL_PREFIXES = [
      "khmer_exams_",
      "khmer_lesson_materials_",
      "khmer_teacher_exams",
      "khmer_teacher_lesson_plans_v1",
      "khmer_teacher_ai_lessons_v1",
      "smart_notes_",
      "groupsData_",
      "khmer_teacher_divided_groups_",
      "khmer_teacher_divided_num_groups_",
      "khmer_teacher_divided_members_",
      "khmer_teacher_divided_mode_",
      "avg_divisor_",
      "edu_spin_attendance_",
      "attendance_class_counts_",
      "attendance_custom_subject_",
      "study_time_",
      "teacher_custom_logo",
    ];

    for (const [key, remoteVal] of Object.entries(dump)) {
      if (remoteVal === undefined || remoteVal === null) continue;
      if (key === "logged_in_teacher" || key === LOCAL_ACCOUNTS_KEY) continue;
      if (key.startsWith("khmer_teacher_classes_")) continue;
      if (key.startsWith("khmer_teacher_active_class_id_")) continue; // Keep each device's own selected class tab if valid

      try {
        // Never allow an empty remote student list to wipe non-empty cached local students
        if (key.startsWith("students_class_") && Array.isArray(remoteVal) && remoteVal.length === 0) {
          const prevParsed = safeParseJson(localStorage.getItem(key));
          if (Array.isArray(prevParsed) && prevParsed.length > 0) {
            continue;
          }
        }

        const serialized = typeof remoteVal === "string" ? remoteVal : JSON.stringify(remoteVal);
        const prevRaw = localStorage.getItem(key);
        if (prevRaw !== serialized) {
          localStorage.setItem(key, serialized);
          if (SUB_PANEL_PREFIXES.some((p) => key === p || key.startsWith(p))) {
            subPanelTouched = true;
          }
        }
      } catch {}
    }

    if (workspace.dataCounts) {
      updateLastSyncStatus({
        syncedAt: workspace.updatedAt || new Date().toISOString(),
        storageBackend: lastSyncStatus?.storageBackend || "firebase-firestore",
        dataCounts: workspace.dataCounts,
        totalAccountsCount: lastSyncStatus?.totalAccountsCount,
      });
    }
  });

  return { classes: updatedClasses, subPanelTouched };
}


// =========================================================================
// FIREBASE AUTH + FIRESTORE CLOUD BACKEND (CROSS-DEVICE REAL-TIME SYNC)
// =========================================================================

import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  auth,
  cleanFirestoreData,
  db,
  formatFirestoreErrorSummary,
  getSecondaryAuth,
  handleFirestoreError,
  OperationType,
} from "./firebase";

const SYNTHETIC_EMAIL_DOMAIN = "accounts.eduspin.app";
const BOOTSTRAPPED_ADMIN_EMAIL = "khengkhey835@gmail.com";
// Measured in real UTF-8 bytes (Khmer Unicode uses 3 UTF-8 bytes per char); safely under Firestore's 1 MiB doc limit
const WORKSPACE_CHUNK_MAX_UTF8_BYTES = 380_000;
const FIREBASE_BACKEND_LABEL = "firebase-firestore";

let authReadyPromise: Promise<FirebaseUser | null> | null = null;
let restoreSessionInFlight: Promise<CloudAuthResult> | null = null;

function getUtf8ByteLength(str: string): number {
  try {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).length;
    }
  } catch {}
  return str.length * 3;
}

function waitForFirebaseAuth(): Promise<FirebaseUser | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (!authReadyPromise) {
    authReadyPromise = new Promise<FirebaseUser | null>((resolve) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(auth.currentUser || null);
        }
      }, 3500);
      const unsub = onAuthStateChanged(auth, (user) => {
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(user);
        }
        try {
          unsub();
        } catch {}
      });
    }).finally(() => {
      window.setTimeout(() => {
        authReadyPromise = null;
      }, 1500);
    });
  }
  return authReadyPromise;
}

export function isSyntheticAuthEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`);
}

export function usernameToAuthEmail(rawIdentifier: string): string {
  const clean = String(rawIdentifier || "").trim().toLowerCase().replace(/^@/, "");
  if (clean.includes("@")) return clean;
  const safeLocal = clean.replace(/[^a-z0-9._-]/g, "_") || "teacher";
  return `${safeLocal}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function normalizeUsernameKey(rawUsername: string): string {
  return String(rawUsername || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 64);
}

export function isValidUsernameFormat(rawUsername: string): boolean {
  const clean = String(rawUsername || "").trim().replace(/^@+/, "");
  return /^[a-zA-Z0-9._-]{3,40}$/.test(clean);
}

async function hashEmailLookupKey(email: string): Promise<string> {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return "";
  try {
    if (typeof window !== "undefined" && window.crypto?.subtle) {
      const data = new TextEncoder().encode(`eduspin_email_${normalized}`);
      const hashBuf = await window.crypto.subtle.digest("SHA-256", data);
      const hex = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `email_${hex.slice(0, 32)}`;
    }
  } catch {}
  // Deterministic fallback for older WebViews without crypto.subtle
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  return `email_fb_${hex}`;
}

async function upsertUsernameLookup(
  username: string,
  uid: string,
  authEmail: string,
  realEmail?: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const safeAuthEmail = String(authEmail || "").trim().toLowerCase().slice(0, 180);
  if (!uid || !safeAuthEmail) return;

  const key = normalizeUsernameKey(username);
  if (key.length >= 2) {
    try {
      await setDoc(doc(db, "usernames", key), {
        uid,
        authEmail: safeAuthEmail,
        updatedAt: nowIso,
      });
    } catch {
      // Non-fatal if another user already owns a legacy key
    }
  }

  const cleanEmail = String(realEmail || "").trim().toLowerCase();
  if (cleanEmail && cleanEmail.includes("@") && !isSyntheticAuthEmail(cleanEmail)) {
    try {
      const emailKey = await hashEmailLookupKey(cleanEmail);
      if (emailKey) {
        await setDoc(doc(db, "usernames", emailKey), {
          uid,
          authEmail: safeAuthEmail,
          updatedAt: nowIso,
        });
      }
    } catch {
      // Non-fatal
    }
  }
}

export async function checkUsernameAvailability(
  rawUsername: string,
  excludeUid?: string
): Promise<{ available: boolean; normalizedKey: string }> {
  const key = normalizeUsernameKey(rawUsername);
  if (key.length < 2) {
    return { available: false, normalizedKey: key };
  }
  try {
    const snap = await getDoc(doc(db, "usernames", key));
    if (snap.exists()) {
      const ownerUid = String((snap.data() as any)?.uid || "");
      if (ownerUid && (!excludeUid || ownerUid !== excludeUid)) {
        return { available: false, normalizedKey: key };
      }
    }
  } catch {
    // Allow fallback check if offline
  }
  return { available: true, normalizedKey: key };
}

async function resolveAuthEmailForLogin(rawIdentifier: string): Promise<string> {
  const clean = String(rawIdentifier || "").trim().replace(/^@+/, "");
  if (!clean) return "";

  if (clean.includes("@")) {
    const lowerEmail = clean.toLowerCase();
    try {
      const emailKey = await hashEmailLookupKey(lowerEmail);
      if (emailKey) {
        const snap = await getDoc(doc(db, "usernames", emailKey));
        if (snap.exists()) {
          const mapped = String((snap.data() as any)?.authEmail || "").trim().toLowerCase();
          if (mapped && mapped.includes("@")) return mapped;
        }
      }
    } catch {}
    return lowerEmail;
  }

  const key = normalizeUsernameKey(clean);
  if (key.length >= 2) {
    try {
      const snap = await getDoc(doc(db, "usernames", key));
      if (snap.exists()) {
        const mapped = String((snap.data() as any)?.authEmail || "").trim().toLowerCase();
        if (mapped && mapped.includes("@")) return mapped;
      }
    } catch {}
  }

  return usernameToAuthEmail(clean);
}

function isBootstrappedAdminUser(user: FirebaseUser | null | undefined): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    String(user.email || "").trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
  );
}

async function checkIsAdminUid(user: FirebaseUser | null | undefined): Promise<boolean> {
  if (!user) return false;
  if (isBootstrappedAdminUser(user)) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return false;
  }
}

function mapFirebaseAuthError(err: any, fallback: string): string {
  const code = String(err?.code || "");
  if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
    return "លេខសម្ងាត់ ឬឈ្មោះគណនីមិនត្រឹមត្រូវឡើយ។";
  }
  if (code === "auth/user-not-found") {
    return "រកមិនឃើញគណនីនេះក្នុងប្រព័ន្ធឡើយ។";
  }
  if (code === "auth/email-already-in-use") {
    return "ឈ្មោះគណនី ឬអ៊ីមែលនេះមានរួចហើយ។ សូមជ្រើសឈ្មោះផ្សេង!";
  }
  if (code === "auth/weak-password") {
    return "លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!";
  }
  if (code === "auth/invalid-email") {
    return "ទម្រង់ឈ្មោះគណនី ឬអ៊ីមែលមិនត្រឹមត្រូវឡើយ។";
  }
  if (code === "auth/operation-not-allowed") {
    return "សូមបើកដំណើរការ Email/Password Sign-In ក្នុង Firebase Console → Authentication → Sign-in method ជាមុនសិន!";
  }
  if (code === "auth/too-many-requests") {
    return "ព្យាយាមច្រើនដងពេក — សូមរង់ចាំបន្តិចមុននឹងសាកល្បងម្ដងទៀត!";
  }
  if (code === "auth/network-request-failed") {
    return "មិនអាចភ្ជាប់អ៊ីនធឺណិតបានទេ។ សូមពិនិត្យការតភ្ជាប់របស់អ្នក!";
  }
  if (code === "auth/user-disabled") {
    return "គណនីនេះត្រូវបានបិទដំណើរការដោយ Admin។";
  }
  return fallback;
}

// Firestore does not allow nested arrays directly (e.g. number[][]) or undefined/NaN values.
function encodeFirestoreValue(value: any): any {
  if (value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "function" || typeof value === "symbol") return null;
  if (value === null || typeof value !== "object") {
    if (typeof value === "string" && value.startsWith("data:") && value.length > 140_000) {
      return "";
    }
    return value;
  }
  if (Array.isArray(value)) {
    const filtered = value.filter((item) => item !== undefined);
    const containsNestedArray = filtered.some((item) => Array.isArray(item));
    if (containsNestedArray) {
      return {
        __fsMatrix: true,
        items: filtered.map((item) =>
          Array.isArray(item)
            ? { __fsRow: true, values: item.filter((x) => x !== undefined).map(encodeFirestoreValue) }
            : encodeFirestoreValue(item)
        ),
      };
    }
    return filtered.map(encodeFirestoreValue);
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined && typeof v !== "function" && typeof v !== "symbol") {
      out[k] = encodeFirestoreValue(v);
    }
  }
  return out;
}

function decodeFirestoreValue(value: any): any {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decodeFirestoreValue);
  if (value.__fsMatrix === true && Array.isArray(value.items)) {
    return value.items.map((item: any) =>
      item && typeof item === "object" && item.__fsRow === true && Array.isArray(item.values)
        ? item.values.map(decodeFirestoreValue)
        : decodeFirestoreValue(item)
    );
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function sanitizeImageForFirestore(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed === "__none__") return "__none__";
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/assets/") ||
    (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) && trimmed.length <= 190_000)
  ) {
    return trimmed;
  }
  return "";
}

function sanitizeTeacherProfileDoc(input: Partial<TeacherAccount>, uid: string, isAdminFlag = false): Record<string, any> {
  const safeUsername = String(input.username || uid).trim().slice(0, 120) || uid;
  const safeName = String(input.name || safeUsername).trim().slice(0, 160) || "គ្រូបង្រៀន";
  const nowIso = new Date().toISOString();
  const docData: Record<string, any> = {
    id: uid,
    uid,
    name: safeName,
    username: safeUsername,
    schoolName: String(input.schoolName || "").trim().slice(0, 240),
    authProvider: input.authProvider || "username",
    isAdmin: Boolean(isAdminFlag),
    disabled: false,
    updatedAt: nowIso,
  };
  if (input.subjects !== undefined) docData.subjects = String(input.subjects || "").trim().slice(0, 200);
  if (input.role !== undefined) docData.role = String(input.role || "").trim().slice(0, 120);
  if (input.email && !isSyntheticAuthEmail(input.email)) {
    docData.email = String(input.email).trim().toLowerCase().slice(0, 180);
  }
  if (input.gender === "ប្រុស" || input.gender === "ស្រី") docData.gender = input.gender;
  if (input.title) docData.title = String(input.title).trim().slice(0, 60);
  if (input.avatarUrl !== undefined) docData.avatarUrl = sanitizeImageForFirestore(input.avatarUrl);
  if (input.schoolLogoUrl !== undefined) docData.schoolLogoUrl = sanitizeImageForFirestore(input.schoolLogoUrl);
  if (input.telegramUsername) docData.telegramUsername = String(input.telegramUsername).trim().slice(0, 100);
  if (input.preferences && typeof input.preferences === "object") docData.preferences = cleanFirestoreData(input.preferences);
  if (typeof input.profileUpdatedAt === "number" && Number.isFinite(input.profileUpdatedAt)) {
    docData.profileUpdatedAt = input.profileUpdatedAt;
  }
  return docData;
}

function docDataToTeacherAccount(data: Record<string, any>, uid: string, isAdminFlag: boolean): TeacherAccount {
  return stripSensitiveAccountFields({
    id: uid,
    name: String(data.name || data.username || "គ្រូបង្រៀន"),
    schoolName: String(data.schoolName || ""),
    subjects: data.subjects || undefined,
    role: data.role || undefined,
    username: String(data.username || uid),
    email: data.email && !isSyntheticAuthEmail(data.email) ? String(data.email) : undefined,
    gender: data.gender === "ស្រី" ? "ស្រី" : data.gender === "ប្រុស" ? "ប្រុស" : undefined,
    title: data.title || undefined,
    avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : undefined,
    schoolLogoUrl: typeof data.schoolLogoUrl === "string" ? data.schoolLogoUrl : undefined,
    telegramUsername: data.telegramUsername || undefined,
    authProvider: data.authProvider || "username",
    preferences: data.preferences || undefined,
    profileUpdatedAt: typeof data.profileUpdatedAt === "number" ? data.profileUpdatedAt : undefined,
    isAdmin: Boolean(isAdminFlag),
  });
}

async function ensureTeacherProfileInFirestore(
  user: FirebaseUser,
  fallbackProfile?: Partial<TeacherAccount>
): Promise<{ account: TeacherAccount; disabled: boolean }> {
  const uid = user.uid;
  const isAdminFlag = await checkIsAdminUid(user);
  const ref = doc(db, "teachers", uid);
  const path = `teachers/${uid}`;
  let existingData: Record<string, any> | null = null;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      existingData = snap.data() as Record<string, any>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (existingData?.disabled === true && !isAdminFlag) {
    return {
      account: docDataToTeacherAccount(existingData, uid, false),
      disabled: true,
    };
  }

  const nowIso = new Date().toISOString();
  if (!existingData) {
    const realEmail = user.email && !isSyntheticAuthEmail(user.email) ? user.email.toLowerCase() : fallbackProfile?.email;
    const derivedUsername =
      fallbackProfile?.username ||
      (realEmail ? realEmail.split("@")[0] : user.email?.split("@")[0]) ||
      uid.slice(0, 10);
    const createdDoc = {
      ...sanitizeTeacherProfileDoc(
        {
          id: uid,
          name: fallbackProfile?.name || user.displayName || derivedUsername,
          schoolName: fallbackProfile?.schoolName || "",
          subjects: fallbackProfile?.subjects,
          username: derivedUsername,
          email: realEmail,
          gender: fallbackProfile?.gender,
          title: fallbackProfile?.title,
          avatarUrl: fallbackProfile?.avatarUrl ?? user.photoURL ?? undefined,
          authProvider:
            fallbackProfile?.authProvider ||
            (user.providerData?.[0]?.providerId === "google.com"
              ? "google"
              : user.providerData?.[0]?.providerId === "facebook.com"
              ? "facebook"
              : realEmail
              ? "email"
              : "username"),
          profileUpdatedAt: fallbackProfile?.profileUpdatedAt || Date.now(),
        },
        uid,
        isAdminFlag
      ),
      createdAt: nowIso,
      lastLoginAt: nowIso,
      ...(user.email ? { authEmail: user.email.toLowerCase().slice(0, 180) } : {}),
    };
    try {
      await setDoc(ref, cleanFirestoreData(createdDoc));
    } catch (err) {
      console.warn("[CloudSync] Failed creating teacher profile:", (err as any)?.code, (err as any)?.message);
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    if (user.email) {
      const createdUsername = String((createdDoc as Record<string, any>).username || "");
      if (createdUsername) {
        upsertUsernameLookup(createdUsername, uid, user.email, realEmail || undefined).catch(() => {});
      }
    }
    return { account: docDataToTeacherAccount(createdDoc, uid, isAdminFlag), disabled: false };
  }

  // Update lastLoginAt (and keep authEmail & username routing index up to date)
  try {
    const loginPatch: Record<string, any> = { lastLoginAt: nowIso, updatedAt: nowIso };
    if (user.email && !existingData.authEmail) {
      loginPatch.authEmail = user.email.toLowerCase().slice(0, 180);
    }
    await setDoc(ref, cleanFirestoreData(loginPatch), { merge: true });
  } catch {
    // Non-fatal
  }

  if (user.email && existingData.username) {
    const realEmail =
      existingData.email && !isSyntheticAuthEmail(existingData.email) ? String(existingData.email) : undefined;
    upsertUsernameLookup(String(existingData.username), uid, user.email, realEmail).catch(() => {});
  }

  return {
    account: docDataToTeacherAccount(existingData, uid, isAdminFlag || existingData.isAdmin === true),
    disabled: false,
  };
}

function buildWorkspaceChunks(storageDump: Record<string, any>): Array<{ id: string; entries: Record<string, any> }> {
  const chunks: Array<{ id: string; entries: Record<string, any> }> = [];
  let currentEntries: Record<string, any> = {};
  let currentBytes = 0;

  for (const [key, rawVal] of Object.entries(storageDump || {})) {
    if (rawVal === undefined || rawVal === null) continue;
    if (key === "logged_in_teacher" || key === LOCAL_ACCOUNTS_KEY) continue;
    const encodedVal = cleanFirestoreData(encodeFirestoreValue(rawVal));
    if (encodedVal === undefined) continue;
    let approxBytes = 0;
    try {
      approxBytes = getUtf8ByteLength(JSON.stringify({ [key]: encodedVal }));
    } catch {
      continue;
    }
    if (approxBytes > WORKSPACE_CHUNK_MAX_UTF8_BYTES) {
      // Skip oversized single entry (> 380 KB UTF-8) to guarantee staying well below Firestore's 1 MiB doc limit
      continue;
    }
    if (currentBytes > 0 && currentBytes + approxBytes > WORKSPACE_CHUNK_MAX_UTF8_BYTES) {
      chunks.push({ id: `chunk_${chunks.length}`, entries: currentEntries });
      currentEntries = {};
      currentBytes = 0;
    }
    currentEntries[key] = encodedVal;
    currentBytes += approxBytes;
  }

  if (Object.keys(currentEntries).length > 0) {
    chunks.push({ id: `chunk_${chunks.length}`, entries: currentEntries });
  }
  return chunks;
}

async function writeWorkspaceToFirestore(
  uid: string,
  teacher: TeacherAccount,
  collected: {
    classes: ClassInfo[];
    storageDump: Record<string, any>;
    dataCounts: SavedAccountDataCounts;
    keyTimestamps?: Record<string, number>;
  }
): Promise<CloudWorkspacePayload> {
  const nextVersion = Math.max(Date.now(), getLastKnownCloudVersion() + 1);
  const nowIso = new Date().toISOString();
  const chunks = buildWorkspaceChunks(collected.storageDump);
  const chunkIds = chunks.map((c) => c.id);

  // Read previous chunkIds so we can clean up stale removed chunks
  let previousChunkIds: string[] = [];
  const metaPath = `teachers/${uid}/workspace/meta`;
  try {
    const prevMetaSnap = await getDoc(doc(db, "teachers", uid, "workspace", "meta"));
    if (prevMetaSnap.exists()) {
      const prevData = prevMetaSnap.data() as any;
      if (Array.isArray(prevData?.chunkIds)) {
        previousChunkIds = prevData.chunkIds.map((x: any) => String(x));
      }
    }
  } catch {
    // Proceed even if meta didn't exist yet
  }

  // Commit chunks in small batches (max 6 chunks per batch) so total WriteBatch stays well below Firestore's 10 MiB limit
  const MAX_CHUNKS_PER_BATCH = 6;
  try {
    for (let i = 0; i < chunks.length; i += MAX_CHUNKS_PER_BATCH) {
      const chunkBatch = writeBatch(db);
      const slice = chunks.slice(i, i + MAX_CHUNKS_PER_BATCH);
      for (const chunk of slice) {
        chunkBatch.set(
          doc(db, "teachers", uid, "workspace", chunk.id),
          cleanFirestoreData({
            ownerId: uid,
            version: nextVersion,
            updatedAt: nowIso,
            entries: chunk.entries,
          })
        );
      }
      await chunkBatch.commit();
    }

    const metaBatch = writeBatch(db);
    for (const oldId of previousChunkIds) {
      if (!chunkIds.includes(oldId) && /^chunk_\d+$/.test(oldId)) {
        metaBatch.delete(doc(db, "teachers", uid, "workspace", oldId));
      }
    }

    const safeClasses = (collected.classes || []).slice(0, 200).map((c) => ({
      id: String(c.id),
      name: String(c.name || "").slice(0, 150),
      order: typeof c.order === "number" && Number.isFinite(c.order) ? c.order : 0,
      isPinned: Boolean(c.isPinned),
    }));

    const safeKeyTimestamps: Record<string, number> = {};
    if (collected.keyTimestamps) {
      const entries = Object.entries(collected.keyTimestamps).slice(0, 300);
      for (const [k, v] of entries) {
        if (typeof v === "number" && Number.isFinite(v) && v > 0) {
          safeKeyTimestamps[k] = v;
        }
      }
    }

    metaBatch.set(
      doc(db, "teachers", uid, "workspace", "meta"),
      cleanFirestoreData({
        ownerId: uid,
        version: nextVersion,
        updatedAt: nowIso,
        profileUpdatedAt: Number(teacher.profileUpdatedAt || Date.now()),
        classes: safeClasses,
        chunkIds,
        keyTimestamps: safeKeyTimestamps,
        dataCounts: cleanFirestoreData(collected.dataCounts || {}),
        originClientId: SYNC_CLIENT_ID,
      })
    );

    await metaBatch.commit();

    return {
      accountId: uid,
      teacherProfile: stripSensitiveAccountFields(teacher),
      classes: safeClasses,
      storageDump: collected.storageDump,
      keyTimestamps: safeKeyTimestamps,
      dataCounts: collected.dataCounts,
      updatedAt: nowIso,
      version: nextVersion,
    };
  } catch (err: any) {
    console.warn(`[CloudSync] writeWorkspaceToFirestore failed [${err?.code || "unknown"}]:`, err?.message || err);
    handleFirestoreError(err, OperationType.WRITE, metaPath);
    throw err;
  }
}

async function readWorkspaceFromFirestore(
  uid: string,
  teacherProfile: TeacherAccount,
  options?: { sinceVersion?: number }
): Promise<{
  workspace: CloudWorkspacePayload | null;
  unchanged: boolean;
  version: number;
  updatedAt: string | null;
}> {
  const metaPath = `teachers/${uid}/workspace/meta`;
  let metaSnap;
  try {
    metaSnap = await getDoc(doc(db, "teachers", uid, "workspace", "meta"));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, metaPath);
    throw err;
  }
  if (!metaSnap.exists()) {
    return { workspace: null, unchanged: false, version: 0, updatedAt: null };
  }

  const meta = metaSnap.data() as Record<string, any>;
  const version = Number(meta.version || 0);
  const updatedAt = typeof meta.updatedAt === "string" ? meta.updatedAt : null;

  if (options?.sinceVersion && options.sinceVersion > 0 && version > 0 && version <= options.sinceVersion) {
    return { workspace: null, unchanged: true, version, updatedAt };
  }

  const chunkIds: string[] = Array.isArray(meta.chunkIds)
    ? meta.chunkIds.map((x: any) => String(x)).filter((id: string) => /^[a-zA-Z0-9_.-]+$/.test(id))
    : [];

  const storageDump: Record<string, any> = {};
  await Promise.all(
    chunkIds.map(async (chunkId) => {
      const cPath = `teachers/${uid}/workspace/${chunkId}`;
      try {
        const cSnap = await getDoc(doc(db, "teachers", uid, "workspace", chunkId));
        if (cSnap.exists()) {
          const entries = (cSnap.data() as any)?.entries;
          if (entries && typeof entries === "object") {
            for (const [k, v] of Object.entries(entries)) {
              storageDump[k] = decodeFirestoreValue(v);
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, cPath);
      }
    })
  );

  const classes: ClassInfo[] = Array.isArray(meta.classes) ? meta.classes : [];
  const dataCounts: SavedAccountDataCounts = {
    totalClassesCount: Number(meta.dataCounts?.totalClassesCount ?? classes.length),
    totalStudentsCount: Number(meta.dataCounts?.totalStudentsCount ?? 0),
    totalQuestionsCount: Number(meta.dataCounts?.totalQuestionsCount ?? 0),
    totalSubjectsCount: Number(meta.dataCounts?.totalSubjectsCount ?? 0),
    totalChaptersCount: Number(meta.dataCounts?.totalChaptersCount ?? 0),
    totalExamsCount: Number(meta.dataCounts?.totalExamsCount ?? 0),
    totalLessonPlansCount: Number(meta.dataCounts?.totalLessonPlansCount ?? 0),
    totalSmartNotesCount: Number(meta.dataCounts?.totalSmartNotesCount ?? 0),
    totalAttendanceRecordsCount: Number(meta.dataCounts?.totalAttendanceRecordsCount ?? 0),
    totalStorageKeysCount: Number(meta.dataCounts?.totalStorageKeysCount ?? Object.keys(storageDump).length),
  };

  return {
    workspace: {
      accountId: uid,
      teacherProfile: stripSensitiveAccountFields(teacherProfile),
      classes,
      storageDump,
      keyTimestamps: meta.keyTimestamps && typeof meta.keyTimestamps === "object" ? meta.keyTimestamps : undefined,
      dataCounts,
      updatedAt: updatedAt || new Date().toISOString(),
      version,
    },
    unchanged: false,
    version,
    updatedAt,
  };
}

export async function cloudRegisterAccount(params: {
  name: string;
  schoolName: string;
  subjects?: string;
  username: string;
  email?: string;
  password: string;
  authProvider?: TeacherAccount["authProvider"];
}): Promise<CloudAuthResult> {
  const cleanUsername = String(params.username || "").trim().replace(/^@/, "");
  const cleanEmail = params.email ? String(params.email).trim().toLowerCase() : "";
  if (!cleanUsername && !cleanEmail) {
    return { ok: false, error: "សូមបំពេញឈ្មោះគណនី (Username) ឬអ៊ីមែល!" };
  }
  if (!params.password || params.password.length < 6) {
    return { ok: false, error: "លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!" };
  }

  // Carry over genuine guest-mode data only (never another teacher's leftover data)
  let initialGuestWorkspace: {
    classes: ClassInfo[];
    storageDump: Record<string, any>;
    dataCounts: SavedAccountDataCounts;
  } | null = null;

  if (typeof window !== "undefined") {
    try {
      const hasPreviousTeacher = Boolean(localStorage.getItem("logged_in_teacher"));
      const rawGuestClasses = localStorage.getItem("khmer_guest_classes_v2");
      if (!hasPreviousTeacher && rawGuestClasses) {
        const parsedGuest = JSON.parse(rawGuestClasses);
        if (Array.isArray(parsedGuest) && parsedGuest.length > 0) {
          const validGuestClasses = parsedGuest.filter(
            (c: any) => c && c.id && String(c.name || "").trim() !== "" && !c.isDeleted && !isDemoClassObject(c)
          );
          if (validGuestClasses.length > 0) {
            const collected = collectFullLocalWorkspace(null, { classes: validGuestClasses }, true);
            if (collected.classes.length > 0) {
              initialGuestWorkspace = collected;
            }
          }
        }
      }
    } catch {}
  }

  if (cleanUsername) {
    const availability = await checkUsernameAvailability(cleanUsername);
    if (!availability.available) {
      return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ!" };
    }
  }

  const authEmail = cleanEmail || usernameToAuthEmail(cleanUsername);

  try {
    const cred = await createUserWithEmailAndPassword(auth, authEmail, params.password);
    const user = cred.user;
    if (params.name.trim()) {
      updateProfile(user, { displayName: params.name.trim() }).catch(() => {});
    }

    const finalUsername = cleanUsername || (cleanEmail ? cleanEmail.split("@")[0] : user.uid.slice(0, 8));
    const { account } = await ensureTeacherProfileInFirestore(user, {
      name: params.name.trim(),
      schoolName: params.schoolName.trim(),
      subjects: params.subjects?.trim() || undefined,
      username: finalUsername,
      email: cleanEmail || undefined,
      authProvider: params.authProvider || (cleanEmail ? "email" : "username"),
    });

    await upsertUsernameLookup(finalUsername, user.uid, authEmail, cleanEmail || undefined);

    purgeActiveWorkspaceLocalStorage();
    setCloudSessionToken(user.uid);
    setActiveCachedUserId(account.id);

    let savedWorkspace: CloudWorkspacePayload | null = null;
    if (initialGuestWorkspace) {
      savedWorkspace = await writeWorkspaceToFirestore(user.uid, account, initialGuestWorkspace);
      setLastKnownCloudVersion(savedWorkspace.version);
      saveUserIsolatedCache(account, savedWorkspace);
      applyRemoteWorkspaceAuthoritative(account, savedWorkspace);
      updateLastSyncStatus({
        syncedAt: savedWorkspace.updatedAt || new Date().toISOString(),
        storageBackend: FIREBASE_BACKEND_LABEL,
        dataCounts: savedWorkspace.dataCounts,
      });
    }

    emitCloudSyncState("synced");
    return {
      ok: true,
      account,
      token: user.uid,
      workspace: savedWorkspace,
      storageBackend: FIREBASE_BACKEND_LABEL,
    };
  } catch (err: any) {
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចបង្កើតគណនីបានទេ។ សូមព្យាយាមម្ដងទៀត!") };
  }
}

export async function cloudLoginAccount(params: {
  identifier: string;
  password: string;
  legacyLocalAccount?: TeacherAccount | null;
}): Promise<CloudAuthResult> {
  const cleanIdentifier = String(params.identifier || "").trim().replace(/^@/, "");
  if (!cleanIdentifier || !params.password) {
    return { ok: false, error: "សូមបំពេញឈ្មោះគណនី និងលេខសម្ងាត់!" };
  }

  const authEmail = await resolveAuthEmailForLogin(cleanIdentifier);

  try {
    const cred = await signInWithEmailAndPassword(auth, authEmail, params.password);
    const user = cred.user;
    const { account, disabled } = await ensureTeacherProfileInFirestore(user, {
      username: cleanIdentifier.includes("@") ? cleanIdentifier.split("@")[0] : cleanIdentifier,
    });

    if (disabled) {
      await firebaseSignOut(auth).catch(() => {});
      return { ok: false, error: "គណនីនេះត្រូវបានបិទដំណើរការដោយ Admin។" };
    }

    purgeActiveWorkspaceLocalStorage();
    setCloudSessionToken(user.uid);
    setActiveCachedUserId(account.id);

    const { workspace } = await readWorkspaceFromFirestore(user.uid, account);
    if (workspace) {
      setLastKnownCloudVersion(workspace.version);
      saveUserIsolatedCache(account, workspace);
      applyRemoteWorkspaceAuthoritative(account, workspace);
      updateLastSyncStatus({
        syncedAt: workspace.updatedAt || new Date().toISOString(),
        storageBackend: FIREBASE_BACKEND_LABEL,
        dataCounts: workspace.dataCounts,
      });
    }

    emitCloudSyncState("synced");
    return {
      ok: true,
      account,
      token: user.uid,
      workspace,
      storageBackend: FIREBASE_BACKEND_LABEL,
    };
  } catch (err: any) {
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចចូលគណនីបានទេ។ សូមពិនិត្យឈ្មោះ និងលេខសម្ងាត់!") };
  }
}

export async function cloudOAuthSyncAccount(
  accountInput: TeacherAccount,
  _liveState?: any
): Promise<CloudAuthResult> {
  const user = auth.currentUser || (await waitForFirebaseAuth());
  if (!user) {
    return {
      ok: false,
      requiresPassword: true,
      error: "សូមចូលគណនីជាមុនសិនដើម្បីភ្ជាប់ទិន្នន័យទៅ Firebase Cloud!",
    };
  }

  try {
    const { account, disabled } = await ensureTeacherProfileInFirestore(user, accountInput);
    if (disabled) {
      await firebaseSignOut(auth).catch(() => {});
      return { ok: false, error: "គណនីនេះត្រូវបានបិទដំណើរការដោយ Admin។" };
    }

    setCloudSessionToken(user.uid);
    setActiveCachedUserId(account.id);

    const { workspace } = await readWorkspaceFromFirestore(user.uid, account);
    if (workspace) {
      setLastKnownCloudVersion(workspace.version);
      saveUserIsolatedCache(account, workspace);
      updateLastSyncStatus({
        syncedAt: workspace.updatedAt || new Date().toISOString(),
        storageBackend: FIREBASE_BACKEND_LABEL,
        dataCounts: workspace.dataCounts,
      });
    }

    return {
      ok: true,
      account,
      token: user.uid,
      workspace,
      storageBackend: FIREBASE_BACKEND_LABEL,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to sync account with Firebase" };
  }
}

export async function cloudRestoreSession(): Promise<CloudAuthResult> {
  if (restoreSessionInFlight) {
    return restoreSessionInFlight;
  }
  restoreSessionInFlight = (async (): Promise<CloudAuthResult> => {
    const user = await waitForFirebaseAuth();
    if (!user) {
      clearCloudSessionToken();
      return { ok: false, error: "Not signed in to Firebase" };
    }

    try {
      const { account, disabled } = await ensureTeacherProfileInFirestore(user);
      if (disabled) {
        await firebaseSignOut(auth).catch(() => {});
        clearCloudSessionToken();
        return { ok: false, error: "គណនីនេះត្រូវបានបិទដំណើរការដោយ Admin។" };
      }

      setCloudSessionToken(user.uid);
      setActiveCachedUserId(account.id);

      const { workspace } = await readWorkspaceFromFirestore(user.uid, account);
      if (workspace) {
        setLastKnownCloudVersion(workspace.version);
        saveUserIsolatedCache(account, workspace);
        updateLastSyncStatus({
          syncedAt: workspace.updatedAt || new Date().toISOString(),
          storageBackend: FIREBASE_BACKEND_LABEL,
          dataCounts: workspace.dataCounts,
        });
      }

      return {
        ok: true,
        account,
        token: user.uid,
        workspace,
        storageBackend: FIREBASE_BACKEND_LABEL,
      };
    } catch (err: any) {
      const summary = formatFirestoreErrorSummary(err);
      console.warn(`[CloudSync] cloudRestoreSession failed [${err?.code || "unknown"}]:`, err?.message || err);
      return { ok: false, error: summary };
    }
  })().finally(() => {
    restoreSessionInFlight = null;
  });

  return restoreSessionInFlight;
}

export async function cloudLogoutSession(): Promise<void> {
  clearCloudSessionToken();
  try {
    await firebaseSignOut(auth);
  } catch {}
}

export async function cloudResetPassword(params: {
  identifier: string;
  newPassword?: string;
  verifyEmail?: string;
  verifySchoolName?: string;
}): Promise<CloudAuthResult> {
  const targetEmail = String(params.verifyEmail || params.identifier || "").trim().toLowerCase();
  if (!targetEmail.includes("@") || isSyntheticAuthEmail(targetEmail)) {
    return {
      ok: false,
      error: "គណនីប្រើតែ Username មិនអាចផ្ញើតំណភ្ជាប់ Reset តាមអ៊ីមែលបានទេ។ សូមទាក់ទង Admin ដើម្បីជួយគ្រប់គ្រងគណនី!",
    };
  }
  try {
    await sendPasswordResetEmail(auth, targetEmail);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចផ្ញើតំណភ្ជាប់ Reset Password បានទេ។") };
  }
}

export async function cloudFetchPublicAccounts(): Promise<{
  accounts: TeacherAccount[];
  totalAccountsCount: number;
  storageBackend: string;
} | null> {
  // Privacy protection: never enumerate teacher accounts publicly before sign-in
  return {
    accounts: [],
    totalAccountsCount: 0,
    storageBackend: FIREBASE_BACKEND_LABEL,
  };
}

export async function cloudSaveWorkspace(
  teacher: TeacherAccount | null,
  liveState?: {
    classes?: ClassInfo[];
    activeClassId?: string;
    students?: Student[];
    subjects?: QuizSubject[];
    cards?: QuizCard[];
    chapters?: QuizChapter[];
    pickedIds?: string[];
    manualCalledIds?: string[];
  },
  options?: { keepalive?: boolean; showIndicator?: boolean; throwOnError?: boolean }
): Promise<{ ok: boolean; dataCounts?: SavedAccountDataCounts; workspace?: CloudWorkspacePayload; error?: string }> {
  const user = auth.currentUser;
  if (!teacher?.id || !user || user.uid !== teacher.id) {
    return { ok: false, error: "Not signed in to Firebase" };
  }
  if (isApplyingRemoteSync()) {
    return { ok: true };
  }

  const shouldShowIndicator = options?.showIndicator !== false;
  if (shouldShowIndicator) emitCloudSyncState("syncing");

  try {
    const collected = collectFullLocalWorkspace(teacher, liveState, false);
    const keyTimestamps = getLocalKeyTimestampsForDump(collected.storageDump, teacher.id);
    const workspace = await writeWorkspaceToFirestore(user.uid, teacher, {
      ...collected,
      keyTimestamps,
    });
    setLastKnownCloudVersion(workspace.version);
    saveUserIsolatedCache(teacher, workspace);
    clearOfflineSyncQueue(teacher.id);
    updateLastSyncStatus({
      syncedAt: workspace.updatedAt || new Date().toISOString(),
      storageBackend: FIREBASE_BACKEND_LABEL,
      dataCounts: workspace.dataCounts,
    });
    if (shouldShowIndicator) emitCloudSyncState("synced");
    return { ok: true, dataCounts: workspace.dataCounts, workspace };
  } catch (err: any) {
    const summary = formatFirestoreErrorSummary(err);
    console.warn(`[CloudSync] cloudSaveWorkspace failed [${err?.code || "unknown"}]:`, err?.message || err);
    enqueueOfflineSync(teacher.id, "workspace", undefined, summary);
    const offline =
      (typeof navigator !== "undefined" && navigator.onLine === false) ||
      err?.code === "unavailable" ||
      err?.code === "deadline-exceeded";
    if (shouldShowIndicator) {
      emitCloudSyncState(offline ? "offline" : "error", summary, true);
    }
    if (options?.throwOnError) throw err;
    return { ok: false, error: summary };
  }
}

export async function cloudLoadLatestWorkspace(
  accountId: string,
  options?: { sinceVersion?: number; showIndicator?: boolean }
): Promise<{
  ok: boolean;
  unchanged?: boolean;
  needsReauth?: boolean;
  workspace?: CloudWorkspacePayload | null;
  version?: number;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, needsReauth: true, error: "Unauthorized" };
  }
  if (accountId && normUserId(accountId) !== normUserId(user.uid)) {
    return { ok: false, needsReauth: true, error: "Account mismatch" };
  }

  try {
    const pSnap = await getDoc(doc(db, "teachers", user.uid));
    const isAdminFlag = await checkIsAdminUid(user);
    const profile = pSnap.exists()
      ? docDataToTeacherAccount(pSnap.data() as Record<string, any>, user.uid, isAdminFlag)
      : {
          id: user.uid,
          name: user.displayName || user.email?.split("@")[0] || "គ្រូបង្រៀន",
          schoolName: "",
          username: user.email?.split("@")[0] || user.uid,
          isAdmin: isAdminFlag,
        };
    const res = await readWorkspaceFromFirestore(user.uid, profile, {
      sinceVersion: options?.sinceVersion,
    });
    if (res.unchanged) {
      return { ok: true, unchanged: true, version: res.version };
    }
    if (res.workspace) {
      setLastKnownCloudVersion(res.workspace.version);
      saveUserIsolatedCache(profile, res.workspace);
      updateLastSyncStatus({
        syncedAt: res.workspace.updatedAt || new Date().toISOString(),
        storageBackend: FIREBASE_BACKEND_LABEL,
        dataCounts: res.workspace.dataCounts,
      });
    }
    return { ok: true, unchanged: false, workspace: res.workspace, version: res.version };
  } catch (err: any) {
    const summary = formatFirestoreErrorSummary(err);
    console.warn(`[CloudSync] cloudLoadLatestWorkspace failed [${err?.code || "unknown"}]:`, err?.message || err);
    return { ok: false, error: summary };
  }
}

export async function cloudSaveTeacherProfile(
  teacher: TeacherAccount,
  options?: { keepalive?: boolean }
): Promise<{ ok: boolean; account?: TeacherAccount; error?: string }> {
  const user = auth.currentUser;
  if (!teacher?.id || !user || user.uid !== teacher.id) {
    return { ok: false, error: "Not signed in to Firebase" };
  }

  void options;
  const nowTs = Date.now();
  const isAdminFlag = await checkIsAdminUid(user);
  const nextProfile = { ...stripSensitiveAccountFields(teacher), id: user.uid, profileUpdatedAt: nowTs };
  const path = `teachers/${user.uid}`;
  const updatePayload: Record<string, any> = {
    name: String(nextProfile.name || "គ្រូបង្រៀន").trim().slice(0, 160),
    schoolName: String(nextProfile.schoolName || "").trim().slice(0, 240),
    username: String(nextProfile.username || user.uid).trim().slice(0, 120),
    profileUpdatedAt: nowTs,
    updatedAt: new Date().toISOString(),
  };
  if (nextProfile.subjects !== undefined) updatePayload.subjects = String(nextProfile.subjects || "").trim().slice(0, 200);
  if (nextProfile.role !== undefined) updatePayload.role = String(nextProfile.role || "").trim().slice(0, 120);
  if (nextProfile.gender === "ប្រុស" || nextProfile.gender === "ស្រី") updatePayload.gender = nextProfile.gender;
  if (nextProfile.title !== undefined) updatePayload.title = String(nextProfile.title || "").trim().slice(0, 60);
  if (nextProfile.avatarUrl !== undefined) updatePayload.avatarUrl = sanitizeImageForFirestore(nextProfile.avatarUrl);
  if (nextProfile.schoolLogoUrl !== undefined) updatePayload.schoolLogoUrl = sanitizeImageForFirestore(nextProfile.schoolLogoUrl);
  if (nextProfile.preferences) updatePayload.preferences = cleanFirestoreData(nextProfile.preferences);

  try {
    await setDoc(doc(db, "teachers", user.uid), cleanFirestoreData(updatePayload), { merge: true });
    return { ok: true, account: { ...nextProfile, isAdmin: isAdminFlag } };
  } catch (err: any) {
    const summary = formatFirestoreErrorSummary(err);
    console.warn(`[CloudSync] cloudSaveTeacherProfile failed [${err?.code || "unknown"}]:`, err?.message || err);
    enqueueOfflineSync(user.uid, "profile", nextProfile, summary);
    handleFirestoreError(err, OperationType.UPDATE, path);
    return { ok: false, error: summary };
  }
}

export async function flushOfflineSyncQueue(
  teacher: TeacherAccount,
  liveState?: any
): Promise<{ ok: boolean; syncedAnything: boolean; workspace?: CloudWorkspacePayload; error?: string }> {
  if (offlineFlushInFlight) return offlineFlushInFlight;
  const pending = readOfflineQueue(teacher.id);
  if (!pending || (!pending.pendingWorkspace && !pending.pendingProfile)) {
    return { ok: true, syncedAnything: false };
  }

  offlineFlushInFlight = (async () => {
    try {
      let syncedAnything = false;
      let workspace: CloudWorkspacePayload | undefined;
      let lastErr: string | undefined;
      if (pending.pendingProfile) {
        const pRes = await cloudSaveTeacherProfile(pending.pendingProfile);
        if (pRes.ok) syncedAnything = true;
        else if (pRes.error) lastErr = pRes.error;
      }
      if (pending.pendingWorkspace) {
        const wRes = await cloudSaveWorkspace(teacher, liveState, { showIndicator: false });
        if (wRes.ok) {
          syncedAnything = true;
          workspace = wRes.workspace;
        } else if (wRes.error) {
          lastErr = wRes.error;
        }
      }
      if (syncedAnything) {
        clearOfflineSyncQueue(teacher.id);
      }
      return { ok: syncedAnything, syncedAnything, workspace, error: lastErr };
    } catch (err: any) {
      const summary = formatFirestoreErrorSummary(err);
      console.warn(`[CloudSync] flushOfflineSyncQueue failed [${err?.code || "unknown"}]:`, err?.message || err);
      return { ok: false, syncedAnything: false, error: summary };
    } finally {
      offlineFlushInFlight = null;
    }
  })();

  return offlineFlushInFlight;
}

export async function syncAlreadySignedUpAccountsToCloud(): Promise<void> {
  // Handled directly by Firebase Auth + Firestore
}

// =========================================================================
// ADMIN ACCOUNT MANAGEMENT (FIREBASE AUTH + FIRESTORE)
// =========================================================================

export interface AdminStatusResponse {
  isAdmin: boolean;
  hasAnyAdmin: boolean;
  canClaimAdmin: boolean;
  configuredByEnv: boolean;
  storageBackend: string;
}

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

export async function cloudGetAdminStatusWithAuthState(): Promise<{
  status: number;
  data: AdminStatusResponse | null;
}> {
  const user = auth.currentUser || (await waitForFirebaseAuth());
  if (!user) {
    return { status: 401, data: null };
  }
  const isEnvAdmin = isBootstrappedAdminUser(user);
  const isAdminFlag = isEnvAdmin || (await checkIsAdminUid(user));
  return {
    status: 200,
    data: {
      isAdmin: isAdminFlag,
      hasAnyAdmin: true,
      canClaimAdmin: false,
      configuredByEnv: isEnvAdmin,
      storageBackend: FIREBASE_BACKEND_LABEL,
    },
  };
}

export async function cloudGetAdminStatus(): Promise<AdminStatusResponse | null> {
  const { status, data } = await cloudGetAdminStatusWithAuthState();
  return status === 200 && data ? data : null;
}

export async function cloudClaimAdmin(): Promise<{ ok: true; account: TeacherAccount } | { ok: false; error: string }> {
  return {
    ok: false,
    error: `សិទ្ធិ Admin ដំបូងត្រូវបានកំណត់ឱ្យអ៊ីមែល ${BOOTSTRAPPED_ADMIN_EMAIL} (ចូលតាម Google)។`,
  };
}

export async function cloudAdminListUsers(): Promise<
  | { ok: true; accounts: AdminUserSummary[]; totalAccountsCount: number; storageBackend: string }
  | { ok: false; error: string; status: number }
> {
  const user = auth.currentUser;
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };
  try {
    const [teachersSnap, adminsSnap] = await Promise.all([
      getDocs(query(collection(db, "teachers"), limit(200))),
      getDocs(query(collection(db, "admins"), limit(200))),
    ]);
    const adminSet = new Set<string>();
    adminsSnap.forEach((d) => adminSet.add(d.id));

    const accounts: AdminUserSummary[] = [];
    teachersSnap.forEach((d) => {
      const data = d.data() as Record<string, any>;
      if (!data) return;
      const email = data.email && !isSyntheticAuthEmail(data.email) ? String(data.email) : undefined;
      const isEnv = Boolean(email && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL);
      accounts.push({
        id: d.id,
        username: String(data.username || d.id),
        name: String(data.name || data.username || d.id),
        email,
        schoolName: String(data.schoolName || ""),
        subjects: data.subjects || undefined,
        gender: data.gender === "ស្រី" ? "ស្រី" : data.gender === "ប្រុស" ? "ប្រុស" : undefined,
        title: data.title || undefined,
        isAdmin: isEnv || adminSet.has(d.id) || data.isAdmin === true,
        isEnvAdmin: isEnv,
        authProvider: data.authProvider || "username",
        createdAt: String(data.createdAt || ""),
        lastLoginAt: String(data.lastLoginAt || ""),
        updatedAt: String(data.updatedAt || ""),
      });
    });

    accounts.sort((a, b) => (b.lastLoginAt || b.createdAt).localeCompare(a.lastLoginAt || a.createdAt));

    return {
      ok: true,
      accounts,
      totalAccountsCount: accounts.length,
      storageBackend: FIREBASE_BACKEND_LABEL,
    };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.LIST, "teachers");
    return { ok: false, status: 403, error: "គ្មានសិទ្ធិ Admin ដើម្បីមើលបញ្ជីគណនីឡើយ។" };
  }
}

export async function cloudAdminCreateUser(payload: {
  name: string;
  username: string;
  password: string;
  email?: string;
  schoolName?: string;
  subjects?: string;
  gender?: "ប្រុស" | "ស្រី";
  title?: string;
  makeAdmin?: boolean;
}): Promise<{ ok: true; account: AdminUserSummary; totalAccountsCount: number } | { ok: false; error: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  const cleanUsername = String(payload.username || "").trim().replace(/^@+/, "");
  const cleanEmail = payload.email ? String(payload.email).trim().toLowerCase() : "";
  if (!cleanUsername || !payload.name.trim()) {
    return { ok: false, error: "សូមបំពេញឈ្មោះគ្រូ និង Username!" };
  }
  if (!isValidUsernameFormat(cleanUsername)) {
    return { ok: false, error: "Username ត្រូវមាន ៣–៤០ តួអក្សរ (a-z, 0-9, ., _, -)!" };
  }
  if (!payload.password || payload.password.length < 6) {
    return { ok: false, error: "លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!" };
  }

  // Check duplicate username across /usernames index and existing teacher docs
  const availability = await checkUsernameAvailability(cleanUsername);
  if (!availability.available) {
    return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ!" };
  }
  try {
    const existingTeachers = await getDocs(query(collection(db, "teachers"), limit(200)));
    const dup = existingTeachers.docs.some((d) => {
      const u = normalizeUsernameKey(String((d.data() as any)?.username || ""));
      return u && u === availability.normalizedKey;
    });
    if (dup) {
      return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ!" };
    }
  } catch {}

  const authEmail = cleanEmail || usernameToAuthEmail(cleanUsername);
  const secondaryAuth = getSecondaryAuth();
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, payload.password);
    const newUid = cred.user.uid;
    await firebaseSignOut(secondaryAuth).catch(() => {});

    const nowIso = new Date().toISOString();
    const profileDoc = {
      ...sanitizeTeacherProfileDoc(
        {
          id: newUid,
          name: payload.name.trim(),
          username: cleanUsername,
          email: cleanEmail || undefined,
          schoolName: payload.schoolName?.trim() || "",
          subjects: payload.subjects?.trim() || undefined,
          gender: payload.gender,
          title: payload.title === "អ្នកគ្រូ" ? "អ្នកគ្រូ" : payload.title === "លោកគ្រូ" ? "លោកគ្រូ" : undefined,
          authProvider: cleanEmail ? "email" : "username",
          profileUpdatedAt: Date.now(),
        },
        newUid,
        Boolean(payload.makeAdmin)
      ),
      authEmail: authEmail.toLowerCase().slice(0, 180),
      createdAt: nowIso,
      lastLoginAt: "",
    };

    // Admin writes the teacher profile doc and username lookup using their own authenticated primary db session
    await setDoc(doc(db, "teachers", newUid), profileDoc);
    await upsertUsernameLookup(cleanUsername, newUid, authEmail, cleanEmail || undefined);
    if (payload.makeAdmin) {
      await setDoc(doc(db, "admins", newUid), {
        uid: newUid,
        grantedBy: adminUser.uid,
        createdAt: nowIso,
      });
    }

    return {
      ok: true,
      account: {
        id: newUid,
        username: cleanUsername,
        name: payload.name.trim(),
        email: cleanEmail || undefined,
        schoolName: payload.schoolName?.trim() || "",
        subjects: payload.subjects?.trim() || undefined,
        gender: payload.gender,
        title: payload.title,
        isAdmin: Boolean(payload.makeAdmin),
        isEnvAdmin: false,
        authProvider: cleanEmail ? "email" : "username",
        createdAt: nowIso,
        lastLoginAt: "",
        updatedAt: nowIso,
      },
      totalAccountsCount: 1,
    };
  } catch (err: any) {
    await firebaseSignOut(secondaryAuth).catch(() => {});
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចបង្កើតគណនីគ្រូថ្មីបានទេ!") };
  }
}

export async function cloudAdminResetUserPassword(
  accountId: string,
  newPassword: string
): Promise<{ ok: true; account: AdminUserSummary } | { ok: false; error: string }> {
  const trimmedPwd = String(newPassword || "");
  if (trimmedPwd.length >= 6) {
    const res = await cloudAdminUpdateUserAccount({ accountId, newPassword: trimmedPwd });
    if (!res.ok) return res;
    return { ok: true, account: res.account };
  }
  try {
    const snap = await getDoc(doc(db, "teachers", accountId));
    if (!snap.exists()) {
      return { ok: false, error: "រកមិនឃើញគណនីគ្រូនេះទេ។" };
    }
    const data = snap.data() as Record<string, any>;
    const realEmail = data.email && !isSyntheticAuthEmail(data.email) ? String(data.email).trim() : "";
    if (!realEmail) {
      return {
        ok: false,
        error: "សូមបញ្ចូលពាក្យសម្ងាត់ថ្មី (យ៉ាងតិច ៦ តួអក្សរ) ឬចុចបង្កើតពាក្យសម្ងាត់ចៃដន្យ។",
      };
    }
    await sendPasswordResetEmail(auth, realEmail);
    return {
      ok: true,
      account: {
        id: accountId,
        username: String(data.username || accountId),
        name: String(data.name || accountId),
        email: realEmail,
        schoolName: String(data.schoolName || ""),
        subjects: data.subjects || undefined,
        gender: data.gender,
        title: data.title,
        isAdmin: Boolean(data.isAdmin),
        isEnvAdmin: realEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL,
        authProvider: data.authProvider || "email",
        createdAt: String(data.createdAt || ""),
        lastLoginAt: String(data.lastLoginAt || ""),
        updatedAt: String(data.updatedAt || ""),
      },
    };
  } catch (err: any) {
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចផ្ញើតំណភ្ជាប់ Reset Password បានទេ!") };
  }
}

export async function cloudAdminUpdateUserRole(
  accountId: string,
  makeAdmin: boolean
): Promise<{ ok: true; account: AdminUserSummary } | { ok: false; error: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  try {
    const teacherRef = doc(db, "teachers", accountId);
    const snap = await getDoc(teacherRef);
    if (!snap.exists()) return { ok: false, error: "រកមិនឃើញគណនីគ្រូនេះទេ។" };
    const data = snap.data() as Record<string, any>;
    const nowIso = new Date().toISOString();

    if (makeAdmin) {
      await setDoc(doc(db, "admins", accountId), {
        uid: accountId,
        grantedBy: adminUser.uid,
        createdAt: nowIso,
      });
    } else {
      await deleteDoc(doc(db, "admins", accountId));
    }
    await setDoc(teacherRef, { isAdmin: makeAdmin, updatedAt: nowIso }, { merge: true });

    return {
      ok: true,
      account: {
        id: accountId,
        username: String(data.username || accountId),
        name: String(data.name || accountId),
        email: data.email && !isSyntheticAuthEmail(data.email) ? String(data.email) : undefined,
        schoolName: String(data.schoolName || ""),
        subjects: data.subjects || undefined,
        gender: data.gender,
        title: data.title,
        isAdmin: makeAdmin,
        isEnvAdmin: false,
        authProvider: data.authProvider || "username",
        createdAt: String(data.createdAt || ""),
        lastLoginAt: String(data.lastLoginAt || ""),
        updatedAt: nowIso,
      },
    };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `admins/${accountId}`);
    return { ok: false, error: "មិនអាចកែប្រែសិទ្ធិគណនីបានទេ។" };
  }
}

export async function cloudAdminDeleteUser(
  accountId: string
): Promise<{ ok: true; deletedId: string; totalAccountsCount: number } | { ok: false; error: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  if (accountId === adminUser.uid) {
    return { ok: false, error: "មិនអាចលុបគណនី Admin ផ្ទាល់ខ្លួនបានទេ!" };
  }
  try {
    const teacherSnap = await getDoc(doc(db, "teachers", accountId)).catch(() => null);
    const teacherData = teacherSnap?.exists() ? (teacherSnap.data() as Record<string, any>) : null;
    if (teacherData?.username) {
      const oldKey = normalizeUsernameKey(String(teacherData.username));
      if (oldKey.length >= 2) {
        await deleteDoc(doc(db, "usernames", oldKey)).catch(() => {});
      }
    }
    if (teacherData?.email && !isSyntheticAuthEmail(teacherData.email)) {
      const emailKey = await hashEmailLookupKey(String(teacherData.email));
      if (emailKey) await deleteDoc(doc(db, "usernames", emailKey)).catch(() => {});
    }
    await deleteDoc(doc(db, "admins", accountId)).catch(() => {});
    await setDoc(
      doc(db, "teachers", accountId),
      { disabled: true, isAdmin: false, updatedAt: new Date().toISOString() },
      { merge: true }
    ).catch(() => {});
    await deleteDoc(doc(db, "teachers", accountId));
    return { ok: true, deletedId: accountId, totalAccountsCount: 0 };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `teachers/${accountId}`);
    return { ok: false, error: "មិនអាចលុបគណនីបានទេ។" };
  }
}

// =========================================================================
// SELF-SERVICE ACCOUNT SETTINGS (DISPLAY NAME, USERNAME, PASSWORD)
// =========================================================================

export function currentUserHasPasswordProvider(): boolean {
  const user = auth.currentUser;
  if (!user) return false;
  return user.providerData.some((p) => p?.providerId === "password");
}

export async function cloudUpdateOwnAccountProfile(params: {
  name: string;
  username: string;
}): Promise<{ ok: true; account: TeacherAccount } | { ok: false; error: string }> {
  const user = auth.currentUser || (await waitForFirebaseAuth());
  if (!user) {
    return { ok: false, error: "សូមចូលគណនីឡើងវិញជាមុនសិន!" };
  }

  const cleanName = String(params.name || "").trim().slice(0, 160);
  const cleanUsername = String(params.username || "").trim().replace(/^@+/, "");
  if (!cleanName) {
    return { ok: false, error: "សូមបំពេញឈ្មោះបង្ហាញ (Display Name)!" };
  }
  if (!isValidUsernameFormat(cleanUsername)) {
    return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់ត្រូវមាន ៣–៤០ តួអក្សរ (a-z, 0-9, ., _, -)!" };
  }

  const teacherRef = doc(db, "teachers", user.uid);
  const snap = await getDoc(teacherRef).catch(() => null);
  const existingData = snap?.exists() ? (snap.data() as Record<string, any>) : {};
  const oldUsername = String(existingData.username || "");
  const oldKey = normalizeUsernameKey(oldUsername);
  const newKey = normalizeUsernameKey(cleanUsername);

  if (newKey !== oldKey) {
    const availability = await checkUsernameAvailability(cleanUsername, user.uid);
    if (!availability.available) {
      return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ" };
    }
  }

  const nowIso = new Date().toISOString();
  const nowTs = Date.now();
  const activeAuthEmail = String(user.email || existingData.authEmail || usernameToAuthEmail(cleanUsername))
    .trim()
    .toLowerCase();

  try {
    // 1. Reserve new username key first so another user cannot claim it concurrently
    await setDoc(doc(db, "usernames", newKey), {
      uid: user.uid,
      authEmail: activeAuthEmail,
      updatedAt: nowIso,
    });

    // 2. Update teacher profile document
    const profilePatch: Record<string, any> = {
      name: cleanName,
      username: cleanUsername,
      profileUpdatedAt: nowTs,
      updatedAt: nowIso,
    };
    if (user.email) {
      profilePatch.authEmail = user.email.toLowerCase().slice(0, 180);
    }
    await setDoc(teacherRef, profilePatch, { merge: true });

    // 3. Release old username lookup key if changed
    if (oldKey && oldKey !== newKey && oldKey.length >= 2) {
      await deleteDoc(doc(db, "usernames", oldKey)).catch(() => {});
    }

    // 4. Keep Firebase Auth displayName in sync
    updateProfile(user, { displayName: cleanName }).catch(() => {});

    const isAdminFlag = await checkIsAdminUid(user);
    const updatedAccount = docDataToTeacherAccount(
      { ...existingData, ...profilePatch, id: user.uid },
      user.uid,
      isAdminFlag
    );

    try {
      localStorage.setItem("logged_in_teacher", JSON.stringify(updatedAccount));
    } catch {}

    return { ok: true, account: updatedAccount };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `teachers/${user.uid}`);
    return { ok: false, error: "មិនអាចរក្សាទុកការផ្លាស់ប្ដូរបានទេ។ សូមព្យាយាមម្ដងទៀត!" };
  }
}

export async function cloudChangeOwnPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = auth.currentUser || (await waitForFirebaseAuth());
  if (!user || !user.email) {
    return { ok: false, error: "សូមចូលគណនីឡើងវិញជាមុនសិន!" };
  }

  if (!user.providerData.some((p) => p?.providerId === "password")) {
    return {
      ok: false,
      error: "គណនីនេះចូលប្រើតាម Google — សូមប្ដូរពាក្យសម្ងាត់ផ្ទាល់នៅក្នុងគណនី Google របស់អ្នក។",
    };
  }

  const currentPassword = String(params.currentPassword || "");
  const newPassword = String(params.newPassword || "");

  if (!currentPassword) {
    return { ok: false, error: "សូមបញ្ចូលពាក្យសម្ងាត់បច្ចុប្បន្ន!" };
  }
  if (newPassword.length < 6) {
    return { ok: false, error: "ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!" };
  }
  if (newPassword === currentPassword) {
    return { ok: false, error: "ពាក្យសម្ងាត់ថ្មីត្រូវតែខុសពីពាក្យសម្ងាត់បច្ចុប្បន្ន!" };
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    return { ok: true };
  } catch (err: any) {
    const code = String(err?.code || "");
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      return { ok: false, error: "ពាក្យសម្ងាត់បច្ចុប្បន្នមិនត្រឹមត្រូវទេ!" };
    }
    if (code === "auth/requires-recent-login") {
      return { ok: false, error: "សូមចាកចេញ ហើយចូលគណនីម្ដងទៀតដើម្បីប្ដូរពាក្យសម្ងាត់!" };
    }
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចប្ដូរពាក្យសម្ងាត់បានទេ។ សូមព្យាយាមម្ដងទៀត!") };
  }
}

// =========================================================================
// FORGOT PASSWORD -> ADMIN RESET REQUEST INBOX & DIRECT ADMIN ACCOUNT EDIT
// =========================================================================

export interface PasswordResetRequestItem {
  id: string;
  fullName: string;
  identifier: string;
  message: string;
  status: "pending" | "resolved";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolvedTargetUid?: string;
  resolvedUsername?: string;
}

function generateShortRandomId(length = 8): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint32Array(length);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 0xffffffff);
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function cloudSubmitPasswordResetRequest(params: {
  fullName: string;
  identifier?: string;
  message?: string;
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  const fullName = String(params.fullName || "").trim().slice(0, 160);
  const identifier = String(params.identifier || "").trim().replace(/^@+/, "").slice(0, 180);
  const message = String(params.message || "").trim().slice(0, 500);

  if (!fullName) {
    return { ok: false, error: "សូមបំពេញឈ្មោះពេញរបស់អ្នក!" };
  }

  const requestId = `req_${Date.now()}_${generateShortRandomId(6)}`;
  const payload = {
    id: requestId,
    fullName,
    identifier,
    message,
    status: "pending" as const,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, "password_reset_requests", requestId), payload);
    return { ok: true, requestId };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.CREATE, `password_reset_requests/${requestId}`);
    return { ok: false, error: "មិនអាចផ្ញើសំណើទៅកាន់ Admin បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយព្យាយាមម្ដងទៀត!" };
  }
}

export function subscribeAdminPasswordResetRequests(
  onUpdate: (items: PasswordResetRequestItem[], pendingCount: number) => void,
  onError?: (err: any) => void
): () => void {
  const user = auth.currentUser;
  if (!user) {
    onUpdate([], 0);
    return () => {};
  }

  const q = query(
    collection(db, "password_reset_requests"),
    orderBy("createdAt", "desc"),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: PasswordResetRequestItem[] = [];
      let pendingCount = 0;
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        if (!d) return;
        const status: "pending" | "resolved" = d.status === "resolved" ? "resolved" : "pending";
        if (status === "pending") pendingCount += 1;
        items.push({
          id: docSnap.id,
          fullName: String(d.fullName || ""),
          identifier: String(d.identifier || ""),
          message: String(d.message || ""),
          status,
          createdAt: String(d.createdAt || ""),
          resolvedAt: d.resolvedAt ? String(d.resolvedAt) : undefined,
          resolvedBy: d.resolvedBy ? String(d.resolvedBy) : undefined,
          resolvedTargetUid: d.resolvedTargetUid ? String(d.resolvedTargetUid) : undefined,
          resolvedUsername: d.resolvedUsername ? String(d.resolvedUsername) : undefined,
        });
      });
      onUpdate(items, pendingCount);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "password_reset_requests");
      onError?.(err);
    }
  );
}

export async function cloudAdminMarkResetRequestResolved(
  requestId: string,
  extra?: { resolvedTargetUid?: string; resolvedUsername?: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  try {
    const patch: Record<string, any> = {
      status: "resolved",
      resolvedAt: new Date().toISOString(),
      resolvedBy: adminUser.uid,
    };
    if (extra?.resolvedTargetUid) {
      patch.resolvedTargetUid = String(extra.resolvedTargetUid).slice(0, 128);
    }
    if (extra?.resolvedUsername) {
      patch.resolvedUsername = String(extra.resolvedUsername).slice(0, 120);
    }
    await setDoc(doc(db, "password_reset_requests", requestId), patch, { merge: true });
    return { ok: true };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `password_reset_requests/${requestId}`);
    return { ok: false, error: "មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាពសំណើបានទេ។" };
  }
}

export async function cloudAdminDeleteResetRequest(
  requestId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  try {
    await deleteDoc(doc(db, "password_reset_requests", requestId));
    return { ok: true };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `password_reset_requests/${requestId}`);
    return { ok: false, error: "មិនអាចលុបសំណើនេះបានទេ។" };
  }
}

function rewriteUidKey(key: string, oldUid: string, newUid: string): string {
  if (!oldUid || !newUid || oldUid === newUid) return key;
  const prefixes = [
    "khmer_teacher_classes_",
    "khmer_teacher_deleted_classes_",
    "khmer_teacher_active_class_id_",
  ];
  for (const prefix of prefixes) {
    if (key === `${prefix}${oldUid}`) {
      return `${prefix}${newUid}`;
    }
  }
  return key;
}

async function migrateTeacherCloudDataForCredentialRotation(
  oldUid: string,
  newUid: string,
  newProfileDoc: Record<string, any>,
  wasAdmin: boolean,
  adminUid: string
): Promise<void> {
  const nowIso = new Date().toISOString();

  // 1. Write the new teacher profile document first
  await setDoc(doc(db, "teachers", newUid), newProfileDoc);

  // 2. Migrate workspace meta + all native map chunks with rewritten ownerId & per-UID keys
  const oldMetaSnap = await getDoc(doc(db, "teachers", oldUid, "workspace", "meta")).catch(() => null);
  const oldChunkIds: string[] = [];
  if (oldMetaSnap?.exists()) {
    const oldMeta = oldMetaSnap.data() as Record<string, any>;
    const chunkIds: string[] = Array.isArray(oldMeta.chunkIds)
      ? oldMeta.chunkIds.map((x: any) => String(x)).filter((id: string) => /^[a-zA-Z0-9_.-]+$/.test(id))
      : [];
    oldChunkIds.push(...chunkIds);

    const chunkDocs = await Promise.all(
      chunkIds.map(async (chunkId) => {
        const snap = await getDoc(doc(db, "teachers", oldUid, "workspace", chunkId)).catch(() => null);
        return snap?.exists() ? { id: chunkId, data: snap.data() as Record<string, any> } : null;
      })
    );

    const writeWorkspaceBatch = writeBatch(db);
    for (const chunk of chunkDocs) {
      if (!chunk) continue;
      const oldEntries = chunk.data.entries && typeof chunk.data.entries === "object" ? chunk.data.entries : {};
      const nextEntries: Record<string, any> = {};
      for (const [k, v] of Object.entries(oldEntries)) {
        nextEntries[rewriteUidKey(k, oldUid, newUid)] = v;
      }
      writeWorkspaceBatch.set(doc(db, "teachers", newUid, "workspace", chunk.id), {
        ownerId: newUid,
        version: Number(chunk.data.version || Date.now()),
        updatedAt: nowIso,
        entries: nextEntries,
      });
    }

    const oldKeyTs =
      oldMeta.keyTimestamps && typeof oldMeta.keyTimestamps === "object" ? oldMeta.keyTimestamps : {};
    const nextKeyTs: Record<string, number> = {};
    for (const [k, v] of Object.entries(oldKeyTs)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        nextKeyTs[rewriteUidKey(k, oldUid, newUid)] = v;
      }
    }

    writeWorkspaceBatch.set(doc(db, "teachers", newUid, "workspace", "meta"), {
      ownerId: newUid,
      version: Math.max(Number(oldMeta.version || 0) + 1, Date.now()),
      updatedAt: nowIso,
      profileUpdatedAt: Number(newProfileDoc.profileUpdatedAt || Date.now()),
      classes: Array.isArray(oldMeta.classes) ? oldMeta.classes : [],
      chunkIds,
      keyTimestamps: nextKeyTs,
      dataCounts: oldMeta.dataCounts && typeof oldMeta.dataCounts === "object" ? oldMeta.dataCounts : {},
      originClientId: SYNC_CLIENT_ID,
    });
    await writeWorkspaceBatch.commit();
  }

  // 3. Migrate legacy nested classes subcollection if present
  try {
    const classesSnap = await getDocs(query(collection(db, "teachers", oldUid, "classes"), limit(100)));
    for (const clsDoc of classesSnap.docs) {
      const clsData = clsDoc.data() as Record<string, any>;
      await setDoc(doc(db, "teachers", newUid, "classes", clsDoc.id), {
        ...clsData,
        teacherId: newUid,
        updatedAt: nowIso,
      }).catch(() => {});

      const studentsSnap = await getDocs(
        query(collection(db, "teachers", oldUid, "classes", clsDoc.id, "students"), limit(200))
      ).catch(() => null);
      if (studentsSnap && !studentsSnap.empty) {
        const sBatch = writeBatch(db);
        studentsSnap.forEach((sDoc) => {
          sBatch.set(doc(db, "teachers", newUid, "classes", clsDoc.id, "students", sDoc.id), sDoc.data());
        });
        await sBatch.commit().catch(() => {});
      }
    }
  } catch {}

  // 4. Preserve admin role marker if target account was an admin
  if (wasAdmin) {
    await setDoc(doc(db, "admins", newUid), {
      uid: newUid,
      grantedBy: adminUid,
      createdAt: nowIso,
    }).catch(() => {});
    await deleteDoc(doc(db, "admins", oldUid)).catch(() => {});
  }

  // 5. Clean up old workspace docs and remove old teacher doc so there is no duplicate entry
  try {
    const cleanupBatch = writeBatch(db);
    for (const cid of oldChunkIds) {
      cleanupBatch.delete(doc(db, "teachers", oldUid, "workspace", cid));
    }
    if (oldMetaSnap?.exists()) {
      cleanupBatch.delete(doc(db, "teachers", oldUid, "workspace", "meta"));
    }
    await cleanupBatch.commit().catch(() => {});
  } catch {}

  await deleteDoc(doc(db, "teachers", oldUid)).catch(() => {});
}

export async function cloudAdminUpdateUserAccount(params: {
  accountId: string;
  name?: string;
  username?: string;
  newPassword?: string;
  resolveRequestId?: string;
}): Promise<
  | { ok: true; account: AdminUserSummary; previousId: string; passwordChanged: boolean }
  | { ok: false; error: string }
> {
  const adminUser = auth.currentUser;
  if (!adminUser) return { ok: false, error: "Unauthorized" };
  const isAdminFlag = await checkIsAdminUid(adminUser);
  if (!isAdminFlag) {
    return { ok: false, error: "គ្មានសិទ្ធិ Admin ដើម្បីកែប្រែគណនីអ្នកប្រើប្រាស់ទេ!" };
  }

  const targetRef = doc(db, "teachers", params.accountId);
  const snap = await getDoc(targetRef).catch(() => null);
  if (!snap || !snap.exists()) {
    return { ok: false, error: "រកមិនឃើញគណនីអ្នកប្រើប្រាស់នេះក្នុងប្រព័ន្ធទេ។" };
  }

  const existingData = snap.data() as Record<string, any>;
  const oldUsername = String(existingData.username || params.accountId);
  const oldKey = normalizeUsernameKey(oldUsername);

  const nextName = String(params.name !== undefined ? params.name : existingData.name || oldUsername)
    .trim()
    .slice(0, 160);
  const nextUsername = String(params.username !== undefined ? params.username : oldUsername)
    .trim()
    .replace(/^@+/, "");
  const newKey = normalizeUsernameKey(nextUsername);
  const newPassword = String(params.newPassword || "");

  if (!nextName) {
    return { ok: false, error: "សូមបំពេញឈ្មោះបង្ហាញ (Display Name)!" };
  }
  if (!isValidUsernameFormat(nextUsername)) {
    return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់ត្រូវមាន ៣–៤០ តួអក្សរ (a-z, 0-9, ., _, -)!" };
  }
  if (newPassword && newPassword.length < 6) {
    return { ok: false, error: "ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!" };
  }

  // Validate duplicate username across /usernames and all teachers
  if (newKey !== oldKey) {
    const availability = await checkUsernameAvailability(nextUsername, params.accountId);
    if (!availability.available) {
      return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ" };
    }
    try {
      const teachersSnap = await getDocs(query(collection(db, "teachers"), limit(200)));
      const duplicateTeacher = teachersSnap.docs.some((d) => {
        if (d.id === params.accountId) return false;
        const u = normalizeUsernameKey(String((d.data() as any)?.username || ""));
        return u && u === newKey;
      });
      if (duplicateTeacher) {
        return { ok: false, error: "ឈ្មោះអ្នកប្រើប្រាស់នេះមានគេប្រើរួចហើយ" };
      }
    } catch {}
  }

  const nowIso = new Date().toISOString();
  const realEmail =
    existingData.email && !isSyntheticAuthEmail(existingData.email)
      ? String(existingData.email).trim().toLowerCase()
      : undefined;

  // Determine existing Firebase Auth login email for this account
  let currentAuthEmail = String(existingData.authEmail || "").trim().toLowerCase();
  if (!currentAuthEmail && oldKey.length >= 2) {
    const lookupSnap = await getDoc(doc(db, "usernames", oldKey)).catch(() => null);
    if (lookupSnap?.exists()) {
      currentAuthEmail = String((lookupSnap.data() as any)?.authEmail || "").trim().toLowerCase();
    }
  }
  if (!currentAuthEmail) {
    currentAuthEmail = realEmail || usernameToAuthEmail(oldUsername);
  }

  // CASE 1: Update Display Name and/or Username only (no password change)
  if (!newPassword) {
    try {
      await setDoc(
        targetRef,
        {
          name: nextName,
          username: nextUsername,
          authEmail: currentAuthEmail.slice(0, 180),
          profileUpdatedAt: Date.now(),
          updatedAt: nowIso,
        },
        { merge: true }
      );
      await upsertUsernameLookup(nextUsername, params.accountId, currentAuthEmail, realEmail);
      if (oldKey && oldKey !== newKey && oldKey.length >= 2) {
        await deleteDoc(doc(db, "usernames", oldKey)).catch(() => {});
      }

      if (params.resolveRequestId) {
        await cloudAdminMarkResetRequestResolved(params.resolveRequestId, {
          resolvedTargetUid: params.accountId,
          resolvedUsername: nextUsername,
        });
      }

      return {
        ok: true,
        previousId: params.accountId,
        passwordChanged: false,
        account: {
          id: params.accountId,
          username: nextUsername,
          name: nextName,
          email: realEmail,
          schoolName: String(existingData.schoolName || ""),
          subjects: existingData.subjects || undefined,
          gender: existingData.gender,
          title: existingData.title,
          isAdmin: Boolean(existingData.isAdmin),
          isEnvAdmin: Boolean(realEmail && realEmail === BOOTSTRAPPED_ADMIN_EMAIL),
          authProvider: existingData.authProvider || "username",
          createdAt: String(existingData.createdAt || ""),
          lastLoginAt: String(existingData.lastLoginAt || ""),
          updatedAt: nowIso,
        },
      };
    } catch (err: any) {
      handleFirestoreError(err, OperationType.UPDATE, `teachers/${params.accountId}`);
      return { ok: false, error: "មិនអាចកែប្រែគណនីបានទេ។ សូមព្យាយាមម្ដងទៀត!" };
    }
  }

  // CASE 2: Admin sets a New Temporary Password (Firebase Auth credential rotation — zero plaintext stored!)
  if (params.accountId === adminUser.uid) {
    return {
      ok: false,
      error: "ដើម្បីប្ដូរពាក្យសម្ងាត់គណនី Admin ផ្ទាល់ខ្លួន សូមប្រើ «ការកំណត់ → ការកំណត់គណនី»!",
    };
  }

  const rotatedAuthEmail = `u_${newKey.replace(/[^a-z0-9]/g, "").slice(0, 22) || "teacher"}_${generateShortRandomId(6)}@${SYNTHETIC_EMAIL_DOMAIN}`;
  const secondaryAuth = getSecondaryAuth();
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, rotatedAuthEmail, newPassword);
    const newUid = cred.user.uid;
    await firebaseSignOut(secondaryAuth).catch(() => {});

    const wasAdmin = Boolean(existingData.isAdmin);
    const newProfileDoc: Record<string, any> = {
      ...sanitizeTeacherProfileDoc(
        {
          id: newUid,
          name: nextName,
          username: nextUsername,
          email: realEmail,
          schoolName: String(existingData.schoolName || ""),
          subjects: existingData.subjects,
          role: existingData.role,
          gender: existingData.gender,
          title: existingData.title,
          avatarUrl: existingData.avatarUrl,
          schoolLogoUrl: existingData.schoolLogoUrl,
          telegramUsername: existingData.telegramUsername,
          authProvider: "username",
          preferences: existingData.preferences,
          profileUpdatedAt: Date.now(),
        },
        newUid,
        wasAdmin
      ),
      authEmail: rotatedAuthEmail,
      createdAt: String(existingData.createdAt || nowIso),
      lastLoginAt: String(existingData.lastLoginAt || ""),
    };

    await migrateTeacherCloudDataForCredentialRotation(
      params.accountId,
      newUid,
      newProfileDoc,
      wasAdmin,
      adminUser.uid
    );

    // Point username (and real email lookup if any) to the new Firebase Auth credential
    await upsertUsernameLookup(nextUsername, newUid, rotatedAuthEmail, realEmail);
    if (oldKey && oldKey !== newKey && oldKey.length >= 2) {
      await deleteDoc(doc(db, "usernames", oldKey)).catch(() => {});
    }

    if (params.resolveRequestId) {
      await cloudAdminMarkResetRequestResolved(params.resolveRequestId, {
        resolvedTargetUid: newUid,
        resolvedUsername: nextUsername,
      });
    }

    return {
      ok: true,
      previousId: params.accountId,
      passwordChanged: true,
      account: {
        id: newUid,
        username: nextUsername,
        name: nextName,
        email: realEmail,
        schoolName: String(existingData.schoolName || ""),
        subjects: existingData.subjects || undefined,
        gender: existingData.gender,
        title: existingData.title,
        isAdmin: wasAdmin,
        isEnvAdmin: false,
        authProvider: "username",
        createdAt: String(existingData.createdAt || nowIso),
        lastLoginAt: String(existingData.lastLoginAt || ""),
        updatedAt: nowIso,
      },
    };
  } catch (err: any) {
    await firebaseSignOut(secondaryAuth).catch(() => {});
    return { ok: false, error: mapFirebaseAuthError(err, "មិនអាចកំណត់ពាក្យសម្ងាត់ថ្មីបានទេ! សូមព្យាយាមម្ដងទៀត។") };
  }
}
