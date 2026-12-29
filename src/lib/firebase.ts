import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  FacebookAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
} from 'firebase/auth';
import { 
  getFirestore,
  initializeFirestore,
  setLogLevel,
  disableNetwork,
  getDocFromServer,
  doc, 
  getDoc, 
  setDoc, 
  getDocs, 
  collection, 
  deleteDoc, 
  query, 
  where,
  onSnapshot,
  DocumentSnapshot,
  QuerySnapshot
} from 'firebase/firestore';
export { doc, setDoc, getDoc, getDocs, collection, deleteDoc, query, where, onSnapshot };

// Silence internal Firestore SDK transport warnings ("Could not reach Cloud Firestore backend...")
// because our safe wrappers already gracefully fall back to localStorage offline mode.
try {
  setLogLevel('silent');
} catch {}
import { getDeletedClassIds, getDeletedStudentIds, getDeletedExamIds } from './deletionRegistry';
import firebaseConfig from '../../firebase-applet-config.json';

// Clear any residual quota block key from past runs
const QUOTA_STORAGE_KEY = 'khmer_teacher_firestore_quota_exceeded_timestamp';
let memoryQuotaExceeded = false;

export const isQuotaExceeded = (): boolean => {
  if (memoryQuotaExceeded) return true;
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(QUOTA_STORAGE_KEY);
      if (stored) {
        const timestamp = parseInt(stored, 10);
        // Cooldown for 2 minutes before retrying Firestore sync
        if (!isNaN(timestamp) && Date.now() - timestamp < 2 * 60 * 1000) {
          memoryQuotaExceeded = true;
          return true;
        } else {
          localStorage.removeItem(QUOTA_STORAGE_KEY);
        }
      }
    } catch {}
  }
  return false;
};

export const setQuotaExceeded = (exceeded: boolean = true) => {
  memoryQuotaExceeded = exceeded;
  if (typeof window !== 'undefined') {
    try {
      if (exceeded) {
        localStorage.setItem(QUOTA_STORAGE_KEY, Date.now().toString());
        window.dispatchEvent(new CustomEvent('firestore-quota-exceeded', {
          detail: {
            projectId: firebaseConfig.projectId
          }
        }));
      } else {
        localStorage.removeItem(QUOTA_STORAGE_KEY);
      }
    } catch {}
  }
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firebase Auth
export const auth = getAuth(app);
export { 
  signInWithPopup, 
  GoogleAuthProvider, 
  FacebookAuthProvider, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  signOut 
};

// Auto-detect long polling only when WebChannel/WebSocket is blocked, keeping mobile & desktop sync fast
const FIRESTORE_DATABASE_ID = (firebaseConfig as any).firestoreDatabaseId || undefined;
try {
  if (FIRESTORE_DATABASE_ID) {
    initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    }, FIRESTORE_DATABASE_ID);
  } else {
    initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    });
  }
} catch {
  // Already initialized or fallback
}

// Initialize Firestore against the provisioned database ID
export const db = FIRESTORE_DATABASE_ID
  ? getFirestore(app, FIRESTORE_DATABASE_ID)
  : getFirestore(app);

// Secondary isolated Firebase Auth instance (in-memory) so Admins can create new teacher accounts without signing themselves out
export function getSecondaryAuth() {
  const name = 'eduspin-admin-creator';
  const existing = getApps().find((a) => a.name === name);
  const secondaryApp = existing || initializeApp(firebaseConfig, name);
  return getAuth(secondaryApp);
}

// Validate connection on boot as recommended in skill guidelines with non-blocking timeout
export async function testConnection() {
  if (isQuotaExceeded()) return;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  try {
    const testPromise = getDocFromServer(doc(db, 'test', 'connection'));
    testPromise.catch(() => {});
    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error('the client is offline or request timed out')), 3500);
    });
    await Promise.race([testPromise, timeoutPromise]);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('timed out') || error.message.includes("didn't respond"))) {
      console.warn('[Firestore] Notice: Operating in offline mode. Client will synchronize when online.');
    }
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}
if (typeof window !== 'undefined') {
  testConnection();
}

export const formatFirestoreErrorSummary = (error: unknown): string => {
  const errCode = String((error as any)?.code || '').trim();
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown Firestore error');
  const cleanMsg = rawMessage.replace(/^FirebaseError:\s*/i, '').trim();
  if (errCode && !cleanMsg.includes(errCode)) {
    return `${errCode}: ${cleanMsg}`.slice(0, 180);
  }
  return (cleanMsg || errCode || 'Sync failed').slice(0, 180);
};

export const cleanFirestoreData = (obj: any): any => {
  if (obj === null || obj === undefined) {
    return obj;
  }
  if (typeof obj === 'number') {
    return Number.isFinite(obj) ? obj : 0;
  }
  if (typeof obj === 'function' || typeof obj === 'symbol') {
    return undefined;
  }
  if (typeof obj === 'string') {
    // Strip giant base64 data URIs (>100KB) to strictly avoid Firestore 1MB document limit
    if (obj.length > 100000 && obj.startsWith('data:')) {
      return '';
    }
    return obj;
  }
  if (typeof obj !== 'object') {
    return obj;
  }
  // Preserve Date / Firestore Timestamp / FieldValue sentinel objects untouched
  if (
    obj instanceof Date ||
    typeof obj.toDate === 'function' ||
    typeof obj._methodName === 'string'
  ) {
    return obj;
  }
  if (Array.isArray(obj)) {
    const cleanedArr: any[] = [];
    for (const item of obj) {
      if (item === undefined) continue;
      const cleanedItem = cleanFirestoreData(item);
      if (cleanedItem !== undefined) {
        cleanedArr.push(cleanedItem);
      }
    }
    return cleanedArr;
  }
  const cleaned: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val === undefined) continue;
    const cleanedVal = cleanFirestoreData(val);
    if (cleanedVal !== undefined) {
      cleaned[key] = cleanedVal;
    }
  }
  return cleaned;
};

export const safeGetDoc = async (docRef: any): Promise<{ exists: () => boolean; data: () => any; id: string } | DocumentSnapshot> => {
  if (isQuotaExceeded()) {
    return {
      exists: () => false,
      data: () => undefined,
      id: docRef?.id || '',
    };
  }
  try {
    const fetchPromise = getDoc(docRef);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Backend didn't respond within timeout")), 2500)
    );
    return await Promise.race([fetchPromise, timeoutPromise]);
  } catch (error: any) {
    const errMsg = error instanceof Error ? error.message : String(error);
    const errCode = error?.code || '';
    if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
      setQuotaExceeded(true);
      console.warn(`[Firestore] Notice: Quota limit reached for ${docRef?.path || 'doc'}. Utilizing local state.`);
    } else if (
      errMsg.includes('client is offline') ||
      errMsg.includes("Backend didn't respond") ||
      errMsg.includes('timeout') ||
      errCode === 'unavailable' ||
      errCode === 'failed-precondition' ||
      errCode === 'deadline-exceeded'
    ) {
      console.warn(`[Firestore] Notice: Offline mode or timeout active for ${docRef?.path || 'doc'}. Utilizing local state.`);
    } else {
      handleFirestoreError(error, OperationType.GET, docRef?.path || null);
    }
    return {
      exists: () => false,
      data: () => undefined,
      id: docRef?.id || '',
    };
  }
};

export const safeGetDocs = async (collOrQuery: any): Promise<QuerySnapshot | { empty: boolean; size: number; docs: any[]; forEach: (cb: (doc: any) => void) => void }> => {
  if (isQuotaExceeded()) {
    return {
      empty: true,
      size: 0,
      docs: [],
      forEach: () => {},
    };
  }
  try {
    const fetchPromise = getDocs(collOrQuery);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Backend didn't respond within timeout")), 2500)
    );
    return await Promise.race([fetchPromise, timeoutPromise]);
  } catch (error: any) {
    const errMsg = error instanceof Error ? error.message : String(error);
    const errCode = error?.code || '';
    if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
      setQuotaExceeded(true);
      console.warn('[Firestore] Notice: Quota limit reached for query. Continuing with local data.');
    } else if (
      errMsg.includes('client is offline') ||
      errMsg.includes("Backend didn't respond") ||
      errMsg.includes('timeout') ||
      errCode === 'unavailable' ||
      errCode === 'failed-precondition' ||
      errCode === 'deadline-exceeded'
    ) {
      console.warn(`[Firestore] Notice: Offline mode or timeout active for query. Continuing with local data.`);
    } else {
      handleFirestoreError(error, OperationType.LIST, collOrQuery?.path || null);
    }
    return {
      empty: true,
      size: 0,
      docs: [],
      forEach: () => {},
    };
  }
};

export const safeSetDoc = async (docRef: any, data: any, options?: any) => {
  if (isQuotaExceeded()) {
    // Quota reached for today: do not call setDoc to avoid queuing mutations and retry log spam
    return;
  }

  // Prevent resurrecting deleted classes or deleted students
  if (data && !data.isDeleted && docRef?.path && typeof docRef.path === 'string') {
    const pathParts = docRef.path.split('/');
    
    // 1. Check Class Deletion
    const classIdx = pathParts.indexOf('classes');
    if (classIdx >= 0 && pathParts.length > classIdx + 1) {
      const classId = pathParts[classIdx + 1];
      if (classId && getDeletedClassIds().has(String(classId))) {
        console.warn(`[Firestore] Intercepted attempt to write to deleted class "${classId}". Operation cancelled.`);
        return;
      }
    }

    // 2. Check Student Deletion
    const studentIdx = pathParts.indexOf('students');
    if (studentIdx >= 0 && pathParts.length > studentIdx + 1) {
      const studentId = pathParts[studentIdx + 1];
      if (studentId && getDeletedStudentIds().has(String(studentId))) {
        console.warn(`[Firestore] Intercepted attempt to write to deleted student "${studentId}". Operation cancelled.`);
        return;
      }
    }
  }

  try {
    const sanitized = cleanFirestoreData(data);
    const writePromise = (options ? setDoc(docRef, sanitized, options) : setDoc(docRef, sanitized)).catch((e: any) => {
      const errMsg = e instanceof Error ? e.message : String(e);
      const errCode = e?.code || '';
      if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
        setQuotaExceeded(true);
        console.warn('[Firestore] Notice: Free daily write quota reached. App is safely operating in local offline mode. Quota resets tomorrow.');
        return;
      }
      handleFirestoreError(e, OperationType.WRITE, docRef?.path || null);
    });
    const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, 2500));
    await Promise.race([writePromise, timeoutPromise]);
  } catch (e: any) {
    const errMsg = e instanceof Error ? e.message : String(e);
    const errCode = e?.code || '';
    if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
      setQuotaExceeded(true);
      console.warn('[Firestore] Notice: Free daily write quota reached. App is safely operating in local offline mode. Quota resets tomorrow.');
      return;
    }
    handleFirestoreError(e, OperationType.WRITE, docRef?.path || null);
  }
};

export const safeDeleteDoc = async (docRef: any) => {
  if (isQuotaExceeded()) {
    return;
  }
  try {
    const deletePromise = deleteDoc(docRef).catch((e: any) => {
      const errMsg = e instanceof Error ? e.message : String(e);
      const errCode = e?.code || '';
      if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
        setQuotaExceeded(true);
        return;
      }
      handleFirestoreError(e, OperationType.DELETE, docRef?.path || null);
    });
    const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, 2500));
    await Promise.race([deletePromise, timeoutPromise]);
  } catch (e: any) {
    const errMsg = e instanceof Error ? e.message : String(e);
    const errCode = e?.code || '';
    if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
      setQuotaExceeded(true);
      return;
    }
    handleFirestoreError(e, OperationType.DELETE, docRef?.path || null);
  }
};

export const safeOnSnapshot = (docRef: any, callback: any, errorCallback?: any) => {
  if (isQuotaExceeded()) {
    return () => {};
  }
  try {
    return onSnapshot(docRef, callback, (error: any) => {
      const errMsg = error instanceof Error ? error.message : String(error);
      const errCode = error?.code || '';
      if (errCode === 'resource-exhausted' || errMsg.includes('Quota exceeded') || errMsg.includes('resource-exhausted')) {
        setQuotaExceeded(true);
        if (errorCallback) errorCallback(error);
        return;
      }
      const isQuery = !!(docRef?.type === 'collection' || docRef?.type === 'query' || docRef?._query);
      handleFirestoreError(error, isQuery ? OperationType.LIST : OperationType.GET, docRef?.path || null);
      if (errorCallback) errorCallback(error);
    });
  } catch (err: any) {
    return () => {};
  }
};

export const LOCAL_ACCOUNTS_KEY = 'khmer_teacher_local_accounts';

export function getLocalTeacherRegistry(): any[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveTeacherToLocalRegistry(teacher: any) {
  if (typeof window === 'undefined' || !teacher) return;
  try {
    const accounts = getLocalTeacherRegistry();
    const existingIndex = accounts.findIndex(
      (a: any) =>
        (a.id && teacher.id && String(a.id).toLowerCase() === String(teacher.id).toLowerCase()) ||
        (a.username && teacher.username && String(a.username).toLowerCase() === String(teacher.username).toLowerCase())
    );
    if (existingIndex >= 0) {
      const prev = accounts[existingIndex] || {};
      const prevTs = Number(prev.profileUpdatedAt || 0);
      const nextTs = Number(teacher.profileUpdatedAt || 0);
      const nextIsExplicitlyNewer = nextTs > 0 && nextTs >= prevTs;
      const pickImg = (nextVal: any, prevVal: any) => {
        if (nextVal === undefined || nextVal === null) return prevVal;
        if (typeof nextVal === 'string' && nextVal.trim() !== '') return nextVal;
        if (nextVal === '' && nextIsExplicitlyNewer) return '';
        return prevVal !== undefined ? prevVal : nextVal;
      };
      accounts[existingIndex] = {
        ...prev,
        ...teacher,
        name: teacher.name || prev.name,
        schoolName: teacher.schoolName !== undefined && teacher.schoolName !== '' ? teacher.schoolName : (nextIsExplicitlyNewer && teacher.schoolName === '' ? '' : prev.schoolName),
        avatarUrl: pickImg(teacher.avatarUrl, prev.avatarUrl),
        schoolLogoUrl: pickImg(teacher.schoolLogoUrl, prev.schoolLogoUrl),
        preferences: prev.preferences || teacher.preferences ? { ...(prev.preferences || {}), ...(teacher.preferences || {}) } : undefined,
        profileUpdatedAt: Math.max(prevTs, nextTs) || undefined,
      };
    } else {
      accounts.push(teacher);
    }
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {}
}

export const saveLocalAccount = saveTeacherToLocalRegistry;
export const getLocalAccounts = getLocalTeacherRegistry;

// Legacy Firebase configuration from previous app version (elevated-timer-s8gvj)
const LEGACY_FIREBASE_CONFIG = {
  projectId: "elevated-timer-s8gvj",
  appId: "1:674731925281:web:e55cbbccf68ca1b9092860",
  apiKey: "AIzaSyDh-lzvpNX6mg7SAAajtAlD1aMkAy1rvOs",
  authDomain: "elevated-timer-s8gvj.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-b727153d-b991-4d5d-b685-54aeb74f5665",
  storageBucket: "elevated-timer-s8gvj.firebasestorage.app",
  messagingSenderId: "674731925281"
};

let legacyDbInstance: ReturnType<typeof getFirestore> | null = null;
export function getLegacyFirestore() {
  if (isQuotaExceeded()) return null;
  if (legacyDbInstance) return legacyDbInstance;
  try {
    const existingLegacy = getApps().find(a => a.name === 'legacy-khmer-teacher-pro');
    const legacyApp = existingLegacy || initializeApp(LEGACY_FIREBASE_CONFIG, 'legacy-khmer-teacher-pro');
    try {
      initializeFirestore(legacyApp, {
        experimentalForceLongPolling: true,
      }, LEGACY_FIREBASE_CONFIG.firestoreDatabaseId);
    } catch {
      // Already initialized
    }
    legacyDbInstance = getFirestore(legacyApp, LEGACY_FIREBASE_CONFIG.firestoreDatabaseId);
    return legacyDbInstance;
  } catch (err) {
    console.warn('[LegacyFirestore] Could not initialize legacy Firestore:', err);
    return null;
  }
}

export function isDemoClassObject(cls: any): boolean {
  if (!cls) return false;
  const id = String(cls.id || '').trim().toLowerCase();
  const name = String(cls.name || '').trim().toLowerCase();
  if (
    id === 'class-demo' ||
    id === 'demo' ||
    id === 'class-7a' ||
    id === 'class-8a' ||
    id === 'class-grade-8k1' ||
    name === 'demo' ||
    name === 'ថ្នាក់ demo' ||
    name === 'ថ្នាក់គំរូ' ||
    name.includes('ថ្នាក់គំរូ') ||
    name.includes('demo class')
  ) {
    return true;
  }
  return false;
}

export function isDemoStudentObject(student: any): boolean {
  if (!student) return false;
  const id = String(student.id || '').trim().toLowerCase();
  if (id.startsWith('std-8k1-') || id.startsWith('sim-')) {
    return true;
  }
  return false;
}

const ACCOUNT_SNAPSHOT_PREFIX = 'khmer_teacher_account_snapshot_';

/**
 * Saves a complete per-account localStorage snapshot so that when an account logs out
 * or switches accounts on the same device, all of its classes, students, quiz cards,
 * subjects, chapters, lesson plans, and exams are permanently remembered for that account.
 */
export function saveAccountLocalSnapshot(teacherId: string, username?: string, email?: string) {
  if (typeof window === 'undefined' || !teacherId) return;
  try {
    const classKey = `khmer_teacher_classes_${teacherId}`;
    const rawClasses = localStorage.getItem(classKey);
    const deletedSet = getDeletedClassIds(teacherId);
    let parsedClasses: any[] = [];
    if (rawClasses) {
      try {
        const arr = JSON.parse(rawClasses);
        if (Array.isArray(arr)) {
          parsedClasses = arr.filter(c => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id)));
        }
      } catch {}
    }

    const perClassData: Record<string, Record<string, string>> = {};
    const classPrefixes = [
      'students_class_',
      'quiz_cards_class_',
      'subjects_class_',
      'chapters_class_',
      'picked_students_class_',
      'manual_called_students_class_',
      'active_subject_id_',
      'active_room_id_',
      'smart_notes_',
      'groupsData_',
      'khmer_teacher_divided_groups_',
      'khmer_teacher_divided_num_groups_',
      'khmer_teacher_divided_members_',
      'khmer_teacher_divided_mode_',
      'avg_divisor_',
      'edu_spin_attendance_',
      'khmer_exams_',
      'khmer_lesson_materials_',
      'attendance_class_counts_',
      'attendance_custom_subject_',
      'study_time_',
    ];

    parsedClasses.forEach(cls => {
      if (!cls?.id) return;
      perClassData[cls.id] = {};
      classPrefixes.forEach(prefix => {
        const val = localStorage.getItem(`${prefix}${cls.id}`);
        if (val) {
          if (prefix === 'students_class_') {
            try {
              const stds = JSON.parse(val);
              if (Array.isArray(stds)) {
                perClassData[cls.id][`${prefix}${cls.id}`] = JSON.stringify(stds.filter((s: any) => !isDemoStudentObject(s)));
                return;
              }
            } catch {}
          }
          perClassData[cls.id][`${prefix}${cls.id}`] = val;
        }
      });
    });

    const examsRaw = localStorage.getItem('khmer_teacher_exams');
    const lessonPlansRaw = localStorage.getItem('khmer_teacher_lesson_plans_v1');
    const aiLessonsRaw = localStorage.getItem('khmer_teacher_ai_lessons_v1');
    const settingsRaw: Record<string, string> = {};
    [
      'khmer_teacher_dark_mode',
      'khmer_app_sound_enabled',
      'edu_spin_app_language',
      'khmer_teacher_wheel_display_mode',
      'khmer_teacher_quiz_left_view',
    ].forEach((sk) => {
      const sv = localStorage.getItem(sk);
      if (sv !== null) settingsRaw[sk] = sv;
    });

    const snapshot = {
      teacherId,
      username: username || '',
      email: email || '',
      updatedAt: new Date().toISOString(),
      classes: parsedClasses,
      perClassData,
      examsRaw: examsRaw || null,
      lessonPlansRaw: lessonPlansRaw || null,
      aiLessonsRaw: aiLessonsRaw || null,
      settingsRaw,
    };

    const payload = JSON.stringify(snapshot);
    localStorage.setItem(`${ACCOUNT_SNAPSHOT_PREFIX}${teacherId}`, payload);
    if (username) {
      localStorage.setItem(`${ACCOUNT_SNAPSHOT_PREFIX}user_${username.trim().toLowerCase()}`, payload);
    }
    if (email) {
      localStorage.setItem(`${ACCOUNT_SNAPSHOT_PREFIX}email_${email.trim().toLowerCase()}`, payload);
    }
  } catch (err) {
    console.warn('[AccountSnapshot] Could not save account snapshot:', err);
  }
}

/**
 * Restores a previously saved per-account snapshot into localStorage when an account logs in.
 */
export function restoreAccountLocalSnapshot(teacherId: string, username?: string, email?: string): any[] | null {
  if (typeof window === 'undefined' || !teacherId) return null;
  try {
    let raw = localStorage.getItem(`${ACCOUNT_SNAPSHOT_PREFIX}${teacherId}`);
    if (!raw && username) {
      raw = localStorage.getItem(`${ACCOUNT_SNAPSHOT_PREFIX}user_${username.trim().toLowerCase()}`);
    }
    if (!raw && email) {
      raw = localStorage.getItem(`${ACCOUNT_SNAPSHOT_PREFIX}email_${email.trim().toLowerCase()}`);
    }
    if (!raw) return null;

    const snapshot = JSON.parse(raw);
    if (!snapshot || typeof snapshot !== 'object') return null;

    // Strict owner isolation check before restoring any cached snapshot
    const norm = (v?: string) => String(v || '').trim().toLowerCase().replace(/^@/, '');
    const reqId = norm(teacherId);
    const snapId = norm(snapshot.teacherId);
    if (snapId && snapId !== reqId) {
      const reqUser = norm(username);
      const reqEmail = norm(email);
      const snapUser = norm(snapshot.username);
      const snapEmail = norm(snapshot.email);
      const sameUser = Boolean(reqUser && snapUser && reqUser === snapUser);
      const sameEmail = Boolean(reqEmail && snapEmail && reqEmail === snapEmail);
      if (!sameUser && !sameEmail) {
        return null;
      }
    }

    const deletedSet = getDeletedClassIds(teacherId);
    const restoredClasses = Array.isArray(snapshot.classes)
      ? snapshot.classes.filter((c: any) => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id)))
      : [];

    if (restoredClasses.length > 0) {
      const existingClassRaw = localStorage.getItem(`khmer_teacher_classes_${teacherId}`);
      let mergedClasses = [...restoredClasses];
      if (existingClassRaw) {
        try {
          const existingArr = JSON.parse(existingClassRaw);
          if (Array.isArray(existingArr)) {
            const byId = new Map<string, any>();
            restoredClasses.forEach((c: any) => byId.set(c.id, c));
            existingArr
              .filter((c: any) => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id)))
              .forEach((c: any) => byId.set(c.id, c));
            mergedClasses = Array.from(byId.values());
          }
        } catch {}
      }
      localStorage.setItem(`khmer_teacher_classes_${teacherId}`, JSON.stringify(mergedClasses));
    }

    if (snapshot.perClassData && typeof snapshot.perClassData === 'object') {
      Object.entries(snapshot.perClassData).forEach(([clsId, keyMap]: [string, any]) => {
        if (deletedSet.has(String(clsId)) || isDemoClassObject({ id: clsId })) return;
        if (keyMap && typeof keyMap === 'object') {
          Object.entries(keyMap).forEach(([k, v]) => {
            if (typeof v === 'string' && !localStorage.getItem(k)) {
              if (k.startsWith('students_class_')) {
                try {
                  const stds = JSON.parse(v);
                  if (Array.isArray(stds)) {
                    localStorage.setItem(k, JSON.stringify(stds.filter((s: any) => !isDemoStudentObject(s))));
                    return;
                  }
                } catch {}
              }
              localStorage.setItem(k, v);
            }
          });
        }
      });
    }

    if (snapshot.examsRaw && !localStorage.getItem('khmer_teacher_exams')) {
      localStorage.setItem('khmer_teacher_exams', snapshot.examsRaw);
    }
    if (snapshot.lessonPlansRaw && !localStorage.getItem('khmer_teacher_lesson_plans_v1')) {
      localStorage.setItem('khmer_teacher_lesson_plans_v1', snapshot.lessonPlansRaw);
    }
    if (snapshot.aiLessonsRaw && !localStorage.getItem('khmer_teacher_ai_lessons_v1')) {
      localStorage.setItem('khmer_teacher_ai_lessons_v1', snapshot.aiLessonsRaw);
    }
    if (snapshot.settingsRaw && typeof snapshot.settingsRaw === 'object') {
      Object.entries(snapshot.settingsRaw).forEach(([sk, sv]) => {
        if (typeof sv === 'string' && !localStorage.getItem(sk)) {
          localStorage.setItem(sk, sv);
        }
      });
    }

    return restoredClasses;
  } catch (err) {
    console.warn('[AccountSnapshot] Could not restore account snapshot:', err);
    return null;
  }
}

/**
 * Searches the legacy Firestore database (elevated-timer-s8gvj) for teacher account data,
 * classes, students, and exams, and migrates any found records into localStorage and primary db.
 */
export async function migrateLegacyTeacherDataIfNeeded(
  teacherId: string,
  username?: string,
  email?: string
): Promise<{ migratedClasses: any[]; migratedTeacher?: any }> {
  const result: { migratedClasses: any[]; migratedTeacher?: any } = { migratedClasses: [] };
  if (typeof window !== 'undefined' && teacherId) {
    try {
      if (sessionStorage.getItem(`legacy_migrated_checked_${teacherId}`) === '1') {
        return result;
      }
      sessionStorage.setItem(`legacy_migrated_checked_${teacherId}`, '1');
    } catch {}
  }

  const legDb = getLegacyFirestore();
  if (!legDb) return result;

  const withLegacyTimeout = <T>(promise: Promise<T>, ms = 3500): Promise<T | null> =>
    Promise.race([
      promise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))
    ]).catch(() => null);

  try {
    const candidateTeacherIds = new Set<string>();
    if (teacherId) candidateTeacherIds.add(teacherId);
    if (username) {
      const cleanU = username.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
      candidateTeacherIds.add(`teacher_${cleanU}`);
      candidateTeacherIds.add(username.trim().toLowerCase());
    }
    if (email) {
      const prefix = email.split('@')[0].trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
      candidateTeacherIds.add(`teacher_${prefix}`);
    }

    // 1. Check teacher profile in legacy Firestore
    for (const candId of Array.from(candidateTeacherIds)) {
      const tSnap = await withLegacyTimeout(getDoc(doc(legDb, 'teachers', candId)));
      if (tSnap && tSnap.exists()) {
        const tData = tSnap.data();
        result.migratedTeacher = { ...tData, id: teacherId || tSnap.id };
        candidateTeacherIds.add(tSnap.id);
        break;
      }
    }

    if (!result.migratedTeacher && username) {
      const qUser = query(collection(legDb, 'teachers'), where('username', '==', username.trim().toLowerCase()));
      const qSnap = await withLegacyTimeout(getDocs(qUser));
      if (qSnap && !qSnap.empty) {
        const doc0 = qSnap.docs[0];
        result.migratedTeacher = { ...doc0.data(), id: teacherId || doc0.id };
        candidateTeacherIds.add(doc0.id);
      }
    }

    if (!result.migratedTeacher && email) {
      const qEmail = query(collection(legDb, 'teachers'), where('email', '==', email.trim().toLowerCase()));
      const qSnap = await withLegacyTimeout(getDocs(qEmail));
      if (qSnap && !qSnap.empty) {
        const doc0 = qSnap.docs[0];
        result.migratedTeacher = { ...doc0.data(), id: teacherId || doc0.id };
        candidateTeacherIds.add(doc0.id);
      }
    }

    // 2. Query classes for all candidate teacher IDs in legacy Firestore (both nested teachers/{id}/classes and top-level classes)
    const deletedClassIds = getDeletedClassIds();
    const deletedStudentIds = getDeletedStudentIds();
    const foundClassesMap = new Map<string, { clsObj: any; sourceTeacherId: string }>();

    for (const candId of Array.from(candidateTeacherIds)) {
      // 2a. Nested collection: teachers/{candId}/classes
      const nestedClsSnap = await withLegacyTimeout(getDocs(collection(legDb, 'teachers', candId, 'classes')));
      if (nestedClsSnap && !nestedClsSnap.empty) {
        nestedClsSnap.forEach((docSnap) => {
          const data = docSnap.data();
          const cId = data?.id || docSnap.id;
          if (!data?.isDeleted && !deletedClassIds.has(cId) && !isDemoClassObject({ ...data, id: cId })) {
            foundClassesMap.set(cId, {
              clsObj: { ...data, id: cId, teacherId },
              sourceTeacherId: candId
            });
          }
        });
      }

      // 2b. Top-level collection: classes where teacherId == candId
      const clsQuery = query(collection(legDb, 'classes'), where('teacherId', '==', candId));
      const clsSnap = await withLegacyTimeout(getDocs(clsQuery));
      if (clsSnap && !clsSnap.empty) {
        clsSnap.forEach((docSnap) => {
          const data = docSnap.data();
          const cId = data?.id || docSnap.id;
          if (!data?.isDeleted && !deletedClassIds.has(cId) && !isDemoClassObject({ ...data, id: cId })) {
            if (!foundClassesMap.has(cId)) {
              foundClassesMap.set(cId, {
                clsObj: { ...data, id: cId, teacherId },
                sourceTeacherId: candId
              });
            }
          }
        });
      }
    }

    if (foundClassesMap.size === 0) {
      return result;
    }

    // 3. For each legacy class found, pull its students from legacy Firestore and save to localStorage & primary db
    for (const [classId, { clsObj, sourceTeacherId }] of foundClassesMap.entries()) {
      const classStudentsMap = new Map<string, any>();

      // 3a. Nested students: teachers/{sourceTeacherId}/classes/{classId}/students
      const nestedStSnap = await withLegacyTimeout(getDocs(collection(legDb, 'teachers', sourceTeacherId, 'classes', classId, 'students')));
      if (nestedStSnap && !nestedStSnap.empty) {
        nestedStSnap.forEach((sDoc) => {
          const sData = sDoc.data();
          const sId = sData?.id || sDoc.id;
          if (!deletedStudentIds.has(sId) && !isDemoStudentObject({ id: sId })) {
            classStudentsMap.set(sId, { ...sData, id: sId, classId });
          }
        });
      }

      // 3b. Top-level students: students where classId == classId
      if (classStudentsMap.size === 0) {
        const stQuery = query(collection(legDb, 'students'), where('classId', '==', classId));
        const stSnap = await withLegacyTimeout(getDocs(stQuery));
        if (stSnap && !stSnap.empty) {
          stSnap.forEach((sDoc) => {
            const sData = sDoc.data();
            const sId = sData?.id || sDoc.id;
            if (!deletedStudentIds.has(sId) && !isDemoStudentObject({ id: sId })) {
              classStudentsMap.set(sId, { ...sData, id: sId, classId });
            }
          });
        }
      }

      const classStudents = Array.from(classStudentsMap.values());
      if (classStudents.length > 0) {
        classStudents.sort((a, b) => (a.number || 0) - (b.number || 0));
        localStorage.setItem(`students_class_${classId}`, JSON.stringify(classStudents));
        // Background sync to primary Firestore (nested path used by App.tsx)
        classStudents.forEach((st) => {
          safeSetDoc(doc(db, 'teachers', teacherId, 'classes', classId, 'students', st.id), st, { merge: true }).catch(() => {});
        });
      }

      if (Array.isArray(clsObj.subjects) && clsObj.subjects.length > 0) {
        localStorage.setItem(`subjects_class_${classId}`, JSON.stringify(clsObj.subjects));
      }
      if (Array.isArray(clsObj.chapters) && clsObj.chapters.length > 0) {
        localStorage.setItem(`chapters_class_${classId}`, JSON.stringify(clsObj.chapters));
      }
      if (Array.isArray(clsObj.cards) && clsObj.cards.length > 0) {
        localStorage.setItem(`quiz_cards_class_${classId}`, JSON.stringify(clsObj.cards));
      } else if (Array.isArray(clsObj.quizCards) && clsObj.quizCards.length > 0) {
        localStorage.setItem(`quiz_cards_class_${classId}`, JSON.stringify(clsObj.quizCards));
      }

      // Sync class to primary Firestore (nested path used by App.tsx)
      safeSetDoc(doc(db, 'teachers', teacherId, 'classes', classId), clsObj, { merge: true }).catch(() => {});
      result.migratedClasses.push({
        id: clsObj.id,
        name: clsObj.name,
        order: typeof clsObj.order === 'number' ? clsObj.order : 0,
        isPinned: clsObj.isPinned !== false
      });
    }

    // 4. Also check legacy exams for this teacher
    const deletedExamIds = getDeletedExamIds();
    for (const candId of Array.from(candidateTeacherIds)) {
      const exQuery = query(collection(legDb, 'exams'), where('teacherId', '==', candId));
      const exSnap = await withLegacyTimeout(getDocs(exQuery));
      if (exSnap && !exSnap.empty) {
        const legacyExams: any[] = [];
        exSnap.forEach((eDoc) => {
          if (!deletedExamIds.has(eDoc.id)) {
            const eData = { ...eDoc.data(), id: eDoc.id, teacherId };
            legacyExams.push(eData);
          }
        });
        if (legacyExams.length > 0) {
          try {
            const existingExamsRaw = localStorage.getItem('khmer_teacher_exams');
            const existingExams = existingExamsRaw ? JSON.parse(existingExamsRaw) : [];
            const examMap = new Map<string, any>();
            if (Array.isArray(existingExams)) {
              existingExams.forEach((e: any) => examMap.set(e.id, e));
            }
            legacyExams.forEach((e: any) => examMap.set(e.id, e));
            localStorage.setItem('khmer_teacher_exams', JSON.stringify(Array.from(examMap.values())));
          } catch {}
        }
      }
    }

    if (result.migratedClasses.length > 0) {
      saveAccountLocalSnapshot(teacherId, username, email);
    }
  } catch (err) {
    console.warn('[LegacyMigration] Error migrating legacy account data:', err);
  } finally {
    try {
      await disableNetwork(legDb);
    } catch {}
  }

  return result;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errCode = String((error as any)?.code || '');
  const errMessage = error instanceof Error ? error.message : String(error);
  
  if (
    errCode === 'resource-exhausted' ||
    errCode === 'unavailable' ||
    errCode === 'deadline-exceeded' ||
    errCode === 'cancelled' ||
    errCode === 'aborted' ||
    errMessage.includes('resource-exhausted') ||
    errMessage.includes('Quota exceeded') ||
    errMessage.includes('Quota limit exceeded') ||
    errMessage.includes('Could not reach Cloud Firestore backend') ||
    errMessage.includes("Backend didn't respond") ||
    errMessage.includes('client is offline') ||
    errMessage.includes('offline')
  ) {
    if (errCode === 'resource-exhausted' || errMessage.includes('Quota exceeded') || errMessage.includes('resource-exhausted')) {
      setQuotaExceeded(true);
    }
    console.warn(`[Firestore] Offline/transient fallback (${errCode || 'offline'}) on ${operationType} ${path || ''}:`, errMessage);
    return;
  }

  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo & { code?: string } = {
    code: errCode || undefined,
    error: errMessage,
    authInfo: {
      userId: currentUser?.uid || null,
      email: currentUser?.email || null,
      emailVerified: currentUser?.emailVerified || null,
      isAnonymous: currentUser?.isAnonymous || null
    },
    operationType,
    path
  };
  console.warn(`[Firestore] ${operationType} failed on ${path || 'unknown'} [${errCode || 'unknown'}]:`, errMessage, errInfo);
}

