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

    // 2. Authoritative class list from remote device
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

      try {
        localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(updatedClasses));
        if (teacher.username) {
          localStorage.setItem(`khmer_teacher_classes_${teacher.username}`, JSON.stringify(updatedClasses));
        }
      } catch {}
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
        storageBackend: lastSyncStatus?.storageBackend || "cloudflare-d1",
        dataCounts: workspace.dataCounts,
        totalAccountsCount: lastSyncStatus?.totalAccountsCount,
      });
    }
  });

  return { classes: updatedClasses, subPanelTouched };
}

// =========================================================================
// HTTP CLIENT HELPERS (SAME-ORIGIN, BEARER AUTH + CSRF HEADER)
// =========================================================================

let refreshSessionInFlight: Promise<boolean> | null = null;

async function tryRefreshSessionOnce(): Promise<boolean> {
  if (refreshSessionInFlight) return refreshSessionInFlight;
  refreshSessionInFlight = cloudRestoreSession()
    .then((res) => Boolean(res.ok && getCloudSessionToken()))
    .catch(() => false)
    .finally(() => {
      refreshSessionInFlight = null;
    });
  return refreshSessionInFlight;
}

function notifyAuthRequired(accountId?: string) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent("eduspin-auth-required", { detail: { accountId: accountId || null } })
    );
  } catch {}
}

async function cloudFetchJson<T>(
  url: string,
  options: { method?: "GET" | "POST"; body?: any; timeoutMs?: number; keepalive?: boolean } = {}
): Promise<{ status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 10000);
  try {
    const headers: Record<string, string> = {
      "X-Requested-With": "EduSpinPro",
      "X-Client-Id": SYNC_CLIENT_ID,
    };
    if (memoryBearerToken) {
      headers["Authorization"] = `Bearer ${memoryBearerToken}`;
    }
    const serializedBody = options.body !== undefined ? JSON.stringify(options.body) : undefined;
    if (serializedBody !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    // Browsers reject fetch requests with keepalive:true if body exceeds 64 KiB (throws TypeError -> status 0)
    const canKeepalive = Boolean(options.keepalive && (!serializedBody || serializedBody.length < 60_000));
    const res = await fetch(url, {
      method: options.method || "GET",
      headers,
      credentials: "include",
      cache: "no-store",
      keepalive: canKeepalive,
      body: serializedBody,
      signal: controller.signal,
    });
    const ct = res.headers.get("content-type") || "";
    const data = ct.includes("application/json") ? ((await res.json()) as T) : null;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function cloudRegisterAccount(params: {
  name: string;
  schoolName: string;
  subjects?: string;
  username: string;
  email?: string;
  password: string;
  authProvider?: TeacherAccount["authProvider"];
  humanToken?: string | null;
  requireHumanVerify?: boolean;
}): Promise<CloudAuthResult> {
  // STRICT ISOLATION: Never sweep leftover keys from another teacher's account!
  // Only carry over genuine guest-mode data created while logged out (khmer_guest_classes_v2).
  let initialWorkspace = {
    classes: [] as ClassInfo[],
    storageDump: {} as Record<string, any>,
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
            const guestCollected = collectFullLocalWorkspace(null, { classes: validGuestClasses }, true);
            if (guestCollected.classes.length > 0) {
              initialWorkspace = guestCollected;
            }
          }
        }
      }
    } catch {}
  }

  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/register", {
    method: "POST",
    body: {
      ...params,
      humanToken: params.humanToken || undefined,
      requireHumanVerify: Boolean(params.requireHumanVerify),
      initialWorkspace,
    },
  });

  if (status >= 200 && status < 300 && data?.ok && data.account && data.token) {
    purgeActiveWorkspaceLocalStorage();
    setCloudSessionToken(data.token);
    setActiveCachedUserId(data.account.id);
    if (data.workspace) {
      setLastKnownCloudVersion(data.workspace.version);
      saveUserIsolatedCache(data.account, data.workspace);
      applyRemoteWorkspaceAuthoritative(data.account, data.workspace);
      updateLastSyncStatus({
        syncedAt: data.workspace.updatedAt || new Date().toISOString(),
        storageBackend: data.storageBackend || "cloudflare-d1",
        dataCounts: data.workspace.dataCounts || initialWorkspace.dataCounts,
        totalAccountsCount: data.totalAccountsCount,
      });
    }
    return {
      ok: true,
      account: data.account,
      token: data.token,
      workspace: data.workspace,
      storageBackend: data.storageBackend,
      totalAccountsCount: data.totalAccountsCount,
    };
  }

  return {
    ok: false,
    error: data?.error || (status === 0 ? "Network unreachable" : "Registration failed"),
  };
}

export async function cloudLoginAccount(params: {
  identifier: string;
  password: string;
  legacyLocalAccount?: TeacherAccount | null;
  humanToken?: string | null;
  requireHumanVerify?: boolean;
}): Promise<CloudAuthResult> {
  // STRICT ISOLATION: On login, ALWAYS fetch exclusively from the server for this userId — NEVER push leftover browser localStorage!
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/login", {
    method: "POST",
    body: {
      identifier: params.identifier,
      password: params.password,
      legacyLocalAccount: params.legacyLocalAccount || undefined,
      humanToken: params.humanToken || undefined,
      requireHumanVerify: Boolean(params.requireHumanVerify),
    },
  });

  if (status >= 200 && status < 300 && data?.ok && data.account && data.token) {
    purgeActiveWorkspaceLocalStorage();
    setCloudSessionToken(data.token);
    const mergedAccount = mergeTeacherProfiles(data.account, data.workspace?.teacherProfile);
    setActiveCachedUserId(mergedAccount.id);
    if (data.workspace) {
      setLastKnownCloudVersion(data.workspace.version);
      saveUserIsolatedCache(mergedAccount, data.workspace);
      applyRemoteWorkspaceAuthoritative(mergedAccount, data.workspace);
      updateLastSyncStatus({
        syncedAt: data.workspace.updatedAt || new Date().toISOString(),
        storageBackend: data.storageBackend || "cloudflare-d1",
        dataCounts: data.workspace.dataCounts,
        totalAccountsCount: data.totalAccountsCount,
      });
    }
    return {
      ok: true,
      account: mergedAccount,
      token: data.token,
      workspace: data.workspace,
      storageBackend: data.storageBackend,
      totalAccountsCount: data.totalAccountsCount,
    };
  }

  return {
    ok: false,
    error: data?.error || (status === 0 ? "Network unreachable" : "Login failed"),
  };
}

export async function cloudOAuthSyncAccount(
  account: TeacherAccount,
  _liveState?: Parameters<typeof collectFullLocalWorkspace>[1]
): Promise<CloudAuthResult> {
  // STRICT ISOLATION: Never push arbitrary leftover browser localStorage keys during OAuth sync!
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/oauth-sync", {
    method: "POST",
    body: { account },
  });

  if (status >= 200 && status < 300 && data?.ok && data.account && data.token) {
    purgeActiveWorkspaceLocalStorage();
    setCloudSessionToken(data.token);
    const mergedAccount = mergeTeacherProfiles(data.account, data.workspace?.teacherProfile);
    setActiveCachedUserId(mergedAccount.id);
    if (data.workspace) {
      setLastKnownCloudVersion(data.workspace.version);
      saveUserIsolatedCache(mergedAccount, data.workspace);
      applyRemoteWorkspaceAuthoritative(mergedAccount, data.workspace);
      updateLastSyncStatus({
        syncedAt: data.workspace.updatedAt || new Date().toISOString(),
        storageBackend: data.storageBackend || "cloudflare-d1",
        dataCounts: data.workspace.dataCounts,
        totalAccountsCount: data.totalAccountsCount,
      });
    }
    return {
      ok: true,
      account: mergedAccount,
      token: data.token,
      workspace: data.workspace,
      storageBackend: data.storageBackend,
      totalAccountsCount: data.totalAccountsCount,
    };
  }

  return {
    ok: false,
    requiresPassword: !!data?.requiresPassword,
    error: data?.error || "Sync unavailable",
  };
}

export async function cloudRestoreSession(): Promise<CloudAuthResult> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/session", {
    method: "GET",
    timeoutMs: 5000,
  });
  if (status === 200 && data?.authenticated && data.account && data.token) {
    setCloudSessionToken(data.token);
    const mergedAccount = mergeTeacherProfiles(data.account, data.workspace?.teacherProfile);
    setActiveCachedUserId(mergedAccount.id);
    if (data.workspace) {
      setLastKnownCloudVersion(data.workspace.version);
      saveUserIsolatedCache(mergedAccount, data.workspace);
      if (!hasPendingOfflineSync(mergedAccount.id)) {
        applyRemoteWorkspaceAuthoritative(mergedAccount, data.workspace);
      }
      updateLastSyncStatus({
        syncedAt: data.workspace.updatedAt || new Date().toISOString(),
        storageBackend: data.storageBackend || "cloudflare-d1",
        dataCounts: data.workspace.dataCounts,
      });
    }
    return {
      ok: true,
      account: mergedAccount,
      token: data.token,
      workspace: data.workspace,
      storageBackend: data.storageBackend,
    };
  }
  return { ok: false };
}

export async function cloudLogoutSession(): Promise<void> {
  clearCloudSessionToken();
  await cloudFetchJson("/api/cloud-auth/logout", { method: "POST", timeoutMs: 3000 });
}

export async function cloudResetPassword(params: {
  identifier: string;
  newPassword: string;
  verifyEmail?: string;
  verifySchoolName?: string;
}): Promise<CloudAuthResult> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/reset-password", {
    method: "POST",
    body: params,
  });
  if (status >= 200 && status < 300 && data?.ok && data.account && data.token) {
    setCloudSessionToken(data.token);
    return { ok: true, account: data.account, token: data.token };
  }
  return { ok: false, error: data?.error || "Password reset failed" };
}

export async function cloudFetchPublicAccounts(): Promise<{
  accounts: TeacherAccount[];
  totalAccountsCount: number;
  storageBackend: string;
} | null> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/accounts", {
    method: "GET",
    timeoutMs: 5000,
  });
  if (status === 200 && data && Array.isArray(data.accounts)) {
    return data;
  }
  return null;
}

export async function cloudSaveWorkspace(
  teacher: TeacherAccount,
  liveState?: Parameters<typeof collectFullLocalWorkspace>[1],
  options?: { keepalive?: boolean; silent?: boolean }
): Promise<{
  ok: boolean;
  workspace?: CloudWorkspacePayload;
  dataCounts?: SavedAccountDataCounts;
  updatedAt?: string;
  storageBackend?: string;
  status?: number;
  needsReauth?: boolean;
  error?: string;
}> {
  if (!teacher?.id) return { ok: false };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    enqueueOfflineSync(teacher.id, "workspace", undefined, "Device offline");
    if (!options?.silent) emitCloudSyncState("offline", "Offline - Queued", true);
    return { ok: false, error: "Offline" };
  }

  if (!options?.silent) emitCloudSyncState("syncing");

  const collected = collectFullLocalWorkspace(teacher, liveState, false);
  const safeProfile = stripSensitiveAccountFields(teacher);
  const keyTimestamps = getLocalKeyTimestampsForDump(collected.storageDump, teacher.id);
  const payload = {
    accountId: teacher.id,
    clientId: SYNC_CLIENT_ID,
    teacherProfile: safeProfile,
    classes: collected.classes,
    storageDump: collected.storageDump,
    keyTimestamps,
    dataCounts: collected.dataCounts,
  };

  const isTransientGateway = (code: number) => code === 502 || code === 503 || code === 504;

  let { status, data } = await cloudFetchJson<any>("/api/cloud-sync/workspace", {
    method: "POST",
    body: payload,
    timeoutMs: 25000,
    keepalive: options?.keepalive,
  });

  if (isTransientGateway(status)) {
    await new Promise((r) => setTimeout(r, 800));
    ({ status, data } = await cloudFetchJson<any>("/api/cloud-sync/workspace", {
      method: "POST",
      body: payload,
      timeoutMs: 25000,
      keepalive: options?.keepalive,
    }));
  }

  if (status === 401) {
    const recovered = await tryRefreshSessionOnce();
    if (recovered) {
      ({ status, data } = await cloudFetchJson<any>("/api/cloud-sync/workspace", {
        method: "POST",
        body: payload,
        timeoutMs: 25000,
        keepalive: options?.keepalive,
      }));
    }
  }

  if (status === 200 && data?.ok) {
    if (typeof data.version === "number") {
      setLastKnownCloudVersion(data.version);
    } else if (typeof data.workspace?.version === "number") {
      setLastKnownCloudVersion(data.workspace.version);
    }
    if (data.workspace?.keyTimestamps) {
      syncKeyTimestampsFromRemote(data.workspace.keyTimestamps, teacher.id);
    }
    saveUserIsolatedCache(safeProfile, {
      accountId: teacher.id,
      teacherProfile: safeProfile,
      classes: collected.classes,
      storageDump: collected.storageDump,
      keyTimestamps: data.workspace?.keyTimestamps || keyTimestamps,
      dataCounts: data.dataCounts || collected.dataCounts,
      updatedAt: data.updatedAt || new Date().toISOString(),
      version: typeof data.version === "number" ? data.version : data.workspace?.version || lastKnownCloudVersion,
    });
    clearOfflineSyncQueue(teacher.id);
    const counts = data.dataCounts || collected.dataCounts;
    const updatedAt = data.updatedAt || new Date().toISOString();
    updateLastSyncStatus({
      syncedAt: updatedAt,
      storageBackend: data.storageBackend || "cloudflare-d1",
      dataCounts: counts,
    });
    if (!options?.silent) emitCloudSyncState("synced", undefined, false);
    return {
      ok: true,
      workspace: data.workspace,
      dataCounts: counts,
      updatedAt,
      storageBackend: data.storageBackend,
      status,
    };
  }

  if (status === 0 || isTransientGateway(status) || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    const msg = status === 0 ? "Network unreachable" : `Server temporarily unavailable (HTTP ${status})`;
    enqueueOfflineSync(teacher.id, "workspace", undefined, msg);
    console.warn("[CloudSync] Workspace save queued:", msg);
    if (!options?.silent) emitCloudSyncState("offline", "Offline - Queued", true);
    return { ok: false, status, error: "Network unreachable" };
  }

  if (status === 401) {
    const authErr = "Session expired — please sign in again";
    enqueueOfflineSync(teacher.id, "workspace", undefined, authErr);
    if (!options?.silent) emitCloudSyncState("error", authErr, true);
    notifyAuthRequired(teacher.id);
    return { ok: false, status: 401, needsReauth: true, error: authErr };
  }

  const errMsg = data?.error || `Sync failed (HTTP ${status})`;
  enqueueOfflineSync(teacher.id, "workspace", undefined, errMsg);
  console.error("[CloudSync] Workspace save error:", status, errMsg);
  if (!options?.silent) emitCloudSyncState("error", errMsg, true);
  return { ok: false, status, error: errMsg };
}

export async function cloudLoadLatestWorkspace(
  accountId: string,
  options?: { sinceVersion?: number; showIndicator?: boolean }
): Promise<{
  ok: boolean;
  unchanged?: boolean;
  version?: number;
  workspace?: CloudWorkspacePayload | null;
  storageBackend?: string;
  offline?: boolean;
  status?: number;
  needsReauth?: boolean;
  error?: string;
}> {
  if (!accountId) return { ok: false };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    if (options?.showIndicator) {
      emitCloudSyncState("offline", "Offline - Queued", hasPendingOfflineSync(accountId));
    }
    return { ok: false, offline: true, error: "Offline" };
  }

  if (options?.showIndicator) {
    emitCloudSyncState("syncing");
  }

  const params = new URLSearchParams({ accountId });
  if (options?.sinceVersion && options.sinceVersion > 0) {
    params.set("sinceVersion", String(Math.floor(options.sinceVersion)));
  }

  const isTransientGateway = (code: number) => code === 502 || code === 503 || code === 504;
  const url = `/api/cloud-sync/workspace?${params.toString()}`;
  let { status, data } = await cloudFetchJson<any>(url, { method: "GET", timeoutMs: 12000 });

  if (isTransientGateway(status)) {
    await new Promise((r) => setTimeout(r, 800));
    ({ status, data } = await cloudFetchJson<any>(url, { method: "GET", timeoutMs: 12000 }));
  }

  if (status === 401) {
    const recovered = await tryRefreshSessionOnce();
    if (recovered) {
      ({ status, data } = await cloudFetchJson<any>(url, { method: "GET", timeoutMs: 12000 }));
    }
  }

  if (status === 200 && data?.ok) {
    if (data.workspace?.accountId && normUserId(data.workspace.accountId) !== normUserId(accountId)) {
      console.error("[CloudSync] Rejected mismatched workspace owner from server response");
      if (options?.showIndicator) {
        emitCloudSyncState("error", "Account ownership mismatch", false);
      }
      return { ok: false, status: 403, error: "Account ownership mismatch" };
    }
    if (typeof data.version === "number" && data.version > 0) {
      setLastKnownCloudVersion(data.version);
    }
    if (data.workspace?.keyTimestamps) {
      syncKeyTimestampsFromRemote(data.workspace.keyTimestamps, accountId);
    }
    if (options?.showIndicator) {
      emitCloudSyncState("synced", undefined, false);
    }
    return {
      ok: true,
      unchanged: Boolean(data.unchanged),
      version: typeof data.version === "number" ? data.version : data.workspace?.version,
      workspace: data.unchanged ? null : data.workspace || null,
      storageBackend: data.storageBackend,
      status,
    };
  }

  if (status === 0 || isTransientGateway(status) || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    if (options?.showIndicator) {
      emitCloudSyncState("offline", "Offline - Queued", hasPendingOfflineSync(accountId));
    }
    return { ok: false, status, offline: true, error: status === 0 ? "Network unreachable" : `Server temporarily unavailable (HTTP ${status})` };
  }

  if (status === 401) {
    const authErr = "Session expired — please sign in again";
    if (options?.showIndicator) {
      emitCloudSyncState("error", authErr, hasPendingOfflineSync(accountId));
    }
    notifyAuthRequired(accountId);
    return { ok: false, status: 401, needsReauth: true, error: authErr };
  }

  const errMsg = data?.error || `Cloud fetch failed (HTTP ${status})`;
  console.error("[CloudSync] Failed to load latest workspace:", status, errMsg);
  if (options?.showIndicator) {
    emitCloudSyncState("error", errMsg, hasPendingOfflineSync(accountId));
  }
  return { ok: false, status, error: errMsg };
}

export async function cloudSaveTeacherProfile(
  teacher: TeacherAccount,
  options?: { keepalive?: boolean; silent?: boolean }
): Promise<boolean> {
  if (!teacher?.id) return false;
  const safeProfile = stripSensitiveAccountFields(teacher);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    enqueueOfflineSync(teacher.id, "profile", safeProfile, "Device offline");
    if (!options?.silent) emitCloudSyncState("offline", "Offline - Queued", true);
    return false;
  }

  if (!options?.silent) emitCloudSyncState("syncing");
  const isTransientGateway = (code: number) => code === 502 || code === 503 || code === 504;
  const body = { accountId: teacher.id, clientId: SYNC_CLIENT_ID, profile: safeProfile };
  let { status, data } = await cloudFetchJson<any>("/api/cloud-sync/profile", {
    method: "POST",
    body,
    timeoutMs: 20000,
    keepalive: options?.keepalive,
  });

  if (isTransientGateway(status)) {
    await new Promise((r) => setTimeout(r, 800));
    ({ status, data } = await cloudFetchJson<any>("/api/cloud-sync/profile", {
      method: "POST",
      body,
      timeoutMs: 20000,
      keepalive: options?.keepalive,
    }));
  }

  if (status === 401) {
    const recovered = await tryRefreshSessionOnce();
    if (recovered) {
      ({ status, data } = await cloudFetchJson<any>("/api/cloud-sync/profile", {
        method: "POST",
        body,
        timeoutMs: 20000,
        keepalive: options?.keepalive,
      }));
    }
  }

  if (status === 200 && !!data?.ok) {
    if (!hasPendingOfflineSync(teacher.id)) {
      clearOfflineSyncQueue(teacher.id);
    }
    if (!options?.silent) emitCloudSyncState("synced", undefined, false);
    return true;
  }

  if (status === 0 || isTransientGateway(status) || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    const msg = status === 0 ? "Network unreachable" : `Server temporarily unavailable (HTTP ${status})`;
    enqueueOfflineSync(teacher.id, "profile", safeProfile, msg);
    console.warn("[CloudSync] Profile save queued:", msg);
    if (!options?.silent) emitCloudSyncState("offline", "Offline - Queued", true);
  } else if (status === 401) {
    const authErr = "Session expired — please sign in again";
    enqueueOfflineSync(teacher.id, "profile", safeProfile, authErr);
    if (!options?.silent) emitCloudSyncState("error", authErr, true);
    notifyAuthRequired(teacher.id);
  } else {
    const errMsg = data?.error || `Profile sync failed (HTTP ${status})`;
    enqueueOfflineSync(teacher.id, "profile", safeProfile, errMsg);
    console.error("[CloudSync] Profile save error:", status, errMsg);
    if (!options?.silent) emitCloudSyncState("error", errMsg, true);
  }
  return false;
}

/**
 * Flushes any queued offline profile or workspace edits to Cloudflare D1/KV cleanly.
 * Safe to call repeatedly on reconnect, focus, or manual retry; deduplicates in-flight calls.
 */
export async function flushOfflineSyncQueue(
  teacher: TeacherAccount,
  liveState?: Parameters<typeof collectFullLocalWorkspace>[1]
): Promise<{
  ok: boolean;
  syncedAnything: boolean;
  workspace?: CloudWorkspacePayload;
  needsReauth?: boolean;
  error?: string;
}> {
  if (!teacher?.id) return { ok: true, syncedAnything: false };
  const entry = readOfflineQueue();
  if (!entry || entry.accountId.toLowerCase() !== teacher.id.trim().toLowerCase()) {
    return { ok: true, syncedAnything: false };
  }
  if (!entry.pendingWorkspace && !entry.pendingProfile) {
    clearOfflineSyncQueue(teacher.id);
    return { ok: true, syncedAnything: false };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    emitCloudSyncState("offline", "Offline - Queued", true);
    return { ok: false, syncedAnything: false, error: "Offline" };
  }
  if (offlineFlushInFlight) return offlineFlushInFlight;

  offlineFlushInFlight = (async () => {
    try {
      let latestTeacher = teacher;
      if (entry.pendingProfile) {
        latestTeacher = mergeTeacherProfiles(teacher, entry.pendingProfile);
        const profOk = await cloudSaveTeacherProfile(latestTeacher);
        if (!profOk) {
          const authMissing = !getCloudSessionToken();
          return {
            ok: false,
            syncedAnything: false,
            needsReauth: authMissing,
            error: authMissing ? "Session expired — please sign in again" : "Profile flush failed",
          };
        }
      }
      if (entry.pendingWorkspace) {
        const wsRes = await cloudSaveWorkspace(latestTeacher, liveState);
        if (!wsRes.ok) {
          return {
            ok: false,
            syncedAnything: false,
            needsReauth: wsRes.needsReauth,
            error: wsRes.error || "Workspace flush failed",
          };
        }
        clearOfflineSyncQueue(teacher.id);
        return { ok: true, syncedAnything: true, workspace: wsRes.workspace };
      }
      clearOfflineSyncQueue(teacher.id);
      return { ok: true, syncedAnything: true };
    } finally {
      offlineFlushInFlight = null;
    }
  })();

  return offlineFlushInFlight;
}

let hasMigratedLocalAccountsThisBoot = false;

/**
 * Automatically preserves ALL accounts that were already signed up locally (plus their saved
 * local snapshots) into the Cloudflare / server store once per browser boot without overwriting
 * any existing server accounts.
 */
export async function syncAlreadySignedUpAccountsToCloud(): Promise<void> {
  if (typeof window === "undefined" || hasMigratedLocalAccountsThisBoot) return;
  hasMigratedLocalAccountsThisBoot = true;

  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return;
    const accounts = JSON.parse(raw);
    if (!Array.isArray(accounts) || accounts.length === 0) return;

    const items = accounts
      .filter((acc: any) => acc && (acc.id || acc.username || acc.email))
      .map((acc: any) => {
        const snapRaw =
          localStorage.getItem(`khmer_teacher_account_snapshot_${acc.id}`) ||
          (acc.username
            ? localStorage.getItem(`khmer_teacher_account_snapshot_user_${String(acc.username).trim().toLowerCase()}`)
            : null);
        let workspace: any = undefined;
        if (snapRaw) {
          try {
            const snap = JSON.parse(snapRaw);
            const storageDump: Record<string, any> = {};
            if (snap?.perClassData && typeof snap.perClassData === "object") {
              Object.values(snap.perClassData).forEach((keyMap: any) => {
                if (keyMap && typeof keyMap === "object") {
                  Object.entries(keyMap).forEach(([k, v]) => {
                    storageDump[k] = typeof v === "string" ? safeParseJson(v) : v;
                  });
                }
              });
            }
            if (snap?.examsRaw) storageDump["khmer_teacher_exams"] = safeParseJson(snap.examsRaw);
            if (snap?.lessonPlansRaw) storageDump["khmer_teacher_lesson_plans_v1"] = safeParseJson(snap.lessonPlansRaw);
            if (snap?.aiLessonsRaw) storageDump["khmer_teacher_ai_lessons_v1"] = safeParseJson(snap.aiLessonsRaw);

            workspace = {
              classes: Array.isArray(snap?.classes) ? snap.classes : [],
              storageDump,
            };
          } catch {}
        }
        return { account: acc, workspace };
      });

    if (items.length > 0) {
      await cloudFetchJson("/api/cloud-auth/migrate-local-accounts", {
        method: "POST",
        body: { items },
        timeoutMs: 8000,
      });
    }
  } catch {
    // Non-blocking background migration
  }
}

// =========================================================================
// ADMIN ACCOUNT MANAGEMENT CLIENT HELPERS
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
  let res = await cloudFetchJson<AdminStatusResponse>("/api/cloud-auth/admin-status", {
    method: "GET",
    timeoutMs: 8000,
  });
  if (res.status === 401) {
    const refreshed = await tryRefreshSessionOnce();
    if (refreshed) {
      res = await cloudFetchJson<AdminStatusResponse>("/api/cloud-auth/admin-status", {
        method: "GET",
        timeoutMs: 8000,
      });
    }
  }
  return { status: res.status, data: res.status === 200 ? res.data : null };
}

export async function cloudGetAdminStatus(): Promise<AdminStatusResponse | null> {
  const { status, data } = await cloudGetAdminStatusWithAuthState();
  return status === 200 && data ? data : null;
}

export async function cloudClaimAdmin(): Promise<{ ok: true; account: TeacherAccount } | { ok: false; error: string }> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-claim", {
    method: "POST",
    body: {},
    timeoutMs: 12000,
  });
  if (status === 200 && data?.ok && data?.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error || `Failed (${status})` };
}

export async function cloudAdminListUsers(): Promise<
  | { ok: true; accounts: AdminUserSummary[]; totalAccountsCount: number; storageBackend: string }
  | { ok: false; error: string; status: number }
> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-users", {
    method: "GET",
    timeoutMs: 12000,
  });
  if (status === 200 && data?.ok && Array.isArray(data.accounts)) {
    return {
      ok: true,
      accounts: data.accounts,
      totalAccountsCount: Number(data.totalAccountsCount || data.accounts.length),
      storageBackend: String(data.storageBackend || "cloudflare-d1"),
    };
  }
  return { ok: false, status, error: data?.error || `Failed (${status})` };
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
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-create-user", {
    method: "POST",
    body: payload,
    timeoutMs: 15000,
  });
  if ((status === 201 || status === 200) && data?.ok && data?.account) {
    return {
      ok: true,
      account: data.account,
      totalAccountsCount: Number(data.totalAccountsCount || 1),
    };
  }
  return { ok: false, error: data?.error || `Failed (${status})` };
}

export async function cloudAdminResetUserPassword(
  accountId: string,
  newPassword: string
): Promise<{ ok: true; account: AdminUserSummary } | { ok: false; error: string }> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-reset-password", {
    method: "POST",
    body: { accountId, newPassword },
    timeoutMs: 12000,
  });
  if (status === 200 && data?.ok && data?.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error || `Failed (${status})` };
}

export async function cloudAdminUpdateUserRole(
  accountId: string,
  makeAdmin: boolean
): Promise<{ ok: true; account: AdminUserSummary } | { ok: false; error: string }> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-update-role", {
    method: "POST",
    body: { accountId, makeAdmin },
    timeoutMs: 12000,
  });
  if (status === 200 && data?.ok && data?.account) {
    return { ok: true, account: data.account };
  }
  return { ok: false, error: data?.error || `Failed (${status})` };
}

export async function cloudAdminDeleteUser(
  accountId: string
): Promise<{ ok: true; deletedId: string; totalAccountsCount: number } | { ok: false; error: string }> {
  const { status, data } = await cloudFetchJson<any>("/api/cloud-auth/admin-delete-user", {
    method: "POST",
    body: { accountId },
    timeoutMs: 15000,
  });
  if (status === 200 && data?.ok) {
    return {
      ok: true,
      deletedId: String(data.deletedId || accountId),
      totalAccountsCount: Number(data.totalAccountsCount || 0),
    };
  }
  return { ok: false, error: data?.error || `Failed (${status})` };
}
