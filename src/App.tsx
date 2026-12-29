/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, LayoutGrid, RotateCcw, RefreshCw, User, LogIn, LogOut, Plus, Moon, Sun, Trash2, GraduationCap, Compass, Users as UsersIcon, UserCog, Check, Cloud, Loader2, Pencil, ChevronLeft, ChevronRight, ChevronDown, GripVertical, Camera, Pin, PinOff, Maximize, Minimize, Volume2, VolumeX, Database, Keyboard, HelpCircle, Settings, Dices, Flag, Menu } from 'lucide-react';
import { AppLanguage, getSavedLanguage, saveLanguage, t } from './lib/translations';
import { isSoundEnabled, setSoundEnabled, playChimeSound } from './lib/soundUtils';
import { WheelGender } from './lib/wheelSelectionUtils';
import { Student, Question, QuizCard, ClassInfo, TeacherAccount, QuizRoom, QuizChapter, QuizSubject, isStudentInClass } from './types';
import { collection, doc, getDoc, getDocs, arrayUnion } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType, safeSetDoc, safeDeleteDoc, safeOnSnapshot, safeGetDoc, safeGetDocs, isQuotaExceeded, isDemoClassObject, isDemoStudentObject, saveAccountLocalSnapshot, restoreAccountLocalSnapshot, migrateLegacyTeacherDataIfNeeded, saveTeacherToLocalRegistry } from './lib/firebase';
import {
  applyCloudWorkspaceToLocal,
  applyRemoteWorkspaceAuthoritative,
  cloudGetAdminStatusWithAuthState,
  cloudLoadLatestWorkspace,
  cloudLogoutSession,
  cloudOAuthSyncAccount,
  cloudRestoreSession,
  cloudSaveTeacherProfile,
  cloudSaveWorkspace,
  CloudSyncIndicatorState,
  emitCloudSyncState,
  enqueueOfflineSync,
  flushOfflineSyncQueue,
  getCloudSessionToken,
  getCurrentCloudSyncState,
  hasPendingOfflineSync,
  isApplyingRemoteSync,
  mergeTeacherProfiles,
  purgeActiveWorkspaceLocalStorage,
  setActiveCachedUserId,
  stripSensitiveAccountFields,
  subscribeAdminPasswordResetRequests,
  syncAlreadySignedUpAccountsToCloud,
} from './lib/cloudAccountClient';
import {
  connectRealtimeAccountSync,
  RealtimeAccountSyncHandle,
} from './lib/realtimeAccountSync';
import { getDeletedClassIds, markClassAsDeleted, unmarkClassAsDeleted, getDeletedStudentIds, markStudentAsDeleted } from './lib/deletionRegistry';
import SovannaphumiLogo from './components/SovannaphumiLogo';
import { useConfirm } from './context/ConfirmContext.tsx';
import { appToast } from './lib/toast';
import SidebarNavigation from './components/SidebarNavigation';
import { BookOpen, FileSpreadsheet } from 'lucide-react';
import { addActivityPointsToStudent, setActivityScoreForStudent, addGroupWorkPointsToStudent, getCurrentDateScoreSlot } from './lib/scoreUtils';
import { cleanDisplayStudentName, parseStudentLine } from './lib/studentNameParser';
import MinimalLoadingOverlay from './components/MinimalLoadingOverlay';
import QuizPanel from './components/QuizPanel';

// Resilient React.lazy wrapper: retries transient dev-server / network blips and recovers once from stale chunks
function isDynamicImportFetchError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('outdated optimize dep')
  );
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    const delays = [250, 750];
    let lastError: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportFetchError(err) || attempt === delays.length) {
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, delays[attempt]));
      }
    }

    if (isDynamicImportFetchError(lastError) && typeof window !== 'undefined') {
      try {
        const key = 'eduspin_chunk_reload_ts';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - lastReload > 10000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      } catch {
        // Ignore storage restrictions and fall through to ErrorBoundary
      }
    }

    throw lastError;
  });
}

// Lazy-loaded tabs, games, and modals for fast startup on older/low-RAM phones
const StudentPanel = lazyWithRetry(() => import('./components/StudentPanel'));
const LessonModal = lazyWithRetry(() => import('./components/LessonModal'));
const TeacherAuthModal = lazyWithRetry(() => import('./components/TeacherAuthModal'));
const TeacherProfileModal = lazyWithRetry(() => import('./components/TeacherProfileModal').then((m) => ({ default: m.TeacherProfileModal })));
const BackupRestoreModal = lazyWithRetry(() => import('./components/BackupRestoreModal').then((m) => ({ default: m.BackupRestoreModal })));
const SettingsMenuDrawer = lazyWithRetry(() => import('./components/SettingsMenuDrawer').then((m) => ({ default: m.SettingsMenuDrawer })));
const ShortcutsHelpModal = lazyWithRetry(() => import('./components/ShortcutsHelpModal').then((m) => ({ default: m.ShortcutsHelpModal })));
const SpinningWheel = lazyWithRetry(() => import('./components/SpinningWheel'));
const GroupDivider = lazyWithRetry(() => import('./components/GroupDivider'));
const StopwatchPanel = lazyWithRetry(() => import('./components/StopwatchPanel'));
const StudentManager = lazyWithRetry(() => import('./components/StudentManager'));
const StudentPlayView = lazyWithRetry(() => import('./components/StudentPlayView'));
const StudentLobby = lazyWithRetry(() => import('./components/StudentLobby'));
const DuckRaceGame = lazyWithRetry(() => import('./components/DuckRaceGame'));
const RandomNamePickers = lazyWithRetry(() => import('./components/RandomNamePickers'));
const RaceTimersGame = lazyWithRetry(() => import('./components/RaceTimersGame'));
const ExamsPanel = lazyWithRetry(() => import('./components/ExamsPanel'));
const ClassModal = lazyWithRetry(() => import('./components/ClassModal').then((m) => ({ default: m.ClassModal })));
const SmartNotesApp = lazyWithRetry(() => import('./components/smart-notes/SmartNotesApp'));
const LessonsPanel = lazyWithRetry(() => import('./components/lessons/LessonsPanel'));
const GoogleSheetsSyncModal = lazyWithRetry(() => import('./components/GoogleSheetsSyncModal'));
const AdminAccountsModal = lazyWithRetry(() => import('./components/AdminAccountsModal'));

const LazyViewFallback: React.FC<{ isDarkMode?: boolean; fullScreen?: boolean }> = ({ fullScreen = false }) => (
  <MinimalLoadingOverlay variant={fullScreen ? 'fullscreen' : 'inline'} />
);
const LEGACY_DEMO_CLASS_ID = 'class-grade-8k1';

// Globally patch localStorage.setItem to gracefully handle QuotaExceededError and auto-sanitize
function cleanupLocalStorageQuota() {
  try {
    const keysToRemove: string[] = [];
    const deletedClassSet = getDeletedClassIds();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;

      if (key.endsWith(`_${LEGACY_DEMO_CLASS_ID}`)) {
        keysToRemove.push(key);
        continue;
      }

      if (key === 'khmer_teacher_classes' || key.startsWith('khmer_teacher_classes_')) {
        const value = localStorage.getItem(key);
        if (value) {
          try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
              const sanitized = parsed
                .filter((c: any) => !isDemoClassObject(c) && !deletedClassSet.has(String(c?.id || '')))
                .map((c: any) => ({
                  id: String(c?.id || ''),
                  name: String(c?.name || '').trim(),
                  order: typeof c?.order === 'number' ? c.order : 0,
                  isPinned: !!c?.isPinned
                }))
                .filter(c => c.id && c.name);
              localStorage.setItem(key, JSON.stringify(sanitized));
            }
          } catch (err) {
            console.error(`Failed to sanitize key ${key}:`, err);
          }
        }
      } else if (key.startsWith('students_class_')) {
        const value = localStorage.getItem(key);
        if (value) {
          try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((s: any) => !isDemoStudentObject(s));
              if (filtered.length !== parsed.length) {
                localStorage.setItem(key, JSON.stringify(filtered));
              }
            }
          } catch {}
        }
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {
    console.error('Error during localStorage quota cleanup:', e);
  }
}
cleanupLocalStorageQuota();

const EMOJIS = ["🥰", "😂", "😩", "🥳", "🥺", "😇", "😎", "🤩", "🤔", "🤗", "🤭", "🫠", "😤", "😮💨", "🫡", "😬", "🙄", "🤒", "😵💫", "😳", "🤪", "😜", "🤫", "🫣", "☹️", "😕"];

function getMigratedSubjects(loadedChapters: QuizChapter[]): { subjects: QuizSubject[], activeSubjectId: string } {
  const chaptersToUse = loadedChapters.length > 0 ? loadedChapters : [
    {
      id: `chapter-default-${Date.now()}`,
      name: 'ជំពូកទី១',
      rooms: [
        {
          id: `room-default-${Date.now()}`,
          name: 'មេរៀនទី១',
          cards: [],
          pickedIds: [],
          createdAt: Date.now()
        }
      ],
      createdAt: Date.now()
    }
  ];

  const defaultSubjects: QuizSubject[] = [
    {
      id: 'subj-physics',
      name: 'រូបវិទ្យា',
      chapters: chaptersToUse,
      createdAt: Date.now()
    }
  ];
  return { subjects: defaultSubjects, activeSubjectId: 'subj-physics' };
}

const sortClasses = (classList: ClassInfo[]): ClassInfo[] => {
  const clean = (classList || [])
    .filter(c => c && c.id && c.name && String(c.name).trim() !== '' && !(c as any).isDeleted && !isDemoClassObject(c))
    .map(c => ({
      id: String(c.id),
      name: String(c.name).trim(),
      order: typeof c.order === 'number' ? c.order : 999,
      isPinned: !!c.isPinned
    }));

  const uniqueIds = new Set<string>();
  const filtered = clean.filter(c => {
    if (uniqueIds.has(c.id)) return false;
    uniqueIds.add(c.id);
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const pinA = a.isPinned ? 1 : 0;
    const pinB = b.isPinned ? 1 : 0;
    if (pinA !== pinB) {
      return pinB - pinA; // Pinned items stay at the front
    }
    return a.order - b.order;
  });

  return sorted.map((c, idx) => ({
    id: c.id,
    name: c.name,
    order: idx,
    isPinned: c.isPinned
  }));
};

function getInitialActiveTeacherAndClass() {
  const savedTeacherObj = localStorage.getItem('logged_in_teacher');
  let teacherObj: TeacherAccount | null = null;
  let teacherId = '';
  if (savedTeacherObj) {
    try {
      teacherObj = JSON.parse(savedTeacherObj);
      teacherId = teacherObj?.id || '';
    } catch {}
  }

  // If a real user is logged in, preserve and load their own saved classes (with legacy fallback).
  // If NO user is logged in, use isolated guest storage so no default or leaked user data appears.
  const savedActiveId = teacherId
    ? (localStorage.getItem(`khmer_teacher_active_class_id_${teacherId}`) || localStorage.getItem('khmer_teacher_active_class_id') || '')
    : (localStorage.getItem('khmer_guest_active_class_id_v2') || '');
  const savedClassesRaw = teacherId
    ? (localStorage.getItem(`khmer_teacher_classes_${teacherId}`) || localStorage.getItem('khmer_teacher_classes'))
    : localStorage.getItem('khmer_guest_classes_v2');
  let effectiveClassId = savedActiveId;
  let parsedClasses: ClassInfo[] = [];
  if (savedClassesRaw) {
    try {
      const raw = JSON.parse(savedClassesRaw) as ClassInfo[];
      parsedClasses = (raw || [])
        .filter(c => c && c.id && c.name && String(c.name).trim() !== '' && !(c as any).isDeleted && !isDemoClassObject(c))
        .map(c => ({
          id: String(c.id),
          name: String(c.name).trim(),
          order: typeof c.order === 'number' ? c.order : 0,
          isPinned: !!c.isPinned
        }));
    } catch {}
  }

  // Respect explicitly deleted classes list so deleted classes stay deleted!
  const deletedSet = getDeletedClassIds(teacherId);
  parsedClasses = parsedClasses.filter(c => !deletedSet.has(c.id) && !isDemoClassObject(c));

  // Deduplicate classes by ID
  const uniqueClassMap = new Map<string, ClassInfo>();
  parsedClasses.forEach(c => {
    if (!deletedSet.has(c.id) && !isDemoClassObject(c) && !uniqueClassMap.has(c.id)) {
      uniqueClassMap.set(c.id, { ...c, isPinned: c.isPinned ?? true });
    }
  });
  parsedClasses = Array.from(uniqueClassMap.values());
  parsedClasses = sortClasses(parsedClasses);

  if (savedActiveId && parsedClasses.some(c => c.id === savedActiveId)) {
    effectiveClassId = savedActiveId;
  } else if (parsedClasses.length > 0) {
    effectiveClassId = parsedClasses[0].id;
  } else {
    effectiveClassId = '';
  }

  return {
    teacher: teacherObj,
    activeClassId: effectiveClassId,
    classes: parsedClasses
  };
}

function shrinkBase64Image(base64: string, maxDim = 128, quality = 0.6): Promise<string> {
  return new Promise((resolve) => {
    if (!base64 || !base64.startsWith('data:image/')) {
      resolve(base64);
      return;
    }
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width <= maxDim && height <= maxDim) {
        resolve(base64);
        return;
      }
      if (width > height) {
        if (width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        }
      } else {
        if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(base64);
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(base64);
      }
    };
    img.onerror = () => resolve(base64);
    img.src = base64;
  });
}

async function healOversizedLocalStorageAvatars() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('students_class_')) continue;

      const value = localStorage.getItem(key);
      if (!value) continue;

      try {
        const students = JSON.parse(value);
        if (Array.isArray(students)) {
          let updated = false;
          const healedStudents = await Promise.all(
            students.map(async (student: any) => {
              if (student?.avatarUrl && student.avatarUrl.startsWith('data:image/') && student.avatarUrl.length > 160000) {
                try {
                  const shrunk = await shrinkBase64Image(student.avatarUrl, 256, 0.8);
                  if (shrunk.length < student.avatarUrl.length) {
                    student.avatarUrl = shrunk;
                    updated = true;
                  }
                } catch {}
              }
              return student;
            })
          );

          if (updated) {
            localStorage.setItem(key, JSON.stringify(healedStudents));
            console.log(`[Self-Healing] Successfully shrunk oversized avatars for key ${key}`);
          }
        }
      } catch (e) {
        console.error(`Failed to parse/heal key ${key}:`, e);
      }
    }
  } catch (e) {
    console.warn('Error during avatar storage healing:', e);
  }
}

// Smart merger that preserves student profile photos (avatarUrl) and latest updated scores
export function mergeStudentsPreservingAvatarsAndScores(existingStudents: Student[], incomingStudents: Student[]): Student[] {
  if (!Array.isArray(existingStudents) || existingStudents.length === 0) {
    return incomingStudents || [];
  }
  if (!Array.isArray(incomingStudents) || incomingStudents.length === 0) {
    return existingStudents;
  }

  const existingMap = new Map<string, Student>();
  const existingByName = new Map<string, Student>();
  const existingByStudentId = new Map<string, Student>();

  for (const s of existingStudents) {
    if (!s) continue;
    if (s.id) existingMap.set(s.id, s);
    if (s.name && typeof s.name === 'string') existingByName.set(s.name.trim(), s);
    if (s.studentId && typeof s.studentId === 'string') existingByStudentId.set(s.studentId.trim(), s);
  }

  const mergedList: Student[] = incomingStudents.map(incoming => {
    if (!incoming) return incoming;
    const match = (incoming.id && existingMap.get(incoming.id))
      || (incoming.studentId && existingByStudentId.get(incoming.studentId.trim()))
      || (incoming.name && existingByName.get(incoming.name.trim()));

    if (!match) return incoming;

    // 1. Preserve Avatar: keep whichever has valid non-empty avatarUrl
    const effectiveAvatar = (incoming.avatarUrl && incoming.avatarUrl.trim() !== '')
      ? incoming.avatarUrl
      : (match.avatarUrl && match.avatarUrl.trim() !== '' ? match.avatarUrl : undefined);

    // 2. Score merge: keep updated scores from incoming or match
    const incomingHasMonthly = incoming.monthlyScores && Object.keys(incoming.monthlyScores).length > 0;
    const matchHasMonthly = match.monthlyScores && Object.keys(match.monthlyScores).length > 0;
    let mergedMonthly = incoming.monthlyScores || match.monthlyScores;
    if (incomingHasMonthly && matchHasMonthly) {
      mergedMonthly = { ...match.monthlyScores, ...incoming.monthlyScores };
    }

    const incomingHasSubjectScores = incoming.subjectScores && Object.keys(incoming.subjectScores).length > 0;
    const matchHasSubjectScores = match.subjectScores && Object.keys(match.subjectScores).length > 0;
    let mergedSubjectScores = incoming.subjectScores || match.subjectScores;
    if (incomingHasSubjectScores && matchHasSubjectScores) {
      mergedSubjectScores = { ...match.subjectScores, ...incoming.subjectScores };
    }

    const effectiveScore = (typeof incoming.score === 'number' && incoming.score > 0)
      ? incoming.score
      : ((typeof match.score === 'number' && match.score > 0) ? match.score : (incoming.score || 0));

    return {
      ...match,
      ...incoming,
      avatarUrl: effectiveAvatar,
      score: effectiveScore,
      monthlyScores: mergedMonthly,
      subjectScores: mergedSubjectScores,
      status: incoming.status || match.status,
      notes: incoming.notes || match.notes,
      phoneNumber: incoming.phoneNumber || match.phoneNumber,
      dateOfBirth: incoming.dateOfBirth || match.dateOfBirth,
      gender: incoming.gender || match.gender,
    };
  });

  // Also retain any existing student not found in incoming
  for (const existing of existingStudents) {
    if (!existing) continue;
    const alreadyIncluded = mergedList.some(m => 
      m.id === existing.id || 
      (m.name && existing.name && m.name.trim() === existing.name.trim()) ||
      (m.studentId && existing.studentId && m.studentId.trim() === existing.studentId.trim())
    );
    if (!alreadyIncluded) {
      mergedList.push(existing);
    }
  }

  return mergedList;
}

export default function App() {
  const [studentMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'student';
  });

  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  useEffect(() => {
    healOversizedLocalStorageAvatars();
  }, []);

  if (studentMode) {
    return (
      <Suspense fallback={<LazyViewFallback fullScreen />}>
        <StudentPlayView />
      </Suspense>
    );
  }

  const { confirmAction } = useConfirm();

  const [activeTab, setActiveTab] = useState<'wheel' | 'quiz' | 'groups' | 'stopwatch' | 'students' | 'student-lobby' | 'exams-room' | 'lessons' | 'smart-notes'>('wheel');
  const [wheelSubTab, setWheelSubTab] = useState<'wheel' | 'games' | 'pickers' | 'races'>('wheel');
  const [wheelDisplayMode, setWheelDisplayMode] = useState<'profile' | 'emoji'>(() => {
    try {
      const saved = localStorage.getItem('khmer_teacher_wheel_display_mode');
      return saved === 'emoji' ? 'emoji' : 'profile';
    } catch {
      return 'profile';
    }
  });
  const [wheelRemoveCalledMode, setWheelRemoveCalledMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('khmer_teacher_wheel_remove_called_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [funGameView, setFunGameView] = useState<'duck-race' | 'study-game'>('duck-race');

  // Automatically route any student-lobby navigation into wheel tab's 2nd sub-tab
  useEffect(() => {
    if (activeTab === 'student-lobby') {
      setActiveTab('wheel');
      setWheelSubTab('games');
      setFunGameView('study-game');
    }
  }, [activeTab]);
  const [showWheelBulk, setShowWheelBulk] = useState(false);
  const [quizLeftView, setQuizLeftView] = useState<'wheel' | 'list'>(() => {
    try {
      const saved = localStorage.getItem('khmer_teacher_quiz_left_view');
      return saved === 'list' ? 'list' : 'wheel';
    } catch {
      return 'wheel';
    }
  });
  const [loadingCloudData, setLoadingCloudData] = useState(false);
  const [cloudSyncIndicator, setCloudSyncIndicator] = useState<CloudSyncIndicatorState>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return getCurrentCloudSyncState().state;
  });
  const [cloudSyncErrorMsg, setCloudSyncErrorMsg] = useState<string>('');
  const [quotaExceeded, setQuotaExceededState] = useState<boolean>(() => isQuotaExceeded());
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState<boolean>(false);

  // Persist wheel & quiz UI preferences automatically
  useEffect(() => {
    try {
      localStorage.setItem('khmer_teacher_wheel_display_mode', wheelDisplayMode);
      window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: 'khmer_teacher_wheel_display_mode' } }));
    } catch {}
  }, [wheelDisplayMode]);

  useEffect(() => {
    try {
      localStorage.setItem('khmer_teacher_wheel_remove_called_mode', wheelRemoveCalledMode ? 'true' : 'false');
    } catch {}
  }, [wheelRemoveCalledMode]);

  useEffect(() => {
    try {
      localStorage.setItem('khmer_teacher_quiz_left_view', quizLeftView);
      window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: 'khmer_teacher_quiz_left_view' } }));
    } catch {}
  }, [quizLeftView]);

  useEffect(() => {
    const handleQuotaExceeded = () => {
      setQuotaExceededState(true);
    };
    const handleCloudSyncState = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: CloudSyncIndicatorState; message?: string }>).detail;
      if (detail?.state) {
        setCloudSyncIndicator(detail.state);
        setCloudSyncErrorMsg(detail.message || '');
      }
    };
    const handleOnline = () => {
      emitCloudSyncState('syncing');
      window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: 'network_online' } }));
    };
    const handleOffline = () => {
      setCloudSyncIndicator('offline');
      setCloudSyncErrorMsg('Offline - Queued');
    };
    const handleStorageQuotaError = () => {
      const currLang = getSavedLanguage();
      const cloudState = getCurrentCloudSyncState().state;
      const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false) || cloudState === 'offline';
      if (isOffline) {
        appToast(
          currLang === 'km'
            ? 'គ្មានអ៊ីនធឺណិត — ការកែប្រែនឹង Sync ទៅ Cloud ពេលមានអ៊ីនធឺណិតវិញ'
            : 'Offline — changes will sync to Cloud when back online',
          'warning'
        );
        return;
      }
      if (cloudState === 'error') {
        appToast(
          currLang === 'km'
            ? 'ការ Sync ទៅ Cloud មិនទាន់ជោគជ័យ — សូមចុច Retry Sync'
            : 'Cloud sync failed — please click Retry Sync',
          'error'
        );
        return;
      }
      appToast(
        currLang === 'km'
          ? 'ទិន្នន័យត្រូវបានរក្សាទុកក្នុង Cloud!'
          : 'Data is saved in the Cloud!',
        'success'
      );
    };
    window.addEventListener('firestore-quota-exceeded', handleQuotaExceeded);
    window.addEventListener('cloud-sync-state', handleCloudSyncState);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('storage-quota-error', handleStorageQuotaError);
    return () => {
      window.removeEventListener('firestore-quota-exceeded', handleQuotaExceeded);
      window.removeEventListener('cloud-sync-state', handleCloudSyncState);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('storage-quota-error', handleStorageQuotaError);
    };
  }, []);

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('khmer_teacher_dark_mode');
    return saved === 'true';
  });

  const [language, setLanguage] = useState<AppLanguage>(() => getSavedLanguage());

  useEffect(() => {
    const handleLangChange = (e: any) => {
      if (e?.detail && (e.detail === 'km' || e.detail === 'en')) {
        setLanguage(e.detail);
      }
    };
    window.addEventListener('app-language-changed', handleLangChange);
    return () => {
      window.removeEventListener('app-language-changed', handleLangChange);
    };
  }, []);

  const initialClassState = getInitialActiveTeacherAndClass();
  const lastLoadedClassId = useRef<string>(initialClassState.activeClassId);

  const [classes, setClasses] = useState<ClassInfo[]>(() => {
    const init = getInitialActiveTeacherAndClass();
    if (init.classes.length > 0) {
      return sortClasses(init.classes);
    }
    return [];
  });

  const [activeClassId, setActiveClassId] = useState<string>(() => {
    return getInitialActiveTeacherAndClass().activeClassId;
  });

  const [students, setStudents] = useState<Student[]>(() => {
    const { activeClassId: currentActiveId } = getInitialActiveTeacherAndClass();
    if (!currentActiveId) return [];
    try {
      const raw = localStorage.getItem(`students_class_${currentActiveId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((s: any) => s && s.id && !isDemoStudentObject(s) && isStudentInClass(s, currentActiveId));
        }
      }
    } catch (e) {}
    return [];
  });
  
  const [cards, setCards] = useState<QuizCard[]>(() => {
    const { teacher, activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!teacher || !activeId) return [];
    try {
      // 1. Direct class card cache
      const saved = localStorage.getItem(`quiz_cards_class_${activeId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
      // 2. Room cards in subjects cache
      const savedSub = localStorage.getItem(`subjects_class_${activeId}`);
      const savedRoomId = localStorage.getItem(`active_room_id_${activeId}`);
      if (savedSub) {
        const parsedSub = JSON.parse(savedSub) as QuizSubject[];
        if (Array.isArray(parsedSub)) {
          for (const s of parsedSub) {
            for (const ch of (s.chapters || [])) {
              for (const rm of (ch.rooms || [])) {
                if (savedRoomId ? rm.id === savedRoomId : true) {
                  if (Array.isArray(rm.cards) && rm.cards.length > 0) {
                    return rm.cards;
                  }
                }
              }
            }
          }
        }
      }
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [pickedIds, setPickedIds] = useState<string[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`picked_students_class_${activeId}`);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // State សម្រាប់សិស្សដែលគ្រូបានហៅផ្ទាល់ (Teacher manually called)
  const [manualCalledIds, setManualCalledIds] = useState<string[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`manual_called_students_class_${activeId}`);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Tracks students who received points (> 0) in the current wheel round (used by Remove Called mode)
  const [scoredInRoundIds, setScoredInRoundIds] = useState<string[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`scored_in_round_class_${activeId}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Tracks 0-point called students who already received their second-chance turn in the current round
  const [secondChanceUsedIds, setSecondChanceUsedIds] = useState<string[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`second_chance_used_class_${activeId}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Tracks last called student's gender for smart alternating selection (ប្រុស <-> ស្រី)
  const [lastCalledGender, setLastCalledGenderState] = useState<WheelGender>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return null;
    try {
      const saved = localStorage.getItem(`last_called_gender_class_${activeId}`);
      return saved === 'ប្រុស' || saved === 'ស្រី' ? saved : null;
    } catch {
      return null;
    }
  });

  // Reload per-class wheel round tracking when switching classes
  useEffect(() => {
    if (!activeClassId) {
      setScoredInRoundIds([]);
      setSecondChanceUsedIds([]);
      setLastCalledGenderState(null);
      return;
    }
    try {
      const savedScored = localStorage.getItem(`scored_in_round_class_${activeClassId}`);
      setScoredInRoundIds(savedScored ? JSON.parse(savedScored) : []);
    } catch {
      setScoredInRoundIds([]);
    }
    try {
      const savedSecond = localStorage.getItem(`second_chance_used_class_${activeClassId}`);
      setSecondChanceUsedIds(savedSecond ? JSON.parse(savedSecond) : []);
    } catch {
      setSecondChanceUsedIds([]);
    }
    try {
      const savedGender = localStorage.getItem(`last_called_gender_class_${activeClassId}`);
      setLastCalledGenderState(savedGender === 'ប្រុស' || savedGender === 'ស្រី' ? savedGender : null);
    } catch {
      setLastCalledGenderState(null);
    }
  }, [activeClassId]);

  const [subjects, setSubjects] = useState<QuizSubject[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`subjects_class_${activeId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {}
    return [];
  });

  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return null;
    try {
      return localStorage.getItem(`active_subject_id_${activeId}`);
    } catch {
      return null;
    }
  });

  const [chapters, setChapters] = useState<QuizChapter[]>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return [];
    try {
      const saved = localStorage.getItem(`chapters_class_${activeId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
      const savedSub = localStorage.getItem(`subjects_class_${activeId}`);
      const savedSubId = localStorage.getItem(`active_subject_id_${activeId}`);
      if (savedSub) {
        const parsedSub = JSON.parse(savedSub) as QuizSubject[];
        const targetSub = parsedSub.find(s => s.id === savedSubId) || parsedSub[0];
        if (targetSub?.chapters) return targetSub.chapters;
      }
    } catch (e) {}
    return [];
  });

  const studentsRef = useRef(students);
  studentsRef.current = students;
  const pickedIdsRef = useRef(pickedIds);
  pickedIdsRef.current = pickedIds;
  const subjectsRef = useRef(subjects);
  subjectsRef.current = subjects;
  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;

  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => {
    const { activeClassId: activeId } = getInitialActiveTeacherAndClass();
    if (!activeId) return null;
    try {
      return localStorage.getItem(`active_room_id_${activeId}`);
    } catch {
      return null;
    }
  });

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [activeCardState, setActiveCardState] = useState<'answering' | 'revealed'>('answering');

  useEffect(() => {
    if (activeCardState !== 'answering') {
      setActiveCardState('answering');
    }
  }, [activeCardId]);

  const [isLessonModalOpen, setIsLessonModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [showAdminButton, setShowAdminButton] = useState(false);
  const [pendingResetRequestsCount, setPendingResetRequestsCount] = useState(0);
  const [cloudSessionNeedsReauth, setCloudSessionNeedsReauth] = useState(false);
  const [loginTriggerSeq, setLoginTriggerSeq] = useState(0);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [classModalState, setClassModalState] = useState<{
    isOpen: boolean;
    mode: 'add' | 'rename';
    classId?: string;
    currentName?: string;
  }>({
    isOpen: false,
    mode: 'add',
    classId: undefined,
    currentName: ''
  });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isGoogleSheetsModalOpen, setIsGoogleSheetsModalOpen] = useState(false);
  const [isSettingsDrawerOpen, setIsSettingsDrawerOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isMobileAuthDropdownOpen, setIsMobileAuthDropdownOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eduspin_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const handleToggleSidebarCollapsed = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('eduspin_sidebar_collapsed', next ? 'true' : 'false');
      } catch {}
      return next;
    });
  }, []);

  // Desktop / Tablet horizontal tab scrolling & mouse-drag support ("សូមអាចអូសបានផង ព្រោះពេលខ្លះផ្ទាំងអេក្រង់តូច... លើ ipad, laptop, pc")
  const desktopNavRef = useRef<HTMLElement>(null);
  const [canScrollNavLeft, setCanScrollNavLeft] = useState(false);
  const [canScrollNavRight, setCanScrollNavRight] = useState(false);
  const isDraggingNav = useRef(false);
  const navDragStartX = useRef(0);
  const navDragScrollLeft = useRef(0);
  const hasDraggedNavDistance = useRef(false);

  const checkNavScrollOverflow = useCallback(() => {
    const el = desktopNavRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollNavLeft(scrollLeft > 4);
    setCanScrollNavRight(scrollLeft < scrollWidth - clientWidth - 4);
  }, []);

  useEffect(() => {
    const el = desktopNavRef.current;
    if (!el) return;
    checkNavScrollOverflow();

    const handleScroll = () => checkNavScrollOverflow();
    el.addEventListener('scroll', handleScroll, { passive: true });

    // Window resize observer (safe fallback for older iOS Safari < 13.4)
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => checkNavScrollOverflow());
      resizeObserver.observe(el);
    } else {
      window.addEventListener('resize', handleScroll);
    }

    // Mousewheel vertical to horizontal
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 0.9;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      el.removeEventListener('scroll', handleScroll);
      el.removeEventListener('wheel', handleWheel);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', handleScroll);
      }
    };
  }, [checkNavScrollOverflow]);

  // Auto-scroll active tab into view when activeTab changes
  useEffect(() => {
    const el = desktopNavRef.current;
    if (!el) return;
    const activeEl = el.querySelector('[data-active="true"]') as HTMLElement | null;
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
    checkNavScrollOverflow();
  }, [activeTab, checkNavScrollOverflow]);

  const [googleSheetsCustomPayload, setGoogleSheetsCustomPayload] = useState<{
    classId?: string;
    className?: string;
    subjectId?: string;
    subjectName?: string;
    selectedMonth?: string;
    attendanceDate?: string;
    attendanceMap?: Record<string, 'present' | 'absent' | 'permission' | 'late'>;
    attendanceReasons?: Record<string, string>;
    students?: Student[];
    syncScores?: boolean;
    syncAttendance?: boolean;
    syncStatus?: boolean;
  } | null>(null);

  useEffect(() => {
    const handleOpenGoogleSheets = (e: Event) => {
      const customEvt = e as CustomEvent;
      if (customEvt.detail) {
        setGoogleSheetsCustomPayload(customEvt.detail);
      } else {
        setGoogleSheetsCustomPayload(null);
      }
      setIsGoogleSheetsModalOpen(true);
    };
    window.addEventListener('open-google-sheets-sync', handleOpenGoogleSheets);
    return () => window.removeEventListener('open-google-sheets-sync', handleOpenGoogleSheets);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  useEffect(() => {
    const handleAppToast = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        showToast(detail.message);
      }
    };
    window.addEventListener('app-toast', handleAppToast);
    return () => window.removeEventListener('app-toast', handleAppToast);
  }, [showToast]);

  const [teacher, setTeacher] = useState<TeacherAccount | null>(() => {
    const saved = localStorage.getItem('logged_in_teacher');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const savedId = String(parsed?.id || '');
        if (/^(email_|fb_|tg_)/.test(savedId)) {
          localStorage.removeItem('logged_in_teacher');
          return null;
        }
        return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return null;
  });

  // Admin status is checked after cloudSessionReadySeq is declared below so the bearer token is hydrated first.

  const sameAccountId = useCallback((a?: string | null, b?: string | null): boolean => {
    const na = String(a || '').trim().toLowerCase().replace(/^@/, '');
    const nb = String(b || '').trim().toLowerCase().replace(/^@/, '');
    return Boolean(na && nb && na === nb);
  }, []);

  const [firebaseUid, setFirebaseUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  // Keep teacher session in sync with Firebase Auth using authoritative user.uid
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUid(user?.uid || null);
      if (user) {
        if (getCloudSessionToken() && getCloudSessionToken() === user.uid) return;
        try {
          const existingRaw = localStorage.getItem('logged_in_teacher');
          if (existingRaw) {
            const existingParsed = JSON.parse(existingRaw);
            if (existingParsed?.id === user.uid) return;
          }
        } catch {}
        const email = user.email || '';
        setTeacher(prev => {
          if (prev && prev.id === user.uid) return prev;
          const incomingData: TeacherAccount = {
            id: user.uid,
            name: user.displayName || (email ? `លោកគ្រូ (${email.split('@')[0]})` : 'លោកគ្រូ/អ្នកគ្រូ'),
            schoolName: '',
            username: email ? email.split('@')[0] : user.uid.slice(0, 8),
            email: email || undefined,
            avatarUrl: user.photoURL || undefined,
            authProvider: 'google'
          };
          try {
            localStorage.setItem('logged_in_teacher', JSON.stringify(incomingData));
          } catch {}
          return incomingData;
        });
      }
    });
    return () => unsub();
  }, []);

  const lastSubjectsStrRef = useRef<string>('');
  const lastChaptersStrRef = useRef<string>('');
  const lastCardsStrRef = useRef<string>('');
  const activeSubjectIdRef = useRef<string | null>(activeSubjectId);
  const activeRoomIdRef = useRef<string | null>(activeRoomId);
  const lastPickedStrRef = useRef<string>('');
  const activeCardIdRef = useRef<string | null>(activeCardId);
  const activeCardStateRef = useRef<'answering' | 'revealed'>(activeCardState);

  const lastSyncedQuizRef = useRef<{
    activeCardId: string | null;
    activeRoomId: string | null;
    activeTab: string;
    activeCardState: 'answering' | 'revealed';
    activeCardIdOfCard: string | null;
    activeSubjectId: string | null;
    subjectsStr: string;
    pickedIdsStr: string;
  }>({
    activeCardId: null,
    activeRoomId: null,
    activeTab: 'wheel',
    activeCardState: 'answering',
    activeCardIdOfCard: null,
    activeSubjectId: null,
    subjectsStr: '',
    pickedIdsStr: '',
  });

  const lastWriteTimeRef = useRef<number>(0);
  const isRestoringBackupRef = useRef<boolean>(false);

  useEffect(() => {
    activeSubjectIdRef.current = activeSubjectId;
  }, [activeSubjectId]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    activeCardIdRef.current = activeCardId;
  }, [activeCardId]);

  useEffect(() => {
    activeCardStateRef.current = activeCardState;
  }, [activeCardState]);

  // Dark mode Sync effect
  useEffect(() => {
    localStorage.setItem('khmer_teacher_dark_mode', String(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const [draggedClassIndex, setDraggedClassIndex] = useState<number | null>(null);
  const [canDrag, setCanDrag] = useState<boolean>(false);

  const handleClassDragStart = (e: React.DragEvent, index: number) => {
    if (classes[index]?.isPinned) {
      e.preventDefault();
      return;
    }
    setDraggedClassIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleClassDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedClassIndex === null || draggedClassIndex === index) return;
    // Cannot reorder onto or from a pinned class
    if (classes[draggedClassIndex]?.isPinned || classes[index]?.isPinned) return;
    
    const updated = [...classes];
    const draggedItem = updated[draggedClassIndex];
    updated.splice(draggedClassIndex, 1);
    updated.splice(index, 0, draggedItem);
    
    const reordered = updated.map((c, idx) => ({ ...c, order: idx }));
    setDraggedClassIndex(index);
    setClasses(reordered);
  };

  const handleClassDragEnd = async () => {
    setDraggedClassIndex(null);
    setCanDrag(false);

    setClasses(prevClasses => {
      const finalizedClasses = prevClasses.map((c, idx) => ({ ...c, order: idx }));
      const currentTeacherId = teacher?.id || null;
      if (currentTeacherId) {
        localStorage.setItem(`khmer_teacher_classes_${currentTeacherId}`, JSON.stringify(finalizedClasses));
        (async () => {
          try {
            for (let i = 0; i < finalizedClasses.length; i++) {
              const cls = finalizedClasses[i];
              await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', cls.id), {
                order: i,
                isPinned: !!cls.isPinned
              }, { merge: true });
            }
          } catch (err) {
            console.error("Failed to save reordered classes to Firestore:", err);
          }
        })();
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(finalizedClasses));
      }
      return finalizedClasses;
    });
  };

  const handleTogglePinClass = async (e: React.MouseEvent, classId: string) => {
    e.stopPropagation();
    const targetClass = classes.find(c => c.id === classId);
    if (!targetClass) return;

    const newPinnedState = !targetClass.isPinned;

    setClasses(prevClasses => {
      const updated = prevClasses.map(c => 
        c.id === classId ? { ...c, isPinned: newPinnedState } : c
      );
      const finalizedClasses = sortClasses(updated);
      const currentTeacherId = teacher?.id || null;
      if (currentTeacherId) {
        localStorage.setItem(`khmer_teacher_classes_${currentTeacherId}`, JSON.stringify(finalizedClasses));
        (async () => {
          try {
            await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', classId), {
              isPinned: newPinnedState
            }, { merge: true });
          } catch (err) {
            console.error("Failed to save pinned class state to Firestore:", err);
          }
        })();
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(finalizedClasses));
      }
      return finalizedClasses;
    });
  };

  const handleMoveClass = async (e: React.MouseEvent, index: number, direction: 'left' | 'right') => {
    e.stopPropagation();
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= classes.length) return;
    // Strictly prevent moving if either the moving class or target position is pinned
    if (classes[index]?.isPinned || classes[targetIndex]?.isPinned) return;

    setClasses(prevClasses => {
      const updated = [...prevClasses];
      const temp = updated[index];
      updated[index] = updated[targetIndex];
      updated[targetIndex] = temp;

      const finalizedClasses = updated.map((c, idx) => ({ ...c, order: idx }));
      const currentTeacherId = teacher?.id || null;
      if (currentTeacherId) {
        localStorage.setItem(`khmer_teacher_classes_${currentTeacherId}`, JSON.stringify(finalizedClasses));
        (async () => {
          try {
            await Promise.all([
              safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', temp.id), {
                order: targetIndex
              }, { merge: true }),
              safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', updated[index].id), {
                order: index
              }, { merge: true })
            ]);
          } catch (err) {
            console.error("Failed to save reordered classes to Firestore:", err);
          }
        })();
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(finalizedClasses));
      }
      return finalizedClasses;
    });
  };

  // Real-Time Cross-Device Synchronization for Teacher Profile and Classes
  useEffect(() => {
    if (!teacher) {
      // Guest/logged-out mode: start completely empty unless user creates guest classes in this session
      const localClassesRaw = localStorage.getItem('khmer_guest_classes_v2');
      const deletedSet = getDeletedClassIds();
      let localParsed: ClassInfo[] = [];
      if (localClassesRaw) {
        try {
          const parsed = JSON.parse(localClassesRaw);
          if (Array.isArray(parsed)) {
            localParsed = parsed.filter((c: any) => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id)));
          }
        } catch {}
      }
      const sortedLocal = sortClasses(localParsed);
      localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(sortedLocal));
      setClasses(sortedLocal);
      setActiveClassId(curr => {
        if (curr && sortedLocal.some(c => c.id === curr)) return curr;
        const lastActive = localStorage.getItem('khmer_guest_active_class_id_v2');
        if (lastActive && sortedLocal.some(c => c.id === lastActive)) return lastActive;
        return sortedLocal[0]?.id || '';
      });
      setLoadingCloudData(false);
      return;
    }

    const authedUid = firebaseUid || auth.currentUser?.uid || null;
    if (!authedUid || authedUid !== teacher.id) {
      // Wait for Firebase Auth session (or re-login) before querying owner-isolated Firestore docs
      setLoadingCloudData(false);
      return;
    }

    let unsubTeacher: (() => void) | null = null;
    let unsubClasses: (() => void) | null = null;

    try {
      setLoadingCloudData(true);

      // 1. Real-time Teacher Profile sync across devices (preserve newer profile photo/logo)
      const teacherDocRef = doc(db, 'teachers', authedUid);
      unsubTeacher = safeOnSnapshot(teacherDocRef, (teacherSnap: any) => {
        if (teacherSnap && teacherSnap.exists && teacherSnap.exists()) {
          const cloudTeacher = teacherSnap.data() as TeacherAccount;
          if (cloudTeacher) {
            setTeacher(prev => {
              if (!prev) return cloudTeacher;
              const merged = mergeTeacherProfiles(prev, cloudTeacher);
              if (
                prev.schoolName === merged.schoolName &&
                prev.schoolLogoUrl === merged.schoolLogoUrl &&
                prev.name === merged.name &&
                prev.avatarUrl === merged.avatarUrl &&
                prev.subjects === merged.subjects &&
                prev.gender === merged.gender &&
                prev.id === merged.id
              ) {
                return prev;
              }
              try {
                localStorage.setItem('logged_in_teacher', JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
        }
      }, (err: any) => {
        console.warn("Notice: Cloud teacher profile sync deferred while offline:", err);
      });

      // Restore per-account snapshot only when completely offline with no active Cloud token
      if (!getCloudSessionToken() && typeof navigator !== 'undefined' && navigator.onLine === false) {
        restoreAccountLocalSnapshot(teacher.id, teacher.username, teacher.email);
      }
      migrateLegacyTeacherDataIfNeeded(teacher.id, teacher.username, teacher.email).then((legacyRes) => {
        if (legacyRes.migratedClasses.length > 0 && !isRestoringBackupRef.current) {
          const deletedSet = getDeletedClassIds(teacher.id);
          setClasses(prev => {
            const mergedMap = new Map<string, ClassInfo>();
            prev.filter(c => !isDemoClassObject(c) && !deletedSet.has(c.id)).forEach(c => mergedMap.set(c.id, c));
            legacyRes.migratedClasses.filter(c => !isDemoClassObject(c) && !deletedSet.has(c.id)).forEach(c => {
              if (!mergedMap.has(c.id)) {
                mergedMap.set(c.id, c);
              }
            });
            const mergedList = sortClasses(Array.from(mergedMap.values()));
            localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(mergedList));
            return mergedList;
          });
        }
      }).catch(() => {});

      // 2. Real-time Classes List sync across devices
      const classesCollRef = collection(db, 'teachers', teacher.id, 'classes');
      unsubClasses = safeOnSnapshot(classesCollRef, (classesSnap: any) => {
        if (!classesSnap || isRestoringBackupRef.current || isHydratingAccountRef.current || isApplyingRemoteSync()) return;

        let fetchedClasses: ClassInfo[] = [];
        const seenIds = new Set<string>();
        const deletedSet = getDeletedClassIds(teacher.id);

        classesSnap.forEach((docSnap: any) => {
          const clsData = docSnap.data();
          if (!clsData) return;
          const id = String(clsData.id || docSnap.id);

          if (clsData.isDeleted === true || deletedSet.has(id) || isDemoClassObject({ ...clsData, id })) {
            markClassAsDeleted(id, teacher.id);
            deletedSet.add(id);
            safeDeleteDoc(doc(db, 'teachers', teacher.id, 'classes', id)).catch(() => {});
            return;
          }

          if (clsData.name && String(clsData.name).trim() !== '') {
            if (!seenIds.has(id)) {
              seenIds.add(id);
              fetchedClasses.push({
                id: id,
                name: String(clsData.name).trim(),
                order: typeof clsData.order === 'number' ? clsData.order : 999,
                isPinned: clsData.isPinned !== false
              });
            }
          }
        });

        // Read strictly from this teacher's local cache (never from global guest key)
        const savedLocalRaw = localStorage.getItem(`khmer_teacher_classes_${teacher.id}`) 
          || (teacher.username ? localStorage.getItem(`khmer_teacher_classes_${teacher.username}`) : null);
        let localClassesList: ClassInfo[] = [];
        if (savedLocalRaw) {
          try {
            const parsedArr = JSON.parse(savedLocalRaw);
            if (Array.isArray(parsedArr)) {
              localClassesList = parsedArr.filter((c: any) => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id)));
            }
          } catch {}
        }

        // Also preserve live React classes already hydrated from Firebase Cloud
        const liveClassesList = latestCloudStateRef.current.classes.filter(
          (c) => c && c.id && !isDemoClassObject(c) && !deletedSet.has(String(c.id))
        );

        // Merge any valid teacher-local / Firebase Cloud classes into fetchedClasses if not deleted
        const mergedById = new Map<string, ClassInfo>();
        for (const cls of [...fetchedClasses, ...localClassesList, ...liveClassesList]) {
          if (cls && cls.id && !deletedSet.has(cls.id) && !isDemoClassObject(cls) && !mergedById.has(cls.id)) {
            mergedById.set(cls.id, cls);
          }
        }
        fetchedClasses = Array.from(mergedById.values());

        // Never let an empty secondary Firestore snapshot wipe live hydrated classes
        if (fetchedClasses.length === 0) {
          setLoadingCloudData(false);
          return;
        }

        // Sync valid classes to Firestore
        if (!isQuotaExceeded()) {
          for (const cls of fetchedClasses) {
            if (!deletedSet.has(cls.id) && !isDemoClassObject(cls)) {
              safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', cls.id), {
                id: cls.id,
                name: cls.name,
                order: cls.order ?? 0,
                isPinned: cls.isPinned !== false
              }, { merge: true }).catch(() => {});
            }
          }
        }

        const sortedCloudClasses = sortClasses(fetchedClasses);
        setClasses(prev => {
          const isSame = prev.length === sortedCloudClasses.length &&
            prev.every((c, i) => c.id === sortedCloudClasses[i].id && c.name === sortedCloudClasses[i].name && c.order === sortedCloudClasses[i].order && c.isPinned === sortedCloudClasses[i].isPinned);
          if (isSame) return prev;
          return sortedCloudClasses;
        });

        localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(sortedCloudClasses));
        saveAccountLocalSnapshot(teacher.id, teacher.username, teacher.email);

        if (sortedCloudClasses.length > 0) {
          setActiveClassId(curr => {
            if (curr && sortedCloudClasses.some(c => c.id === curr)) return curr;
            const lastActiveId = localStorage.getItem(`khmer_teacher_active_class_id_${teacher.id}`) || localStorage.getItem('khmer_teacher_active_class_id') || sortedCloudClasses[0].id;
            const exists = sortedCloudClasses.some(c => c.id === lastActiveId);
            return exists && lastActiveId ? lastActiveId : sortedCloudClasses[0].id;
          });
        }
        setLoadingCloudData(false);
      }, (err: any) => {
        console.warn('Notice: Operating with local class data while cloud sync is reconnecting:', err);
        const localClassesStr = localStorage.getItem(`khmer_teacher_classes_${teacher.id}`);
        if (localClassesStr) {
          try {
            const deletedSet = getDeletedClassIds(teacher.id);
            const parsedLocals = (JSON.parse(localClassesStr) as ClassInfo[])
              .filter(c => c && c.name && String(c.name).trim() !== '' && !isDemoClassObject(c) && !deletedSet.has(c.id));
            setClasses(sortClasses(parsedLocals));
          } catch {}
        }
        setLoadingCloudData(false);
      });

    } catch (err) {
      console.warn('Notice: Failed setting up real-time class listeners:', err);
      setLoadingCloudData(false);
    }

    return () => {
      if (typeof unsubTeacher === 'function') unsubTeacher();
      if (typeof unsubClasses === 'function') unsubClasses();
    };
  }, [teacher?.id, firebaseUid]);

  // Ref holding the latest live classroom state for non-blocking cloud sync and tab-close flush
  const latestCloudStateRef = useRef<{
    classes: ClassInfo[];
    activeClassId: string;
    students: Student[];
    subjects: QuizSubject[];
    chapters: QuizChapter[];
    cards: QuizCard[];
    pickedIds: string[];
    manualCalledIds: string[];
  }>({
    classes: [],
    activeClassId: '',
    students: [],
    subjects: [],
    chapters: [],
    cards: [],
    pickedIds: [],
    manualCalledIds: [],
  });
  latestCloudStateRef.current = {
    classes,
    activeClassId,
    students,
    subjects,
    chapters,
    cards,
    pickedIds,
    manualCalledIds,
  };

  // Helper to apply merged classes from cloud/local into React state immediately
  const applyMergedClassesToState = useCallback((accountId: string, mergedClasses: ClassInfo[]) => {
    if (!mergedClasses || mergedClasses.length === 0) return;
    const deletedSet = getDeletedClassIds(accountId);
    const cleaned = sortClasses(
      mergedClasses.filter(c => c && c.id && !isDemoClassObject(c) && !deletedSet.has(c.id))
    );
    if (cleaned.length === 0) return;
    setClasses(prev => {
      const map = new Map<string, ClassInfo>();
      prev.filter(c => c && c.id && !isDemoClassObject(c) && !deletedSet.has(c.id)).forEach(c => map.set(c.id, c));
      cleaned.forEach(c => map.set(c.id, c));
      const mergedList = sortClasses(Array.from(map.values()));
      localStorage.setItem(`khmer_teacher_classes_${accountId}`, JSON.stringify(mergedList));
      return mergedList;
    });
    let resolvedActiveId = latestCloudStateRef.current.activeClassId;
    if (!resolvedActiveId || !cleaned.some(c => c.id === resolvedActiveId)) {
      const lastActive = localStorage.getItem(`khmer_teacher_active_class_id_${accountId}`);
      resolvedActiveId = (lastActive && cleaned.some(c => c.id === lastActive)) ? lastActive : cleaned[0].id;
    }
    setActiveClassId(resolvedActiveId);

    // Immediately hydrate active class students/subjects/cards from freshly restored localStorage
    // even if activeClassId stayed the same across refresh or login
    if (resolvedActiveId) {
      try {
        const rawStudents = localStorage.getItem(`students_class_${resolvedActiveId}`);
        if (rawStudents) {
          const parsedStudents = JSON.parse(rawStudents);
          if (Array.isArray(parsedStudents)) {
            const delStudents = getDeletedStudentIds();
            const cleanStudents = parsedStudents.filter(
              (s: any) => s && s.id && !isDemoStudentObject(s) && !delStudents.has(String(s.id))
            );
            if (cleanStudents.length > 0) {
              studentsRef.current = cleanStudents;
              setStudents(cleanStudents);
            }
          }
        }
      } catch {}
    }
  }, []);

  const [cloudSessionReadySeq, setCloudSessionReadySeq] = useState(0);
  const [remoteSyncSubPanelRev, setRemoteSyncSubPanelRev] = useState(0);

  // Authoritative server-side Admin check: re-runs whenever the account changes or cloud session token finishes hydrating
  useEffect(() => {
    if (!teacher?.id) {
      setShowAdminButton(false);
      setCloudSessionNeedsReauth(false);
      setIsAdminModalOpen(false);
      return;
    }
    let cancelled = false;
    cloudGetAdminStatusWithAuthState()
      .then(({ status, data }) => {
        if (cancelled) return;
        if (status === 200 && data) {
          const verifiedAdmin = Boolean(data.isAdmin);
          setCloudSessionNeedsReauth(false);
          setShowAdminButton(verifiedAdmin);
          if (!verifiedAdmin) {
            setIsAdminModalOpen(false);
          }
          setTeacher((prev) => {
            if (!prev || prev.isAdmin === verifiedAdmin) return prev;
            const next = { ...prev, isAdmin: verifiedAdmin };
            try {
              localStorage.setItem('logged_in_teacher', JSON.stringify(next));
            } catch {}
            return next;
          });
        } else if (status === 401) {
          setShowAdminButton(false);
          setIsAdminModalOpen(false);
          setCloudSessionNeedsReauth(true);
        } else {
          setShowAdminButton(false);
          setIsAdminModalOpen(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShowAdminButton(false);
          setIsAdminModalOpen(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [teacher?.id, teacher?.isAdmin, cloudSessionReadySeq]);

  // Real-time pending password reset requests badge counter (strictly Admin-only)
  useEffect(() => {
    if (!teacher?.id || !showAdminButton || teacher.isAdmin !== true) {
      setPendingResetRequestsCount(0);
      return;
    }
    const unsubscribe = subscribeAdminPasswordResetRequests(
      (items) => {
        const pendingCount = items.filter((item) => item.status === 'pending').length;
        setPendingResetRequestsCount(pendingCount);
      },
      () => {
        setPendingResetRequestsCount(0);
      }
    );
    return () => unsubscribe();
  }, [teacher?.id, teacher?.isAdmin, showAdminButton]);
  const suppressNextAutoSaveRef = useRef(false);
  const isHydratingAccountRef = useRef(false);
  const activeUserIdRef = useRef<string>(teacher?.id || '');
  activeUserIdRef.current = teacher?.id || '';
  const realtimeSyncHandleRef = useRef<RealtimeAccountSyncHandle | null>(null);
  const storageSyncTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);

  const clearPendingSaveTimers = useCallback(() => {
    if (storageSyncTimerRef.current !== null) {
      window.clearTimeout(storageSyncTimerRef.current);
      storageSyncTimerRef.current = null;
    }
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  // Helper: apply an authoritative remote workspace update into live React state without echoing back
  const applyRemoteWorkspaceToLiveState = useCallback((account: TeacherAccount, workspace: any) => {
    if (!account?.id || !workspace || isRestoringBackupRef.current) return;
    const normAcc = account.id.trim().toLowerCase().replace(/^@/, '');
    if (activeUserIdRef.current && activeUserIdRef.current.trim().toLowerCase().replace(/^@/, '') !== normAcc) {
      return;
    }
    if (workspace.accountId && String(workspace.accountId).trim().toLowerCase().replace(/^@/, '') !== normAcc) {
      return;
    }
    suppressNextAutoSaveRef.current = true;
    const { classes: remoteClasses, subPanelTouched } = applyRemoteWorkspaceAuthoritative(account, workspace);

    if (workspace.teacherProfile && typeof workspace.teacherProfile === 'object') {
      const safeRemoteProfile = stripSensitiveAccountFields(workspace.teacherProfile);
      setTeacher((prev) => {
        if (!prev || !sameAccountId(prev.id, account.id)) return prev;
        const merged = mergeTeacherProfiles(prev, safeRemoteProfile);
        try {
          localStorage.setItem('logged_in_teacher', JSON.stringify(merged));
        } catch {}
        return merged;
      });
      // Apply synced preferences cleanly
      const prefs = safeRemoteProfile.preferences;
      if (prefs) {
        if (typeof prefs.darkMode === 'boolean') setIsDarkMode(prefs.darkMode);
        if (typeof prefs.soundEnabled === 'boolean') {
          setSoundEnabled(prefs.soundEnabled);
          setSoundOn(prefs.soundEnabled);
        }
        if (prefs.language === 'km' || prefs.language === 'en') {
          saveLanguage(prefs.language);
          setLanguage(prefs.language);
        }
        if (prefs.wheelDisplayMode === 'profile' || prefs.wheelDisplayMode === 'emoji') {
          setWheelDisplayMode(prefs.wheelDisplayMode);
        }
        if (prefs.quizLeftView === 'wheel' || prefs.quizLeftView === 'list') {
          setQuizLeftView(prefs.quizLeftView);
        }
      }
    }

    const currentActiveId = latestCloudStateRef.current.activeClassId;
    let targetClassId = currentActiveId;

    if (Array.isArray(remoteClasses) && remoteClasses.length > 0) {
      setClasses(remoteClasses);
      if (!currentActiveId || !remoteClasses.some((c) => c.id === currentActiveId)) {
        targetClassId = remoteClasses[0].id;
        setActiveClassId(targetClassId);
      }
    }

    const dump = workspace.storageDump && typeof workspace.storageDump === 'object' ? workspace.storageDump : {};
    if (targetClassId) {
      const remoteStudents = dump[`students_class_${targetClassId}`];
      if (Array.isArray(remoteStudents)) {
        if (remoteStudents.length > 0) {
          setStudents(remoteStudents);
        } else {
          // Never overwrite existing local/in-memory students with an empty remote array
          let hasLocalStudents = studentsRef.current.some((s) => !s.classId || s.classId === targetClassId);
          if (!hasLocalStudents) {
            try {
              const localRaw = localStorage.getItem(`students_class_${targetClassId}`);
              const parsed = localRaw ? JSON.parse(localRaw) : [];
              if (Array.isArray(parsed) && parsed.length > 0) {
                hasLocalStudents = true;
                setStudents(parsed.filter((s: any) => s && s.id && !isDemoStudentObject(s)));
              }
            } catch {}
          }
          if (!hasLocalStudents) {
            setStudents([]);
          }
        }
      }
      if (Array.isArray(dump[`subjects_class_${targetClassId}`])) {
        setSubjects(dump[`subjects_class_${targetClassId}`]);
      }
      if (Array.isArray(dump[`chapters_class_${targetClassId}`])) {
        setChapters(dump[`chapters_class_${targetClassId}`]);
      }
      if (Array.isArray(dump[`quiz_cards_class_${targetClassId}`])) {
        setCards(dump[`quiz_cards_class_${targetClassId}`]);
      }
      if (Array.isArray(dump[`picked_students_class_${targetClassId}`])) {
        setPickedIds(dump[`picked_students_class_${targetClassId}`]);
      }
      if (Array.isArray(dump[`manual_called_students_class_${targetClassId}`])) {
        setManualCalledIds(dump[`manual_called_students_class_${targetClassId}`]);
      }
    }

    if (subPanelTouched) {
      setRemoteSyncSubPanelRev((prev) => prev + 1);
    }

    window.setTimeout(() => {
      suppressNextAutoSaveRef.current = false;
    }, 650);
  }, [sameAccountId]);

  // Boot effect: Firebase Cloud-first session restore with safe localStorage preservation
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await syncAlreadySignedUpAccountsToCloud();
        if (cancelled) return;
        if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
          emitCloudSyncState('syncing');
        }
        const sessionRes = await cloudRestoreSession();
        if (cancelled || !sessionRes.ok || !sessionRes.account) {
          if (!cancelled) {
            // Keep any cached local teacher, classes, and students intact so a failed/offline
            // Cloud session check never wipes the user's roster to 0 students.
            try {
              const rawSaved = localStorage.getItem('logged_in_teacher');
              if (rawSaved) {
                const parsedSaved = JSON.parse(rawSaved);
                const savedId = String(parsedSaved?.id || '');
                const hasCachedClasses = Boolean(
                  savedId &&
                  (localStorage.getItem(`khmer_teacher_classes_${savedId}`) ||
                    localStorage.getItem('khmer_teacher_classes'))
                );
                if (!auth.currentUser) {
                  if (hasCachedClasses) {
                    // Preserve local data and prompt sign-in to resume Cloud sync
                    setCloudSessionNeedsReauth(true);
                    emitCloudSyncState(
                      'error',
                      sessionRes.error || 'Session expired — sign in to resume Cloud sync',
                      true
                    );
                  } else {
                    localStorage.removeItem('logged_in_teacher');
                    setTeacher(null);
                    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
                      emitCloudSyncState('synced');
                    }
                  }
                } else if (sessionRes.error) {
                  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
                  emitCloudSyncState(offline ? 'offline' : 'error', sessionRes.error, true);
                }
              } else if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
                emitCloudSyncState('synced');
              }
            } catch {
              if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
                emitCloudSyncState('synced');
              }
            }
          }
          return;
        }

        isHydratingAccountRef.current = true;
        suppressNextAutoSaveRef.current = true;
        const safeAccount = mergeTeacherProfiles(sessionRes.account, sessionRes.workspace?.teacherProfile);
        setActiveCachedUserId(safeAccount.id);
        activeUserIdRef.current = safeAccount.id;
        setCloudSessionNeedsReauth(false);
        // Authoritative server session ALWAYS wins over any stale/mismatched localStorage teacher entry
        setTeacher(prev => {
          const nextAccount =
            prev && sameAccountId(prev.id, safeAccount.id)
              ? mergeTeacherProfiles(prev, safeAccount)
              : safeAccount;
          try {
            localStorage.setItem('logged_in_teacher', JSON.stringify(nextAccount));
          } catch {}
          return nextAccount;
        });
        if (sessionRes.workspace && !isRestoringBackupRef.current) {
          if (hasPendingOfflineSync(safeAccount.id)) {
            const { mergedClasses } = applyCloudWorkspaceToLocal(safeAccount, sessionRes.workspace);
            if (mergedClasses.length > 0) {
              applyMergedClassesToState(safeAccount.id, mergedClasses);
            }
          } else {
            // Cloud is the primary source of truth on initial load
            applyRemoteWorkspaceToLiveState(safeAccount, sessionRes.workspace);
          }
        }
        emitCloudSyncState('synced');
        setCloudSessionReadySeq((s) => s + 1);
        window.setTimeout(() => {
          suppressNextAutoSaveRef.current = false;
          isHydratingAccountRef.current = false;
        }, 750);
      } catch (err) {
        console.warn('[Boot] Cloud session restore fallback:', err);
        if (!cancelled) {
          suppressNextAutoSaveRef.current = false;
          isHydratingAccountRef.current = false;
          emitCloudSyncState('offline');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyMergedClassesToState, applyRemoteWorkspaceToLiveState, sameAccountId]);

  // Signed-in teacher Cloud-first hydration: flush any queued offline edits, then fetch latest Firebase Cloud state exclusively for this userId before enabling auto-save
  useEffect(() => {
    if (!teacher?.id) {
      isHydratingAccountRef.current = false;
      return;
    }
    let cancelled = false;
    const currentTeacher = stripSensitiveAccountFields(teacher);
    setActiveCachedUserId(currentTeacher.id);
    activeUserIdRef.current = currentTeacher.id;

    // Hard safety guard so slow/offline Firebase calls can never trap the user behind the loading overlay
    const loadingSafetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setLoadingCloudData(false);
      }
    }, 5000);

    (async () => {
      isHydratingAccountRef.current = true;
      suppressNextAutoSaveRef.current = true;
      setLoadingCloudData(true);
      clearPendingSaveTimers();
      try {
        if (!getCloudSessionToken()) {
          // Attempt silent session restore from Firebase Cloud first
          const sessionRes = await cloudRestoreSession();
          if (cancelled || !sameAccountId(activeUserIdRef.current, currentTeacher.id)) return;
          if (sessionRes.ok && sessionRes.account && sameAccountId(sessionRes.account.id, currentTeacher.id)) {
            const mergedAcc = mergeTeacherProfiles(
              currentTeacher,
              mergeTeacherProfiles(sessionRes.account, sessionRes.workspace?.teacherProfile)
            );
            setCloudSessionNeedsReauth(false);
            setTeacher((prev) => {
              if (!prev || !sameAccountId(prev.id, currentTeacher.id)) return prev;
              const next = mergeTeacherProfiles(prev, mergedAcc);
              try {
                localStorage.setItem('logged_in_teacher', JSON.stringify(next));
              } catch {}
              return next;
            });

            if (hasPendingOfflineSync(mergedAcc.id)) {
              const flushRes = await flushOfflineSyncQueue(mergedAcc, latestCloudStateRef.current);
              if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id) && flushRes.workspace && !isRestoringBackupRef.current) {
                applyRemoteWorkspaceToLiveState(mergedAcc, flushRes.workspace);
              }
            } else if (sessionRes.workspace && !isRestoringBackupRef.current) {
              applyRemoteWorkspaceToLiveState(mergedAcc, sessionRes.workspace);
            }
            if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id)) {
              emitCloudSyncState('synced');
              setCloudSessionReadySeq((s) => s + 1);
            }
            return;
          }

          // For already-signed-in OAuth or previously local-only accounts without a cloud token yet, sync strictly from server without sweeping leftover browser keys
          const syncRes = await cloudOAuthSyncAccount(currentTeacher, latestCloudStateRef.current);
          if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id)) {
            if (syncRes.ok && syncRes.account) {
              setCloudSessionNeedsReauth(false);
              const mergedAcc = mergeTeacherProfiles(
                currentTeacher,
                mergeTeacherProfiles(syncRes.account, syncRes.workspace?.teacherProfile)
              );
              setTeacher((prev) => {
                if (!prev || !sameAccountId(prev.id, currentTeacher.id)) return prev;
                const next = mergeTeacherProfiles(prev, mergedAcc);
                try {
                  localStorage.setItem('logged_in_teacher', JSON.stringify(next));
                } catch {}
                return next;
              });
              if (syncRes.workspace && !isRestoringBackupRef.current) {
                applyRemoteWorkspaceToLiveState(mergedAcc, syncRes.workspace);
              }
              emitCloudSyncState('synced');
            } else {
              setCloudSessionNeedsReauth(true);
              emitCloudSyncState('error', syncRes.error || 'សូមចូលគណនីឡើងវិញដើម្បីភ្ជាប់ Cloud', true);
            }
            setCloudSessionReadySeq((s) => s + 1);
          }
        } else {
          // Already authenticated: flush offline queue for THIS user only, then fetch authoritative Cloud snapshot exclusively for THIS userId
          setCloudSessionNeedsReauth(false);
          if (hasPendingOfflineSync(currentTeacher.id)) {
            const flushRes = await flushOfflineSyncQueue(currentTeacher, latestCloudStateRef.current);
            if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id) && flushRes.workspace && !isRestoringBackupRef.current) {
              applyRemoteWorkspaceToLiveState(currentTeacher, flushRes.workspace);
              setCloudSessionReadySeq((s) => s + 1);
              return;
            }
          }

          const latestRes = await cloudLoadLatestWorkspace(currentTeacher.id, {
            sinceVersion: 0,
            showIndicator: true,
          });
          if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id) && latestRes.ok && latestRes.workspace && !isRestoringBackupRef.current) {
            const mergedAcc = mergeTeacherProfiles(currentTeacher, latestRes.workspace.teacherProfile);
            setTeacher((prev) => {
              if (!prev || !sameAccountId(prev.id, currentTeacher.id)) return prev;
              const next = mergeTeacherProfiles(prev, mergedAcc);
              try {
                localStorage.setItem('logged_in_teacher', JSON.stringify(next));
              } catch {}
              return next;
            });
            applyRemoteWorkspaceToLiveState(mergedAcc, latestRes.workspace);
          }
          if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id)) {
            setCloudSessionReadySeq((s) => s + 1);
          }
        }
      } catch (err) {
        console.warn('[CloudHydration] Fallback to local workspace:', err);
      } finally {
        window.clearTimeout(loadingSafetyTimer);
        if (!cancelled) {
          setLoadingCloudData(false);
        }
        window.setTimeout(() => {
          if (!cancelled && sameAccountId(activeUserIdRef.current, currentTeacher.id)) {
            suppressNextAutoSaveRef.current = false;
            isHydratingAccountRef.current = false;
          }
        }, 750);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(loadingSafetyTimer);
    };
  }, [teacher?.id, loginTriggerSeq, clearPendingSaveTimers, applyRemoteWorkspaceToLiveState, sameAccountId]);

  // Live Multi-Device Real-Time Sync (WebSocket + BroadcastChannel + Smart Version Polling across PC, Mac, iPad, iPhone, Android)
  useEffect(() => {
    if (!teacher?.id) {
      realtimeSyncHandleRef.current?.disconnect();
      realtimeSyncHandleRef.current = null;
      return;
    }

    const currentTeacher = stripSensitiveAccountFields(teacher);
    const handle = connectRealtimeAccountSync(currentTeacher.id, {
      onWorkspaceUpdated: (workspace) => {
        if (activeUserIdRef.current !== currentTeacher.id) return;
        applyRemoteWorkspaceToLiveState(currentTeacher, workspace);
      },
      onProfileUpdated: (remoteAccount) => {
        if (activeUserIdRef.current !== currentTeacher.id) return;
        const safeRemote = stripSensitiveAccountFields(remoteAccount);
        if (safeRemote.id && safeRemote.id !== currentTeacher.id) return;
        setTeacher((prev) => {
          if (!prev || prev.id !== currentTeacher.id) return prev;
          const merged = mergeTeacherProfiles(prev, safeRemote);
          try {
            localStorage.setItem('logged_in_teacher', JSON.stringify(merged));
          } catch {}
          return merged;
        });
      },
      onReconnectOrFocus: async () => {
        if (activeUserIdRef.current !== currentTeacher.id || isHydratingAccountRef.current) return;
        if (!getCloudSessionToken()) {
          const restored = await cloudRestoreSession();
          if (!restored.ok || !getCloudSessionToken()) return;
        }
        if (hasPendingOfflineSync(currentTeacher.id)) {
          const flushRes = await flushOfflineSyncQueue(currentTeacher, latestCloudStateRef.current);
          if (flushRes.ok && flushRes.workspace) {
            realtimeSyncHandleRef.current?.notifySameBrowserTabs(flushRes.workspace);
          }
        }
      },
      onLocalStorageMutated: () => {
        if (
          activeUserIdRef.current !== currentTeacher.id ||
          isHydratingAccountRef.current ||
          isRestoringBackupRef.current ||
          suppressNextAutoSaveRef.current ||
          isApplyingRemoteSync()
        ) {
          return;
        }
        if (storageSyncTimerRef.current !== null) {
          window.clearTimeout(storageSyncTimerRef.current);
        }
        storageSyncTimerRef.current = window.setTimeout(() => {
          storageSyncTimerRef.current = null;
          if (
            activeUserIdRef.current !== currentTeacher.id ||
            isHydratingAccountRef.current ||
            isRestoringBackupRef.current ||
            suppressNextAutoSaveRef.current ||
            isApplyingRemoteSync()
          ) {
            return;
          }
          if (!getCloudSessionToken()) {
            enqueueOfflineSync(currentTeacher.id, 'workspace', undefined, 'Session expired — please sign in again');
            return;
          }
          cloudSaveWorkspace(currentTeacher, latestCloudStateRef.current)
            .then((res) => {
              if (res.ok && res.workspace) {
                realtimeSyncHandleRef.current?.notifySameBrowserTabs(res.workspace);
              }
            })
            .catch(() => {});
        }, 400);
      },
    });

    realtimeSyncHandleRef.current = handle;

    const handleLocalDataChanged = () => {
      if (
        activeUserIdRef.current !== currentTeacher.id ||
        isHydratingAccountRef.current ||
        isRestoringBackupRef.current ||
        suppressNextAutoSaveRef.current ||
        isApplyingRemoteSync()
      ) {
        return;
      }
      if (storageSyncTimerRef.current !== null) {
        window.clearTimeout(storageSyncTimerRef.current);
      }
      storageSyncTimerRef.current = window.setTimeout(() => {
        storageSyncTimerRef.current = null;
        if (
          activeUserIdRef.current !== currentTeacher.id ||
          isHydratingAccountRef.current ||
          isRestoringBackupRef.current ||
          suppressNextAutoSaveRef.current ||
          isApplyingRemoteSync()
        ) {
          return;
        }
        const teacherWithPrefs: TeacherAccount = {
          ...currentTeacher,
          preferences: {
            ...(currentTeacher.preferences || {}),
            darkMode: localStorage.getItem('khmer_teacher_dark_mode') === 'true',
            soundEnabled: localStorage.getItem('khmer_app_sound_enabled') !== 'false',
            language: (localStorage.getItem('edu_spin_app_language') === 'en' ? 'en' : 'km') as 'km' | 'en',
            wheelDisplayMode: (localStorage.getItem('khmer_teacher_wheel_display_mode') === 'emoji' ? 'emoji' : 'profile') as 'profile' | 'emoji',
            quizLeftView: (localStorage.getItem('khmer_teacher_quiz_left_view') === 'list' ? 'list' : 'wheel') as 'wheel' | 'list',
          },
        };
        saveAccountLocalSnapshot(teacherWithPrefs.id, teacherWithPrefs.username, teacherWithPrefs.email);
        if (!getCloudSessionToken()) {
          enqueueOfflineSync(teacherWithPrefs.id, 'workspace', undefined, 'Session expired — please sign in again');
          return;
        }
        cloudSaveWorkspace(teacherWithPrefs, latestCloudStateRef.current)
          .then((res) => {
            if (res.ok && res.workspace) {
              realtimeSyncHandleRef.current?.notifySameBrowserTabs(res.workspace);
            }
          })
          .catch(() => {});
      }, 400);
    };
    window.addEventListener('eduspin-local-data-changed', handleLocalDataChanged);

    let notifiedAuthExpired = false;
    const handleAuthRequired = () => {
      if (notifiedAuthExpired || activeUserIdRef.current !== currentTeacher.id) return;
      notifiedAuthExpired = true;
      showToast(
        language === 'km'
          ? 'Session បានផុតកំណត់ — សូមចុច Retry Sync ឬចូលគណនីឡើងវិញដើម្បី Sync ទៅ Cloud'
          : 'Cloud session expired — click Retry Sync or sign in again to resume syncing'
      );
    };
    window.addEventListener('eduspin-auth-required', handleAuthRequired);

    return () => {
      window.removeEventListener('eduspin-local-data-changed', handleLocalDataChanged);
      window.removeEventListener('eduspin-auth-required', handleAuthRequired);
      if (storageSyncTimerRef.current !== null) {
        window.clearTimeout(storageSyncTimerRef.current);
        storageSyncTimerRef.current = null;
      }
      handle.disconnect();
      if (realtimeSyncHandleRef.current === handle) {
        realtimeSyncHandleRef.current = null;
      }
    };
  }, [teacher?.id, cloudSessionReadySeq, applyRemoteWorkspaceToLiveState]);

  // Fast real-time debounced auto-save (350ms) of all data, profile, settings & counts — strictly blocked while hydrating/switching accounts
  useEffect(() => {
    if (
      !teacher?.id ||
      activeUserIdRef.current !== teacher.id ||
      isHydratingAccountRef.current ||
      isRestoringBackupRef.current ||
      suppressNextAutoSaveRef.current ||
      isApplyingRemoteSync()
    ) {
      return;
    }
    const currentTeacher: TeacherAccount = {
      ...stripSensitiveAccountFields(teacher),
      preferences: {
        ...(teacher.preferences || {}),
        darkMode: isDarkMode,
        soundEnabled: soundOn,
        language,
        wheelDisplayMode,
        quizLeftView,
      },
    };
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (
        activeUserIdRef.current !== currentTeacher.id ||
        isHydratingAccountRef.current ||
        isRestoringBackupRef.current ||
        suppressNextAutoSaveRef.current ||
        isApplyingRemoteSync()
      ) {
        return;
      }
      saveAccountLocalSnapshot(currentTeacher.id, currentTeacher.username, currentTeacher.email);
      if (!getCloudSessionToken()) {
        enqueueOfflineSync(currentTeacher.id, 'workspace', undefined, 'Session expired — please sign in again');
        return;
      }
      cloudSaveWorkspace(currentTeacher, latestCloudStateRef.current)
        .then((res) => {
          if (res.ok && res.workspace) {
            realtimeSyncHandleRef.current?.notifySameBrowserTabs(res.workspace);
          }
        })
        .catch(() => {});
    }, 350);
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    teacher?.id,
    teacher?.name,
    teacher?.schoolName,
    teacher?.avatarUrl,
    teacher?.schoolLogoUrl,
    teacher?.subjects,
    teacher?.role,
    teacher?.gender,
    teacher?.profileUpdatedAt,
    isDarkMode,
    soundOn,
    language,
    wheelDisplayMode,
    quizLeftView,
    classes,
    activeClassId,
    students,
    subjects,
    chapters,
    cards,
    pickedIds,
    manualCalledIds,
  ]);

  // Flush save on page hide / tab close so no recent edits are lost
  useEffect(() => {
    if (!teacher?.id) return;
    const currentTeacher = stripSensitiveAccountFields(teacher);
    const flushNow = () => {
      if (
        activeUserIdRef.current !== currentTeacher.id ||
        isHydratingAccountRef.current ||
        isRestoringBackupRef.current ||
        suppressNextAutoSaveRef.current ||
        isApplyingRemoteSync()
      ) {
        return;
      }
      saveAccountLocalSnapshot(currentTeacher.id, currentTeacher.username, currentTeacher.email);
      if (!getCloudSessionToken()) {
        enqueueOfflineSync(currentTeacher.id, 'workspace', undefined, 'Session expired — please sign in again');
        return;
      }
      cloudSaveWorkspace(currentTeacher, latestCloudStateRef.current, { keepalive: true }).catch(() => {});
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [teacher?.id]);

  // Load students, cards, and picked status when activeClassId shifts
  useEffect(() => {
    if (!activeClassId || isRestoringBackupRef.current) return;
    if (getDeletedClassIds(teacher?.id).has(activeClassId) || isDemoClassObject({ id: activeClassId })) return;
    
    if (teacher) {
      localStorage.setItem(`khmer_teacher_active_class_id_${teacher.id}`, activeClassId);
    } else {
      localStorage.setItem('khmer_guest_active_class_id_v2', activeClassId);
    }

    if (!teacher) {
      if (activeClassId) {
        const localSubStr = localStorage.getItem(`subjects_class_${activeClassId}`);
        const localCardsStr = localStorage.getItem(`quiz_cards_class_${activeClassId}`);
        const localStudentsStr = localStorage.getItem(`students_class_${activeClassId}`);
        const localPickedStr = localStorage.getItem(`picked_students_class_${activeClassId}`);
        const localSubjectId = localStorage.getItem(`active_subject_id_${activeClassId}`);
        const localRoomId = localStorage.getItem(`active_room_id_${activeClassId}`);

        let loadedSub: QuizSubject[] = [];
        if (localSubStr) {
          try { loadedSub = JSON.parse(localSubStr); } catch {}
        }
        if (loadedSub.length === 0) {
          const mig = getMigratedSubjects([]);
          loadedSub = mig.subjects;
        }
        setSubjects(loadedSub);
        const subId = localSubjectId || loadedSub[0]?.id || null;
        setActiveSubjectId(subId);
        const activeSub = loadedSub.find(s => s.id === subId) || loadedSub[0];
        const loadedChaps = activeSub?.chapters || [];
        setChapters(loadedChaps);
        const rmId = localRoomId || loadedChaps[0]?.rooms[0]?.id || null;
        setActiveRoomId(rmId);

        let loadedCards: QuizCard[] = [];
        if (localCardsStr) {
          try {
            const parsed = JSON.parse(localCardsStr);
            if (Array.isArray(parsed)) loadedCards = parsed;
          } catch {}
        }
        if (loadedCards.length === 0 && rmId) {
          for (const ch of loadedChaps) {
            const rm = ch.rooms?.find((r: any) => r.id === rmId);
            if (rm && Array.isArray(rm.cards) && rm.cards.length > 0) {
              loadedCards = rm.cards;
              break;
            }
          }
        }
        setCards(loadedCards);

        if (localStudentsStr) {
          try { 
            const parsed = JSON.parse(localStudentsStr);
            if (Array.isArray(parsed)) {
              setStudents(parsed.filter((s: any) => s && !isDemoStudentObject(s)));
            } else {
              setStudents([]);
            }
          } catch {
            setStudents([]);
          }
        } else {
          setStudents([]);
        }
        if (localPickedStr) {
          try { setPickedIds(JSON.parse(localPickedStr)); } catch {}
        }
        lastLoadedClassId.current = activeClassId;
      }
      return;
    }

    const authedUid = firebaseUid || auth.currentUser?.uid || null;
    if (!authedUid || authedUid !== teacher.id) {
      setLoadingCloudData(false);
      return;
    }

    const loadClassDetails = async () => {
      try {
        if (isRestoringBackupRef.current || getDeletedClassIds(teacher.id).has(activeClassId) || isDemoClassObject({ id: activeClassId })) {
          return;
        }
        setLoadingCloudData(true);
        
        // 1. Fetch class doc
        const classDocRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId);
        const classSnap = await safeGetDoc(classDocRef);
        
        let loadedSubjects: QuizSubject[] = [];
        let loadedActiveSubjectId: string | null = null;
        let loadedChapters: QuizChapter[] = [];
        let loadedActiveRoomId: string | null = null;

        if (classSnap.exists()) {
          const classData = classSnap.data();
          if (classData.isDeleted === true || getDeletedClassIds(teacher.id).has(activeClassId)) {
            setLoadingCloudData(false);
            return;
          }
          if (classData.subjects && classData.subjects.length > 0) {
            loadedSubjects = classData.subjects;
            loadedActiveSubjectId = classData.activeSubjectId || (loadedSubjects[0]?.id || null);
          } else {
            let tempChapters: QuizChapter[] = [];
            if (classData.chapters && classData.chapters.length > 0) {
              tempChapters = classData.chapters;
            } else if (classData.rooms && classData.rooms.length > 0) {
              tempChapters = [{
                id: `chapter-default-${Date.now()}`,
                name: 'ជំពូកទី១',
                rooms: classData.rooms,
                createdAt: Date.now()
              }];
            } else {
              const legacyCards = classData.cards || [];
              const legacyPicked = classData.pickedIds || [];
              const defaultRoom: QuizRoom = {
                id: `room-default-${Date.now()}`,
                name: 'មេរៀនទី១',
                cards: legacyCards,
                pickedIds: legacyPicked,
                createdAt: Date.now()
              };
              tempChapters = [{
                id: `chapter-default-${Date.now()}`,
                name: 'ជំពូកទី១',
                rooms: [defaultRoom],
                createdAt: Date.now()
              }];
            }
            
            const migration = getMigratedSubjects(tempChapters);
            loadedSubjects = migration.subjects;
            loadedActiveSubjectId = migration.activeSubjectId;
            
            await safeSetDoc(classDocRef, {
              subjects: loadedSubjects,
              activeSubjectId: loadedActiveSubjectId
            }, { merge: true });
          }
          loadedActiveRoomId = classData.activeRoomId || null;
        } else {
          const isClassInList = classes.some(c => c.id === activeClassId);
          if (!isClassInList || getDeletedClassIds(teacher.id).has(activeClassId)) {
            setLoadingCloudData(false);
            return;
          }

          const localSubjectsStr = localStorage.getItem(`subjects_class_${activeClassId}`);
          if (localSubjectsStr) {
            try {
              loadedSubjects = JSON.parse(localSubjectsStr);
              loadedActiveSubjectId = localStorage.getItem(`active_subject_id_${activeClassId}`) || (loadedSubjects[0]?.id || null);
              loadedActiveRoomId = localStorage.getItem(`active_room_id_${activeClassId}`);
            } catch (err) {
              console.error('Failed to parse local subjects fallback:', err);
              const migration = getMigratedSubjects([]);
              loadedSubjects = migration.subjects;
              loadedActiveSubjectId = migration.activeSubjectId;
            }
          } else {
            const migration = getMigratedSubjects([]);
            loadedSubjects = migration.subjects;
            loadedActiveSubjectId = migration.activeSubjectId;
          }
          
          const localClassObj = classes.find(c => c.id === activeClassId);
          const classNameToSave = localClassObj?.name || 'ថ្នាក់ថ្មី';
          
          await safeSetDoc(classDocRef, {
            id: activeClassId,
            name: classNameToSave,
            subjects: loadedSubjects,
            activeSubjectId: loadedActiveSubjectId,
            activeRoomId: loadedActiveRoomId,
            createdAt: new Date().toISOString()
          }, { merge: true });
        }

        const activeSub = loadedSubjects.find(s => s.id === loadedActiveSubjectId) || loadedSubjects[0];
        loadedChapters = activeSub?.chapters || [];

        let activeRoom: QuizRoom | undefined;
        for (const ch of loadedChapters) {
          activeRoom = ch.rooms.find(r => r.id === loadedActiveRoomId);
          if (activeRoom) break;
        }
        if (!activeRoom && loadedChapters.length > 0) {
          activeRoom = loadedChapters[0].rooms[0];
          loadedActiveRoomId = activeRoom?.id || null;
        }

        setSubjects(loadedSubjects);
        setActiveSubjectId(loadedActiveSubjectId);
        setChapters(loadedChapters);
        setActiveRoomId(loadedActiveRoomId);

        let resolvedCards: QuizCard[] = activeRoom?.cards || [];
        if ((!resolvedCards || resolvedCards.length === 0) && classSnap.exists()) {
          const classData = classSnap.data();
          if (Array.isArray(classData.cards) && classData.cards.length > 0) {
            resolvedCards = classData.cards;
            if (activeRoom) activeRoom.cards = resolvedCards;
          }
        }
        const localCardsStr = localStorage.getItem(`quiz_cards_class_${activeClassId}`);
        if ((!resolvedCards || resolvedCards.length === 0) && localCardsStr) {
          try {
            const parsedLocals = JSON.parse(localCardsStr);
            if (Array.isArray(parsedLocals) && parsedLocals.length > 0) {
              resolvedCards = parsedLocals;
              if (activeRoom) {
                activeRoom.cards = resolvedCards;
              }
            }
          } catch {}
        }

        setCards(resolvedCards);
        setPickedIds(activeRoom?.pickedIds || []);
        lastLoadedClassId.current = activeClassId;

        localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(loadedSubjects));
        localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(loadedChapters));
        if (loadedActiveSubjectId) {
          localStorage.setItem(`active_subject_id_${activeClassId}`, loadedActiveSubjectId);
        }
        if (loadedActiveRoomId) {
          localStorage.setItem(`active_room_id_${activeClassId}`, loadedActiveRoomId);
        }
        localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(resolvedCards));
        localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(activeRoom?.pickedIds || []));

        if (classSnap.exists()) {
          const cData = classSnap.data();
          if (Array.isArray(cData.exams) && cData.exams.length > 0) {
            localStorage.setItem(`khmer_exams_${activeClassId}`, JSON.stringify(cData.exams));
          }
        }

        // 2. Fetch students
        const studentsCollRef = collection(db, 'teachers', teacher.id, 'classes', activeClassId, 'students');
        const studentsSnap = await safeGetDocs(studentsCollRef);
        
        const activeCls = classes.find(c => c.id === activeClassId);
        const activeClassName = activeCls?.name;
        const deletedStudentsSet = getDeletedStudentIds();

        let loadedStudents: Student[] = [];

        studentsSnap.forEach(docSnap => {
          const data = docSnap.data() as Student;
          if (!data || !data.id) return;
          if (isDemoStudentObject(data) || deletedStudentsSet.has(data.id)) {
            safeDeleteDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'students', data.id)).catch(() => {});
            return;
          }
          if (isStudentInClass(data, activeClassId, activeClassName)) {
            loadedStudents.push(data.classId ? data : { ...data, classId: activeClassId });
          }
        });

        const localStudentsStr = localStorage.getItem(`students_class_${activeClassId}`);
        if (localStudentsStr) {
          try {
            const parsedLocals = JSON.parse(localStudentsStr) as Student[];
            if (Array.isArray(parsedLocals)) {
              for (const std of parsedLocals) {
                if (std && std.id && !isDemoStudentObject(std) && !deletedStudentsSet.has(std.id)) {
                  // Key is already scoped to activeClassId, so retain valid local students even if legacy classId differs
                  const normalizedLocal: Student = std.classId === activeClassId ? std : { ...std, classId: activeClassId };
                  const matchIdx = loadedStudents.findIndex(s => s.id === normalizedLocal.id || (s.name && normalizedLocal.name && s.name.trim() === normalizedLocal.name.trim()));
                  if (matchIdx >= 0) {
                    const match = loadedStudents[matchIdx];
                    const locTs = Number(normalizedLocal.updatedAt || 0);
                    const fsTs = Number(match.updatedAt || 0);
                    if (locTs >= fsTs && locTs > 0) {
                      loadedStudents[matchIdx] = {
                        ...match,
                        ...normalizedLocal,
                        avatarUrl: normalizedLocal.avatarUrl !== undefined ? normalizedLocal.avatarUrl : match.avatarUrl,
                        score: Math.max(Number(match.score || 0), Number(normalizedLocal.score || 0)),
                      };
                    } else {
                      loadedStudents[matchIdx] = {
                        ...normalizedLocal,
                        ...match,
                        avatarUrl: match.avatarUrl || normalizedLocal.avatarUrl,
                        studentId: match.studentId || normalizedLocal.studentId,
                        dateOfBirth: match.dateOfBirth || normalizedLocal.dateOfBirth,
                        phoneNumber: match.phoneNumber || normalizedLocal.phoneNumber,
                        notes: match.notes || normalizedLocal.notes,
                        monthlyScores: (match.monthlyScores && Object.keys(match.monthlyScores).length > 0) ? match.monthlyScores : normalizedLocal.monthlyScores,
                        score: Math.max(Number(match.score || 0), Number(normalizedLocal.score || 0)),
                      };
                    }
                  } else {
                    loadedStudents.push(normalizedLocal);
                  }
                }
              }
            }
          } catch {}
        }

        // Never overwrite non-empty in-memory students for this class if Cloud returned empty/failed
        if (loadedStudents.length === 0 && studentsRef.current.length > 0) {
          const sameClassExisting = studentsRef.current.filter(
            (s) => s && s.id && !isDemoStudentObject(s) && !deletedStudentsSet.has(s.id) && (!s.classId || s.classId === activeClassId)
          );
          if (sameClassExisting.length > 0) {
            loadedStudents = sameClassExisting;
          }
        }
        
        studentsRef.current = loadedStudents;
        setStudents(loadedStudents);
        if (activeClassId) {
          localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(loadedSubjects));
          localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(loadedChapters));
          if (loadedActiveSubjectId) {
            localStorage.setItem(`active_subject_id_${activeClassId}`, loadedActiveSubjectId);
          }
          if (loadedActiveRoomId) {
            localStorage.setItem(`active_room_id_${activeClassId}`, loadedActiveRoomId);
          }
          if (loadedStudents.length > 0 || !localStudentsStr) {
            localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(loadedStudents));
          }
        }
        lastLoadedClassId.current = activeClassId;
      } catch (err: any) {
        console.warn(`[CloudSync] Failed to load class details from Firestore [${err?.code || 'unknown'}], preserving local data:`, err?.message || err);
      } finally {
        setLoadingCloudData(false);
      }
    };

    loadClassDetails();
  }, [activeClassId, teacher?.id, firebaseUid]);

  // Real-time Student Synchronization across all devices (logged-in user only)
  useEffect(() => {
    const effectiveTeacherId = teacher?.id;
    const authedUid = firebaseUid || auth.currentUser?.uid || null;
    if (!activeClassId || !effectiveTeacherId || !authedUid || authedUid !== effectiveTeacherId || isRestoringBackupRef.current) return;
    if (getDeletedClassIds(teacher?.id).has(activeClassId) || isDemoClassObject({ id: activeClassId })) return;

    const studentsCollRef = collection(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students');
    const unsubscribe = safeOnSnapshot(studentsCollRef, (snapshot: any) => {
      if (isRestoringBackupRef.current || isHydratingAccountRef.current || getDeletedClassIds(teacher?.id).has(activeClassId) || isDemoClassObject({ id: activeClassId })) {
        return;
      }
      const deletedStudentsSet = getDeletedStudentIds();

      if (snapshot.empty) {
        const localRaw = localStorage.getItem(`students_class_${activeClassId}`);
        if (localRaw) {
          try {
            const parsed = JSON.parse(localRaw);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((s: any) => s && s.id && !isDemoStudentObject(s) && !deletedStudentsSet.has(s.id));
              if (filtered.length > 0) {
                studentsRef.current = filtered;
                setStudents(filtered);
                for (const s of filtered) {
                  safeSetDoc(doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', s.id), s, { merge: true }).catch(() => {});
                }
                return;
              }
            }
          } catch {}
        }
        // Preserve live in-memory students for this class if subcollection is empty (e.g. hydrated from workspace chunks)
        const liveSameClass = studentsRef.current.filter(
          (s) => s && s.id && !isDemoStudentObject(s) && !deletedStudentsSet.has(s.id) && (!s.classId || s.classId === activeClassId)
        );
        if (liveSameClass.length > 0) {
          return;
        }
        setStudents([]);
        return;
      }

      let loadedStudents: Student[] = [];
      snapshot.forEach((docSnap: any) => {
        const raw = docSnap.data() as Student;
        if (!raw) return;
        const data: Student = { ...raw, id: raw.id || docSnap.id };
        if (!data.id) return;
        if (isDemoStudentObject(data) || deletedStudentsSet.has(data.id)) {
          safeDeleteDoc(doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', data.id)).catch(() => {});
          return;
        }
        loadedStudents.push(data.classId ? data : { ...data, classId: activeClassId });
      });

      // Merge with existing local/cloud students so stale docs never erase newer student avatars or profiles
      try {
        const localRaw = localStorage.getItem(`students_class_${activeClassId}`);
        if (localRaw) {
          const parsedLocals = JSON.parse(localRaw) as Student[];
          if (Array.isArray(parsedLocals)) {
            for (const loc of parsedLocals) {
              if (!loc || !loc.id || isDemoStudentObject(loc) || deletedStudentsSet.has(loc.id)) continue;
              const idx = loadedStudents.findIndex(s => s.id === loc.id);
              if (idx >= 0) {
                const fsStd = loadedStudents[idx];
                const locTs = Number(loc.updatedAt || 0);
                const fsTs = Number(fsStd.updatedAt || 0);
                if (locTs >= fsTs && locTs > 0) {
                  loadedStudents[idx] = {
                    ...fsStd,
                    ...loc,
                    avatarUrl: loc.avatarUrl !== undefined ? loc.avatarUrl : fsStd.avatarUrl,
                    score: Math.max(Number(fsStd.score || 0), Number(loc.score || 0)),
                  };
                } else {
                  loadedStudents[idx] = {
                    ...loc,
                    ...fsStd,
                    avatarUrl: fsStd.avatarUrl || loc.avatarUrl,
                    studentId: fsStd.studentId || loc.studentId,
                    dateOfBirth: fsStd.dateOfBirth || loc.dateOfBirth,
                    phoneNumber: fsStd.phoneNumber || loc.phoneNumber,
                    notes: fsStd.notes || loc.notes,
                    score: Math.max(Number(fsStd.score || 0), Number(loc.score || 0)),
                  };
                }
              } else {
                loadedStudents.push(loc.classId ? loc : { ...loc, classId: activeClassId });
              }
            }
          }
        }
      } catch {}

      studentsRef.current = loadedStudents;
      setStudents(loadedStudents);
      localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(loadedStudents));
    }, (err: any) => {
      console.warn(`[CloudSync] Students snapshot fallback to local data [${err?.code || 'unknown'}]:`, err?.message || err);
    });

    return () => unsubscribe();
  }, [activeClassId, teacher?.id, firebaseUid]);

  // Real-time Class Document Synchronization (Subjects, Rooms, Quiz Cards, Picked IDs) across devices
  useEffect(() => {
    const authedUid = firebaseUid || auth.currentUser?.uid || null;
    if (!activeClassId || !teacher?.id || !authedUid || authedUid !== teacher.id) return;

    const classDocRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId);
    const unsubscribe = safeOnSnapshot(classDocRef, (snap: any) => {
      if (!snap || !snap.exists()) return;
      const classData = snap.data();
      if (!classData) return;

      // 1. Subjects and Rooms
      if (Array.isArray(classData.subjects) && classData.subjects.length > 0) {
        const incomingSubjectsStr = JSON.stringify(classData.subjects);
        if (incomingSubjectsStr !== lastSubjectsStrRef.current) {
          lastSubjectsStrRef.current = incomingSubjectsStr;
          setSubjects(classData.subjects);
          localStorage.setItem(`subjects_class_${activeClassId}`, incomingSubjectsStr);

          // Update active subject and chapters
          const activeSubId = classData.activeSubjectId || activeSubjectIdRef.current || classData.subjects[0].id;
          if (activeSubId !== activeSubjectIdRef.current) {
            activeSubjectIdRef.current = activeSubId;
            setActiveSubjectId(activeSubId);
            localStorage.setItem(`active_subject_id_${activeClassId}`, activeSubId);
          }

          const currentSub = classData.subjects.find((s: QuizSubject) => s.id === activeSubId) || classData.subjects[0];
          const currChapters = currentSub?.chapters || [];
          const incomingChaptersStr = JSON.stringify(currChapters);
          if (incomingChaptersStr !== lastChaptersStrRef.current) {
            lastChaptersStrRef.current = incomingChaptersStr;
            setChapters(currChapters);
            localStorage.setItem(`chapters_class_${activeClassId}`, incomingChaptersStr);
          }

          // Find active room
          const targetRoomId = classData.activeRoomId || activeRoomIdRef.current;
          let targetRoom: QuizRoom | undefined;
          for (const ch of currChapters) {
            targetRoom = ch.rooms.find(r => r.id === targetRoomId);
            if (targetRoom) break;
          }
          if (!targetRoom && currChapters.length > 0 && currChapters[0].rooms.length > 0) {
            targetRoom = currChapters[0].rooms[0];
          }

          if (targetRoom) {
            if (targetRoom.id !== activeRoomIdRef.current) {
              activeRoomIdRef.current = targetRoom.id;
              setActiveRoomId(targetRoom.id);
              localStorage.setItem(`active_room_id_${activeClassId}`, targetRoom.id);
            }
            let roomCards = targetRoom.cards || [];
            if (roomCards.length === 0 && Array.isArray(classData.cards) && classData.cards.length > 0) {
              roomCards = classData.cards;
            }
            if (roomCards.length === 0) {
              const localCardsStr = localStorage.getItem(`quiz_cards_class_${activeClassId}`);
              if (localCardsStr) {
                try {
                  const parsedLocal = JSON.parse(localCardsStr);
                  if (Array.isArray(parsedLocal) && parsedLocal.length > 0) {
                    roomCards = parsedLocal;
                  }
                } catch {}
              }
            }
            
            const incomingCardsStr = JSON.stringify(roomCards);
            if (incomingCardsStr !== lastCardsStrRef.current) {
              lastCardsStrRef.current = incomingCardsStr;
              setCards(roomCards);
              localStorage.setItem(`quiz_cards_class_${activeClassId}`, incomingCardsStr);
            }

            const roomPickedIds = targetRoom.pickedIds || classData.pickedIds || [];
            const incomingRoomPickedStr = JSON.stringify(roomPickedIds);
            if (incomingRoomPickedStr !== lastPickedStrRef.current) {
              lastPickedStrRef.current = incomingRoomPickedStr;
              setPickedIds(roomPickedIds);
              localStorage.setItem(`picked_students_class_${activeClassId}`, incomingRoomPickedStr);
            }
          }
        }
      }

      // 2. Picked IDs on the wheel/quiz (when someone calls a student or spins)
      if (Array.isArray(classData.pickedIds)) {
        const incomingPickedStr = JSON.stringify(classData.pickedIds);
        if (incomingPickedStr !== lastPickedStrRef.current) {
          lastPickedStrRef.current = incomingPickedStr;
          setPickedIds(classData.pickedIds);
          localStorage.setItem(`picked_students_class_${activeClassId}`, incomingPickedStr);
        }
      }

      // 3. Active card & card state (answering/revealed)
      if (classData.activeCardId !== undefined && classData.activeCardId !== activeCardIdRef.current) {
        activeCardIdRef.current = classData.activeCardId;
        setActiveCardId(classData.activeCardId);
      }
      if (classData.activeCardState && classData.activeCardState !== activeCardStateRef.current) {
        activeCardStateRef.current = classData.activeCardState;
        setActiveCardState(classData.activeCardState);
      }

      // Update ref to prevent infinite loop feedback
      lastSyncedQuizRef.current = {
        activeCardId: classData.activeCardId || null,
        activeRoomId: classData.activeRoomId || null,
        activeTab: classData.activeTab || 'wheel',
        activeCardState: classData.activeCardState || 'answering',
        activeCardIdOfCard: classData.activeCard?.id || null,
        activeSubjectId: classData.activeSubjectId || null,
        subjectsStr: JSON.stringify(classData.subjects || []),
        pickedIdsStr: JSON.stringify(classData.pickedIds || []),
      };
    }, (err) => {
      console.warn("Notice: Real-time class snapshot error:", err);
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [activeClassId, teacher?.id, firebaseUid]);

  // Sync active quiz presentation state to Class document in Firestore for student phones
  useEffect(() => {
    const authedUid = firebaseUid || auth.currentUser?.uid || null;
    if (!activeClassId || !teacher?.id || !authedUid || authedUid !== teacher.id || isQuotaExceeded()) return;
    const currentTeacherId = teacher.id;

    const currentActiveCard = cards.find(c => c.id === activeCardId) || null;

    // If a card is selected but its details are not loaded in the `cards` array yet,
    // wait for the cards list to hydrate first instead of clearing activeCard on Firestore.
    if (activeCardId && !currentActiveCard) {
      return;
    }

    // Prevent loop: If what we want to sync is exactly what was last synced/received, skip the write!
    if (
      lastSyncedQuizRef.current.activeCardId === activeCardId &&
      lastSyncedQuizRef.current.activeRoomId === activeRoomId &&
      lastSyncedQuizRef.current.activeTab === activeTab &&
      lastSyncedQuizRef.current.activeCardState === activeCardState &&
      lastSyncedQuizRef.current.activeCardIdOfCard === (currentActiveCard?.id || null) &&
      lastSyncedQuizRef.current.activeSubjectId === activeSubjectId
    ) {
      return;
    }

    // Fast sync (150ms) so live question changes reach student devices immediately without lag
    const timer = setTimeout(async () => {
      if (isQuotaExceeded()) return;

      lastSyncedQuizRef.current = {
        ...lastSyncedQuizRef.current,
        activeCardId: activeCardId || null,
        activeRoomId: activeRoomId || null,
        activeTab: activeTab,
        activeCardState: activeCardState,
        activeCardIdOfCard: currentActiveCard?.id || null,
        activeSubjectId: activeSubjectId,
      };

      try {
        const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
        await safeSetDoc(classDocRef, {
          activeCardId: activeCardId,
          activeRoomId: activeRoomId,
          activeTab: activeTab,
          activeCardState: activeCardState,
          activeCard: currentActiveCard,
          activeSubjectId: activeSubjectId,
        }, { merge: true });
      } catch (err) {
        console.error("Failed to sync active presentation state to Firestore:", err);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [activeClassId, activeCardId, activeRoomId, activeTab, activeCardState, activeSubjectId, teacher?.id, cards]);

  // Save changes to localStorage on states update as fallback for offline use and fast initial load
  useEffect(() => {
    if (isHydratingAccountRef.current || isApplyingRemoteSync()) return;
    if (teacher) {
      localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(classes));
    } else {
      localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(classes));
    }
  }, [classes, teacher]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId) {
      const activeCls = classes.find(c => c.id === activeClassId);
      const classOnlyStudents = students.filter(s => isStudentInClass(s, activeClassId, activeCls?.name));
      localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(classOnlyStudents));
    }
  }, [students, activeClassId, classes]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId) {
      localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(cards));
    }
  }, [cards, activeClassId]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId) {
      localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(pickedIds));
    }
  }, [pickedIds, activeClassId]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId && subjects.length > 0) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(subjects));
    }
  }, [subjects, activeClassId]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId && chapters.length > 0) {
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(chapters));
    }
  }, [chapters, activeClassId]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId && activeSubjectId) {
      localStorage.setItem(`active_subject_id_${activeClassId}`, activeSubjectId);
    }
  }, [activeSubjectId, activeClassId]);

  useEffect(() => {
    if (activeClassId && lastLoadedClassId.current === activeClassId) {
      if (activeRoomId) {
        localStorage.setItem(`active_room_id_${activeClassId}`, activeRoomId);
      } else if (activeRoomId === null) {
        localStorage.removeItem(`active_room_id_${activeClassId}`);
      }
    }
  }, [activeRoomId, activeClassId]);

  // Helper to save class-level states to Firestore
  const saveClassMetadata = useCallback(async (updatedCards: QuizCard[], updatedPickedIds: string[]) => {
    if (!activeClassId) return;

    // Immediately cache cards and picked IDs to localStorage for this specific class
    localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(updatedCards));
    localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(updatedPickedIds));

    let currentSubjects = subjects;
    let currentSubId = activeSubjectId;
    if (!currentSubjects || currentSubjects.length === 0) {
      const mig = getMigratedSubjects([]);
      currentSubjects = mig.subjects;
      currentSubId = mig.activeSubjectId;
    }
    if (!currentSubId) {
      currentSubId = currentSubjects[0]?.id || 'subj-physics';
    }

    let currentSub = currentSubjects.find(s => s.id === currentSubId) || currentSubjects[0];
    let currentChapters = currentSub?.chapters || [];
    if (!currentChapters || currentChapters.length === 0) {
      currentChapters = [{
        id: `chapter-default-${Date.now()}`,
        name: 'ជំពូកទី១',
        rooms: [{
          id: `room-default-${Date.now()}`,
          name: 'មេរៀនទី១',
          cards: updatedCards,
          pickedIds: updatedPickedIds,
          createdAt: Date.now()
        }],
        createdAt: Date.now()
      }];
    }

    let currentRoomId = activeRoomId;
    let foundRoom = false;
    for (const ch of currentChapters) {
      if (ch.rooms.some(r => r.id === currentRoomId)) {
        foundRoom = true;
        break;
      }
    }
    if (!foundRoom || !currentRoomId) {
      if (currentChapters[0]?.rooms?.length > 0) {
        currentRoomId = currentChapters[0].rooms[0].id;
      } else {
        const newRoomId = `room-default-${Date.now()}`;
        currentChapters[0].rooms = [{
          id: newRoomId,
          name: 'មេរៀនទី១',
          cards: updatedCards,
          pickedIds: updatedPickedIds,
          createdAt: Date.now()
        }];
        currentRoomId = newRoomId;
      }
    }

    const updatedChapters = currentChapters.map(ch => {
      const updatedRooms = ch.rooms.map(r => {
        if (r.id === currentRoomId) {
          return {
            ...r,
            cards: updatedCards,
            pickedIds: updatedPickedIds
          };
        }
        return r;
      });
      return { ...ch, rooms: updatedRooms };
    });

    setChapters(updatedChapters);

    const updatedSubjects = currentSubjects.map(sub => {
      if (sub.id === currentSubId) {
        return {
          ...sub,
          chapters: updatedChapters
        };
      }
      return sub;
    });

    setSubjects(updatedSubjects);
    if (currentSubId !== activeSubjectId) setActiveSubjectId(currentSubId);
    if (currentRoomId !== activeRoomId) setActiveRoomId(currentRoomId);

    lastSubjectsStrRef.current = JSON.stringify(updatedSubjects);
    lastChaptersStrRef.current = JSON.stringify(updatedChapters);
    lastCardsStrRef.current = JSON.stringify(updatedCards);
    lastPickedStrRef.current = JSON.stringify(updatedPickedIds);
    activeRoomIdRef.current = currentRoomId;
    activeSubjectIdRef.current = currentSubId;

    localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
    localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
    localStorage.setItem(`active_subject_id_${activeClassId}`, currentSubId);
    localStorage.setItem(`active_room_id_${activeClassId}`, currentRoomId);

    // Save updated questions & rooms to Firestore for this specific class only
    if (teacher?.id && activeClassId) {
      safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId), {
        subjects: updatedSubjects,
        activeSubjectId: currentSubId,
        activeRoomId: currentRoomId,
        cards: updatedCards,
        pickedIds: updatedPickedIds
      }, { merge: true }).catch(err => console.error('Failed to sync updated questions to Firestore:', err));
    }
  }, [teacher, activeClassId, activeRoomId, chapters, subjects, activeSubjectId]);

  // Helper to save student score updates to Firestore (logged-in user only)
  const saveStudentScore = useCallback(async (studentId: string, newScore: number) => {
    const currentTeacherId = teacher?.id;
    if (currentTeacherId && activeClassId) {
      try {
        await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', studentId), {
          score: newScore
        }, { merge: true });
      } catch (err) {
        console.error('Failed to update student score on cloud:', err);
      }
    }
  }, [teacher, activeClassId]);

  // Helper to update last called gender for smart gender-alternating wheel selection
  const handleSetLastCalledGender = useCallback((gender: WheelGender) => {
    setLastCalledGenderState(gender);
    if (activeClassId) {
      try {
        if (gender) {
          localStorage.setItem(`last_called_gender_class_${activeClassId}`, gender);
        } else {
          localStorage.removeItem(`last_called_gender_class_${activeClassId}`);
        }
      } catch {}
    }
  }, [activeClassId]);

  const handleMarkSecondChanceUsed = useCallback((studentId: string) => {
    setSecondChanceUsedIds((prev) => {
      if (prev.includes(studentId)) return prev;
      const next = [...prev, studentId];
      if (activeClassId) {
        try {
          localStorage.setItem(`second_chance_used_class_${activeClassId}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }, [activeClassId]);

  // Helper to save pickedIds updates cleanly without nested setState side effects
  const handleSetPickedIds = useCallback((updater: string[] | ((prev: string[]) => string[])) => {
    const currentPicked = pickedIdsRef.current;
    const next = typeof updater === 'function' ? updater(currentPicked) : updater;

    if (JSON.stringify(next) === JSON.stringify(currentPicked)) return;

    pickedIdsRef.current = next;
    setPickedIds(next);

    if (activeClassId) {
      try {
        localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(next));
      } catch {}
    }

    if (next.length === 0) {
      setScoredInRoundIds([]);
      setSecondChanceUsedIds([]);
      if (activeClassId) {
        try {
          localStorage.removeItem(`scored_in_round_class_${activeClassId}`);
          localStorage.removeItem(`second_chance_used_class_${activeClassId}`);
        } catch {}
      }
    }

    if (activeClassId && activeRoomId && activeSubjectId) {
      const updatedChapters = chaptersRef.current.map(ch => ({
        ...ch,
        rooms: ch.rooms.map(r => (r.id === activeRoomId ? { ...r, pickedIds: next } : r))
      }));
      chaptersRef.current = updatedChapters;
      setChapters(updatedChapters);

      const updatedSubjects = subjectsRef.current.map(sub =>
        sub.id === activeSubjectId ? { ...sub, chapters: updatedChapters } : sub
      );
      subjectsRef.current = updatedSubjects;
      setSubjects(updatedSubjects);

      try {
        localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      } catch {}
    }
  }, [activeClassId, activeRoomId, activeSubjectId]);

  // Reset the entire current wheel round (restores all hidden students without deleting records)
  const handleResetWheelRound = useCallback(() => {
    handleSetPickedIds([]);
    setScoredInRoundIds([]);
    setSecondChanceUsedIds([]);
    setLastCalledGenderState(null);
    if (activeClassId) {
      try {
        localStorage.removeItem(`scored_in_round_class_${activeClassId}`);
        localStorage.removeItem(`second_chance_used_class_${activeClassId}`);
        localStorage.removeItem(`last_called_gender_class_${activeClassId}`);
      } catch {}
    }
  }, [activeClassId, handleSetPickedIds]);

  // Helper to award date-based activity points (5 points) into monthlyScores and total score
  const awardStudentActivityPoints = useCallback((studentId: string, points: number = 5) => {
    const currentTeacherId = teacher?.id;
    const currentStudents = studentsRef.current;
    const student = currentStudents.find(s => s.id === studentId);
    if (!student) return;

    const { updatedStudent } = addActivityPointsToStudent(student, points);
    const updatedList = currentStudents.map(s => (s.id === studentId ? updatedStudent : s));
    studentsRef.current = updatedList;
    setStudents(updatedList);

    // Track whether this student earned points in the current wheel round (for Remove Called mode)
    setScoredInRoundIds((prev) => {
      let next = prev;
      if (points > 0) {
        if (!prev.includes(studentId)) next = [...prev, studentId];
      } else if (points < 0) {
        const remainingScore = updatedStudent.score || 0;
        if (remainingScore <= 0 && prev.includes(studentId)) {
          next = prev.filter((id) => id !== studentId);
        }
      }
      if (next !== prev && activeClassId) {
        try {
          localStorage.setItem(`scored_in_round_class_${activeClassId}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });

    if (activeClassId) {
      try {
        localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(updatedList));
      } catch {}
      if (currentTeacherId) {
        safeSetDoc(
          doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', studentId),
          updatedStudent,
          { merge: true }
        ).catch(err => console.error("Cloud score sync error:", err));
      }
    }
  }, [activeClassId, teacher]);

  // Helper to set exact activity score directly for a student
  const handleSetExactActivityScore = useCallback((studentId: string, exactScore: number) => {
    const currentTeacherId = teacher?.id;
    const currentStudents = studentsRef.current;
    const student = currentStudents.find(s => s.id === studentId);
    if (!student) return;

    const { updatedStudent } = setActivityScoreForStudent(student, exactScore);
    const updatedList = currentStudents.map(s => (s.id === studentId ? updatedStudent : s));
    studentsRef.current = updatedList;
    setStudents(updatedList);

    setScoredInRoundIds((prev) => {
      let next = prev;
      if (exactScore > 0 && !prev.includes(studentId)) {
        next = [...prev, studentId];
      } else if (exactScore <= 0 && prev.includes(studentId)) {
        next = prev.filter((id) => id !== studentId);
      }
      if (next !== prev && activeClassId) {
        try {
          localStorage.setItem(`scored_in_round_class_${activeClassId}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });

    if (activeClassId) {
      try {
        localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(updatedList));
      } catch {}
      if (currentTeacherId) {
        safeSetDoc(
          doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', studentId),
          updatedStudent,
          { merge: true }
        ).catch(err => console.error("Cloud score sync error:", err));
      }
    }
  }, [activeClassId, teacher]);

  // Helper to award group work points directly to students (adds to monthlyScores.groupWork)
  const awardStudentGroupWorkPoints = useCallback((studentIds: string[], points: number) => {
    const currentTeacherId = teacher?.id;
    const currentStudents = studentsRef.current;
    const changedStudents: Student[] = [];

    const updatedList = currentStudents.map(s => {
      if (studentIds.includes(s.id)) {
        const { updatedStudent } = addGroupWorkPointsToStudent(s, points);
        changedStudents.push(updatedStudent);
        return updatedStudent;
      }
      return s;
    });

    if (changedStudents.length === 0) return;
    studentsRef.current = updatedList;
    setStudents(updatedList);

    if (activeClassId) {
      try {
        localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(updatedList));
      } catch {}
      if (currentTeacherId) {
        changedStudents.forEach(st => {
          safeSetDoc(
            doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', st.id),
            st,
            { merge: true }
          ).catch(err => console.error("Cloud group score sync error:", err));
        });
      }
    }
  }, [activeClassId, teacher]);

  // Handler for wheel selection: ONLY selects the student (points are only awarded upon answering questions correctly)
  const handleWheelPickStudent = useCallback((chosenStudent: Student) => {
    setSelectedStudentId(chosenStudent.id);
  }, []);

  // Helper to toggle manual called status by teacher ("គ្រូហៅផ្ទាល់")
  const handleToggleManualCall = useCallback((studentId: string) => {
    setManualCalledIds(prev => {
      const isCurrentlyManual = prev.includes(studentId);
      const next = isCurrentlyManual
        ? prev.filter(id => id !== studentId)
        : [...prev, studentId];
      if (activeClassId) {
        localStorage.setItem(`manual_called_students_class_${activeClassId}`, JSON.stringify(next));
      }
      return next;
    });
  }, [activeClassId]);

  // Fullscreen toggle with fallback
  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
        showToast('បានបើកអេក្រង់ពេញ (Fullscreen)');
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
          showToast('បានចាកចេញពីអេក្រង់ពេញ');
        }
      }
    } catch {}
  }, [showToast]);

  // Sound Mute toggle
  const toggleSound = useCallback(() => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) {
      playChimeSound();
      showToast('បានបើកសំឡេង 🔔');
    } else {
      showToast('បានបិទសំឡេង 🔕');
    }
  }, [soundOn, showToast]);

  // Listen to browser fullscreen change event
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput = activeEl && (
        activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT' ||
        (activeEl as HTMLElement).isContentEditable
      );
      if (isInput) return;

      if (e.code === 'Space') {
        if (activeTab === 'wheel') {
          e.preventDefault();
          const spinBtn = document.querySelector('button[title*="បង្វិល"]') as HTMLButtonElement | null;
          if (spinBtn) {
            spinBtn.click();
          }
        }
      } else if (e.key === 'f' || e.key === 'F') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          toggleFullscreen();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          toggleSound();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey && activeTab === 'wheel') {
          e.preventDefault();
          handleSetPickedIds([]);
          setManualCalledIds([]);
          if (activeClassId) {
            localStorage.removeItem(`manual_called_students_class_${activeClassId}`);
          }
          showToast('បានសម្អាតការហៅឈ្មោះឡើងវិញ!');
        }
      } else if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsModalOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, toggleFullscreen, toggleSound, showToast, activeClassId, handleSetPickedIds]);

  // Full 100% Data Replacement Restore handler: Backup file completely replaces all old data
  const handleRestoreFullData = useCallback(async (backup: any) => {
    if (!backup || typeof backup !== 'object') return;

    isRestoringBackupRef.current = true;
    try {
      const currentTeacherId = teacher?.id || backup.teacher?.id || '';

      // 1. Collect all old class IDs currently in state or localStorage so we can purge them from local & cloud
      const oldClassIds = new Set<string>();
      classes.forEach(c => { if (c?.id) oldClassIds.add(c.id); });
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k === 'khmer_teacher_classes' || k.startsWith('khmer_teacher_classes_')) {
          try {
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr)) {
              arr.forEach((c: any) => { if (c?.id) oldClassIds.add(String(c.id)); });
            }
          } catch {}
        } else if (k.startsWith('students_class_')) {
          oldClassIds.add(k.replace('students_class_', ''));
        } else if (k.startsWith('subjects_class_')) {
          oldClassIds.add(k.replace('subjects_class_', ''));
        }
      }

      // 2. Determine incoming classes from backup
      let rawIncomingClasses: any[] = [];
      if (Array.isArray(backup.classes) && backup.classes.length > 0) {
        rawIncomingClasses = backup.classes;
      } else if (backup.storageDump && typeof backup.storageDump === 'object') {
        const dumpClasses = (currentTeacherId && backup.storageDump[`khmer_teacher_classes_${currentTeacherId}`])
          || backup.storageDump['khmer_teacher_classes'];
        if (typeof dumpClasses === 'string') {
          try { rawIncomingClasses = JSON.parse(dumpClasses); } catch {}
        } else if (Array.isArray(dumpClasses)) {
          rawIncomingClasses = dumpClasses;
        }
      }

      const classIdRemap = new Map<string, string>();
      const cleanedIncoming: ClassInfo[] = [];
      for (let idx = 0; idx < rawIncomingClasses.length; idx++) {
        const c = rawIncomingClasses[idx];
        if (!c || !c.id || !c.name || String(c.name).trim() === '') continue;
        const origId = String(c.id);
        // Filter out demo classes unless it's the only class in the user's backup
        if (isDemoClassObject(c) && rawIncomingClasses.length > 1) {
          continue;
        }
        let targetId = origId;
        if (origId === LEGACY_DEMO_CLASS_ID) {
          targetId = `class-restored-${Date.now()}-${idx}`;
          classIdRemap.set(origId, targetId);
        }
        cleanedIncoming.push({
          id: targetId,
          name: String(c.name).trim(),
          order: typeof c.order === 'number' ? c.order : idx,
          isPinned: c.isPinned !== undefined ? Boolean(c.isPinned) : true
        });
      }

      const restoredClasses = sortClasses(cleanedIncoming);
      const restoredClassIdSet = new Set(restoredClasses.map(c => c.id));

      // 3. Clear ALL existing app data keys in localStorage so old data is 100% replaced
      const keysToClear: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k.startsWith('students_class_') ||
          k.startsWith('quiz_cards_class_') ||
          k.startsWith('subjects_class_') ||
          k.startsWith('chapters_class_') ||
          k.startsWith('picked_students_class_') ||
          k.startsWith('manual_called_students_class_') ||
          k.startsWith('active_subject_id_') ||
          k.startsWith('active_room_id_') ||
          k === 'khmer_teacher_classes' ||
          k.startsWith('khmer_teacher_classes_') ||
          k.startsWith('khmer_teacher_account_snapshot_') ||
          k.startsWith('smart_notes_') ||
          k.startsWith('groupsData_') ||
          k.startsWith('edu_spin_attendance_') ||
          k.startsWith('khmer_exams_') ||
          k === 'khmer_teacher_exams' ||
          k.startsWith('edu_spin_') ||
          k.startsWith('khmer_deleted_students') ||
          k.startsWith('khmer_deleted_subjects') ||
          k.startsWith('khmer_deleted_chapters') ||
          k.startsWith('khmer_deleted_rooms') ||
          k.startsWith('khmer_deleted_exams')
        ) {
          keysToClear.push(k);
        }
      }
      keysToClear.forEach(k => localStorage.removeItem(k));

      // Mark any old classes not in the backup as deleted, and unmark restored classes
      oldClassIds.forEach(oldId => {
        if (!restoredClassIdSet.has(oldId)) {
          markClassAsDeleted(oldId, currentTeacherId);
        }
      });
      restoredClasses.forEach(cls => {
        unmarkClassAsDeleted(cls.id, currentTeacherId);
      });

      // 4. Write backup.storageDump directly (NO merging with old data!)
      if (backup.storageDump && typeof backup.storageDump === 'object') {
        for (const [rawKey, v] of Object.entries(backup.storageDump)) {
          let k = rawKey;
          for (const [oldId, newId] of classIdRemap.entries()) {
            if (k.endsWith(`_${oldId}`)) {
              k = k.slice(0, k.length - oldId.length) + newId;
            }
          }

          if (k === 'khmer_teacher_classes' || k.startsWith('khmer_teacher_classes_')) {
            continue; // Will write clean restoredClasses below
          }

          if (k.startsWith('students_class_')) {
            const clsId = k.replace('students_class_', '');
            if (restoredClasses.length > 0 && !restoredClassIdSet.has(clsId)) {
              continue; // Skip students belonging to classes not in the backup
            }
            let incomingStudents: Student[] = [];
            if (typeof v === 'string') {
              try { incomingStudents = JSON.parse(v); } catch {}
            } else if (Array.isArray(v)) {
              incomingStudents = v as Student[];
            }
            const cleanStudents = (incomingStudents || [])
              .filter((s: any) => s && s.id && !isDemoStudentObject(s))
              .map((s: any) => ({
                ...s,
                classId: classIdRemap.get(s.classId) || clsId
              }));
            localStorage.setItem(k, JSON.stringify(cleanStudents));
          } else if (typeof v === 'string') {
            localStorage.setItem(k, v);
          } else if (v !== undefined && v !== null) {
            localStorage.setItem(k, JSON.stringify(v));
          }
        }
      }

      // 5. Ensure per-class storage keys are populated from top-level backup arrays if not in storageDump
      const rawTargetActiveId = backup.activeClassId || restoredClasses[0]?.id || '';
      const targetClassId = classIdRemap.get(rawTargetActiveId)
        || (restoredClassIdSet.has(rawTargetActiveId) ? rawTargetActiveId : (restoredClasses[0]?.id || ''));

      const topLevelAllStudents: Student[] = Array.isArray(backup.allStudents)
        ? backup.allStudents
        : (Array.isArray(backup.students) ? backup.students : []);

      for (const cls of restoredClasses) {
        const studentKey = `students_class_${cls.id}`;
        if (!localStorage.getItem(studentKey)) {
          const classStudents = topLevelAllStudents
            .filter((s: any) => s && s.id && !isDemoStudentObject(s) && (
              (classIdRemap.get(s.classId) || s.classId) === cls.id ||
              isStudentInClass(s, cls.id, cls.name) ||
              (restoredClasses.length === 1 && cls.id === targetClassId)
            ))
            .map((s: any) => ({ ...s, classId: cls.id }));
          localStorage.setItem(studentKey, JSON.stringify(classStudents));
        }

        const subjKey = `subjects_class_${cls.id}`;
        if (!localStorage.getItem(subjKey) && cls.id === targetClassId && Array.isArray(backup.subjects) && backup.subjects.length > 0) {
          localStorage.setItem(subjKey, JSON.stringify(backup.subjects));
        }
        const chapKey = `chapters_class_${cls.id}`;
        if (!localStorage.getItem(chapKey) && cls.id === targetClassId && Array.isArray(backup.chapters) && backup.chapters.length > 0) {
          localStorage.setItem(chapKey, JSON.stringify(backup.chapters));
        }
        const cardsKey = `quiz_cards_class_${cls.id}`;
        if (!localStorage.getItem(cardsKey) && cls.id === targetClassId && Array.isArray(backup.cards) && backup.cards.length > 0) {
          localStorage.setItem(cardsKey, JSON.stringify(backup.cards));
        }
      }

      // 6. Save restored classes list & active class ID to localStorage
      if (currentTeacherId) {
        localStorage.setItem(`khmer_teacher_classes_${currentTeacherId}`, JSON.stringify(restoredClasses));
        if (targetClassId) {
          localStorage.setItem(`khmer_teacher_active_class_id_${currentTeacherId}`, targetClassId);
        } else {
          localStorage.removeItem(`khmer_teacher_active_class_id_${currentTeacherId}`);
        }
        if (teacher?.username) {
          localStorage.setItem(`khmer_teacher_classes_${teacher.username}`, JSON.stringify(restoredClasses));
        }
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(restoredClasses));
        if (targetClassId) {
          localStorage.setItem('khmer_guest_active_class_id_v2', targetClassId);
        } else {
          localStorage.removeItem('khmer_guest_active_class_id_v2');
        }
      }

      // 7. Update React state immediately for active class
      setClasses(restoredClasses);
      lastLoadedClassId.current = targetClassId;
      setActiveClassId(targetClassId);
      setPickedIds([]);
      setManualCalledIds([]);

      let restoredActiveStudents: Student[] = [];
      let restoredActiveSubjects: QuizSubject[] = [];
      let restoredActiveChapters: QuizChapter[] = [];
      let restoredActiveCards: QuizCard[] = [];

      if (targetClassId) {
        try {
          restoredActiveStudents = JSON.parse(localStorage.getItem(`students_class_${targetClassId}`) || '[]');
        } catch {}
        restoredActiveStudents = restoredActiveStudents.filter((s: any) => s && !isDemoStudentObject(s));
        setStudents(restoredActiveStudents);

        try {
          restoredActiveSubjects = JSON.parse(localStorage.getItem(`subjects_class_${targetClassId}`) || '[]');
        } catch {}
        if (restoredActiveSubjects.length === 0 && Array.isArray(backup.subjects) && backup.subjects.length > 0) {
          restoredActiveSubjects = backup.subjects;
        }
        if (restoredActiveSubjects.length === 0) {
          restoredActiveSubjects = getMigratedSubjects([]).subjects;
        }
        setSubjects(restoredActiveSubjects);

        const nextSubId = localStorage.getItem(`active_subject_id_${targetClassId}`) || restoredActiveSubjects[0]?.id || null;
        setActiveSubjectId(nextSubId);
        const currentSub = restoredActiveSubjects.find(s => s.id === nextSubId) || restoredActiveSubjects[0];
        restoredActiveChapters = currentSub?.chapters || [];
        setChapters(restoredActiveChapters);

        const nextRoomId = localStorage.getItem(`active_room_id_${targetClassId}`) || restoredActiveChapters[0]?.rooms?.[0]?.id || null;
        setActiveRoomId(nextRoomId);

        try {
          restoredActiveCards = JSON.parse(localStorage.getItem(`quiz_cards_class_${targetClassId}`) || '[]');
        } catch {}
        if (restoredActiveCards.length === 0 && nextRoomId) {
          for (const ch of restoredActiveChapters) {
            const rm = ch.rooms?.find(r => r.id === nextRoomId);
            if (rm && Array.isArray(rm.cards)) {
              restoredActiveCards = rm.cards;
              break;
            }
          }
        }
        setCards(restoredActiveCards);
      } else {
        setStudents([]);
        setSubjects([]);
        setChapters([]);
        setCards([]);
        setActiveSubjectId(null);
        setActiveRoomId(null);
      }

      // 8. Save restored workspace directly to Firebase Cloud with bounded wait
      if (teacher) {
        saveAccountLocalSnapshot(teacher.id, teacher.username, teacher.email);
        const cloudSavePromise = cloudSaveWorkspace(stripSensitiveAccountFields(teacher), {
          classes: restoredClasses,
          activeClassId: targetClassId,
          students: restoredActiveStudents,
          subjects: restoredActiveSubjects,
          chapters: restoredActiveChapters,
          cards: restoredActiveCards,
          pickedIds: [],
          manualCalledIds: [],
        }).catch(() => ({ ok: false }));
        await Promise.race([
          cloudSavePromise,
          new Promise<void>((resolve) => setTimeout(resolve, 6000)),
        ]);
      }

      // 9. Mirror to secondary Firestore in the background (non-blocking & parallelized)
      // Previously sequential 2.5s timeouts per class/student stalled the Restore modal for minutes.
      if (currentTeacherId && !isQuotaExceeded()) {
        const snapshotOldIds = new Set(oldClassIds);
        const snapshotRestoredClasses = [...restoredClasses];
        const snapshotRestoredClassIdSet = new Set(restoredClassIdSet);

        // Pre-read restored class payloads synchronously before yielding control
        const classPayloads = snapshotRestoredClasses.map((cls) => {
          let classStudents: Student[] = [];
          try { classStudents = JSON.parse(localStorage.getItem(`students_class_${cls.id}`) || '[]'); } catch {}
          let classSubjects: QuizSubject[] = [];
          try { classSubjects = JSON.parse(localStorage.getItem(`subjects_class_${cls.id}`) || '[]'); } catch {}
          let classChapters: QuizChapter[] = [];
          try { classChapters = JSON.parse(localStorage.getItem(`chapters_class_${cls.id}`) || '[]'); } catch {}
          let classCards: QuizCard[] = [];
          try { classCards = JSON.parse(localStorage.getItem(`quiz_cards_class_${cls.id}`) || '[]'); } catch {}
          const activeSubjectIdForClass = localStorage.getItem(`active_subject_id_${cls.id}`) || classSubjects[0]?.id || null;
          const activeRoomIdForClass = localStorage.getItem(`active_room_id_${cls.id}`) || classSubjects[0]?.chapters?.[0]?.rooms?.[0]?.id || null;
          return {
            cls,
            classStudents,
            classSubjects,
            classChapters,
            classCards,
            activeSubjectIdForClass,
            activeRoomIdForClass,
          };
        });

        void (async () => {
          if (isQuotaExceeded()) return;
          try {
            const cloudClassesSnap = await safeGetDocs(collection(db, 'teachers', currentTeacherId, 'classes'));
            cloudClassesSnap.forEach((docSnap: any) => {
              if (docSnap?.id) snapshotOldIds.add(docSnap.id);
            });
          } catch {}

          if (isQuotaExceeded()) return;

          const staleIds = Array.from(snapshotOldIds).filter((id) => !snapshotRestoredClassIdSet.has(id));
          await Promise.allSettled(
            staleIds.map(async (oldId) => {
              if (isQuotaExceeded()) return;
              try {
                const oldStudentsSnap = await safeGetDocs(collection(db, 'teachers', currentTeacherId, 'classes', oldId, 'students'));
                await Promise.allSettled(
                  oldStudentsSnap.docs.map((sDoc: any) =>
                    safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', oldId, 'students', sDoc.id)).catch(() => {})
                  )
                );
              } catch {}
              await safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', oldId)).catch(() => {});
            })
          );

          if (isQuotaExceeded()) return;

          await Promise.allSettled(
            classPayloads.map(async ({ cls, classStudents, classSubjects, classChapters, classCards, activeSubjectIdForClass, activeRoomIdForClass }) => {
              if (isQuotaExceeded()) return;
              await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', cls.id), {
                id: cls.id,
                name: cls.name,
                order: cls.order,
                isPinned: cls.isPinned,
                isDeleted: false,
                subjects: classSubjects,
                chapters: classChapters,
                cards: classCards,
                activeSubjectId: activeSubjectIdForClass,
                activeRoomId: activeRoomIdForClass,
                updatedAt: Date.now(),
              }).catch(() => {});

              if (isQuotaExceeded()) return;

              const incomingStudentIds = new Set(classStudents.map((s) => s.id));
              try {
                const existingCloudStudents = await safeGetDocs(collection(db, 'teachers', currentTeacherId, 'classes', cls.id, 'students'));
                await Promise.allSettled(
                  existingCloudStudents.docs
                    .filter((sDoc: any) => !incomingStudentIds.has(sDoc.id))
                    .map((sDoc: any) =>
                      safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', cls.id, 'students', sDoc.id)).catch(() => {})
                    )
                );
              } catch {}

              if (isQuotaExceeded()) return;

              const validStudents = classStudents.filter((std) => std && std.id && !isDemoStudentObject(std));
              const BATCH = 10;
              for (let i = 0; i < validStudents.length; i += BATCH) {
                if (isQuotaExceeded()) break;
                await Promise.allSettled(
                  validStudents.slice(i, i + BATCH).map((std) =>
                    safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', cls.id, 'students', std.id), {
                      ...std,
                      classId: cls.id,
                    }).catch(() => {})
                  )
                );
              }
            })
          );
        })();
      }

      showToast('🎉 បានជំនួស និងរក្សាទុកទិន្នន័យ Backup ក្នុង Cloud ជោគជ័យ!');
    } finally {
      isRestoringBackupRef.current = false;
    }
  }, [teacher, classes, showToast]);

  const handleSelectRoom = useCallback((roomId: string) => {
    setActiveRoomId(roomId);
    let selectedRoom: QuizRoom | undefined;
    for (const ch of chapters) {
      selectedRoom = ch.rooms.find(r => r.id === roomId);
      if (selectedRoom) break;
    }

    if (selectedRoom) {
      const roomCards = selectedRoom.cards || [];
      const roomPicked = selectedRoom.pickedIds || [];
      setCards(roomCards);
      setPickedIds(roomPicked);
      if (activeClassId) {
        localStorage.setItem(`active_room_id_${activeClassId}`, roomId);
        localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(roomCards));
        localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(roomPicked));
      }
      if (teacher && activeClassId) {
        safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId), {
          activeRoomId: roomId
        }, { merge: true }).catch(err => console.error('Failed to sync activeRoomId:', err));
      }
    }
  }, [chapters, teacher, activeClassId]);

  const handleCreateRoom = useCallback((chapterId: string, roomName: string) => {
    const newRoom: QuizRoom = {
      id: `room-${Date.now()}`,
      name: roomName,
      cards: [],
      pickedIds: [],
      createdAt: Date.now()
    };
    
    const updatedChapters = chapters.map(ch => {
      if (ch.id === chapterId) {
        return {
          ...ch,
          rooms: [...ch.rooms, newRoom]
        };
      }
      return ch;
    });

    setChapters(updatedChapters);
    setActiveRoomId(newRoom.id);
    setCards([]);
    setPickedIds([]);

    const updatedSubjects = subjects.map(sub => {
      if (sub.id === activeSubjectId) {
        return {
          ...sub,
          chapters: updatedChapters
        };
      }
      return sub;
    });
    setSubjects(updatedSubjects);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
      localStorage.setItem(`active_room_id_${activeClassId}`, newRoom.id);
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects,
        chapters: updatedChapters,
        activeRoomId: newRoom.id
      }, { merge: true }).catch(err => console.error('Failed to save new room to cloud:', err));
    }
  }, [chapters, subjects, activeSubjectId, teacher, activeClassId]);

  const handleDeleteRoom = useCallback((roomId: string) => {
    const totalRooms = chapters.reduce((total, ch) => total + ch.rooms.length, 0);
    if (totalRooms <= 1) {
      confirmAction({
        title: 'មិនអាចលុបបានទេ',
        message: 'មិនអាចលុបបន្ទប់ទាំងអស់បានទេ! ត្រូវតែមានយ៉ាងហោចណាស់បន្ទប់មួយនៅក្នុងជំពូកណាមួយ។',
        confirmText: 'យល់ព្រម',
        variant: 'warning',
        onConfirm: () => {}
      });
      return;
    }

    let roomName = 'បន្ទប់នេះ';
    for (const ch of chapters) {
      const r = ch.rooms.find(rm => rm.id === roomId);
      if (r) { roomName = r.name; break; }
    }

    confirmAction({
      title: 'លុបបន្ទប់ក្ដារសំណួរ',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបបន្ទប់ «${roomName}» នេះមែនទេ?​​ រាល់សំណួរនៅក្នុងបន្ទប់នេះនឹងត្រូវបាត់បង់ទាំងអស់។`,
      confirmText: 'បាទ/ចាស លុបបន្ទប់',
      variant: 'danger',
      onConfirm: () => {
        const updatedChapters = chapters.map(ch => {
          return {
            ...ch,
            rooms: ch.rooms.filter(r => r.id !== roomId)
          };
        });

        let nextActiveId = activeRoomId;
        if (activeRoomId === roomId) {
          let foundRoom = false;
          for (const ch of updatedChapters) {
            if (ch.rooms.length > 0) {
              nextActiveId = ch.rooms[0].id;
              setCards(ch.rooms[0].cards || []);
              setPickedIds(ch.rooms[0].pickedIds || []);
              foundRoom = true;
              break;
            }
          }
          if (!foundRoom) {
            nextActiveId = null;
            setCards([]);
            setPickedIds([]);
          }
        }

        setChapters(updatedChapters);
        setActiveRoomId(nextActiveId);

        const updatedSubjects = subjects.map(sub => {
          if (sub.id === activeSubjectId) {
            return {
              ...sub,
              chapters: updatedChapters
            };
          }
          return sub;
        });
        setSubjects(updatedSubjects);

        if (activeClassId) {
          localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
          localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
          if (nextActiveId) {
            localStorage.setItem(`active_room_id_${activeClassId}`, nextActiveId);
          } else {
            localStorage.removeItem(`active_room_id_${activeClassId}`);
          }
        }

        const currentTeacherId = teacher?.id || 'local';
        if (activeClassId) {
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
            subjects: updatedSubjects,
            chapters: updatedChapters,
            activeRoomId: nextActiveId
          }, { merge: true }).catch(err => console.error('Failed to sync room deletion to cloud:', err));
        }
      }
    });
  }, [chapters, subjects, activeSubjectId, activeRoomId, teacher, activeClassId, confirmAction]);

  const handleRenameRoom = useCallback((roomId: string, newName: string) => {
    const updatedChapters = chapters.map(ch => {
      const updatedRooms = ch.rooms.map(r => {
        if (r.id === roomId) {
          return { ...r, name: newName };
        }
        return r;
      });
      return { ...ch, rooms: updatedRooms };
    });

    setChapters(updatedChapters);

    const updatedSubjects = subjects.map(sub => {
      if (sub.id === activeSubjectId) {
        return {
          ...sub,
          chapters: updatedChapters
        };
      }
      return sub;
    });
    setSubjects(updatedSubjects);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects,
        chapters: updatedChapters
      }, { merge: true }).catch(err => console.error('Failed to rename room in cloud:', err));
    }
  }, [chapters, subjects, activeSubjectId, teacher, activeClassId]);

  const handleCreateChapter = useCallback((chapterName: string) => {
    const newChapter: QuizChapter = {
      id: `chapter-${Date.now()}`,
      name: chapterName,
      rooms: [],
      createdAt: Date.now()
    };
    const updatedChapters = [...chapters, newChapter];
    setChapters(updatedChapters);

    const updatedSubjects = subjects.map(sub => {
      if (sub.id === activeSubjectId) {
        return {
          ...sub,
          chapters: updatedChapters
        };
      }
      return sub;
    });
    setSubjects(updatedSubjects);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects,
        chapters: updatedChapters
      }, { merge: true }).catch(err => console.error('Failed to create chapter in cloud:', err));
    }
  }, [chapters, subjects, activeSubjectId, teacher, activeClassId]);

  const handleRenameChapter = useCallback((chapterId: string, newName: string) => {
    const updatedChapters = chapters.map(ch => {
      if (ch.id === chapterId) {
        return { ...ch, name: newName };
      }
      return ch;
    });
    setChapters(updatedChapters);

    const updatedSubjects = subjects.map(sub => {
      if (sub.id === activeSubjectId) {
        return {
          ...sub,
          chapters: updatedChapters
        };
      }
      return sub;
    });
    setSubjects(updatedSubjects);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects,
        chapters: updatedChapters
      }, { merge: true }).catch(err => console.error('Failed to rename chapter in cloud:', err));
    }
  }, [chapters, subjects, activeSubjectId, teacher, activeClassId]);

  const handleDeleteChapter = useCallback((chapterId: string) => {
    if (chapters.length <= 1) {
      confirmAction({
        title: 'មិនអាចលុបបានទេ',
        message: 'មិនអាចលុបជំពូកទាំងអស់បានទេ! ត្រូវតែមានយ៉ាងហោចណាស់ជំពូកមួយ។',
        confirmText: 'យល់ព្រម',
        variant: 'warning',
        onConfirm: () => {}
      });
      return;
    }

    const targetChapter = chapters.find(ch => ch.id === chapterId);
    const chapterName = targetChapter ? targetChapter.name : 'ជំពូកនេះ';

    confirmAction({
      title: 'លុបជំពូក',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបជំពូក «${chapterName}» នេះមែនទេ? រាល់បន្ទប់ និងសំណួរទាំងអស់នៅក្នុងជំពូកនេះនឹងត្រូវបាត់បង់ទាំងស្រុងពីប្រព័ន្ធ។`,
      confirmText: 'បាទ/ចាស លុបជំពូក',
      variant: 'danger',
      onConfirm: () => {
        const updatedChapters = chapters.filter(ch => ch.id !== chapterId);
        setChapters(updatedChapters);

        // If active room was in deleted chapter, reset active room id
        let isDeletedActive = false;
        if (targetChapter && activeRoomId) {
          isDeletedActive = targetChapter.rooms.some(r => r.id === activeRoomId);
        }

        let nextActiveRoomId = activeRoomId;
        if (isDeletedActive) {
          let foundRoom = false;
          for (const ch of updatedChapters) {
            if (ch.rooms.length > 0) {
              nextActiveRoomId = ch.rooms[0].id;
              setCards(ch.rooms[0].cards || []);
              setPickedIds(ch.rooms[0].pickedIds || []);
              foundRoom = true;
              break;
            }
          }
          if (!foundRoom) {
            nextActiveRoomId = null;
            setCards([]);
            setPickedIds([]);
          }
        }

        setActiveRoomId(nextActiveRoomId);

        const updatedSubjects = subjects.map(sub => {
          if (sub.id === activeSubjectId) {
            return {
              ...sub,
              chapters: updatedChapters
            };
          }
          return sub;
        });
        setSubjects(updatedSubjects);

        if (activeClassId) {
          localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
          localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
          if (nextActiveRoomId) {
            localStorage.setItem(`active_room_id_${activeClassId}`, nextActiveRoomId);
          } else {
            localStorage.removeItem(`active_room_id_${activeClassId}`);
          }
        }

        const currentTeacherId = teacher?.id || 'local';
        if (activeClassId) {
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
            subjects: updatedSubjects,
            chapters: updatedChapters,
            activeRoomId: nextActiveRoomId
          }, { merge: true }).catch(err => console.error('Failed to delete chapter in cloud:', err));
        }
      }
    });
  }, [chapters, subjects, activeSubjectId, activeRoomId, teacher, activeClassId, confirmAction]);

  const handleSelectSubject = useCallback((subjectId: string) => {
    setActiveSubjectId(subjectId);
    if (activeClassId) {
      localStorage.setItem(`active_subject_id_${activeClassId}`, subjectId);
    }
    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        activeSubjectId: subjectId
      }, { merge: true }).catch(err => console.error('Failed to sync activeSubjectId:', err));
    }

    const sub = subjects.find(s => s.id === subjectId);
    if (sub) {
      setChapters(sub.chapters);
      if (sub.chapters.length > 0 && sub.chapters[0].rooms.length > 0) {
        const firstRoom = sub.chapters[0].rooms[0];
        setActiveRoomId(firstRoom.id);
        const firstCards = firstRoom.cards || [];
        const firstPicked = firstRoom.pickedIds || [];
        setCards(firstCards);
        setPickedIds(firstPicked);
        if (activeClassId) {
          localStorage.setItem(`active_room_id_${activeClassId}`, firstRoom.id);
          localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(firstCards));
          localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(firstPicked));
        }
        if (activeClassId) {
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
            activeRoomId: firstRoom.id
          }, { merge: true }).catch(err => console.error('Failed to sync activeRoomId:', err));
        }
      } else {
        setActiveRoomId(null);
        setCards([]);
        setPickedIds([]);
        if (activeClassId) {
          localStorage.removeItem(`active_room_id_${activeClassId}`);
          localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify([]));
          localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify([]));
        }
        if (activeClassId) {
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
            activeRoomId: null
          }, { merge: true }).catch(err => console.error('Failed to sync activeRoomId:', err));
        }
      }
    }
  }, [subjects, teacher, activeClassId]);

  const handleCreateSubject = useCallback((subjectName: string) => {
    const newSubject: QuizSubject = {
      id: `subject-${Date.now()}`,
      name: subjectName,
      chapters: [
        {
          id: `chapter-subj-${Date.now()}`,
          name: 'ជំពូកទី១',
          rooms: [
            {
              id: `room-subj-${Date.now()}`,
              name: 'មេរៀនទី១',
              cards: [],
              pickedIds: [],
              createdAt: Date.now()
            }
          ],
          createdAt: Date.now()
        }
      ],
      createdAt: Date.now()
    };
    const updatedSubjects = [...subjects, newSubject];
    setSubjects(updatedSubjects);

    setActiveSubjectId(newSubject.id);
    setChapters(newSubject.chapters);
    const defaultRoom = newSubject.chapters[0].rooms[0];
    setActiveRoomId(defaultRoom.id);
    setCards([]);
    setPickedIds([]);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      localStorage.setItem(`active_subject_id_${activeClassId}`, newSubject.id);
      localStorage.setItem(`active_room_id_${activeClassId}`, defaultRoom.id);
      localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(newSubject.chapters));
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects,
        activeSubjectId: newSubject.id,
        activeRoomId: defaultRoom.id,
        chapters: newSubject.chapters
      }, { merge: true }).catch(err => console.error('Failed to create subject in cloud:', err));
    }
  }, [subjects, teacher, activeClassId]);

  const handleRenameSubject = useCallback((subjectId: string, newName: string) => {
    const updatedSubjects = subjects.map(s => {
      if (s.id === subjectId) {
        return { ...s, name: newName };
      }
      return s;
    });
    setSubjects(updatedSubjects);

    if (activeClassId) {
      localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
    }

    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
        subjects: updatedSubjects
      }, { merge: true }).catch(err => console.error('Failed to rename subject in cloud:', err));
    }
  }, [subjects, teacher, activeClassId]);

  const handleDeleteSubject = useCallback((subjectId: string) => {
    const targetSub = subjects.find(s => s.id === subjectId);
    const subName = targetSub ? targetSub.name : 'មុខវិជ្ជានេះ';
    
    confirmAction({
      title: 'លុបមុខវិជ្ជា',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបមុខវិជ្ជា «${subName}» នេះមែនទេ? ជំពូក មេរៀន និងកាតសំណួរទាំងអស់ក្នុងមុខវិជ្ជានេះនឹងត្រូវបាត់បង់។`,
      confirmText: 'បាទ/ចាស លុបមុខវិជ្ជា',
      variant: 'danger',
      onConfirm: () => {
        let updatedSubjects = subjects.filter(s => s.id !== subjectId);

        // If all subjects deleted, reset with a fresh default subject
        if (updatedSubjects.length === 0) {
          const freshSubject: QuizSubject = {
            id: `subj-physics-${Date.now()}`,
            name: 'រូបវិទ្យា',
            chapters: [
              {
                id: `chapter-${Date.now()}`,
                name: 'ជំពូកទី១',
                rooms: [
                  {
                    id: `room-${Date.now()}`,
                    name: 'មេរៀនទី១',
                    cards: [],
                    pickedIds: [],
                    createdAt: Date.now()
                  }
                ],
                createdAt: Date.now()
              }
            ],
            createdAt: Date.now()
          };
          updatedSubjects = [freshSubject];
        }

        setSubjects(updatedSubjects);

        let nextSubjectId = activeSubjectId;
        let nextChapters = chapters;
        let nextActiveRoomId = activeRoomId;

        if (activeSubjectId === subjectId || !updatedSubjects.some(s => s.id === activeSubjectId)) {
          const fallbackSubject = updatedSubjects[0];
          nextSubjectId = fallbackSubject.id;
          nextChapters = fallbackSubject.chapters;
          
          const activeRoom = nextChapters.length > 0 && nextChapters[0].rooms.length > 0 ? nextChapters[0].rooms[0] : null;
          nextActiveRoomId = activeRoom ? activeRoom.id : null;
          setChapters(nextChapters);
          setActiveRoomId(nextActiveRoomId);
          setCards(activeRoom ? activeRoom.cards || [] : []);
          setPickedIds(activeRoom ? activeRoom.pickedIds || [] : []);
        }

        setActiveSubjectId(nextSubjectId);

        if (activeClassId) {
          localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
          if (nextSubjectId) {
            localStorage.setItem(`active_subject_id_${activeClassId}`, nextSubjectId);
          }
          if (nextActiveRoomId) {
            localStorage.setItem(`active_room_id_${activeClassId}`, nextActiveRoomId);
          }
          localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(nextChapters));
        }

        const currentTeacherId = teacher?.id || 'local';
        if (activeClassId) {
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId), {
            subjects: updatedSubjects,
            activeSubjectId: nextSubjectId,
            activeRoomId: nextActiveRoomId,
            chapters: nextChapters
          }, { merge: true }).catch(err => console.error('Failed to delete subject in cloud:', err));
        }
      }
    });
  }, [subjects, activeSubjectId, chapters, activeRoomId, teacher, activeClassId, confirmAction]);

  // Handler for switching class
  const handleSwitchClass = (classId: string) => {
    if (classId === activeClassId) return;

    // Save CURRENT class data to its own key BEFORE switching!
    if (activeClassId) {
      const currentCls = classes.find(c => c.id === activeClassId);
      const validCurrentStudents = students.filter(s => isStudentInClass(s, activeClassId, currentCls?.name));
      localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(validCurrentStudents));
      localStorage.setItem(`picked_students_class_${activeClassId}`, JSON.stringify(pickedIds));
      localStorage.setItem(`manual_called_students_class_${activeClassId}`, JSON.stringify(manualCalledIds));
      localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(cards));

      let updatedChapters = chapters;
      if (activeRoomId && chapters.length > 0) {
        updatedChapters = chapters.map(ch => ({
          ...ch,
          rooms: ch.rooms.map(r => r.id === activeRoomId ? { ...r, cards: cards, pickedIds: pickedIds } : r)
        }));
      }
      let updatedSubjects = subjects;
      if (activeSubjectId && updatedSubjects.length > 0) {
        updatedSubjects = updatedSubjects.map(sub => sub.id === activeSubjectId ? { ...sub, chapters: updatedChapters } : sub);
      }

      if (updatedSubjects.length > 0) {
        localStorage.setItem(`subjects_class_${activeClassId}`, JSON.stringify(updatedSubjects));
      }
      if (updatedChapters.length > 0) {
        localStorage.setItem(`chapters_class_${activeClassId}`, JSON.stringify(updatedChapters));
      }
      if (activeSubjectId) {
        localStorage.setItem(`active_subject_id_${activeClassId}`, activeSubjectId);
      }
      if (activeRoomId) {
        localStorage.setItem(`active_room_id_${activeClassId}`, activeRoomId);
      }
    }

    lastLoadedClassId.current = classId;
    setActiveClassId(classId);
    setSelectedStudentId(null);
    setActiveCardId(null);
    setActiveCardState('answering');

    // Immediately load target class's cached data from localStorage
    const targetCls = classes.find(c => c.id === classId);
    const cachedStudentsStr = localStorage.getItem(`students_class_${classId}`);
    if (cachedStudentsStr) {
      try {
        const parsed = JSON.parse(cachedStudentsStr);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((s: any) => s && s.id && !isDemoStudentObject(s) && isStudentInClass(s, classId, targetCls?.name));
          setStudents(filtered);
        } else {
          setStudents([]);
        }
      } catch {
        setStudents([]);
      }
    } else {
      setStudents([]);
    }

    const cachedPickedStr = localStorage.getItem(`picked_students_class_${classId}`);
    if (cachedPickedStr) {
      try {
        setPickedIds(JSON.parse(cachedPickedStr));
      } catch {
        setPickedIds([]);
      }
    } else {
      setPickedIds([]);
    }

    const cachedManualCalledStr = localStorage.getItem(`manual_called_students_class_${classId}`);
    if (cachedManualCalledStr) {
      try {
        setManualCalledIds(JSON.parse(cachedManualCalledStr));
      } catch {
        setManualCalledIds([]);
      }
    } else {
      setManualCalledIds([]);
    }

    // Immediately load target class's cached subjects, chapters, and questions
    const cachedSubjectsStr = localStorage.getItem(`subjects_class_${classId}`);
    let targetSubjects: QuizSubject[] = [];
    let targetActiveSubjectId: string | null = null;
    let targetActiveRoomId: string | null = null;
    let targetChapters: QuizChapter[] = [];
    let targetCards: QuizCard[] = [];

    if (cachedSubjectsStr) {
      try {
        const parsed = JSON.parse(cachedSubjectsStr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          targetSubjects = parsed;
          targetActiveSubjectId = localStorage.getItem(`active_subject_id_${classId}`) || parsed[0].id;
          targetActiveRoomId = localStorage.getItem(`active_room_id_${classId}`) || null;
        }
      } catch {}
    }

    if (targetSubjects.length === 0) {
      const migration = getMigratedSubjects([]);
      targetSubjects = migration.subjects;
      targetActiveSubjectId = migration.activeSubjectId;
      targetActiveRoomId = targetSubjects[0]?.chapters[0]?.rooms[0]?.id || null;
    }

    const activeSub = targetSubjects.find(s => s.id === targetActiveSubjectId) || targetSubjects[0];
    targetChapters = activeSub?.chapters || [];

    let targetRoom: QuizRoom | undefined;
    if (targetActiveRoomId) {
      for (const ch of targetChapters) {
        targetRoom = ch.rooms.find(r => r.id === targetActiveRoomId);
        if (targetRoom) break;
      }
    }
    if (!targetRoom && targetChapters.length > 0 && targetChapters[0].rooms.length > 0) {
      targetRoom = targetChapters[0].rooms[0];
      targetActiveRoomId = targetRoom.id;
    }

    const cachedCardsStr = localStorage.getItem(`quiz_cards_class_${classId}`);
    if (cachedCardsStr) {
      try {
        targetCards = JSON.parse(cachedCardsStr);
      } catch {
        targetCards = targetRoom?.cards || [];
      }
    } else {
      targetCards = targetRoom?.cards || [];
    }

    setSubjects(targetSubjects);
    setActiveSubjectId(targetActiveSubjectId);
    setChapters(targetChapters);
    setActiveRoomId(targetActiveRoomId);
    setCards(targetCards);

    if (teacher) {
      localStorage.setItem(`khmer_teacher_active_class_id_${teacher.id}`, classId);
    } else {
      localStorage.setItem('khmer_guest_active_class_id_v2', classId);
    }
  };

  const handleOpenAddClass = () => {
    setClassModalState({
      isOpen: true,
      mode: 'add',
      currentName: ''
    });
  };

  const handleOpenRenameClass = (e: React.MouseEvent, classId: string, currentName: string) => {
    e.stopPropagation();
    setClassModalState({
      isOpen: true,
      mode: 'rename',
      classId,
      currentName
    });
  };

  const handleSaveClassModal = async (enteredName: string) => {
    const trimmed = enteredName.trim();
    if (!trimmed) return;

    if (classModalState.mode === 'add') {
      const newClassId = `class-${Date.now()}`;
      const newOrder = classes.length;
      const newClass: ClassInfo = { id: newClassId, name: trimmed, order: newOrder };
      
      const { subjects: defaultSubjects, activeSubjectId: defaultActiveSubjectId } = getMigratedSubjects([]);
      const defaultActiveRoomId = defaultSubjects[0]?.chapters[0]?.rooms[0]?.id || null;

      localStorage.setItem(`subjects_class_${newClassId}`, JSON.stringify(defaultSubjects));
      if (defaultActiveSubjectId) {
        localStorage.setItem(`active_subject_id_${newClassId}`, defaultActiveSubjectId);
      }
      if (defaultActiveRoomId) {
        localStorage.setItem(`active_room_id_${newClassId}`, defaultActiveRoomId);
      }

      const currentTeacherId = teacher?.id || 'local';
      const deletedKey = `khmer_teacher_deleted_classes_${currentTeacherId}`;
      const deletedClassesStr = localStorage.getItem(deletedKey);
      if (deletedClassesStr) {
        try {
          const set = new Set<string>(JSON.parse(deletedClassesStr));
          set.delete(newClassId);
          localStorage.setItem(deletedKey, JSON.stringify(Array.from(set)));
        } catch {}
      }

      const sortedClasses = sortClasses([...classes, newClass]);
      setClasses(sortedClasses);
      if (teacher?.id) {
        localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(sortedClasses));
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(sortedClasses));
      }
      
      handleSwitchClass(newClassId);

      if (teacher?.id) {
        try {
          await safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', newClassId), {
            id: newClassId,
            name: trimmed,
            order: newOrder,
            subjects: defaultSubjects,
            activeSubjectId: defaultActiveSubjectId,
            activeRoomId: defaultActiveRoomId,
            pickedIds: [],
            cards: [],
            createdAt: new Date().toISOString()
          }, { merge: true });
        } catch (err) {
          console.error('Failed to create class in Cloud:', err);
        }
      }
    } else if (classModalState.mode === 'rename' && classModalState.classId) {
      const targetId = classModalState.classId;
      const updatedClasses = classes.map(c => c.id === targetId ? { ...c, name: trimmed } : c);
      const sortedClasses = sortClasses(updatedClasses);
      setClasses(sortedClasses);
      
      if (teacher?.id) {
        localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(sortedClasses));
        try {
          await safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', targetId), {
            id: targetId,
            name: trimmed
          }, { merge: true });
        } catch (err) {
          console.error("Failed to rename class in Cloud:", err);
        }
      } else {
        localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(sortedClasses));
      }
    }
  };

  const handleRemoveClass = async (e: React.MouseEvent, classId: string, className: string) => {
    if (e && e.stopPropagation) {
      e.stopPropagation(); // prevent switching to it
    }

    confirmAction({
      title: 'លុបថ្នាក់រៀន',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបថ្នាក់ «${className}» នេះចោលមែនទេ? រាល់បញ្ជីឈ្មោះសិស្ស និងសំណួរទាំងអស់ក្នុងថ្នាក់នេះនឹងត្រូវលុបចេញទាំងស្រុង។`,
      confirmText: 'បាទ/ចាស លុបថ្នាក់',
      variant: 'danger',
      onConfirm: async () => {
        const currentTeacherId = teacher?.id || 'local';

        // 1. SYNCHRONOUSLY record in deletion registry & localStorage FIRST so onSnapshot never resurrects the deleted class!
        markClassAsDeleted(classId, currentTeacherId);

        // 2. SYNCHRONOUSLY remove from React state and localStorage class list keys
        const updatedClasses = classes.filter(c => c.id !== classId && !isDemoClassObject(c));
        const sortedClasses = sortClasses(updatedClasses);
        setClasses(sortedClasses);

        if (teacher?.id) {
          localStorage.setItem(`khmer_teacher_classes_${teacher.id}`, JSON.stringify(sortedClasses));
          if (sortedClasses.length === 0) {
            localStorage.removeItem(`khmer_teacher_active_class_id_${teacher.id}`);
          }
          if (teacher?.username) {
            localStorage.setItem(`khmer_teacher_classes_${teacher.username}`, JSON.stringify(sortedClasses));
          }
        } else {
          localStorage.setItem('khmer_guest_classes_v2', JSON.stringify(sortedClasses));
          if (sortedClasses.length === 0) {
            localStorage.removeItem('khmer_guest_active_class_id_v2');
          }
        }

        // 3. SYNCHRONOUSLY clear all cached class data for this deleted class
        localStorage.removeItem(`students_class_${classId}`);
        localStorage.removeItem(`quiz_cards_class_${classId}`);
        localStorage.removeItem(`picked_students_class_${classId}`);
        localStorage.removeItem(`manual_called_students_class_${classId}`);
        localStorage.removeItem(`subjects_class_${classId}`);
        localStorage.removeItem(`chapters_class_${classId}`);
        localStorage.removeItem(`active_subject_id_${classId}`);
        localStorage.removeItem(`active_room_id_${classId}`);
        localStorage.removeItem(`khmer_exams_${classId}`);
        localStorage.removeItem(`groupsData_${classId}`);
        localStorage.removeItem(`smart_notes_${classId}`);

        // 4. SYNCHRONOUSLY handle active class switch
        if (activeClassId === classId) {
          if (sortedClasses.length > 0) {
            const nextClass = sortedClasses[0];
            lastLoadedClassId.current = nextClass.id;
            setActiveClassId(nextClass.id);
            if (teacher?.id) {
              localStorage.setItem(`khmer_teacher_active_class_id_${teacher.id}`, nextClass.id);
            } else {
              localStorage.setItem('khmer_guest_active_class_id_v2', nextClass.id);
            }

            try {
              const cachedStudents = localStorage.getItem(`students_class_${nextClass.id}`);
              const parsedStudents = cachedStudents ? JSON.parse(cachedStudents) : [];
              setStudents(Array.isArray(parsedStudents) ? parsedStudents.filter((s: any) => s && !isDemoStudentObject(s)) : []);
              const cachedCards = localStorage.getItem(`quiz_cards_class_${nextClass.id}`);
              setCards(cachedCards ? JSON.parse(cachedCards) : []);
              const cachedPicked = localStorage.getItem(`picked_students_class_${nextClass.id}`);
              setPickedIds(cachedPicked ? JSON.parse(cachedPicked) : []);
              const cachedManual = localStorage.getItem(`manual_called_students_class_${nextClass.id}`);
              setManualCalledIds(cachedManual ? JSON.parse(cachedManual) : []);
              const cachedSubjects = localStorage.getItem(`subjects_class_${nextClass.id}`);
              if (cachedSubjects) {
                const parsedSub = JSON.parse(cachedSubjects);
                setSubjects(Array.isArray(parsedSub) ? parsedSub : []);
              }
            } catch {}
          } else {
            lastLoadedClassId.current = '';
            setActiveClassId('');
            setStudents([]);
            setCards([]);
            setSubjects([]);
            setChapters([]);
            setPickedIds([]);
            setManualCalledIds([]);
          }
        }

        if (teacher) {
          saveAccountLocalSnapshot(teacher.id, teacher.username, teacher.email);
        }

        showToast(`បានលុបថ្នាក់ «${className}» ដោយជោគជ័យ`);

        // 5. Now delete from Firestore in background
        if (teacher?.id) {
          try {
            await safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', classId), {
              id: classId,
              isDeleted: true
            }, { merge: true });
            const stdSnap = await safeGetDocs(collection(db, 'teachers', teacher.id, 'classes', classId, 'students'));
            for (const sDoc of stdSnap.docs) {
              await safeDeleteDoc(doc(db, 'teachers', teacher.id, 'classes', classId, 'students', sDoc.id)).catch(() => {});
            }
            await safeDeleteDoc(doc(db, 'teachers', teacher.id, 'classes', classId));
          } catch (err) {
            console.error('Failed to delete class from Firestore:', err);
          }
        }
      }
    });
  };

  const addStudent = useCallback(async (rawInput: string) => {
    const parsed = parseStudentLine(rawInput);
    const cleanName = parsed?.name || rawInput.trim();
    if (!cleanName) return;
    const randomEmoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    const newStudent: Student = {
      id: `s-${Date.now()}-${Math.random()}`,
      name: cleanName,
      score: 0,
      emoji: randomEmoji,
      gender: parsed?.gender || 'ប្រុស',
      status: 'សកម្ម',
      classId: activeClassId
    };

    const currentTeacherId = teacher?.id || 'local';
    try {
      await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', newStudent.id), newStudent);
    } catch (err) {
      console.error(err);
    }

    setStudents(prev => {
      if (prev.some(s => s.id === newStudent.id)) return prev;
      return [...prev, newStudent];
    });
  }, [activeClassId, teacher]);

  const addStudentDetail = useCallback(async (fields: { name: string; gender: 'ប្រុស' | 'ស្រី'; status: 'ឆ្នើម' | 'សកម្ម' | 'កំពុងរីកចម្រើន' | 'គួរឲ្យបារម្ភ'; classId: string; studentId?: string }) => {
    const parsed = parseStudentLine(fields.name);
    const cleanName = parsed?.name || fields.name.trim();
    const resolvedGender = parsed?.hasExplicitGender ? parsed.gender : fields.gender;
    const randomEmoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    const newStudent: Student = {
      id: `s-${Date.now()}-${Math.random()}`,
      studentId: fields.studentId?.trim() || undefined,
      name: cleanName,
      score: 0,
      emoji: randomEmoji,
      gender: resolvedGender,
      status: fields.status,
      classId: fields.classId
    };
    
    const currentTeacherId = teacher?.id;
    if (fields.classId === activeClassId) {
      if (currentTeacherId) {
        try {
          await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', newStudent.id), newStudent);
        } catch (err) {
          console.error(err);
        }
      }
      setStudents(prev => {
        if (prev.some(s => s.id === newStudent.id)) return prev;
        return [...prev, newStudent];
      });
    } else {
      if (currentTeacherId) {
        try {
          await safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', fields.classId, 'students', newStudent.id), newStudent);
        } catch (err) {
          console.error(err);
        }
      }
      const savedKey = `students_class_${fields.classId}`;
      const savedRaw = localStorage.getItem(savedKey);
      const savedList = savedRaw ? JSON.parse(savedRaw) : [];
      savedList.push(newStudent);
      localStorage.setItem(savedKey, JSON.stringify(savedList));
      showToast(`បានរក្សាទុកសិស្ស «${fields.name}» ទៅកាន់ថ្នាក់ផ្សេងជោគជ័យ!`);
    }
  }, [activeClassId, teacher, showToast]);

  const handleBulkAddStudents = useCallback(async (
    list: { name: string; gender: 'ប្រុស' | 'ស្រី'; status: 'ឆ្នើម' | 'សកម្ម' | 'កំពុងរីកចម្រើន' | 'គួរឲ្យបារម្ភ' }[],
    targetClassIdParam?: string
  ) => {
    const targetClassId = targetClassIdParam || activeClassId;
    const randomEmoji = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    const newStudents: Student[] = list
      .map((item): Student | null => {
        const parsed = parseStudentLine(item.name);
        const cleanName = parsed?.name || item.name.trim();
        if (!cleanName) return null;
        return {
          id: `s-${Date.now()}-${Math.random()}`,
          name: cleanName,
          score: 0,
          emoji: randomEmoji(),
          gender: parsed?.hasExplicitGender ? parsed.gender : item.gender,
          status: item.status,
          classId: targetClassId
        };
      })
      .filter((s): s is Student => s !== null);

    const currentTeacherId = teacher?.id || 'local';
    try {
      await Promise.all(
        newStudents.map(student => 
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', targetClassId, 'students', student.id), student)
        )
      );
    } catch (err) {
      console.error(err);
    }

    if (targetClassId === activeClassId) {
      setStudents(prev => {
        const existingIds = new Set(prev.map(s => s.id));
        const uniqueNew = newStudents.filter(s => !existingIds.has(s.id));
        if (uniqueNew.length === 0) return prev;
        return [...prev, ...uniqueNew];
      });
    } else {
      const savedKey = `students_class_${targetClassId}`;
      const savedRaw = localStorage.getItem(savedKey);
      const savedList = savedRaw ? JSON.parse(savedRaw) : [];
      savedList.push(...newStudents);
      localStorage.setItem(savedKey, JSON.stringify(savedList));
    }
  }, [activeClassId, teacher]);

  const handleBatchSyncStudents = useCallback(async (
    names: string[],
    mode: 'replace' | 'append' = 'replace',
    targetClassIdParam?: string
  ) => {
    const targetClassId = targetClassIdParam || activeClassId;
    const currentTeacherId = teacher?.id || 'local';
    const parsedEntries = names
      .map(raw => parseStudentLine(raw))
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null && Boolean(entry.name));
    const randomEmoji = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)];

    const targetCls = classes.find(c => c.id === targetClassId);
    const existingCurrent = students.filter(s => isStudentInClass(s, targetClassId, targetCls?.name));

    if (mode === 'append') {
      const newStudents: Student[] = parsedEntries.map(entry => ({
        id: `s-${Date.now()}-${Math.random()}`,
        name: entry.name,
        score: 0,
        emoji: randomEmoji(),
        gender: entry.gender,
        status: entry.status,
        classId: targetClassId
      }));

      try {
        await Promise.all(
          newStudents.map(student => 
            safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', targetClassId, 'students', student.id), student)
          )
        );
      } catch (err) {
        console.error('Failed to append students to cloud:', err);
      }

      setStudents(prev => [...prev, ...newStudents]);
      const updatedList = [...existingCurrent, ...newStudents];
      localStorage.setItem(`students_class_${targetClassId}`, JSON.stringify(updatedList));
      return;
    }

    // Mode: 'replace'
    const unusedExisting = [...existingCurrent];
    const finalStudents: Student[] = [];

    parsedEntries.forEach(entry => {
      const matchIndex = unusedExisting.findIndex(s => {
        const cleanExisting = cleanDisplayStudentName(s.name).name.toLowerCase();
        return cleanExisting === entry.name.toLowerCase();
      });
      if (matchIndex >= 0) {
        const matched = unusedExisting.splice(matchIndex, 1)[0];
        finalStudents.push({
          ...matched,
          name: entry.name,
          gender: entry.hasExplicitGender ? entry.gender : matched.gender,
          classId: targetClassId
        });
      } else {
        finalStudents.push({
          id: `s-${Date.now()}-${Math.random()}`,
          name: entry.name,
          score: 0,
          emoji: randomEmoji(),
          gender: entry.gender,
          status: entry.status,
          classId: targetClassId
        });
      }
    });

    try {
      await Promise.all([
        ...unusedExisting.map(s => 
          safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', targetClassId, 'students', s.id))
        ),
        ...finalStudents.map(s => 
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', targetClassId, 'students', s.id), s)
        )
      ]);
    } catch (err) {
      console.error('Failed to sync batch students to cloud:', err);
    }

    setStudents(prev => {
      const otherClasses = prev.filter(s => !isStudentInClass(s, targetClassId, targetCls?.name));
      return [...otherClasses, ...finalStudents];
    });

    localStorage.setItem(`students_class_${targetClassId}`, JSON.stringify(finalStudents));

    const finalIds = new Set(finalStudents.map(s => s.id));
    setPickedIds(prev => prev.filter(id => finalIds.has(id)));
    if (selectedStudentId && !finalIds.has(selectedStudentId)) {
      setSelectedStudentId(null);
    }
  }, [activeClassId, teacher, classes, students, selectedStudentId]);

  const updateStudentDetail = useCallback(async (id: string, fields: Partial<Student>) => {
    const currentTeacherId = teacher?.id;
    const currentStudents = studentsRef.current;
    const studentToUpdate = currentStudents.find(s => s.id === id);
    if (!studentToUpdate) return;

    const newClassId = fields.classId || studentToUpdate.classId || activeClassId;
    const oldClassId = studentToUpdate.classId || activeClassId;
    const updatedStudent: Student = {
      ...studentToUpdate,
      ...fields,
      classId: newClassId,
      updatedAt: fields.updatedAt || Date.now(),
    };

    let nextStudentsForActiveClass = currentStudents;

    if (newClassId !== oldClassId) {
      const filtered = currentStudents.filter(s => s.id !== id);
      nextStudentsForActiveClass = filtered;
      studentsRef.current = filtered;
      setStudents(filtered);

      try {
        const targetKey = `students_class_${newClassId}`;
        const targetRaw = localStorage.getItem(targetKey);
        const targetList = targetRaw ? JSON.parse(targetRaw) : [];
        const cleanedList = targetList.filter((s: any) => s.id !== id);
        cleanedList.push(updatedStudent);
        localStorage.setItem(targetKey, JSON.stringify(cleanedList));
        if (oldClassId) {
          localStorage.setItem(`students_class_${oldClassId}`, JSON.stringify(filtered));
        }
      } catch {}

      if (currentTeacherId) {
        Promise.all([
          safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', oldClassId, 'students', id)),
          safeSetDoc(doc(db, 'teachers', currentTeacherId, 'classes', newClassId, 'students', id), updatedStudent),
        ]).catch(err => {
          console.warn('Background student class transfer sync error:', err);
        });
      }

      showToast(`បានផ្លាស់ប្ដូរថ្នាក់សិស្ស «${fields.name || studentToUpdate.name}» ទៅកាន់ថ្នាក់ផ្សេងជោគជ័យ!`);
    } else {
      const updatedList = currentStudents.map(s => (s.id === id ? updatedStudent : s));
      nextStudentsForActiveClass = updatedList;
      studentsRef.current = updatedList;
      setStudents(updatedList);

      if (activeClassId) {
        try {
          localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(updatedList));
        } catch {}
      }

      if (currentTeacherId && activeClassId) {
        safeSetDoc(
          doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', id),
          updatedStudent
        ).catch(err => {
          console.warn('Background student profile sync error:', err);
        });
      }
    }

    // Immediately persist updated student profile & avatar to Firebase Cloud so refresh & other devices see it right away
    if (teacher?.id) {
      const safeTeacher = stripSensitiveAccountFields(teacher);
      saveAccountLocalSnapshot(safeTeacher.id, safeTeacher.username, safeTeacher.email);
      const nextLiveState = {
        ...latestCloudStateRef.current,
        students: nextStudentsForActiveClass,
      };
      latestCloudStateRef.current = nextLiveState;
      try {
        const res = await cloudSaveWorkspace(safeTeacher, nextLiveState, { keepalive: true });
        if (res.ok && res.workspace) {
          realtimeSyncHandleRef.current?.notifySameBrowserTabs(res.workspace);
        }
      } catch {}
    }
  }, [activeClassId, teacher, showToast]);

  const removeStudent = useCallback((id: string) => {
    const student = students.find(s => s.id === id);
    const studentName = student ? student.name : 'សិស្សនេះ';

    confirmAction({
      title: 'លុបឈ្មោះសិស្ស',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបឈ្មោះសិស្ស «${studentName}» នេះចេញពីថ្នាក់មែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។`,
      confirmText: 'បាទ/ចាស លុប',
      variant: 'danger',
      onConfirm: async () => {
        const currentTeacherId = teacher?.id || 'local';
        markStudentAsDeleted(id, activeClassId);
        try {
          await safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', id));
        } catch (err) {
          console.error(err);
        }
        setStudents(prev => {
          const filtered = prev.filter(s => s.id !== id);
          studentsRef.current = filtered;
          if (activeClassId) {
            try {
              localStorage.setItem(`students_class_${activeClassId}`, JSON.stringify(filtered));
            } catch {}
          }
          return filtered;
        });
        if (selectedStudentId === id) setSelectedStudentId(null);
      }
    });
  }, [students, selectedStudentId, teacher, activeClassId, confirmAction]);

  const clearStudents = useCallback(() => {
    if (students.length === 0) return;

    confirmAction({
      title: 'លុបឈ្មោះសិស្សទាំងអស់',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបឈ្មោះសិស្សទាំងអស់ (${students.length} នាក់) ក្នុងថ្នាក់នេះមែនទេ? រាល់ឈ្មោះ និងពិន្ទុទាំងអស់នឹងត្រូវបាត់បង់ទាំងស្រុងពីប្រព័ន្ធ។`,
      confirmText: 'បាទ/ចាស លុបទាំងអស់',
      variant: 'danger',
      onConfirm: async () => {
        const currentTeacherId = teacher?.id || 'local';
        try {
          for (const s of students) {
            markStudentAsDeleted(s.id, activeClassId);
            safeDeleteDoc(doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', s.id)).catch(() => {});
          }
        } catch (err) {
          console.error(err);
        }
        studentsRef.current = [];
        setStudents([]);
        setSelectedStudentId(null);
        setPickedIds([]);
        if (activeClassId) {
          try {
            localStorage.setItem(`students_class_${activeClassId}`, '[]');
            localStorage.setItem(`picked_students_class_${activeClassId}`, '[]');
          } catch {}
        }
      }
    });
  }, [students, teacher, activeClassId, confirmAction]);

  const handleQuestionsGenerated = useCallback((questions: Question[]) => {
    if (!questions || questions.length === 0) return;
    const newCards: QuizCard[] = questions.map((q, i) => ({
      id: `c-${i}-${Date.now()}`,
      number: i + 1,
      question: q,
      isRevealed: false,
      status: 'idle'
    }));
    setCards(newCards);
    if (activeClassId) {
      localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(newCards));
    }
    saveClassMetadata(newCards, pickedIds);
    setActiveTab('quiz');
    appToast(`បានបង្កើតសំណួរចំនួន ${newCards.length} ដោយជោគជ័យ!`, 'success');
  }, [activeClassId, pickedIds, saveClassMetadata]);

  const handleUpdateCards = useCallback((updatedCards: QuizCard[]) => {
    setCards(updatedCards);
    if (activeClassId) {
      if (updatedCards.length === 0) {
        localStorage.removeItem(`quiz_cards_class_${activeClassId}`);
      } else {
        localStorage.setItem(`quiz_cards_class_${activeClassId}`, JSON.stringify(updatedCards));
      }
    }
    saveClassMetadata(updatedCards, pickedIds);
  }, [activeClassId, pickedIds, saveClassMetadata]);

  const handleAnswer = useCallback((correct: boolean) => {
    if (!activeCardId) return;
    const currentActiveCardId = activeCardId;

    // Immediately clear active card references and states to prevent re-opening or echo
    activeCardIdRef.current = null;
    setActiveCardId(null);
    lastSyncedQuizRef.current.activeCardId = null;
    lastSyncedQuizRef.current.activeCardIdOfCard = null;

    // Update student score if student is selected
    if (selectedStudentId) {
      // If correct answer, award 5 points into date-based activity scores system (សកម្មភាព column)
      if (correct) {
        awardStudentActivityPoints(selectedStudentId, 5);
      }

      // Add student to picked list so they are not picked again
      const updatedPickedIds = pickedIds.includes(selectedStudentId)
        ? pickedIds
        : [...pickedIds, selectedStudentId];
      setPickedIds(updatedPickedIds);
      saveClassMetadata(cards, updatedPickedIds);
    }

    // Update card status
    const updatedCards = cards.map(c => {
      if (c.id === currentActiveCardId) {
        return { ...c, isRevealed: true, status: (correct ? 'correct' : 'wrong') as any };
      }
      return c;
    });
    setCards(updatedCards);

    saveClassMetadata(updatedCards, pickedIds);

    // Immediately clear active presentation card state on Firestore
    if (teacher?.id && activeClassId) {
      safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId), {
        activeCardId: null,
        activeCard: null,
        activeCardState: 'answering'
      }, { merge: true }).catch(() => {});
    }
  }, [activeCardId, selectedStudentId, cards, pickedIds, saveClassMetadata, teacher?.id, activeClassId]);

  const resetMatch = useCallback(async () => {
    confirmAction({
      title: 'កំណត់ពិន្ទុ និងកាតឡើងវិញ',
      message: 'តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់កំណត់ពិន្ទុសិស្ស និងការបើកសន្លឹកប័ណ្ណឡើងវិញទាំងអស់មែនទេ?',
      confirmText: 'បាទ/ចាស កំណត់ឡើងវិញ',
      variant: 'warning',
      onConfirm: async () => {
        if (teacher && activeClassId) {
          try {
            for (const s of students) {
              await safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'students', s.id), {
                score: 0
              }, { merge: true });
            }
          } catch (err) {
            console.error(err);
          }
        }
        
        setStudents(prev => prev.map(s => ({ ...s, score: 0 })));
        
        const resetCards = cards.map(c => ({ ...c, isRevealed: false, status: 'idle' as any }));
        setCards(resetCards);
        setSelectedStudentId(null);
        setPickedIds([]);
        setActiveCardId(null);
        
        saveClassMetadata(resetCards, []);
      }
    });
  }, [students, cards, teacher, activeClassId, saveClassMetadata, confirmAction]);

  const resetAll = useCallback(() => {
    confirmAction({
      title: 'កំណត់កម្មវិធីឡើងវិញទាំងស្រុង',
      message: 'តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់កំណត់កម្មវិធីឡើងវិញទាំងស្រុង (Factory Reset) មែនទេ? រាល់ទិន្នន័យទាំងអស់នឹងត្រូវជម្រះ។',
      confirmText: 'បាទ/ចាស កំណត់ឡើងវិញទាំងអស់',
      variant: 'danger',
      onConfirm: () => {
        localStorage.clear();
        setStudents([]);
        setCards([]);
        setSelectedStudentId(null);
        setPickedIds([]);
        setManualCalledIds([]);
        setSubjects([]);
        setChapters([]);
        setActiveCardId(null);
        setTeacher(null);
        setClasses([]);
        setActiveClassId('');
      }
    });
  }, [confirmAction]);

  const handleLogout = () => {
    setIsLogoutModalOpen(true);
  };

  const confirmLogout = async () => {
    setIsLogoutModalOpen(false);
    setIsProfileModalOpen(false);

    // Immediately block any pending auto-saves and stop background sync polling / WebSocket
    isHydratingAccountRef.current = true;
    suppressNextAutoSaveRef.current = true;
    clearPendingSaveTimers();
    realtimeSyncHandleRef.current?.disconnect();
    realtimeSyncHandleRef.current = null;

    // Save outgoing user's own snapshot & flush BOTH profile + workspace to Firebase Cloud BEFORE clearing session
    if (teacher && getCloudSessionToken()) {
      const safeTeacher: TeacherAccount = {
        ...stripSensitiveAccountFields(teacher),
        preferences: {
          ...(teacher.preferences || {}),
          darkMode: isDarkMode,
          soundEnabled: soundOn,
          language,
          wheelDisplayMode,
          quizLeftView,
        },
      };
      saveAccountLocalSnapshot(safeTeacher.id, safeTeacher.username, safeTeacher.email);
      try {
        await Promise.race([
          Promise.allSettled([
            cloudSaveTeacherProfile(safeTeacher, { keepalive: true }),
            cloudSaveWorkspace(safeTeacher, latestCloudStateRef.current, { keepalive: true }),
          ]),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {}
    }

    await cloudLogoutSession().catch(() => {});
    await auth.signOut().catch(() => {});

    // Purge ALL active working localStorage keys so the previous teacher's data NEVER flashes or leaks into the next teacher's account
    purgeActiveWorkspaceLocalStorage();

    // Clear all active refs and application state immediately
    activeUserIdRef.current = '';
    studentsRef.current = [];
    lastLoadedClassId.current = '';
    setTeacher(null);
    setClasses([]);
    setActiveClassId('');
    setStudents([]);
    setCards([]);
    setSubjects([]);
    setChapters([]);
    setPickedIds([]);
    setManualCalledIds([]);
    setSelectedStudentId(null);
    setActiveCardId(null);
    setRemoteSyncSubPanelRev((prev) => prev + 1);
    suppressNextAutoSaveRef.current = false;
    isHydratingAccountRef.current = false;
    showToast('បានចាកចេញពីគណនី (Logged Out)');
  };

  const activeClass = classes.find(c => c.id === activeClassId) || null;

  const currentClassStudents = React.useMemo(() => {
    if (!activeClassId) return students;
    return students.filter(s => isStudentInClass(s, activeClassId, activeClass?.name));
  }, [students, activeClassId, activeClass?.name]);

  const currentClassPickedIds = React.useMemo(() => {
    const studentIds = new Set(currentClassStudents.map(s => s.id));
    return pickedIds.filter(id => studentIds.has(id));
  }, [pickedIds, currentClassStudents]);

  const currentClassManualCalledIds = React.useMemo(() => {
    const studentIds = new Set(currentClassStudents.map(s => s.id));
    return manualCalledIds.filter(id => studentIds.has(id));
  }, [manualCalledIds, currentClassStudents]);

  const selectedStudent = currentClassStudents.find(s => s.id === selectedStudentId) || null;
  const activeCard = cards.find(c => c.id === activeCardId) || null;

  const pendingApprovalStudents = React.useMemo(() => {
    return currentClassStudents.filter(s => s.isApproved === false);
  }, [currentClassStudents]);
  const pendingStudentsCount = pendingApprovalStudents.length;

  const handleApproveAllPending = async () => {
    const currentTeacherId = teacher?.id || 'local';
    if (!activeClassId) return;
    try {
      await Promise.all(
        pendingApprovalStudents.map(student => {
          const studentDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', student.id);
          return safeSetDoc(studentDocRef, { isApproved: true }, { merge: true });
        })
      );
      showToast(`បានអនុញ្ញាតសិស្សចំនួន ${pendingStudentsCount} នាក់ចូលរួម`);
    } catch (err) {
      console.error("Approve all pending failed:", err);
    }
  };

  const handleAuthLoginSuccess = useCallback((acc: TeacherAccount, initialWorkspace?: any) => {
    // Strict account switch: cancel any pending saves, disconnect old WS, clear old state, and apply Cloud workspace strictly for this userId
    clearPendingSaveTimers();
    realtimeSyncHandleRef.current?.disconnect();
    realtimeSyncHandleRef.current = null;
    isHydratingAccountRef.current = true;
    suppressNextAutoSaveRef.current = true;

    const safeAcc = stripSensitiveAccountFields(acc);
    setCloudSessionNeedsReauth(false);
    setActiveCachedUserId(safeAcc.id);
    activeUserIdRef.current = safeAcc.id;
    studentsRef.current = [];
    lastLoadedClassId.current = '';
    latestCloudStateRef.current = {
      ...latestCloudStateRef.current,
      classes: [],
      activeClassId: '',
      students: [],
      cards: [],
      subjects: [],
      chapters: [],
      pickedIds: [],
      manualCalledIds: [],
    };
    setClasses([]);
    setActiveClassId('');
    setStudents([]);
    setCards([]);
    setSubjects([]);
    setChapters([]);
    setPickedIds([]);
    setManualCalledIds([]);
    setSelectedStudentId(null);
    setActiveCardId(null);
    try {
      localStorage.setItem('logged_in_teacher', JSON.stringify(safeAcc));
    } catch {}
    setTeacher(safeAcc);
    if (initialWorkspace && typeof initialWorkspace === 'object') {
      applyRemoteWorkspaceToLiveState(safeAcc, initialWorkspace);
    }
    emitCloudSyncState('synced');
    setLoginTriggerSeq((prev) => prev + 1);
    setCloudSessionReadySeq((prev) => prev + 1);
    setRemoteSyncSubPanelRev((prev) => prev + 1);
  }, [clearPendingSaveTimers, applyRemoteWorkspaceToLiveState]);

  if (!teacher) {
    return (
      <Suspense fallback={<LazyViewFallback fullScreen />}>
        <TeacherAuthModal
          isOpen={true}
          fullScreen={true}
          onClose={() => {}}
          onLoginSuccess={handleAuthLoginSuccess}
          initialMode={authModalMode}
          language={language}
        />
      </Suspense>
    );
  }

  const activePageTitle = (() => {
    if (activeTab === 'wheel') {
      if (wheelSubTab === 'games') return language === 'km' ? 'មុខងារសប្បាយៗ' : 'Fun Games';
      if (wheelSubTab === 'pickers') return 'Random Name Pickers!';
      if (wheelSubTab === 'races') return language === 'km' ? 'ប្រណាំងសប្បាយៗ (Races!)' : 'Races!';
      return language === 'km' ? 'កងបង្វិលឈ្មោះ' : 'Spinning Wheel';
    }
    if (activeTab === 'groups') return language === 'km' ? 'បែងចែកក្រុម' : 'Groups';
    if (activeTab === 'students') return language === 'km' ? 'គ្រប់គ្រងសិស្ស' : 'Students';
    if (activeTab === 'quiz') return language === 'km' ? 'ក្ដារសំណួរ' : 'Quiz Board';
    if (activeTab === 'exams-room') return language === 'km' ? 'បន្ទប់វិញ្ញាសា' : 'Exams Room';
    if (activeTab === 'lessons') return language === 'km' ? 'មេរៀន' : 'Lessons';
    if (activeTab === 'smart-notes') return language === 'km' ? 'កំណត់ត្រា' : 'Smart Notes';
    return 'EduSpin Pro';
  })();

  const totalCalledCount =
    currentClassPickedIds.length +
    currentClassManualCalledIds.filter((id) => !currentClassPickedIds.includes(id)).length;

  return (
    <div className={`flex flex-row h-screen h-[100dvh] w-full max-w-full overflow-hidden pb-[env(safe-area-inset-bottom)] ${isDarkMode ? 'bg-[#1f1e22] text-slate-100 dark' : 'bg-[#f4f7fb] text-slate-900'}`}>
      <MinimalLoadingOverlay variant="overlay" active={loadingCloudData} />
      {/* Modern Left Vertical Sidebar (Desktop collapsible + Mobile slide-over drawer) */}
      <SidebarNavigation
        isDarkMode={isDarkMode}
        language={language}
        teacher={teacher}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        wheelSubTab={wheelSubTab}
        onSelectWheelSubTab={(sub) => setWheelSubTab(sub)}
        pendingStudentsCount={pendingStudentsCount}
        classes={classes}
        activeClassId={activeClassId}
        onSwitchClass={handleSwitchClass}
        onTogglePinClass={handleTogglePinClass}
        onRenameClass={handleOpenRenameClass}
        onRemoveClass={handleRemoveClass}
        onAddClass={handleOpenAddClass}
        onOpenProfile={() => setIsProfileModalOpen(true)}
        onOpenSettings={() => setIsSettingsDrawerOpen(true)}
        onOpenAdmin={() => {
          if (showAdminButton && teacher?.isAdmin === true) {
            setIsAdminModalOpen(true);
          }
        }}
        showAdminButton={showAdminButton && teacher?.isAdmin === true}
        pendingResetRequestsCount={pendingResetRequestsCount}
        onLogout={handleLogout}
        onOpenAuth={(mode) => {
          setAuthModalMode(mode);
          setIsAuthModalOpen(true);
        }}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapsed}
        isMobileOpen={isMobileNavOpen}
        onCloseMobile={() => setIsMobileNavOpen(false)}
      />

      {/* Right Main Content Column (independent scroll viewport) */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Minimal Top Header Bar */}
        <header className={`min-h-[3.75rem] sm:min-h-[4rem] pt-[env(safe-area-inset-top)] flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-5 lg:px-6 shrink-0 z-20 border-b transition-colors w-full max-w-full ${
          isDarkMode
            ? 'bg-[#232227]/95 border-white/10'
            : 'bg-white/95 border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
        }`}>
          {/* Left Side: Mobile Hamburger + Active Page Title / Class + Quick Stats Pills */}
          <div className="flex items-center gap-2 sm:gap-3.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setIsMobileNavOpen(true)}
              className={`lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              aria-label="Open navigation menu"
              title={language === 'km' ? 'បើកម៉ឺនុយ' : 'Open menu'}
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex items-center gap-2 sm:gap-2.5">
              <h1 className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white truncate whitespace-nowrap">
                {activePageTitle}
              </h1>
              {activeClass && (
                <>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-600 select-none">·</span>
                  <span className="hidden sm:inline text-xs font-bold text-[#255484] dark:text-sky-300 truncate max-w-[160px]">
                    {activeClass.name}
                  </span>
                </>
              )}
            </div>

            {/* Quick Stats Pills */}
            <div className="hidden md:flex items-center gap-2 shrink-0 text-xs font-bold ml-1">
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border whitespace-nowrap tabular-nums ${
                isDarkMode
                  ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                  : 'bg-slate-50 border-slate-200/90 text-slate-700'
              }`}>
                <UsersIcon className="w-3.5 h-3.5 text-[#255484] dark:text-sky-400 shrink-0" />
                <span>
                  {t('totalStudentsColon', language)}{' '}
                  <strong className="text-[#255484] dark:text-sky-300">{currentClassStudents.length}</strong>{' '}
                  {t('personsUnit', language)}
                </span>
              </div>

              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border whitespace-nowrap tabular-nums ${
                isDarkMode
                  ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                  : 'bg-slate-50 border-slate-200/90 text-slate-700'
              }`}>
                <Compass className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>
                  {t('called', language)}{' '}
                  <strong className="text-amber-600 dark:text-amber-400">{totalCalledCount}</strong>/
                  {currentClassStudents.length}
                </span>
                {currentClassManualCalledIds.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 rounded font-bold">
                    {t('teacherCalled', language)} {currentClassManualCalledIds.length}
                  </span>
                )}
              </div>

              {(currentClassPickedIds.length > 0 || currentClassManualCalledIds.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    handleResetWheelRound();
                    setManualCalledIds([]);
                    if (activeClassId) {
                      localStorage.removeItem(`manual_called_students_class_${activeClassId}`);
                    }
                  }}
                  className="px-2 py-1 text-xs font-bold text-slate-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  title={t('clearCalledTitle', language)}
                >
                  {t('clearCalled', language)}
                </button>
              )}
            </div>
          </div>

          {/* Right Side: Sound Toggle, Fullscreen Toggle, Cloud Sync Status Badge */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSound}
              className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                !soundOn
                  ? 'text-red-500 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50'
                  : (isDarkMode ? 'text-emerald-400 hover:bg-slate-800' : 'text-emerald-600 hover:bg-slate-100')
              }`}
              title={soundOn ? (language === 'km' ? 'បិទសំឡេងហ្គេម (គ្រាប់ចុច M)' : 'Mute Game Sound (Key M)') : (language === 'km' ? 'បើកសំឡេងហ្គេម (គ្រាប់ចុច M)' : 'Turn On Sound (Key M)')}
              aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
            >
              {soundOn ? <Volume2 className="w-4.5 h-4.5" /> : <VolumeX className="w-4.5 h-4.5" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className={`hidden sm:flex p-2 rounded-xl transition-all cursor-pointer ${
                isFullscreen
                  ? 'text-[#255484] bg-sky-50 dark:bg-sky-950/40 dark:text-sky-300'
                  : (isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100')
              }`}
              title={isFullscreen ? (language === 'km' ? 'ចាកចេញពីអេក្រង់ពេញ (គ្រាប់ចុច F)' : 'Exit Fullscreen (Key F)') : (language === 'km' ? 'ពង្រីកពេញអេក្រង់សម្រាប់ Projector/TV (គ្រាប់ចុច F)' : 'Enter Fullscreen (Key F)')}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? <Minimize className="w-4.5 h-4.5" /> : <Maximize className="w-4.5 h-4.5" />}
            </button>

            {/* Real-Time Cloud Sync Status Badge ("Syncing...", "Synced", "Offline - Queued", "Sync Error" + Manual Refresh / Retry) */}
            {(() => {
              const effectiveSyncState: CloudSyncIndicatorState =
                cloudSyncIndicator === 'syncing' || loadingCloudData
                  ? 'syncing'
                  : (teacher && cloudSessionNeedsReauth) || cloudSyncIndicator === 'error'
                  ? 'error'
                  : cloudSyncIndicator === 'offline'
                  ? 'offline'
                  : 'synced';

              const handleForceCloudSync = async () => {
                if (!teacher) {
                  setAuthModalMode('login');
                  setIsAuthModalOpen(true);
                  return;
                }
                try {
                  const safeTeacher: TeacherAccount = {
                    ...stripSensitiveAccountFields(teacher),
                    preferences: {
                      ...(teacher.preferences || {}),
                      darkMode: isDarkMode,
                      soundEnabled: soundOn,
                      language,
                      wheelDisplayMode,
                      quizLeftView,
                    },
                  };
                  saveAccountLocalSnapshot(safeTeacher.id, safeTeacher.username, safeTeacher.email);
                  emitCloudSyncState('syncing');

                  if (!getCloudSessionToken() || !auth.currentUser) {
                    const restored = await cloudRestoreSession();
                    if (!restored.ok || !getCloudSessionToken() || !auth.currentUser) {
                      const reason = restored.error || 'Session expired — please sign in again';
                      setCloudSessionNeedsReauth(true);
                      emitCloudSyncState('error', reason, true);
                      showToast(
                        language === 'km'
                          ? `Session បានផុតកំណត់ — សូមចូលគណនីឡើងវិញដើម្បី Sync ទៅ Cloud! (${reason})`
                          : `Session expired — please sign in again to sync with Cloud! (${reason})`
                      );
                      setAuthModalMode('login');
                      setIsAuthModalOpen(true);
                      return;
                    }
                    setCloudSessionNeedsReauth(false);
                  }

                  const saveRes = hasPendingOfflineSync(safeTeacher.id)
                    ? await flushOfflineSyncQueue(safeTeacher, latestCloudStateRef.current)
                    : await cloudSaveWorkspace(safeTeacher, latestCloudStateRef.current);

                  if (!saveRes.ok) {
                    const errSummary = saveRes.error || 'Sync failed';
                    if ('needsReauth' in saveRes && saveRes.needsReauth) {
                      setCloudSessionNeedsReauth(true);
                      emitCloudSyncState('error', errSummary, true);
                      showToast(
                        language === 'km'
                          ? 'Session បានផុតកំណត់ — សូមចូលគណនីឡើងវិញដើម្បី Sync ទៅ Cloud!'
                          : 'Session expired — please sign in again to sync with Cloud!'
                      );
                      setAuthModalMode('login');
                      setIsAuthModalOpen(true);
                      return;
                    }
                    const offline =
                      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
                      errSummary === 'Offline' ||
                      errSummary === 'Network unreachable';
                    emitCloudSyncState(offline ? 'offline' : 'error', errSummary, true);
                    showToast(
                      offline
                        ? (language === 'km'
                            ? 'គ្មានអ៊ីនធឺណិត — បានរក្សាទុកក្នុងឧបករណ៍ ហើយនឹង Sync ដោយស្វ័យប្រវត្តិ'
                            : 'Offline — saved locally and will auto-sync on reconnect')
                        : (language === 'km'
                            ? `ការ Sync ទៅ Cloud បរាជ័យ៖ ${errSummary}`
                            : `Cloud sync failed: ${errSummary}`)
                    );
                    return;
                  }

                  const latestRes = await cloudLoadLatestWorkspace(safeTeacher.id, {
                    sinceVersion: 0,
                    showIndicator: true,
                  });
                  if (latestRes.ok && latestRes.workspace) {
                    applyRemoteWorkspaceToLiveState(safeTeacher, latestRes.workspace);
                    realtimeSyncHandleRef.current?.notifySameBrowserTabs(latestRes.workspace);
                  } else if (saveRes.workspace) {
                    realtimeSyncHandleRef.current?.notifySameBrowserTabs(saveRes.workspace);
                  }

                  setCloudSessionNeedsReauth(false);
                  emitCloudSyncState('synced');
                  showToast(
                    language === 'km'
                      ? 'បាន Sync ទិន្នន័យចុងក្រោយជាមួយ Cloud គ្រប់ឧបករណ៍រួចរាល់!'
                      : 'Synced latest data with Cloud across all devices!'
                  );
                } catch (err: any) {
                  const errMsg = err?.code
                    ? `${err.code}: ${err?.message || 'Sync failed'}`
                    : (err?.message || 'Sync failed');
                  console.warn('[CloudSync] Retry Sync error:', err?.code, err?.message || err);
                  emitCloudSyncState('error', errMsg, true);
                  showToast(
                    language === 'km'
                      ? `ការ Sync ទៅ Cloud បរាជ័យ៖ ${errMsg}`
                      : `Cloud sync failed: ${errMsg}`
                  );
                }
              };

              const badgeConfig =
                effectiveSyncState === 'syncing'
                  ? {
                      label: 'Syncing...',
                      tooltip: language === 'km' ? 'កំពុង Sync ទិន្នន័យជាមួយ Cloud...' : 'Syncing changes with Cloud...',
                      classes: 'text-indigo-600 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-200/70 dark:border-indigo-800/50',
                    }
                  : effectiveSyncState === 'error'
                  ? {
                      label:
                        teacher && cloudSessionNeedsReauth
                          ? (language === 'km' ? 'ត្រូវចូលគណនីឡើងវិញ' : 'Sign in to Sync')
                          : 'Sync Error',
                      tooltip:
                        teacher && cloudSessionNeedsReauth
                          ? (cloudSyncErrorMsg
                              ? `${language === 'km' ? 'សូមចូលគណនីឡើងវិញដើម្បីភ្ជាប់ Cloud' : 'Please sign in again to sync with Cloud'} (${cloudSyncErrorMsg})`
                              : (language === 'km'
                                  ? 'សូមចូលគណនីឡើងវិញ ដើម្បីរក្សាទុក និងភ្ជាប់ទិន្នន័យលើ Cloud'
                                  : 'Please sign in again to save and sync your data with Cloud'))
                          : cloudSyncErrorMsg || (language === 'km' ? 'ការ Sync លើ Cloud បរាជ័យ — ចុច Retry Sync' : 'Cloud sync failed — click Retry Sync'),
                      classes: 'text-red-600 dark:text-red-400 bg-red-50/90 dark:bg-red-950/50 border-red-200/70 dark:border-red-800/50',
                    }
                  : effectiveSyncState === 'offline'
                  ? {
                      label: 'Offline - Queued',
                      tooltip: language === 'km' ? 'គ្មានអ៊ីនធឺណិត — ការកែប្រែត្រូវបានដាក់ជួររង់ចាំ ហើយនឹង Sync ស្វ័យប្រវត្តិពេលមានអ៊ីនធឺណិតវិញ' : 'Offline — changes queued and will auto-sync when back online',
                      classes: 'text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/70 dark:border-amber-800/50',
                    }
                  : {
                      label: language === 'km' ? 'រក្សាទុកក្នុង Cloud' : 'Saved in Cloud',
                      tooltip: teacher
                        ? (language === 'km'
                            ? `ទិន្នន័យគណនី ${teacher.username} ត្រូវបានរក្សាទុកក្នុង Cloud`
                            : `Account ${teacher.username} data is saved in the Cloud`)
                        : (language === 'km'
                            ? 'ចូលគណនីដើម្បីរក្សាទុកទិន្នន័យក្នុង Cloud គ្រប់ឧបករណ៍'
                            : 'Sign in to save your data in the Cloud across all devices'),
                      classes: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200/70 dark:border-emerald-800/50',
                    };

              return (
                <div
                  title={badgeConfig.tooltip}
                  onClick={() => {
                    if (effectiveSyncState === 'error' && cloudSyncErrorMsg) {
                      showToast(cloudSyncErrorMsg);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 font-bold text-[10px] pl-2.5 pr-1.5 py-1.5 sm:py-1 rounded-xl border select-none leading-none shrink-0 transition-colors ${badgeConfig.classes}`}
                >
                  {effectiveSyncState === 'syncing' ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  ) : effectiveSyncState === 'synced' ? (
                    <span className="inline-flex rounded-full h-2 w-2 bg-emerald-500 shrink-0" />
                  ) : effectiveSyncState === 'offline' ? (
                    <span className="inline-flex rounded-full h-2 w-2 bg-amber-500 shrink-0" />
                  ) : (
                    <span className="inline-flex rounded-full h-2 w-2 bg-red-500 shrink-0" />
                  )}

                  <span className="hidden sm:inline whitespace-nowrap">{badgeConfig.label}</span>

                  {effectiveSyncState === 'error' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleForceCloudSync();
                      }}
                      className="ml-0.5 px-1.5 py-0.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[9px] font-black tracking-tight transition-colors cursor-pointer whitespace-nowrap"
                      title={badgeConfig.tooltip}
                    >
                      {teacher && cloudSessionNeedsReauth
                        ? (language === 'km' ? 'ចូលគណនី' : 'Sign In')
                        : 'Retry Sync'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleForceCloudSync();
                      }}
                      disabled={effectiveSyncState === 'syncing'}
                      className="p-0.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
                      title={language === 'km' ? 'ចុចដើម្បី Sync ទិន្នន័យជាមួយ Cloud ឥឡូវនេះ' : 'Force refresh & sync with Cloud now'}
                      aria-label="Force Sync with Cloud"
                    >
                      <RefreshCw className={`w-3 h-3 ${effectiveSyncState === 'syncing' ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </header>

        {/* Secondary Firestore Quota Notice (hidden whenever primary Cloud D1 sync is healthy) */}
        {quotaExceeded && !quotaBannerDismissed && cloudSyncIndicator !== 'synced' && cloudSyncIndicator !== 'syncing' && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-4 py-2 flex items-center justify-between text-xs text-amber-800 dark:text-amber-200 z-10 shrink-0">
            <div className="flex items-center gap-2 flex-1 min-w-0 pr-3">
              <span className="shrink-0 flex items-center justify-center w-4 h-4 rounded-full bg-amber-500 text-white font-bold text-[10px]">!</span>
              <div className="truncate">
                <span className="font-semibold">{t('offlineBannerTitle', language)}</span>{' '}
                <span>{t('offlineBannerDesc', language)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://console.firebase.google.com/project/elevated-timer-s8gvj/firestore/databases/ai-studio-b727153d-b991-4d5d-b685-54aeb74f5665/data?openUpgradeDialog=true"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded text-[11px] transition-colors whitespace-nowrap"
              >
                {t('upgradePlan', language)}
              </a>
              <button
                onClick={() => setQuotaBannerDismissed(true)}
                className="p-1 text-amber-600 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-200 transition-colors"
                title={t('dismiss', language)}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Viewport (scrolls independently from sidebar) */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <Suspense fallback={<LazyViewFallback isDarkMode={isDarkMode} />}>
          {activeTab === 'wheel' && (
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              {/* Games Sub-Selector Bar (shown only inside Fun Games mode) */}
              {wheelSubTab === 'games' && (
                <div className={`px-3 sm:px-5 py-2 border-b flex items-center justify-between gap-2 shrink-0 z-10 ${
                  isDarkMode ? 'bg-[#1c1c21]/90 border-white/10' : 'bg-white/90 border-slate-200/80'
                }`}>
                  <div className={`flex items-center gap-1 p-1 rounded-xl border ${
                    isDarkMode ? 'bg-white/[0.04] border-white/10' : 'bg-slate-100/90 border-slate-200/80'
                  }`}>
                    <button
                      type="button"
                      onClick={() => setFunGameView('duck-race')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                        funGameView === 'duck-race'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : isDarkMode ? 'text-slate-300 hover:text-emerald-400' : 'text-slate-600 hover:text-emerald-600'
                      }`}
                    >
                      <span>🦆</span>
                      <span>{language === 'km' ? 'ប្រណាំងកូនទា' : 'Duck Race'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFunGameView('study-game')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                        funGameView === 'study-game'
                          ? 'bg-[#255484] text-white shadow-xs'
                          : isDarkMode ? 'text-slate-300 hover:text-sky-300' : 'text-slate-600 hover:text-[#255484]'
                      }`}
                    >
                      <span>🎮</span>
                      <span>Study Game</span>
                      {pendingStudentsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-slate-950 tabular-nums leading-none">
                          +{pendingStudentsCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              )}

            {/* Sub-Tab 1: Wheel Spin & Student Panel */}
            {wheelSubTab === 'wheel' && (
              <div className="flex-1 min-w-0 w-full max-w-full flex overflow-hidden">
                <section className="flex-1 min-w-0 md:basis-3/5 lg:basis-[65%] xl:basis-[67%] h-full overflow-y-auto overflow-x-hidden flex flex-col bg-slate-50 dark:bg-[#272525]">
                  <SpinningWheel
                    students={currentClassStudents}
                    pickedIds={currentClassPickedIds}
                    manualCalledIds={currentClassManualCalledIds}
                    scoredInRoundIds={scoredInRoundIds}
                    secondChanceUsedIds={secondChanceUsedIds}
                    onMarkSecondChanceUsed={handleMarkSecondChanceUsed}
                    lastCalledGender={lastCalledGender}
                    onSetLastCalledGender={handleSetLastCalledGender}
                    removeCalledMode={wheelRemoveCalledMode}
                    onToggleRemoveCalledMode={setWheelRemoveCalledMode}
                    onResetRound={handleResetWheelRound}
                    onShowToast={showToast}
                    onSetPickedIds={handleSetPickedIds}
                    onToggleManualCall={handleToggleManualCall}
                    onSelectStudent={(s) => setSelectedStudentId(s.id)}
                    onWheelPickStudent={handleWheelPickStudent}
                    onAwardActivityPoints={awardStudentActivityPoints}
                    onSetExactActivityScore={handleSetExactActivityScore}
                    selectedStudent={selectedStudent}
                    onAddStudent={addStudent}
                    onBulkAddStudents={handleBulkAddStudents}
                    showBulkInput={showWheelBulk}
                    setShowBulkInput={setShowWheelBulk}
                    isDarkMode={isDarkMode}
                    className={activeClass?.name || 'ថ្នាក់រៀន'}
                    displayMode={wheelDisplayMode}
                    onToggleDisplayMode={setWheelDisplayMode}
                  />
                </section>
                
                <aside className="hidden md:block min-w-0 overflow-hidden md:basis-2/5 lg:basis-[35%] xl:basis-[33%] h-full shrink-0 border-l border-slate-200 dark:border-[#333333]">
                  <StudentPanel
                    students={currentClassStudents}
                    pickedIds={currentClassPickedIds}
                    manualCalledIds={currentClassManualCalledIds}
                    scoredInRoundIds={scoredInRoundIds}
                    secondChanceUsedIds={secondChanceUsedIds}
                    onMarkSecondChanceUsed={handleMarkSecondChanceUsed}
                    lastCalledGender={lastCalledGender}
                    onSetLastCalledGender={handleSetLastCalledGender}
                    removeCalledMode={wheelRemoveCalledMode}
                    onResetRound={handleResetWheelRound}
                    onShowToast={showToast}
                    onSetPickedIds={handleSetPickedIds}
                    onToggleManualCall={handleToggleManualCall}
                    onAwardActivityPoints={awardStudentActivityPoints}
                    onSetExactActivityScore={handleSetExactActivityScore}
                    onAddStudent={addStudent}
                    onBulkAddStudents={handleBulkAddStudents}
                    onRemoveStudent={removeStudent}
                    onClearStudents={clearStudents}
                    onSelectStudent={(s) => setSelectedStudentId(s.id)}
                    selectedStudent={selectedStudent}
                    isDarkMode={isDarkMode}
                    activeClassName={activeClass?.name || 'ថ្នាក់រៀន'}
                    onBatchSyncStudents={handleBatchSyncStudents}
                    displayMode={wheelDisplayMode}
                    onToggleDisplayMode={setWheelDisplayMode}
                    onUpdateStudent={updateStudentDetail}
                    classes={classes}
                    activeClassId={activeClassId || ''}
                  />
                </aside>
              </div>
            )}

            {/* Sub-Tab 2: មុខងារសប្បាយៗ (Fun Games / Activities) */}
            {wheelSubTab === 'games' && (
              <div className="flex-1 min-h-0 h-full overflow-hidden flex flex-col">
                {funGameView === 'duck-race' ? (
                  <DuckRaceGame
                    students={currentClassStudents}
                    pickedIds={currentClassPickedIds}
                    manualCalledIds={currentClassManualCalledIds}
                    onSetPickedIds={handleSetPickedIds}
                    onAwardActivityPoints={awardStudentActivityPoints}
                    onSetExactActivityScore={handleSetExactActivityScore}
                    isDarkMode={isDarkMode}
                    className={activeClass?.name || 'ថ្នាក់រៀន'}
                    onSelectStudent={(s) => setSelectedStudentId(s.id)}
                  />
                ) : (
                  <StudentLobby
                    activeClassId={activeClassId}
                    className={activeClass?.name || 'ថ្នាក់រៀន'}
                    teacher={teacher}
                    activeRoomId={activeRoomId}
                    students={currentClassStudents}
                    cards={cards}
                    activeCardId={activeCardId}
                    isDarkMode={isDarkMode}
                    setActiveCardId={setActiveCardId}
                    activeCardState={activeCardState}
                    setActiveCardState={setActiveCardState}
                    activeSubjectName={subjects.find(s => s.id === activeSubjectId)?.name}
                    onNavigateToSmartNotes={() => setActiveTab('smart-notes')}
                  />
                )}
              </div>
            )}

            {/* Sub-Tab 3: Random Name Pickers! */}
            {wheelSubTab === 'pickers' && (
              <div className="flex-1 h-full overflow-hidden flex flex-col">
                <RandomNamePickers
                  students={currentClassStudents}
                  pickedIds={currentClassPickedIds}
                  manualCalledIds={currentClassManualCalledIds}
                  onSetPickedIds={handleSetPickedIds}
                  onToggleManualCall={handleToggleManualCall}
                  onAwardActivityPoints={awardStudentActivityPoints}
                  onSetExactActivityScore={handleSetExactActivityScore}
                  isDarkMode={isDarkMode}
                  className={activeClass?.name || 'ថ្នាក់រៀន'}
                  onSelectStudent={(s) => setSelectedStudentId(s.id)}
                />
              </div>
            )}

            {/* Sub-Tab 4: Race Timers! */}
            {wheelSubTab === 'races' && (
              <div className="flex-1 h-full overflow-hidden flex flex-col">
                <RaceTimersGame
                  students={currentClassStudents}
                  pickedIds={currentClassPickedIds}
                  manualCalledIds={currentClassManualCalledIds}
                  onSetPickedIds={handleSetPickedIds}
                  onAwardActivityPoints={awardStudentActivityPoints}
                  onSetExactActivityScore={handleSetExactActivityScore}
                  isDarkMode={isDarkMode}
                  className={activeClass?.name || 'ថ្នាក់រៀន'}
                  onSelectStudent={(s) => setSelectedStudentId(s.id)}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'quiz' && (
          <div className="flex-1 min-h-0 min-w-0 flex flex-row overflow-hidden">
            <aside className="md:w-[40%] md:min-w-[300px] md:max-w-[460px] h-full shrink-0 hidden md:flex flex-col bg-slate-50 dark:bg-[#272525] overflow-hidden">
              {/* Quick Switcher between Spinning Wheel (Image 1 - Default) and Student List (Image 3) */}
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-[#333333] bg-white dark:bg-[#272525] shrink-0 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200 truncate">
                    {quizLeftView === 'wheel' ? (language === 'km' ? 'កងបង្វិលសិស្ស' : 'Spinning Wheel') : (language === 'km' ? 'បញ្ជីឈ្មោះសិស្ស' : 'Student List')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0 whitespace-nowrap">
                    {currentClassStudents.length} {t('personsUnit', language)}
                  </span>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuizLeftView('wheel')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      quizLeftView === 'wheel'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title={language === 'km' ? 'បង្ហាញកងបង្វិល' : 'Show Spinning Wheel'}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{language === 'km' ? 'កងបង្វិល' : 'Wheel'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizLeftView('list')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      quizLeftView === 'list'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title={language === 'km' ? 'បង្ហាញបញ្ជីឈ្មោះ' : 'Show Student List'}
                  >
                    <UsersIcon className="w-3.5 h-3.5" />
                    <span>{language === 'km' ? 'បញ្ជី' : 'List'}</span>
                  </button>
                </div>
              </div>

              {quizLeftView === 'wheel' ? (
                <div className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center p-2">
                  <SpinningWheel
                    students={currentClassStudents}
                    pickedIds={currentClassPickedIds}
                    manualCalledIds={currentClassManualCalledIds}
                    scoredInRoundIds={scoredInRoundIds}
                    secondChanceUsedIds={secondChanceUsedIds}
                    onMarkSecondChanceUsed={handleMarkSecondChanceUsed}
                    lastCalledGender={lastCalledGender}
                    onSetLastCalledGender={handleSetLastCalledGender}
                    removeCalledMode={wheelRemoveCalledMode}
                    onToggleRemoveCalledMode={setWheelRemoveCalledMode}
                    onResetRound={handleResetWheelRound}
                    onShowToast={showToast}
                    onSetPickedIds={handleSetPickedIds}
                    onToggleManualCall={handleToggleManualCall}
                    onSelectStudent={(s) => setSelectedStudentId(s.id)}
                    onWheelPickStudent={handleWheelPickStudent}
                    onAwardActivityPoints={awardStudentActivityPoints}
                    onSetExactActivityScore={handleSetExactActivityScore}
                    selectedStudent={selectedStudent}
                    onAddStudent={addStudent}
                    onBulkAddStudents={handleBulkAddStudents}
                    showBulkInput={showWheelBulk}
                    setShowBulkInput={setShowWheelBulk}
                    isDarkMode={isDarkMode}
                    className={activeClass?.name || 'ថ្នាក់រៀន'}
                    displayMode={wheelDisplayMode}
                    onToggleDisplayMode={setWheelDisplayMode}
                    compact={true}
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-hidden">
                  <StudentPanel
                    students={currentClassStudents}
                    pickedIds={currentClassPickedIds}
                    manualCalledIds={currentClassManualCalledIds}
                    scoredInRoundIds={scoredInRoundIds}
                    secondChanceUsedIds={secondChanceUsedIds}
                    onMarkSecondChanceUsed={handleMarkSecondChanceUsed}
                    lastCalledGender={lastCalledGender}
                    onSetLastCalledGender={handleSetLastCalledGender}
                    removeCalledMode={wheelRemoveCalledMode}
                    onResetRound={handleResetWheelRound}
                    onShowToast={showToast}
                    onSetPickedIds={handleSetPickedIds}
                    onToggleManualCall={handleToggleManualCall}
                    onAwardActivityPoints={awardStudentActivityPoints}
                    onSetExactActivityScore={handleSetExactActivityScore}
                    onAddStudent={addStudent}
                    onBulkAddStudents={handleBulkAddStudents}
                    onRemoveStudent={removeStudent}
                    onClearStudents={clearStudents}
                    onSelectStudent={(s) => setSelectedStudentId(s.id)}
                    selectedStudent={selectedStudent}
                    isDarkMode={isDarkMode}
                    activeClassName={activeClass?.name || 'ថ្នាក់រៀន'}
                    onBatchSyncStudents={handleBatchSyncStudents}
                    displayMode={wheelDisplayMode}
                    onToggleDisplayMode={setWheelDisplayMode}
                    onUpdateStudent={updateStudentDetail}
                    classes={classes}
                    activeClassId={activeClassId || ''}
                  />
                </div>
              )}
            </aside>

            {/* Bright Orange line separator between student list and question board */}
            <div className="w-[3px] bg-[#f97316] h-full hidden md:block shrink-0" />

            <section className={`flex-1 min-w-0 h-full overflow-hidden flex flex-col ${
              isDarkMode ? 'bg-[#272525]' : 'bg-slate-50'
            }`}>
              <QuizPanel
                cards={cards}
                onCardClick={(c) => {
                  if (c.isRevealed) return;
                  activeCardIdRef.current = c.id;
                  setActiveCardId(c.id);
                  lastSyncedQuizRef.current.activeCardId = c.id;
                  lastSyncedQuizRef.current.activeCardIdOfCard = c.id;
                }}
                onAnswer={handleAnswer}
                onReset={resetMatch}
                activeCard={activeCard}
                onCloseActiveCard={() => {
                  activeCardIdRef.current = null;
                  setActiveCardId(null);
                  lastSyncedQuizRef.current.activeCardId = null;
                  lastSyncedQuizRef.current.activeCardIdOfCard = null;
                  if (teacher?.id && activeClassId) {
                    safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId), {
                      activeCardId: null,
                      activeCard: null,
                      activeCardState: 'answering'
                    }, { merge: true }).catch(() => {});
                  }
                }}
                selectedStudent={selectedStudent}
                chapters={chapters}
                activeRoomId={activeRoomId}
                onSelectRoom={handleSelectRoom}
                onCreateRoom={handleCreateRoom}
                onDeleteRoom={handleDeleteRoom}
                onRenameRoom={handleRenameRoom}
                onCreateChapter={handleCreateChapter}
                onRenameChapter={handleRenameChapter}
                onDeleteChapter={handleDeleteChapter}
                isDarkMode={isDarkMode}
                onUpdateCards={handleUpdateCards}
                subjects={subjects}
                activeSubjectId={activeSubjectId}
                onSelectSubject={handleSelectSubject}
                onCreateSubject={handleCreateSubject}
                onRenameSubject={handleRenameSubject}
                onDeleteSubject={handleDeleteSubject}
                onOpenLessonModal={() => setIsLessonModalOpen(true)}
              />
            </section>
          </div>
        )}

        {activeTab === 'groups' && (
          <div className={`flex-1 h-full overflow-y-auto ${isDarkMode ? 'bg-[#272525]' : 'bg-slate-50'}`}>
            <GroupDivider
              students={currentClassStudents}
              activeClassName={activeClass?.name || 'ថ្នាក់រៀន'}
              activeClassId={activeClassId || ''}
              teacher={teacher}
              classes={classes}
              isDarkMode={isDarkMode}
              onBatchSyncStudents={handleBatchSyncStudents}
              onNavigateTab={(tab) => setActiveTab(tab as any)}
              onAwardGroupWorkPoints={awardStudentGroupWorkPoints}
              onUpdateStudentDetail={updateStudentDetail}
            />
          </div>
        )}

        {activeTab === 'stopwatch' && (
          <div className={`flex-1 h-full overflow-y-auto ${isDarkMode ? 'bg-[#272525]' : 'bg-slate-50'}`}>
            <StopwatchPanel
              isDarkMode={isDarkMode}
              teacher={teacher}
              activeClassId={activeClassId || ''}
              className={activeClass?.name || 'ថ្នាក់រៀន'}
              onNavigateTab={(tab) => setActiveTab(tab as any)}
            />
          </div>
        )}

        {activeTab === 'students' && (
          <div className={`flex-1 h-full overflow-y-auto ${isDarkMode ? 'bg-[#272525]' : 'bg-slate-50'}`}>
            <StudentManager
              students={students}
              classes={classes}
              activeClassId={activeClassId}
              isDarkMode={isDarkMode}
              teacher={teacher}
              onAddStudentDetail={addStudentDetail}
              onRemoveStudent={removeStudent}
              onClearStudents={clearStudents}
              onUpdateStudentDetail={updateStudentDetail}
              onBulkAddStudents={handleBulkAddStudents}
              onBatchSyncStudents={handleBatchSyncStudents}
              onSwitchClass={handleSwitchClass}
              subjects={subjects}
              activeSubjectId={activeSubjectId}
              activeSubjectName={subjects.find(s => s.id === activeSubjectId)?.name || 'រូបវិទ្យា'}
              onSelectSubject={handleSelectSubject}
              onCreateSubject={handleCreateSubject}
              onRenameSubject={handleRenameSubject}
              onDeleteSubject={handleDeleteSubject}
            />
          </div>
        )}

        {activeTab === 'student-lobby' && (
          <StudentLobby
            activeClassId={activeClassId}
            className={activeClass?.name || 'ថ្នាក់រៀន'}
            teacher={teacher}
            activeRoomId={activeRoomId}
            students={currentClassStudents}
            cards={cards}
            activeCardId={activeCardId}
            isDarkMode={isDarkMode}
            setActiveCardId={setActiveCardId}
            activeCardState={activeCardState}
            setActiveCardState={setActiveCardState}
            activeSubjectName={subjects.find(s => s.id === activeSubjectId)?.name}
            onNavigateToSmartNotes={() => setActiveTab('smart-notes')}
          />
        )}

        {activeTab === 'lessons' && (
          <div key={`lessons-${activeClassId || 'general'}-${remoteSyncSubPanelRev}`} className="flex-1 h-full overflow-hidden">
            <LessonsPanel
              activeClassId={activeClassId || ''}
              activeClassName={activeClass?.name || 'ថ្នាក់រៀន'}
              isDarkMode={isDarkMode}
              teacher={teacher}
            />
          </div>
        )}

        {activeTab === 'exams-room' && (
          <div key={`exams-${activeClassId || 'general'}-${remoteSyncSubPanelRev}`} className={`flex-1 h-full overflow-y-auto ${isDarkMode ? 'bg-[#272525]' : 'bg-slate-50'}`}>
            <ExamsPanel
              activeClassId={activeClassId || ''}
              activeClassName={activeClass?.name || 'ថ្នាក់រៀន'}
              isDarkMode={isDarkMode}
              teacher={teacher}
              classes={classes}
              onSwitchClass={handleSwitchClass}
              subjects={subjects}
              activeSubjectId={activeSubjectId}
              activeSubjectName={subjects.find(s => s.id === activeSubjectId)?.name || 'រូបវិទ្យា'}
              onSelectSubject={handleSelectSubject}
            />
          </div>
        )}

        {activeTab === 'smart-notes' && (
          <div key={`notes-${remoteSyncSubPanelRev}`} className="flex-1 h-full overflow-hidden">
            <SmartNotesApp isDarkMode={isDarkMode} />
          </div>
        )}
          </Suspense>
      </main>
      </div>

      {isLessonModalOpen && (
        <Suspense fallback={null}>
          <LessonModal
            isOpen={isLessonModalOpen}
            onClose={() => setIsLessonModalOpen(false)}
            onQuestionsGenerated={handleQuestionsGenerated}
            activeClassName={activeClass?.name}
            activeSubjectName={subjects.find(s => s.id === activeSubjectId)?.name}
          />
        </Suspense>
      )}

      {isAuthModalOpen && (
        <Suspense fallback={null}>
          <TeacherAuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            onLoginSuccess={handleAuthLoginSuccess}
            initialMode={authModalMode}
            language={language}
          />
        </Suspense>
      )}

      {teacher && isProfileModalOpen && (
        <Suspense fallback={null}>
          <TeacherProfileModal
            isOpen={isProfileModalOpen}
            onClose={() => setIsProfileModalOpen(false)}
            teacher={teacher}
            onUpdateTeacher={(updated) => {
              const safeUpdated = stripSensitiveAccountFields(updated);
              setTeacher(safeUpdated);
              saveAccountLocalSnapshot(safeUpdated.id, safeUpdated.username, safeUpdated.email);
            }}
            onLogout={() => {
              setIsProfileModalOpen(false);
              setIsLogoutModalOpen(true);
            }}
          />
        </Suspense>
      )}

      {teacher && showAdminButton && teacher.isAdmin === true && isAdminModalOpen && (
        <Suspense fallback={null}>
          <AdminAccountsModal
            isOpen={isAdminModalOpen}
            onClose={() => setIsAdminModalOpen(false)}
            teacher={teacher}
            language={language}
            isDarkMode={isDarkMode}
            initialTab={pendingResetRequestsCount > 0 ? 'requests' : 'list'}
            onAdminClaimed={(updated) => {
              const safeUpdated = stripSensitiveAccountFields(updated);
              setTeacher(safeUpdated);
              setShowAdminButton(Boolean(safeUpdated.isAdmin));
            }}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {classModalState.isOpen && (
        <Suspense fallback={null}>
          <ClassModal
            isOpen={classModalState.isOpen}
            mode={classModalState.mode}
            currentName={classModalState.currentName}
            onClose={() => setClassModalState(prev => ({ ...prev, isOpen: false }))}
            onSave={handleSaveClassModal}
            onDelete={() => {
              if (classModalState.classId) {
                const cls = classes.find(c => c.id === classModalState.classId);
                setClassModalState(prev => ({ ...prev, isOpen: false }));
                if (cls) {
                  handleRemoveClass({ stopPropagation: () => {} } as any, cls.id, cls.name);
                }
              }
            }}
          />
        </Suspense>
      )}

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {isLogoutModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/50 flex items-center justify-center shrink-0 text-red-600 dark:text-red-400">
                  <LogOut className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('confirmLogoutTitle', language)}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Logout Account</p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('confirmLogoutDesc', language)}
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                >
                  {t('cancel', language)}
                </button>
                <button
                  type="button"
                  onClick={confirmLogout}
                  className="px-4 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 active:scale-98 text-white rounded-xl transition-all shadow-md shadow-red-600/20 cursor-pointer flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('logout', language)}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* iOS Settings & Menu Drawer (Slide Right-to-Left Blue Glass) */}
      {isSettingsDrawerOpen && (
        <Suspense fallback={null}>
          <SettingsMenuDrawer
            isOpen={isSettingsDrawerOpen}
            onClose={() => setIsSettingsDrawerOpen(false)}
            isDarkMode={isDarkMode}
            onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
            soundOn={soundOn}
            onToggleSound={toggleSound}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            onOpenShortcuts={() => setIsShortcutsModalOpen(true)}
            onOpenLessonModal={() => setIsLessonModalOpen(true)}
            onResetAll={resetAll}
            teacher={teacher}
            onOpenAuth={(mode) => {
              setAuthModalMode(mode);
              setIsAuthModalOpen(true);
            }}
            onLogout={() => setIsLogoutModalOpen(true)}
            onOpenProfile={() => setIsProfileModalOpen(true)}
            language={language}
            onLanguageChange={setLanguage}
            classes={classes}
            students={students}
            subjects={subjects}
            cards={cards}
            chapters={chapters}
            activeClassId={activeClassId}
            onRestoreFullData={handleRestoreFullData}
            onTeacherUpdated={(updated) => {
              const safeUpdated = stripSensitiveAccountFields(updated);
              setTeacher(safeUpdated);
              try {
                localStorage.setItem('logged_in_teacher', JSON.stringify(safeUpdated));
              } catch {}
              saveTeacherToLocalRegistry(safeUpdated);
            }}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* Backup & Restore Modal */}
      {isBackupModalOpen && (
        <Suspense fallback={null}>
          <BackupRestoreModal
            isOpen={isBackupModalOpen}
            onClose={() => setIsBackupModalOpen(false)}
            classes={classes}
            students={students}
            subjects={subjects}
            cards={cards}
            chapters={chapters}
            activeClassId={activeClassId}
            teacher={teacher}
            onRestoreData={handleRestoreFullData}
            onShowToast={showToast}
            isDarkMode={isDarkMode}
          />
        </Suspense>
      )}

      {/* Google Sheets Synchronization & Auto-Backup Modal */}
      {isGoogleSheetsModalOpen && (
        <Suspense fallback={null}>
          <GoogleSheetsSyncModal
            isOpen={isGoogleSheetsModalOpen}
            onClose={() => {
              setIsGoogleSheetsModalOpen(false);
              setGoogleSheetsCustomPayload(null);
            }}
            className={googleSheetsCustomPayload?.className || classes.find(c => c.id === activeClassId)?.name || 'ថ្នាក់រៀន'}
            classId={googleSheetsCustomPayload?.classId || activeClassId}
            students={googleSheetsCustomPayload?.students || currentClassStudents}
            selectedMonth={googleSheetsCustomPayload?.selectedMonth || 'តុលា'}
            activeSubjectName={googleSheetsCustomPayload?.subjectName || subjects.find(s => s.id === activeSubjectId)?.name || 'រូបវិទ្យា'}
            activeSubjectId={googleSheetsCustomPayload?.subjectId || activeSubjectId}
            attendanceMap={googleSheetsCustomPayload?.attendanceMap}
            attendanceReasons={googleSheetsCustomPayload?.attendanceReasons}
            attendanceDate={googleSheetsCustomPayload?.attendanceDate}
            initialSyncScores={googleSheetsCustomPayload?.syncScores}
            initialSyncAttendance={googleSheetsCustomPayload?.syncAttendance}
            initialSyncStatus={googleSheetsCustomPayload?.syncStatus}
            allClasses={classes}
            allSubjects={subjects}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Guide Modal */}
      {isShortcutsModalOpen && (
        <Suspense fallback={null}>
          <ShortcutsHelpModal
            isOpen={isShortcutsModalOpen}
            onClose={() => setIsShortcutsModalOpen(false)}
            isDarkMode={isDarkMode}
          />
        </Suspense>
      )}

      {/* Floating Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900/95 dark:bg-white text-white dark:text-slate-900 font-bold text-xs shadow-2xl backdrop-blur-md flex items-center gap-2.5 border border-white/20 select-none pointer-events-none"
          >
            <Sparkles className="w-4 h-4 text-amber-400 dark:text-amber-500" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}


