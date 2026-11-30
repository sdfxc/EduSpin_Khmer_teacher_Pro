import React, { useState, useEffect } from 'react';
import { 
  Crown, QrCode, Award, Trophy, Sparkles, Timer, Check, Copy, 
  Plus, Users, CheckCircle, TrendingUp, UserCheck, Volume2, Tv, RefreshCw, Smartphone,
  HelpCircle, AlertCircle, Play, ArrowRight, XCircle, Info, ChevronRight, Pencil, Trash2,
  GraduationCap, BookOpen, School, PenTool
} from 'lucide-react';
import { doc, collection, onSnapshot, getDocs, setDoc, deleteDoc } from 'firebase/firestore';
import { db, safeSetDoc, safeDeleteDoc, cleanFirestoreData } from '../lib/firebase';
import {
  StudyGameRealtimeClient,
  StudyGameServerMessage,
  fetchStudyGameState,
  postStudyGameApi,
  getPublicAppOrigin,
} from '../lib/studyGameRealtimeClient';
import FormulaRenderer from './FormulaRenderer';
import { Student, QuizCard } from '../types';
import confetti from 'canvas-confetti';
import { useConfirm } from '../context/ConfirmContext.tsx';

interface StudentLobbyProps {
  activeClassId: string;
  className: string;
  teacher: any;
  activeRoomId: string | null;
  students: Student[];
  cards: QuizCard[];
  activeCardId: string | null;
  isDarkMode: boolean;
  setActiveCardId: (id: string | null) => void;
  activeCardState: 'answering' | 'revealed';
  setActiveCardState: (state: 'answering' | 'revealed') => void;
  activeSubjectName?: string;
  onNavigateToSmartNotes?: () => void;
}

export default function StudentLobby({
  activeClassId,
  className,
  teacher,
  activeRoomId,
  students,
  cards,
  activeCardId,
  isDarkMode,
  setActiveCardId,
  activeCardState,
  setActiveCardState,
  activeSubjectName,
  onNavigateToSmartNotes
}: StudentLobbyProps) {
  const { confirmAction } = useConfirm();
  const [copied, setCopied] = useState(false);
  const [showPodium, setShowPodium] = useState(false);
  const [revealStep, setRevealStep] = useState(0); // 0 = none, 1 = Rank 5, 2 = Rank 4, 3 = Rank 3, 4 = Rank 2, 5 = Rank 1
  const [liveLeftTime, setLiveLeftTime] = useState<number>(25);
  const [selectedDomain, setSelectedDomain] = useState<'auto' | 'aistudio' | 'vercel'>('auto');
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [editingLobbyStudentId, setEditingLobbyStudentId] = useState<string | null>(null);
  const [editingLobbyStudentName, setEditingLobbyStudentName] = useState('');
  const [autoApprove, setAutoApprove] = useState<boolean>(() => {
    const saved = localStorage.getItem(`auto_approve_students_${activeClassId}`);
    return saved ? JSON.parse(saved) : false;
  });
  const [liveFirestoreStudents, setLiveFirestoreStudents] = useState<Student[]>([]);
  const [wsStudents, setWsStudents] = useState<Student[]>([]);
  const [optimisticApprovedIds, setOptimisticApprovedIds] = useState<Record<string, boolean>>({});
  const [optimisticDeclinedIds, setOptimisticDeclinedIds] = useState<Record<string, boolean>>({});
  const [isRefreshingPending, setIsRefreshingPending] = useState(false);
  const [profileSchoolOverride, setProfileSchoolOverride] = useState<{ schoolName?: string; schoolLogoUrl?: string }>(() => {
    try {
      const saved = localStorage.getItem('logged_in_teacher');
      if (saved) {
        const parsed = JSON.parse(saved);
        return { schoolName: parsed?.schoolName, schoolLogoUrl: parsed?.schoolLogoUrl };
      }
    } catch {}
    return {};
  });

  useEffect(() => {
    const syncTeacherProfile = () => {
      try {
        const saved = localStorage.getItem('logged_in_teacher');
        if (saved) {
          const parsed = JSON.parse(saved);
          setProfileSchoolOverride({
            schoolName: parsed?.schoolName,
            schoolLogoUrl: parsed?.schoolLogoUrl,
          });
        }
      } catch {}
    };
    window.addEventListener('teacher-profile-updated', syncTeacherProfile);
    window.addEventListener('teacher-logo-updated', syncTeacherProfile);
    return () => {
      window.removeEventListener('teacher-profile-updated', syncTeacherProfile);
      window.removeEventListener('teacher-logo-updated', syncTeacherProfile);
    };
  }, []);

  const effectiveSchoolName =
    (teacher?.schoolName && String(teacher.schoolName).trim()) ||
    (profileSchoolOverride.schoolName && String(profileSchoolOverride.schoolName).trim()) ||
    'ក្រសួងអប់រំ យុវជន និងកីឡា';
  const effectiveSchoolLogo =
    (teacher?.schoolLogoUrl && String(teacher.schoolLogoUrl).trim()) ||
    (profileSchoolOverride.schoolLogoUrl && String(profileSchoolOverride.schoolLogoUrl).trim()) ||
    '';

  const effectiveTeacherId = teacher?.id || 'local';
  const realtimeClientRef = React.useRef<StudyGameRealtimeClient | null>(null);
  const autoApproveRef = React.useRef(autoApprove);
  autoApproveRef.current = autoApprove;

  const activeCard = cards.find(c => c.id === activeCardId) || null;
  const activeCardRef = React.useRef<QuizCard | null>(activeCard);
  activeCardRef.current = activeCard;
  const activeCardIdRef = React.useRef<string | null>(activeCardId);
  activeCardIdRef.current = activeCardId;
  const activeCardStateRef = React.useRef<'answering' | 'revealed'>(activeCardState);
  activeCardStateRef.current = activeCardState;
  const cardsRef = React.useRef<QuizCard[]>(cards);
  cardsRef.current = cards;
  const activeRoomIdRef = React.useRef<string | null>(activeRoomId);
  activeRoomIdRef.current = activeRoomId;
  const studentsPropRef = React.useRef<Student[]>(students);
  studentsPropRef.current = students;

  const pushQuestionRealtime = React.useCallback(
    (
      nextCardId: string | null,
      nextCardState: 'answering' | 'revealed',
      nextCard: QuizCard | null
    ) => {
      if (!activeClassId) return;
      const cardIdx = nextCardId ? cardsRef.current.findIndex(c => c.id === nextCardId) : -1;
      const payload = {
        activeRoomId: activeRoomIdRef.current,
        activeCardId: nextCardId,
        activeCardState: nextCardState,
        activeCard: nextCard,
        cardIndex: cardIdx,
        totalCards: cardsRef.current.length,
      };
      const sent = realtimeClientRef.current?.send({
        type: 'teacher:question_update',
        payload,
      });
      if (!sent) {
        postStudyGameApi('question', {
          teacherId: effectiveTeacherId,
          classId: activeClassId,
          ...payload,
        }).catch(() => {});
      }
    },
    [activeClassId, effectiveTeacherId]
  );

  // Sync live students from BOTH the real-time server AND Firestore
  const fetchLiveStudentsFromCloud = React.useCallback(async (showSpinner = false) => {
    if (!activeClassId || !effectiveTeacherId) return;
    if (showSpinner) setIsRefreshingPending(true);
    try {
      const [serverSnap, cloudSnap] = await Promise.all([
        fetchStudyGameState(effectiveTeacherId, activeClassId),
        Promise.race([
          getDocs(collection(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students')),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
        ]).catch(() => null),
      ]);

      if (serverSnap && Array.isArray(serverSnap.students)) {
        setWsStudents(serverSnap.students);
      }

      if (cloudSnap) {
        const list: Student[] = [];
        cloudSnap.forEach((docSnap) => {
          const raw = docSnap.data() as Student;
          if (!raw) return;
          list.push({ ...raw, id: raw.id || docSnap.id, classId: raw.classId || activeClassId });
        });
        setLiveFirestoreStudents(list);
      }
    } catch (err) {
      console.warn('[StudentLobby] Live student refresh warning:', err);
    } finally {
      if (showSpinner) setIsRefreshingPending(false);
    }
  }, [activeClassId, effectiveTeacherId]);

  // Real-time WebSocket connection to authoritative Study Game room on server
  useEffect(() => {
    setWsStudents([]);
    if (!activeClassId || !effectiveTeacherId) return;

    let wsConnected = false;

    const pushInitialRoomSync = (client: StudyGameRealtimeClient) => {
      const currentCard = activeCardRef.current;
      const cardIdx = activeCardIdRef.current
        ? cardsRef.current.findIndex(c => c.id === activeCardIdRef.current)
        : -1;
      client.send({
        type: 'teacher:sync_room',
        payload: {
          autoApprove: autoApproveRef.current,
          activeRoomId: activeRoomIdRef.current,
          activeCardId: activeCardIdRef.current,
          activeCardState: activeCardStateRef.current,
          activeCard: currentCard,
          cardIndex: cardIdx,
          totalCards: cardsRef.current.length,
          students: studentsPropRef.current,
        },
      });
    };

    const client = new StudyGameRealtimeClient({
      teacherId: effectiveTeacherId,
      classId: activeClassId,
      role: 'teacher',
      onConnectionChange: (connected) => {
        wsConnected = connected;
        if (connected) {
          pushInitialRoomSync(client);
        }
      },
      onMessage: (msg: StudyGameServerMessage) => {
        if (msg.type === 'room:state' || msg.type === 'room:students_updated') {
          if (Array.isArray(msg.students)) {
            setWsStudents(msg.students);
          }
        }
      },
    });
    realtimeClientRef.current = client;

    // Also sync initial state via HTTP immediately so students connecting before WS open see latest state
    postStudyGameApi('sync-room', {
      teacherId: effectiveTeacherId,
      classId: activeClassId,
      autoApprove: autoApproveRef.current,
      activeRoomId: activeRoomIdRef.current,
      activeCardId: activeCardIdRef.current,
      activeCardState: activeCardStateRef.current,
      activeCard: activeCardRef.current,
      cardIndex: activeCardIdRef.current
        ? cardsRef.current.findIndex(c => c.id === activeCardIdRef.current)
        : -1,
      totalCards: cardsRef.current.length,
      students: studentsPropRef.current,
    })
      .then((snap) => {
        if (snap && Array.isArray(snap.students)) {
          setWsStudents(snap.students);
        }
      })
      .catch(() => {});

    // Lightweight HTTP fallback ONLY if WebSocket is unavailable (e.g., strict proxy)
    const fallbackPoll = setInterval(() => {
      if (!wsConnected) {
        fetchStudyGameState(effectiveTeacherId, activeClassId)
          .then((snap) => {
            if (snap && Array.isArray(snap.students)) {
              setWsStudents(snap.students);
            }
          })
          .catch(() => {});
      }
    }, 3000);

    return () => {
      clearInterval(fallbackPoll);
      client.close();
      if (realtimeClientRef.current === client) {
        realtimeClientRef.current = null;
      }
    };
  }, [activeClassId, effectiveTeacherId]);

  // Keep server room active question synchronized whenever activeCardId/state changes from anywhere
  useEffect(() => {
    if (!activeClassId) return;
    pushQuestionRealtime(activeCardId, activeCardState, activeCard);
  }, [activeClassId, activeCardId, activeCardState, activeCard?.id, pushQuestionRealtime]);

  // Firestore real-time listener (persistent backup alongside WebSocket)
  useEffect(() => {
    setLiveFirestoreStudents([]);
    setOptimisticApprovedIds({});
    setOptimisticDeclinedIds({});
    if (!activeClassId || !effectiveTeacherId) return;

    const studentsCollRef = collection(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students');
    let unsubscribe = () => {};
    try {
      unsubscribe = onSnapshot(
        studentsCollRef,
        (snapshot) => {
          const list: Student[] = [];
          snapshot.forEach((docSnap) => {
            const raw = docSnap.data() as Student;
            if (!raw) return;
            list.push({ ...raw, id: raw.id || docSnap.id, classId: raw.classId || activeClassId });
          });
          setLiveFirestoreStudents(list);
        },
        (err) => {
          console.warn('[StudentLobby] Direct onSnapshot warning:', err);
        }
      );
    } catch (err) {
      console.warn('[StudentLobby] Could not start direct onSnapshot:', err);
    }

    // One-shot initial fetch on mount (no aggressive 4s Firestore polling loop!)
    fetchLiveStudentsFromCloud(false);

    return () => {
      unsubscribe();
    };
  }, [activeClassId, effectiveTeacherId, fetchLiveStudentsFromCloud]);

  // Merge prop students + Firestore live students + WebSocket live students
  const mergedStudents = React.useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      if (s && s.id) map.set(s.id, s);
    }
    for (const live of liveFirestoreStudents) {
      if (live && live.id) {
        const existing = map.get(live.id);
        map.set(live.id, existing ? { ...existing, ...live } : live);
      }
    }
    for (const wsS of wsStudents) {
      if (wsS && wsS.id) {
        const existing = map.get(wsS.id);
        if (!existing) {
          map.set(wsS.id, wsS);
        } else {
          // Prefer live WebSocket answer & higher score; once approved anywhere, keep approved
          const isApproved =
            existing.isApproved === true || wsS.isApproved === true
              ? true
              : wsS.isApproved === false || existing.isApproved === false
              ? false
              : undefined;
          map.set(wsS.id, {
            ...existing,
            ...wsS,
            isApproved,
            score: Math.max(Number(existing.score || 0), Number(wsS.score || 0)),
          });
        }
      }
    }
    const result: Student[] = [];
    map.forEach((s) => {
      if (optimisticDeclinedIds[s.id]) return;
      if (optimisticApprovedIds[s.id]) {
        result.push({ ...s, isApproved: true });
      } else {
        result.push(s);
      }
    });
    return result;
  }, [students, liveFirestoreStudents, wsStudents, optimisticApprovedIds, optimisticDeclinedIds]);

  const currentQuestion = activeCard?.question || null;

  // Filter approved and pending join requests
  const approvedStudents = mergedStudents.filter(s => s.isApproved !== false);
  const pendingApprovalStudents = mergedStudents.filter(s => s.isApproved === false);

  const answeredStudents = approvedStudents.filter(s => s.currentAnswerCardId === activeCardId);
  const numberAnswered = answeredStudents.length;
  const totalStudentsCount = approvedStudents.length;

  const correctStudents = answeredStudents.filter(s => s.currentAnswerIsCorrect === true);
  const wrongStudents = answeredStudents.filter(s => s.currentAnswerIsCorrect === false || s.currentAnswerIndex === -1);
  const pendingStudents = approvedStudents.filter(s => s.currentAnswerCardId !== activeCardId);

  const writeStudentApproval = async (studentId: string) => {
    const targetStudent = mergedStudents.find(s => s.id === studentId);
    const studentDocRef = doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', studentId);
    const payload = cleanFirestoreData(
      targetStudent
        ? { ...targetStudent, isApproved: true, classId: activeClassId }
        : { isApproved: true }
    );
    await Promise.race([
      setDoc(studentDocRef, payload, { merge: true }),
      new Promise<void>((resolve) => setTimeout(resolve, 4000))
    ]);
  };

  const broadcastApproveRealtime = (studentIds: string[]) => {
    if (!activeClassId || studentIds.length === 0) return;
    const sent = realtimeClientRef.current?.send({
      type: 'teacher:approve_students',
      studentIds,
    });
    if (!sent) {
      postStudyGameApi('approve', {
        teacherId: effectiveTeacherId,
        classId: activeClassId,
        studentIds,
      }).catch(() => {});
    }
  };

  const handleApproveStudent = async (studentId: string) => {
    if (!activeClassId) return;
    setOptimisticApprovedIds(prev => ({ ...prev, [studentId]: true }));
    setSelectedPendingIds(prev => prev.filter(id => id !== studentId));
    // Instant real-time unlock on student device via WebSocket
    broadcastApproveRealtime([studentId]);
    try {
      await writeStudentApproval(studentId);
    } catch (err) {
      console.error("Student approval failed:", err);
      await safeSetDoc(doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', studentId), { isApproved: true }, { merge: true });
    }
  };

  const handleApproveAllStudents = async () => {
    if (!activeClassId || pendingApprovalStudents.length === 0) return;
    const idsToApprove = pendingApprovalStudents.map(s => s.id);
    setOptimisticApprovedIds(prev => {
      const next = { ...prev };
      idsToApprove.forEach(id => { next[id] = true; });
      return next;
    });
    setSelectedPendingIds([]);
    broadcastApproveRealtime(idsToApprove);
    try {
      await Promise.all(idsToApprove.map(id => writeStudentApproval(id)));
    } catch (err) {
      console.error("All students approval failed:", err);
    }
  };

  const handleToggleAutoApprove = async () => {
    const nextVal = !autoApprove;
    setAutoApprove(nextVal);
    localStorage.setItem(`auto_approve_students_${activeClassId}`, JSON.stringify(nextVal));
    const currentTeacherId = teacher?.id || 'local';
    if (activeClassId) {
      const sent = realtimeClientRef.current?.send({
        type: 'teacher:set_auto_approve',
        autoApprove: nextVal,
      });
      if (!sent) {
        postStudyGameApi('auto-approve', {
          teacherId: currentTeacherId,
          classId: activeClassId,
          autoApprove: nextVal,
        }).catch(() => {});
      }
      try {
        const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
        await safeSetDoc(classDocRef, { autoApproveStudents: nextVal }, { merge: true });
      } catch (e) {
        console.error("Failed to update auto-approve in Firestore:", e);
      }
    }
    if (nextVal && pendingApprovalStudents.length > 0) {
      handleApproveAllStudents();
    }
  };

  const handleToggleSelectPending = (id: string) => {
    setSelectedPendingIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllPending = () => {
    if (selectedPendingIds.length === pendingApprovalStudents.length) {
      setSelectedPendingIds([]);
    } else {
      setSelectedPendingIds(pendingApprovalStudents.map(s => s.id));
    }
  };

  const handleApproveSelected = async () => {
    if (selectedPendingIds.length === 0 || !activeClassId) return;
    const idsToApprove = [...selectedPendingIds];
    setOptimisticApprovedIds(prev => {
      const next = { ...prev };
      idsToApprove.forEach(id => { next[id] = true; });
      return next;
    });
    setSelectedPendingIds([]);
    broadcastApproveRealtime(idsToApprove);
    try {
      await Promise.all(idsToApprove.map(studentId => writeStudentApproval(studentId)));
    } catch (err) {
      console.error("Batch approve failed:", err);
    }
  };

  // Audio alert chime when new pending students join
  const prevPendingCountRef = React.useRef(pendingApprovalStudents.length);
  useEffect(() => {
    if (pendingApprovalStudents.length > prevPendingCountRef.current) {
      try {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContext) {
          const ctx = new AudioContext();
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
          gain.gain.setValueAtTime(0.15, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
          osc.start(now);
          osc.stop(now + 0.35);
        }
      } catch {}
    }
    if (autoApprove && pendingApprovalStudents.length > 0) {
      handleApproveAllStudents();
    }
    prevPendingCountRef.current = pendingApprovalStudents.length;
  }, [pendingApprovalStudents.length, autoApprove]);

  const handleDeclineStudent = async (studentId: string) => {
    if (!activeClassId) return;
    setOptimisticDeclinedIds(prev => ({ ...prev, [studentId]: true }));
    setSelectedPendingIds(prev => prev.filter(id => id !== studentId));
    const sent = realtimeClientRef.current?.send({
      type: 'teacher:decline_student',
      studentId,
    });
    if (!sent) {
      postStudyGameApi('decline', {
        teacherId: effectiveTeacherId,
        classId: activeClassId,
        studentId,
      }).catch(() => {});
    }
    try {
      const studentDocRef = doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', studentId);
      await Promise.race([
        deleteDoc(studentDocRef),
        new Promise<void>((resolve) => setTimeout(resolve, 4000))
      ]);
    } catch (err) {
      console.error("Decline student failed:", err);
      await safeDeleteDoc(doc(db, 'teachers', effectiveTeacherId, 'classes', activeClassId, 'students', studentId));
    }
  };

  const handleEditStudentNameInLobby = (studentId: string, currentName: string) => {
    setEditingLobbyStudentId(studentId);
    setEditingLobbyStudentName(currentName);
  };

  const handleSaveStudentNameInLobby = async (studentId: string, originalName: string) => {
    const trimmedName = editingLobbyStudentName.trim();
    setEditingLobbyStudentId(null);
    if (trimmedName && trimmedName !== originalName) {
      const currentTeacherId = teacher?.id || 'local';
      try {
        const studentDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', studentId);
        await safeSetDoc(studentDocRef, { name: trimmedName }, { merge: true });
      } catch (err) {
        console.error("Failed to update student name in lobby:", err);
      }
    }
  };

  const handleRemoveStudentFromLobby = (studentId: string, studentName: string) => {
    confirmAction({
      title: 'លុបសិស្សចេញពីបន្ទប់',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសិស្ស «${studentName}» នេះចេញពីបន្ទប់មែនទេ?`,
      confirmText: 'បាទ/ចាស លុបចេញ',
      variant: 'danger',
      onConfirm: async () => {
        const currentTeacherId = teacher?.id || 'local';
        try {
          const studentDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId, 'students', studentId);
          await safeDeleteDoc(studentDocRef);
        } catch (err) {
          console.error("Failed to delete student in lobby:", err);
        }
      }
    });
  };

  // 1. Reveal answer triggers (instant WebSocket broadcast + Firestore write)
  const handleRevealAnswer = async () => {
    setActiveCardState('revealed');
    if (!activeClassId) return;
    pushQuestionRealtime(activeCardId, 'revealed', activeCard);
    const currentTeacherId = teacher?.id || 'local';
    try {
      const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
      await safeSetDoc(classDocRef, {
        activeCardState: 'revealed'
      }, { merge: true });
    } catch (err) {
      console.error("Reveal master sync failed:", err);
    }
  };

  // 2. Local countdown timer for teacher's screen
  useEffect(() => {
    if (!activeCardId || activeCardState !== 'answering') return;

    let remaining = 25;
    setLiveLeftTime(remaining);

    const timer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(timer);
        setLiveLeftTime(0);
        void handleRevealAnswer();
      } else {
        setLiveLeftTime(remaining);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [activeCardId, activeCardState]);

  // 3. Auto-reveal when all joined students have submitted an option
  useEffect(() => {
    if (
      activeCardId && 
      activeCardState === 'answering' && 
      totalStudentsCount > 0 && 
      numberAnswered >= totalStudentsCount
    ) {
      handleRevealAnswer();
    }
  }, [mergedStudents, activeCardId, activeCardState, numberAnswered, totalStudentsCount]);

  // 4. Advance questions handler
  const handleNextQuestion = async () => {
    if (!activeRoomId || cards.length === 0) return;
    const currentTeacherId = teacher?.id || 'local';
    
    const currentIdx = cards.findIndex(c => c.id === activeCardId);
    let nextCard = null;
    
    for (let i = currentIdx + 1; i < cards.length; i++) {
      if (cards[i].question) {
        nextCard = cards[i];
        break;
      }
    }

    if (nextCard) {
      setActiveCardId(nextCard.id);
      setActiveCardState('answering');
      pushQuestionRealtime(nextCard.id, 'answering', nextCard);
      
      try {
        const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
        await safeSetDoc(classDocRef, {
          activeCardId: nextCard.id,
          activeCardState: 'answering',
          activeCard: nextCard
        }, { merge: true });
      } catch (err) {
        console.error("Next question sync failed:", err);
      }
    } else {
      // End game and show victory podium ceremony
      setActiveCardId(null);
      pushQuestionRealtime(null, 'answering', null);
      try {
        const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
        await safeSetDoc(classDocRef, {
          activeCardId: null,
          activeCardState: 'answering',
          activeCard: null
        }, { merge: true });
      } catch (err) {
        console.error("Reset active game state failed:", err);
      }
      handleStartReveal();
    }
  };

  // 4b. Auto-advance to the next question 3 seconds after an answer has been revealed
  useEffect(() => {
    if (activeCardState !== 'revealed' || !activeCardId) return;

    const timer = setTimeout(() => {
      handleNextQuestion();
    }, 3000);

    return () => clearTimeout(timer);
  }, [activeCardState, activeCardId, cards, activeClassId]);

  // 5. Exit active game handler
  const handleExitGame = async () => {
    setActiveCardId(null);
    pushQuestionRealtime(null, 'answering', null);
    const currentTeacherId = teacher?.id || 'local';
    try {
      const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
      await safeSetDoc(classDocRef, {
        activeCardId: null,
        activeCardState: 'answering',
        activeCard: null
      }, { merge: true });
    } catch (err) {
      console.error("Exit active game failed:", err);
    }
  };

  // 6. Start the first live game question from the lobby
  const handleStartGameFirst = async () => {
    if (cards.length === 0) return;
    const firstQ = cards.find(c => c.question);
    const currentTeacherId = teacher?.id || 'local';
    if (firstQ) {
      setActiveCardId(firstQ.id);
      setActiveCardState('answering');
      pushQuestionRealtime(firstQ.id, 'answering', firstQ);
      try {
        const classDocRef = doc(db, 'teachers', currentTeacherId, 'classes', activeClassId);
        await safeSetDoc(classDocRef, {
          activeCardId: firstQ.id,
          activeCardState: 'answering',
          activeCard: firstQ
        }, { merge: true });
      } catch (err) {
        console.error("First question sync failed:", err);
      }
    }
  };

  // Dynamic join link for students (automatically uses public Shared App origin so students never need a Google account!)
  const getBaseOrigin = () => {
    if (selectedDomain === 'vercel') {
      return 'https://khmer-teacher-pro-bql1.vercel.app';
    }
    return getPublicAppOrigin() || window.location.origin;
  };

  const baseOrigin = getBaseOrigin();
  const separator = baseOrigin.includes('?') ? '&' : baseOrigin.endsWith('/') ? '' : '/';
  const schoolQuery = effectiveSchoolName ? `&school=${encodeURIComponent(effectiveSchoolName)}` : '';
  const studentJoinLink = `${baseOrigin}${separator}?mode=student&classId=${encodeURIComponent(activeClassId)}&teacherId=${encodeURIComponent(effectiveTeacherId)}&roomId=${encodeURIComponent(activeRoomId || 'default')}${schoolQuery}`;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(studentJoinLink);
      } else {
        throw new Error('fallback');
      }
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = studentJoinLink;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(textArea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getSubjectLeaderboardTitle = () => {
    if (!activeSubjectName) return 'ស្វែងរកកំពូលម្ចាស់ជ័យលាភី';
    const name = activeSubjectName.toLowerCase();
    if (name.includes('រូប') || name.includes('physics')) {
      return 'ស្វែងរកកំពូលម្ចាស់ជ័យលាភីរូបវិទ្យា';
    }
    if (name.includes('គណិត') || name.includes('math')) {
      return 'ស្វែងរកកំពូលម្ចាស់ជ័យលាភីគណិត';
    }
    if (name.includes('គីមី') || name.includes('chem')) {
      return 'ស្វែងរកកំពូលម្ចាស់ជ័យលាភីគីមីវិទ្យា';
    }
    if (name.includes('ខ្មែរ') || name.includes('khmer')) {
      return 'ស្វែងរកកំពូលម្ចាស់ជ័យលាភីភាសាខ្មែរ';
    }
    return `ស្វែងរកកំពូលម្ចាស់ជ័យលាភី${activeSubjectName}`;
  };

  // Dedicated realistic Fireworks sound player (MP3 audio + Web Audio synthesizer fallback)
  const playFireworksSound = () => {
    // 1. Play real MP3 fireworks explosion SFX
    try {
      const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/1435/1435-preview.mp3');
      audio.volume = 0.9;
      audio.play().catch(() => {});
    } catch (e) {}

    // 2. Synthesize multi-stage fireworks sound (Launch whistle, deep bass explosion, filtered noise, crackle sparks)
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();

      const triggerBurst = (offset: number) => {
        const now = ctx.currentTime + offset;

        // A) Whistle sound rising up
        const whistleOsc = ctx.createOscillator();
        const whistleGain = ctx.createGain();
        whistleOsc.type = 'sine';
        whistleOsc.frequency.setValueAtTime(320 + Math.random() * 200, now);
        whistleOsc.frequency.exponentialRampToValueAtTime(1500 + Math.random() * 500, now + 0.35);
        whistleGain.gain.setValueAtTime(0.15, now);
        whistleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        whistleOsc.connect(whistleGain);
        whistleGain.connect(ctx.destination);
        whistleOsc.start(now);
        whistleOsc.stop(now + 0.35);

        // B) Sub-bass Boom (Deep explosion kick)
        const boomTime = now + 0.32;
        const boomOsc = ctx.createOscillator();
        const boomGain = ctx.createGain();
        boomOsc.type = 'sine';
        boomOsc.frequency.setValueAtTime(180, boomTime);
        boomOsc.frequency.exponentialRampToValueAtTime(28, boomTime + 0.85);
        boomGain.gain.setValueAtTime(0.6, boomTime);
        boomGain.gain.exponentialRampToValueAtTime(0.001, boomTime + 0.85);
        boomOsc.connect(boomGain);
        boomGain.connect(ctx.destination);
        boomOsc.start(boomTime);
        boomOsc.stop(boomTime + 0.85);

        // C) Filtered White Noise Explosion
        const bufferSize = ctx.sampleRate * 1.3;
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = Math.random() * 2 - 1;
        }
        const noiseSource = ctx.createBufferSource();
        noiseSource.buffer = noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, boomTime);
        filter.frequency.exponentialRampToValueAtTime(100, boomTime + 1.1);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.4, boomTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, boomTime + 1.1);

        noiseSource.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(ctx.destination);
        noiseSource.start(boomTime);
        noiseSource.stop(boomTime + 1.1);

        // D) Crackle & Sparkles
        for (let i = 0; i < 8; i++) {
          const crackleTime = boomTime + 0.12 + Math.random() * 1.0;
          const cOsc = ctx.createOscillator();
          const cGain = ctx.createGain();
          cOsc.type = 'square';
          cOsc.frequency.setValueAtTime(600 + Math.random() * 1200, crackleTime);
          cGain.gain.setValueAtTime(0.08, crackleTime);
          cGain.gain.exponentialRampToValueAtTime(0.001, crackleTime + 0.04);
          cOsc.connect(cGain);
          cGain.connect(ctx.destination);
          cOsc.start(crackleTime);
          cOsc.stop(crackleTime + 0.04);
        }
      };

      // Play staggered firework explosions
      triggerBurst(0);
      triggerBurst(0.7);
      triggerBurst(1.5);
    } catch (err) {
      console.warn('Firework audio synthesizer error:', err);
    }
  };

  // Sound Synthesizer function
  const playPodiumSound = (isChampion = false) => {
    try {
      if (isChampion) {
        playFireworksSound();
      }
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      
      if (isChampion) {
        // Grand victory chord arpeggio!
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // C E G C E G C
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.15);
          gain.gain.setValueAtTime(0.15, now + idx * 0.15);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.15 + 1.5);
          
          osc.start(now + idx * 0.15);
          osc.stop(now + idx * 0.15 + 1.5);
        });

        // Play Merry Christmas Jingle Bells Music!
        const beat = 0.28; // Duration of 1 beat in seconds
        const pitches: Record<string, number> = {
          'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88,
          'C5': 523.25, 'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00, 'B5': 987.77,
          'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51, 'F6': 1396.91, 'G6': 1567.98, 'A6': 1760.00, 'B6': 1975.53,
          'R': 0
        };

        const melody = [
          ['E5', 1], ['E5', 1], ['E5', 2],
          ['E5', 1], ['E5', 1], ['E5', 2],
          ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
          
          ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
          ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
          ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
          
          ['E5', 1], ['E5', 1], ['E5', 2],
          ['E5', 1], ['E5', 1], ['E5', 2],
          ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
          
          ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
          ['F5', 1], ['E5', 1], ['E5', 2],
          ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4]
        ];

        let currentSec = now + 1.2;

        melody.forEach(([note, duration]) => {
          const freq = pitches[note as string];
          const noteDuration = (duration as number) * beat;
          
          if (freq > 0) {
            // 1. Melody Oscillator (Triangle for pleasant warmth)
            const osc1 = ctx.createOscillator();
            const gain1 = ctx.createGain();
            osc1.connect(gain1);
            gain1.connect(ctx.destination);
            osc1.type = 'triangle';
            osc1.frequency.setValueAtTime(freq, currentSec);
            
            // 2. Bell Sparkle Oscillator (Sine, 1 octave higher for crisp bell tone)
            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(freq * 2, currentSec);

            // 3. High Chime Strike (Sine, 3 times frequency for sharp metal resonance)
            const osc3 = ctx.createOscillator();
            const gain3 = ctx.createGain();
            osc3.connect(gain3);
            gain3.connect(ctx.destination);
            osc3.type = 'sine';
            osc3.frequency.setValueAtTime(freq * 3, currentSec);

            // Volume envelopes (increased gain values for louder sound)
            gain1.gain.setValueAtTime(0, currentSec);
            gain1.gain.linearRampToValueAtTime(0.24, currentSec + 0.02);
            gain1.gain.exponentialRampToValueAtTime(0.0001, currentSec + noteDuration - 0.02);

            gain2.gain.setValueAtTime(0, currentSec);
            gain2.gain.linearRampToValueAtTime(0.14, currentSec + 0.015);
            gain2.gain.exponentialRampToValueAtTime(0.0001, currentSec + noteDuration - 0.02);

            // High chime strike decays very quickly to simulate a real metallic bell hit
            gain3.gain.setValueAtTime(0, currentSec);
            gain3.gain.linearRampToValueAtTime(0.12, currentSec + 0.01);
            gain3.gain.exponentialRampToValueAtTime(0.0001, currentSec + 0.12);

            osc1.start(currentSec);
            osc1.stop(currentSec + noteDuration);

            osc2.start(currentSec);
            osc2.stop(currentSec + noteDuration);

            osc3.start(currentSec);
            osc3.stop(currentSec + noteDuration);
          }
          
          currentSec += noteDuration;
        });
      } else {
        // Individual rising sound
        const notes = [392.00, 493.88, 587.33, 783.99]; // G B D G
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);
          gain.gain.setValueAtTime(0.1, now + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.8);
          
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.8);
        });
      }
    } catch (err) {
      console.warn('Audio API is blocked or failed:', err);
    }
  };

  // Specific confetti burst placement depending on Rank
  const fireConfettiForRank = (rank: number) => {
    if (rank === 5) {
      playPodiumSound(false);
      confetti({
        particleCount: 50,
        spread: 35,
        origin: { x: 0.15, y: 0.75 },
        colors: ['#64748B', '#94A3B8', '#CBD5E1'] // Slate colors
      });
    } else if (rank === 4) {
      playPodiumSound(false);
      confetti({
        particleCount: 60,
        spread: 40,
        origin: { x: 0.85, y: 0.75 },
        colors: ['#B45309', '#F59E0B', '#FBBF24'] // Bronze-yellow colors
      });
    } else if (rank === 3) {
      playPodiumSound(false);
      confetti({
        particleCount: 75,
        spread: 45,
        origin: { x: 0.33, y: 0.65 },
        colors: ['#475569', '#3B82F6', '#60A5FA'] // Cool Blue colors
      });
    } else if (rank === 2) {
      playPodiumSound(false);
      confetti({
        particleCount: 90,
        spread: 50,
        origin: { x: 0.67, y: 0.6 },
        colors: ['#94A3B8', '#E2E8F0', '#F8FAFC'] // Silver/white colors
      });
    } else if (rank === 1) {
      // CHAMPION: Massive, continuous firework-like confetti bursts for 6 seconds!
      playPodiumSound(true);
      
      const duration = 6000;
      const animationEnd = Date.now() + duration;
      const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 100 };

      const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;

      let burstCount = 0;
      const interval = setInterval(() => {
        const timeLeft = animationEnd - Date.now();
        if (timeLeft <= 0) {
          return clearInterval(interval);
        }

        burstCount++;
        if (burstCount % 6 === 0) {
          playFireworksSound();
        }

        const particleCount = 50 * (timeLeft / duration);
        // Fire everywhere around center and podiums
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.4), y: Math.random() - 0.2 } });
        confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.6, 0.9), y: Math.random() - 0.2 } });
        confetti({ ...defaults, particleCount, origin: { x: 0.5, y: 0.4 }, colors: ['#F59E0B', '#10B981', '#4F46E5', '#EF4444'] });
      }, 250);
    }
  };

  const handleStartReveal = () => {
    setShowPodium(true);
    setRevealStep(0);
    
    // Step 1: Reveal Rank 5
    const t5 = setTimeout(() => {
      setRevealStep(1);
      fireConfettiForRank(5);
    }, 1200);

    // Step 2: Reveal Rank 4
    const t4 = setTimeout(() => {
      setRevealStep(2);
      fireConfettiForRank(4);
    }, 3000);

    // Step 3: Reveal Rank 3
    const t3 = setTimeout(() => {
      setRevealStep(3);
      fireConfettiForRank(3);
    }, 4800);

    // Step 4: Reveal Rank 2
    const t2 = setTimeout(() => {
      setRevealStep(4);
      fireConfettiForRank(2);
    }, 6600);

    // Step 5: Reveal Rank 1 (Champion)
    const t1 = setTimeout(() => {
      setRevealStep(5);
      fireConfettiForRank(1);
    }, 8400);

    return () => {
      clearTimeout(t5);
      clearTimeout(t4);
      clearTimeout(t3);
      clearTimeout(t2);
      clearTimeout(t1);
    };
  };

  // Ranks calculations
  // Filter active/interactive roster of joined students
  const activeStudents = [...approvedStudents].filter(s => s.status !== 'គួរឲ្យបារម្ភ');
  const sortedStudents = [...approvedStudents].sort((a, b) => b.score - a.score);
  const topStudents = sortedStudents.slice(0, 5);

  // Pad the winners list to 5 students so we always have a gorgeous full podium!
  const displayWinners = Array.from({ length: 5 }).map((_, idx) => {
    return topStudents[idx] || {
      id: `placeholder-${idx}`,
      name: `រង់ចាំសិស្សតស៊ូ...`,
      score: 0,
      emoji: "👤",
      gender: "ប្រុស" as const,
      status: "កំពុងរីកចម្រើន" as const
    };
  });

  // Podium Positions layout mappings (5, 3, 1, 2, 4):
  // Column 0: Rank 5 (displayWinners[4]) - Far Left
  // Column 1: Rank 3 (displayWinners[2]) - Left of Center
  // Column 2: Rank 1 (displayWinners[0]) - Center
  // Column 3: Rank 2 (displayWinners[1]) - Right of Center
  // Column 4: Rank 4 (displayWinners[3]) - Far Right
  const podiumSpots = [
    { rank: 5, data: displayWinners[4], stepVisible: 1, bgColor: 'bg-slate-500/20 border-slate-400', height: 'h-24 sm:h-28', trophyColor: 'text-slate-400', badgeClass: 'bg-slate-200 text-slate-700' },
    { rank: 3, data: displayWinners[2], stepVisible: 3, bgColor: 'bg-blue-500/20 border-blue-400', height: 'h-36 sm:h-44', trophyColor: 'text-amber-700', badgeClass: 'bg-amber-100 text-amber-900' },
    { rank: 1, data: displayWinners[0], stepVisible: 5, bgColor: 'bg-amber-500/20 border-amber-400 ring-4 ring-amber-400/30', height: 'h-52 sm:h-64 scale-105', trophyColor: 'text-amber-400 text-3xl', badgeClass: 'bg-amber-500 text-white animate-bounce shadow-md' },
    { rank: 2, data: displayWinners[1], stepVisible: 4, bgColor: 'bg-slate-300/20 border-slate-300', height: 'h-44 sm:h-52', trophyColor: 'text-slate-200', badgeClass: 'bg-slate-300 text-slate-800' },
    { rank: 4, data: displayWinners[3], stepVisible: 2, bgColor: 'bg-amber-600/20 border-amber-600', height: 'h-28 sm:h-36', trophyColor: 'text-amber-600', badgeClass: 'bg-amber-700 text-amber-100' }
  ];

  if (activeCardId && activeCard && currentQuestion) {
    const isRevealed = activeCardState === 'revealed';
    
    return (
      <div className="flex-1 min-h-0 flex flex-col p-4 sm:p-6 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-[#272525] relative transition-colors duration-300">
        {/* Host Control Deck Header */}
        <div className="shrink-0 flex flex-col md:flex-row items-center justify-between mb-6 gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <h2 className="text-lg font-black text-slate-800 dark:text-white tracking-tight">សង្វៀនបន្តផ្ទាល់ (Live Question Console)</h2>
            </div>
            <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5 font-semibold">
              ថ្នាក់រៀន៖ <span className="text-indigo-600 dark:text-indigo-400">{className}</span> • មេរៀន៖ <span className="text-indigo-600 dark:text-indigo-400">{cards.filter(c => c.question).length} សំណួរ</span>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Live Timer Meter */}
            <div className={`flex items-center gap-2.5 bg-white dark:bg-slate-900 border px-4 py-2 rounded-2xl shadow-sm transition-all duration-300 ${
              liveLeftTime <= 5 && !isRevealed 
                ? 'border-red-500/50 bg-red-50/50 dark:bg-red-950/20 scale-110 animate-bounce' 
                : 'border-slate-200 dark:border-slate-800'
            }`}>
              <Timer className={`w-5 h-5 ${liveLeftTime <= 5 && !isRevealed ? 'text-red-550 dark:text-red-400 animate-pulse' : 'text-indigo-500'}`} />
              <div className="text-right">
                <p className={`text-[9px] font-black uppercase tracking-wider leading-none ${liveLeftTime <= 5 && !isRevealed ? 'text-red-450 dark:text-red-400' : 'text-slate-400'}`}>រយៈពេលនៅសល់</p>
                <p className={`text-lg font-extrabold font-mono tracking-tight mt-1 leading-none transition-all duration-300 ${
                  liveLeftTime <= 5 && !isRevealed ? 'text-red-650 dark:text-red-400 text-xl' : 'text-slate-800 dark:text-white'
                }`}>
                  {isRevealed ? 'Revealed' : `${liveLeftTime} វិនាទី`}
                </p>
              </div>
            </div>

            {/* Answer Tracker */}
            <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2 rounded-2xl shadow-sm">
              <Users className="w-5 h-5 text-indigo-500" />
              <div className="text-right">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider leading-none">សិស្សបានឆ្លើយ</p>
                <p className="text-lg font-extrabold font-mono tracking-tight text-slate-800 dark:text-white mt-1 leading-none">
                  {numberAnswered}/{totalStudentsCount} <span className="text-xs font-semibold text-slate-400">នាក់</span>
                </p>
              </div>
            </div>

            {onNavigateToSmartNotes && (
              <button
                type="button"
                onClick={onNavigateToSmartNotes}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md cursor-pointer transition-all"
                title="បើក Smart Notes (ក្ដារខៀនសរសេរដៃ)"
              >
                <PenTool className="w-4 h-4" />
                <span className="hidden sm:inline">Smart Notes</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Pending Approval Bar (Visible immediately even during an active question!) */}
        {pendingApprovalStudents.length > 0 && (
          <div className="shrink-0 mb-4 p-3.5 bg-amber-50 dark:bg-amber-500/15 border-2 border-amber-400/60 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md animate-in fade-in duration-200">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-500 text-slate-950 font-black text-xs rounded-full">
                <span>⏳</span>
                <span>សិស្សរង់ចាំអនុញ្ញាតចូលឆ្លើយ ({pendingApprovalStudents.length})</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingApprovalStudents.map((student) => (
                  <div
                    key={student.id}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 bg-white dark:bg-slate-900 border border-amber-300/70 dark:border-amber-500/40 rounded-xl shadow-2xs"
                  >
                    <span className="text-sm">{student.emoji || "🧑‍🎓"}</span>
                    <span className="text-xs font-black text-slate-800 dark:text-white max-w-[120px] truncate">
                      {student.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleApproveStudent(student.id)}
                      className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-black flex items-center gap-0.5 cursor-pointer border-none transition-all active:scale-95"
                      title="អនុញ្ញាតសិស្ស (Approve)"
                    >
                      <Check className="w-3 h-3" />
                      <span>ទទួល</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeclineStudent(student.id)}
                      className="p-0.5 text-red-500 hover:bg-red-500/15 rounded-lg cursor-pointer border-none"
                      title="បដិសេធ (Decline)"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={handleApproveAllStudents}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl shadow-sm cursor-pointer border-none flex items-center gap-1.5 active:scale-95 transition-all shrink-0"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>✓ អនុញ្ញាតទាំងអស់</span>
            </button>
          </div>
        )}

        {/* Answer Progress Percentage Meter */}
        <div className="shrink-0 w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mb-6">
          <div 
            className="h-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${totalStudentsCount > 0 ? (numberAnswered / totalStudentsCount) * 100 : 0}%` }}
          />
        </div>

        {/* Big Question Section */}
        <div className="shrink-0 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/85 rounded-[2rem] px-6 py-7 md:px-10 md:py-10 shadow-sm relative mb-6 flex flex-col items-center justify-center text-center">
          <div className="absolute inset-0 rounded-[2rem] overflow-hidden pointer-events-none">
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full -mr-16 -mt-16" />
          </div>
          <span className="relative z-10 text-xs uppercase font-black tracking-widest text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 dark:text-indigo-400 px-3.5 py-1.5 rounded-full mb-4">សំណួរលេខ {activeCard.number}</span>
          <h2 className="relative z-10 text-xl sm:text-2xl lg:text-3xl font-black text-slate-900 dark:text-white leading-[1.65] w-full max-w-5xl break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
            <FormulaRenderer text={currentQuestion.text || ''} />
          </h2>
        </div>

        {/* Question Options Displays */}
        <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {currentQuestion.options.map((option, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isCorrectIndex = idx === currentQuestion.correctIndex;
            
            // Percentage of student responses picking this option
            const optionVotes = answeredStudents.filter(s => s.currentAnswerIndex === idx).length;
            const optionPercent = numberAnswered > 0 ? Math.round((optionVotes / numberAnswered) * 100) : 0;

            let cardStyles = 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100';
            if (isRevealed) {
              if (isCorrectIndex) {
                cardStyles = 'bg-green-500/10 border-green-500 text-green-950 dark:text-green-300 shadow-md shadow-green-500/5';
              } else {
                cardStyles = 'bg-slate-100 dark:bg-slate-950 border-slate-200/50 dark:border-slate-900 opacity-40 text-slate-400';
              }
            }

            return (
              <div
                key={idx}
                className={`p-5 rounded-2xl border-2 transition-all flex items-start sm:items-center justify-between gap-4 relative ${cardStyles}`}
              >
                <div className="flex items-start sm:items-center gap-4 z-10 flex-1 min-w-0">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-base shadow-sm shrink-0 ${
                    isRevealed && isCorrectIndex
                      ? 'bg-green-600 text-white animate-bounce'
                      : 'bg-indigo-600 text-white'
                  }`}>
                    {letter}
                  </span>
                  <span className="text-sm sm:text-base font-bold break-words whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed flex-1 min-w-0 text-slate-800 dark:text-slate-200">
                    <FormulaRenderer text={option} />
                  </span>
                </div>

                {isRevealed && (
                  <div className="flex items-center gap-2 z-10 shrink-0 font-bold text-xs select-none bg-slate-50 dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200/50 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">{optionVotes} នាក់</span>
                    <span className="text-slate-300 mr-1 ml-1 font-semibold text-slate-400">|</span>
                    <span className="text-indigo-600 font-mono">{optionPercent}%</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Live Scorers List (Correct vs Incorrect stats) */}
        {isRevealed && (
          <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-6 p-1 mb-8 animate-in fade-in duration-300">
            {/* Correct Scopes column */}
            <div className="bg-green-50/20 dark:bg-green-950/5 border border-green-200/30 dark:border-green-900/10 rounded-[2rem] p-6 flex flex-col shadow-none min-h-[150px]">
              <h4 className="text-xs font-black text-green-600 dark:text-green-400 mb-4 flex items-center gap-2 uppercase tracking-wide">
                <CheckCircle className="w-4 h-4 text-green-600" />
                សិស្សឆ្លើយត្រូវ ({correctStudents.length} នាក់)
              </h4>
              <div className="flex-1 overflow-y-auto max-h-[180px] custom-scrollbar">
                {correctStudents.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {correctStudents.map(student => (
                      <span key={student.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-500/10 hover:bg-green-500/15 text-green-700 dark:text-green-300 border border-green-250 rounded-full text-xs font-bold transition-all hover:scale-105 select-none text-center">
                        <span className="text-base">{student.emoji || "🧑‍🎓"}</span>
                        <span>{student.name}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 italic">គ្មានសិស្សឆ្លើយត្រូវទេ 😔</p>
                )}
              </div>
            </div>

            {/* Incorrect Scopes column */}
            <div className="bg-red-50/20 dark:bg-red-955/5 border border-red-200/30 dark:border-red-900/10 rounded-[2rem] p-6 flex flex-col shadow-none min-h-[150px]">
              <h4 className="text-xs font-black text-red-650 text-red-600 dark:text-red-400 mb-4 flex items-center gap-2 uppercase tracking-wide">
                <XCircle className="w-4 h-4 text-red-600" />
                សិស្សឆ្លើយខុស / មិនបានឆ្លើយ ({wrongStudents.length + pendingStudents.length} នាក់)
              </h4>
              <div className="flex-1 overflow-y-auto max-h-[180px] custom-scrollbar">
                {wrongStudents.length > 0 || pendingStudents.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {wrongStudents.map(student => (
                      <span key={student.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-400/10 hover:bg-red-400/15 text-red-700 dark:text-red-300 border border-red-250/60 rounded-full text-xs font-bold transition-all hover:scale-105 select-none text-center animate-in fade-in">
                        <span className="text-base">{student.emoji || "🧑‍🎓"}</span>
                        <span>{student.name} (ខុស)</span>
                      </span>
                    ))}
                    {pendingStudents.map(student => (
                      <span key={student.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-500/10 hover:bg-slate-500/15 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-800 rounded-full text-xs font-bold transition-all hover:scale-105 select-none text-center animate-in fade-in">
                        <span className="text-base">{student.emoji || "🧑‍🎓"}</span>
                        <span>{student.name} (មិនឆ្លើយ)</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 italic">គ្មានសិស្សណាឆ្លើយខុសទេ! ពូកែណាស់! 🎉</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Area Controls Deck */}
        <div className="mt-auto shrink-0 flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-5 gap-4">
          <button
            type="button"
            onClick={handleExitGame}
            className="px-5 py-2.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl transition-all cursor-pointer select-none active:scale-95 border-none"
          >
            បិទការប្រកួត (Cancel Quiz)
          </button>

          {!isRevealed ? (
            <button
              type="button"
              onClick={handleRevealAnswer}
              className="flex items-center gap-1.5 px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-md cursor-pointer transition-all active:scale-95 border-none"
            >
              <Trophy className="w-4 h-4 text-slate-950" />
              <span>បង្ហាញចម្លើយត្រូវ (Reveal Answer)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNextQuestion}
              className="flex items-center gap-1.5 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition-all active:scale-95 border-none"
            >
              <span>សំណួរបន្ទាប់ (Next Question)</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex-1 flex flex-col p-4 md:p-6 overflow-y-auto custom-scrollbar relative transition-colors duration-300 ${
      isDarkMode ? 'bg-[#272525] text-white' : 'bg-slate-50 text-slate-800'
    }`}>
      {/* Background visual effects for game feel */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(99,102,241,0.08)_0%,transparent_50%)] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,rgba(245,158,11,0.04)_0%,transparent_50%)] pointer-events-none" />

      {/* Top Header Panel - Styled for Study Game Arena */}
      <div className={`flex flex-col md:flex-row items-center justify-between pb-4 mb-6 border-b gap-4 relative z-10 shrink-0 ${
        isDarkMode ? 'border-indigo-950/60' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-gradient-to-tr from-indigo-500 via-purple-500 to-amber-500 rounded-2xl flex items-center justify-center font-black text-2xl text-white shadow-lg shadow-indigo-500/20 animate-pulse">
            🎮
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className={`text-xl font-black tracking-tight flex items-center gap-1.5 ${
                isDarkMode ? 'text-white' : 'text-slate-900'
              }`}>
                Study Game <span className="text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/20 px-2.5 py-0.5 rounded-full">បន្ទប់លេងហ្គេម និងសំណួរ</span>
              </h1>
            </div>
            <p className={`text-[10.5px] font-bold mt-0.5 ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}>
              ថ្នាក់រៀន៖ <span className="text-indigo-600 dark:text-indigo-400 font-extrabold">{className}</span> • គាំទ្រការឆ្លើយតប Real-time
            </p>
          </div>
        </div>

        {/* Top Controls: Auto-Approve Toggle, Smart Notes & Live Status */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Auto-Approve Toggle Switch */}
          <button
            type="button"
            onClick={handleToggleAutoApprove}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none shadow-xs ${
              autoApprove
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25'
                : isDarkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
            title="ពេលបើក Auto-Approve សិស្សដែលស្កេន ឬចុច Link ចូល នឹងត្រូវបានអនុញ្ញាតចូលលេងភ្លាមៗដោយស្វ័យប្រវត្ត"
          >
            <div className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-black ${
              autoApprove ? 'bg-emerald-500 text-slate-950' : 'bg-slate-600 text-white'
            }`}>
              {autoApprove ? '✓' : '✕'}
            </div>
            <span>{autoApprove ? 'អនុញ្ញាតស្វ័យប្រវត្ត (Auto ON)' : 'អនុញ្ញាតដោយដៃ (Manual)'}</span>
          </button>

          {/* Manual Refresh / Check Pending Students Button */}
          <button
            type="button"
            onClick={() => fetchLiveStudentsFromCloud(true)}
            disabled={isRefreshingPending}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none shadow-xs ${
              pendingApprovalStudents.length > 0
                ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400 shadow-amber-500/20'
                : isDarkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="ពិនិត្យសិស្សថ្មីដែលកំពុងរង់ចាំការអនុញ្ញាត"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingPending ? 'animate-spin' : ''}`} />
            <span>
              {pendingApprovalStudents.length > 0
                ? `រង់ចាំអនុញ្ញាត (${pendingApprovalStudents.length})`
                : 'ពិនិត្យសិស្សរង់ចាំ'}
            </span>
          </button>

          {onNavigateToSmartNotes && (
            <button
              type="button"
              onClick={onNavigateToSmartNotes}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md cursor-pointer transition-all"
              title="បើក Smart Notes (ក្ដារខៀនសរសេរដៃ)"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Smart Notes</span>
            </button>
          )}

          <div className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            isDarkMode 
              ? 'bg-slate-900 border-indigo-950/60 text-slate-400' 
              : 'bg-white border-slate-200 text-slate-650 text-slate-600 shadow-xs'
          }`}>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Online Play</span>
          </div>
        </div>
      </div>

      {/* Prominent Top Student Waiting Room Banner / Card (When students are waiting for approval) */}
      {pendingApprovalStudents.length > 0 && (
        <div className={`mb-6 p-5 border-2 border-amber-500/50 rounded-[2rem] shadow-xl flex flex-col animate-in fade-in slide-in-from-top duration-300 relative z-20 ${
          isDarkMode
            ? 'bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15'
            : 'bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50'
        }`}>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-3 mb-3 border-b border-amber-500/25 gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 font-black text-lg animate-bounce">
                ⏳
              </div>
              <div>
                <h3 className={`text-sm font-black flex items-center gap-2 ${isDarkMode ? 'text-amber-400' : 'text-amber-800'}`}>
                  <span>បន្ទប់រង់ចាំការអនុញ្ញាត (Student Waiting Room)</span>
                  <span className="px-2 py-0.5 text-xs font-black bg-amber-500 text-slate-950 rounded-full shadow-xs">
                    {pendingApprovalStudents.length} នាក់
                  </span>
                </h3>
                <p className={`text-[11px] font-bold mt-0.5 ${isDarkMode ? 'text-slate-300' : 'text-amber-900/80'}`}>
                  សិស្សខាងក្រោមបាន Scan QR/ចុច Link ហើយកំពុងរង់ចាំលោកគ្រូ-អ្នកគ្រូចុច Tick ឬ Approve ដើម្បីចូលរួម
                </p>
              </div>
            </div>

            {/* Quick Batch Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto justify-end">
              <button
                type="button"
                onClick={handleSelectAllPending}
                className="px-3 py-1.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-black text-xs rounded-xl border border-slate-700 transition-all cursor-pointer select-none"
              >
                {selectedPendingIds.length === pendingApprovalStudents.length ? 'ដោះជ្រើសរើស (Deselect)' : 'ជ្រើសទាំងអស់ (Select All)'}
              </button>

              {selectedPendingIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleApproveSelected}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl transition-all cursor-pointer select-none active:scale-95 border-none shadow-md shadow-emerald-600/20 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>អនុញ្ញាតសិស្សដែលបានជ្រើស ({selectedPendingIds.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleApproveAllStudents}
                className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs rounded-xl transition-all cursor-pointer select-none active:scale-95 border-none shadow-md shadow-emerald-600/30 flex items-center gap-1.5"
              >
                <CheckCircle className="w-4 h-4" />
                <span>✓ អនុញ្ញាតទាំងអស់ (Approve All)</span>
              </button>
            </div>
          </div>

          {/* Cards Grid for Pending Students with Checkbox & Direct Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 max-h-[220px] overflow-y-auto custom-scrollbar p-1">
            {pendingApprovalStudents.map(student => {
              const isSelected = selectedPendingIds.includes(student.id);
              return (
                <div
                  key={student.id}
                  onClick={() => handleToggleSelectPending(student.id)}
                  className={`flex items-center justify-between p-3 rounded-2xl border transition-all cursor-pointer shadow-sm ${
                    isSelected
                      ? 'bg-indigo-950/80 border-indigo-500 ring-2 ring-indigo-500/40'
                      : isDarkMode
                        ? 'bg-slate-900/90 border-slate-800 hover:border-amber-500/50'
                        : 'bg-white border-slate-200 hover:border-amber-400'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Checkbox / Tick Indicator */}
                    <div className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-all ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-xs'
                        : 'border-slate-600 bg-slate-800/40 text-transparent'
                    }`}>
                      <Check className="w-3.5 h-3.5" />
                    </div>

                    <span className="text-2xl select-none">{student.emoji || "🧑‍🎓"}</span>
                    <div className="min-w-0">
                      <p className={`text-xs font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                        {student.name}
                      </p>
                      <span className="text-[9.5px] font-bold text-amber-400 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping inline-block" />
                        រង់ចាំការយល់ព្រម
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => handleApproveStudent(student.id)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl flex items-center gap-1 cursor-pointer transition-all border-none font-black text-xs shadow-sm active:scale-95"
                      title="ចុចទទួលសិស្ស (Approve Student)"
                    >
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>ទទួល</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeclineStudent(student.id)}
                      className="p-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-400 hover:text-red-300 rounded-xl flex items-center justify-center cursor-pointer transition-all border border-red-500/30"
                      title="បដិសេធ (Decline)"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch flex-1 relative z-10">
        {/* Left Panel: Access & QR Code Box (StudyPlay Host Frame) - Styled dynamically for light and dark modes */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className={`${
            isDarkMode 
              ? 'bg-gradient-to-br from-[#121829] to-[#0d1222] border-2 border-indigo-950/85 shadow-[0_8px_30px_rgb(0,0,0,0.3)]' 
              : 'bg-white border-2 border-slate-100 shadow-xl'
          } rounded-[2.5rem] py-5 px-6 relative overflow-hidden flex flex-col items-center justify-start text-center flex-1`}>
            <div className={`absolute top-0 right-0 w-32 h-32 ${
              isDarkMode ? 'bg-indigo-500/5' : 'bg-indigo-50/50'
            } rounded-full -mr-16 -mt-16 pointer-events-none`} />
            
            <div className="w-full flex items-center justify-center gap-2 mb-1">
              <Smartphone className={`w-4 h-4 ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`} />
              <span className={`text-xs font-bold uppercase tracking-wider ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`}>ស្កែន QR ឬបញ្ចូលលេខកូដ</span>
            </div>

            <h2 className={`text-xl font-black tracking-tight mb-2 flex items-center gap-2 justify-center ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}>
              <span>ចូលរួមលេងជាមួយ PIN</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                isDarkMode 
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20' 
                  : 'bg-amber-100 text-amber-800 border border-amber-200'
              }`}>Classic</span>
            </h2>

            {/* Compact Game PIN Block */}
            <div className={`w-full max-w-[270px] py-2 px-4 rounded-2xl mb-2.5 text-center relative overflow-hidden group border ${
              isDarkMode ? 'bg-slate-950/60 border-indigo-950/80 shadow-inner' : 'bg-slate-50/90 border-slate-200/80 shadow-xs'
            }`}>
              <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 mb-0.5 z-10 relative ${
                isDarkMode ? 'text-indigo-400/90' : 'text-indigo-600/90'
              }`}>
                <Crown className="w-3 h-3 text-amber-500 animate-pulse" />
                លេខកូដបន្ទប់ (GAME PIN)
              </span>
              <div className={`text-2xl font-black font-mono tracking-widest select-all z-10 relative ${
                isDarkMode 
                  ? 'text-amber-400 drop-shadow-[0_2px_8px_rgba(245,158,11,0.25)]' 
                  : 'text-slate-900 drop-shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
              }`}>
                {(activeRoomId || 'default').substring(0, 8).toUpperCase()}
              </div>
            </div>

            {/* Beautiful White Educational Frame with Scholarly Ornamentation */}
            <div className="w-full max-w-[270px] bg-white text-slate-800 rounded-[2rem] p-3.5 shadow-[0_12px_40px_rgba(0,0,0,0.35)] border-2 border-amber-300/90 relative overflow-hidden group hover:scale-[1.02] transition-all duration-300 select-none">
              
              {/* Ornate Corner Elements (ក្បាច់ស៊ុមបែបអប់រំ / Classical Educational Diploma Corner Motifs) */}
              <svg className="w-5 h-5 text-amber-500/90 absolute top-2 left-2 pointer-events-none" viewBox="0 0 24 24" fill="none">
                <path d="M3 13V5C3 3.89543 3.89543 3 5 3H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M3 3L8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="6" cy="6" r="1.5" fill="currentColor" />
              </svg>
              <svg className="w-5 h-5 text-amber-500/90 absolute top-2 right-2 pointer-events-none rotate-90" viewBox="0 0 24 24" fill="none">
                <path d="M3 13V5C3 3.89543 3.89543 3 5 3H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M3 3L8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="6" cy="6" r="1.5" fill="currentColor" />
              </svg>
              <svg className="w-5 h-5 text-amber-500/90 absolute bottom-2 left-2 pointer-events-none -rotate-90" viewBox="0 0 24 24" fill="none">
                <path d="M3 13V5C3 3.89543 3.89543 3 5 3H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M3 3L8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="6" cy="6" r="1.5" fill="currentColor" />
              </svg>
              <svg className="w-5 h-5 text-amber-500/90 absolute bottom-2 right-2 pointer-events-none rotate-180" viewBox="0 0 24 24" fill="none">
                <path d="M3 13V5C3 3.89543 3.89543 3 5 3H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M3 3L8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="6" cy="6" r="1.5" fill="currentColor" />
              </svg>

              {/* Inner Certificate Border with Educational Motifs */}
              <div className="border border-dashed border-amber-300/80 rounded-[1.4rem] p-3 bg-gradient-to-b from-amber-50/40 via-white to-amber-50/30 flex flex-col items-center relative">
                
                {/* Educational Header Crest */}
                <div className="flex items-center justify-center gap-1.5 mb-2 pb-1.5 border-b border-amber-200/70 w-full">
                  {effectiveSchoolLogo ? (
                    <img
                      src={effectiveSchoolLogo}
                      alt={effectiveSchoolName}
                      className="w-7 h-7 rounded-full object-contain bg-white p-0.5 border border-amber-200 shadow-xs shrink-0"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-gradient-to-br from-indigo-600 to-indigo-800 flex items-center justify-center text-white shadow-xs shrink-0">
                      <GraduationCap className="w-3.5 h-3.5 text-amber-300" />
                    </div>
                  )}
                  <div className="flex flex-col items-center leading-tight min-w-0">
                    <span className="text-[10.5px] font-black text-slate-800 tracking-tight text-center break-words">
                      {effectiveSchoolName}
                    </span>
                    <span className="text-[8.5px] font-bold text-indigo-700 tracking-wider flex items-center gap-1">
                      <BookOpen className="w-2.5 h-2.5 text-amber-600" />
                      <span>បន្ទប់សិក្សាឌីជីថល • DIGITAL CLASS</span>
                    </span>
                  </div>
                </div>

                {/* QR Code Container with Crisp Contrast Stage */}
                <div className="relative p-1.5 bg-white rounded-xl shadow-xs border border-slate-200/90 group-hover:border-amber-400 transition-colors">
                  <img 
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(studentJoinLink)}`}
                    alt="QR Code For Joining" 
                    className="w-36 h-36 object-contain rounded-lg select-none block"
                  />
                </div>

                {/* Educational Footer Ribbon & Instruction */}
                <div className="mt-2.5 w-full flex flex-col items-center gap-1">
                  <div className="px-3 py-1 bg-gradient-to-r from-amber-100 via-indigo-50 to-amber-100 text-indigo-950 border border-amber-300/80 rounded-full flex items-center gap-1.5 shadow-2xs">
                    <QrCode className="w-3.5 h-3.5 text-indigo-600 animate-pulse" />
                    <span className="text-[10px] font-black tracking-wide text-slate-900">
                      ស្កេនរូបដើម្បីចូលរួម (SCAN QR)
                    </span>
                  </div>
                  <span className="text-[8.5px] font-bold text-slate-500 flex items-center gap-1 text-center">
                    <Sparkles className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                    <span>មិនបាច់មានគណនី Google • ស្កេនដាក់ឈ្មោះចូលលេងភ្លាម</span>
                    <Sparkles className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                  </span>
                </div>

              </div>
            </div>

            {/* Quick Share Link - Minimal and elegant copy-trigger */}
            <button
              onClick={handleCopyLink}
              className={`mt-4 px-4 py-2 border transition-all flex items-center gap-1.5 cursor-pointer shrink-0 select-none rounded-[14px] text-[10.5px] font-black ${
                copied 
                  ? isDarkMode
                    ? 'bg-emerald-950/80 text-emerald-300 border-emerald-900 shadow-sm' 
                    : 'bg-emerald-50 text-emerald-700 border-emerald-250 shadow-sm'
                  : isDarkMode
                    ? 'bg-indigo-950/80 text-indigo-300 hover:text-white hover:bg-indigo-900/60 border-indigo-900/50'
                    : 'bg-indigo-50 text-indigo-700 hover:text-indigo-800 hover:bg-indigo-100/70 border-indigo-100/60'
              }`}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? "ចម្លងតំណភ្ជាប់ជោគជ័យ!" : "ចម្លងតំណភ្ជាប់ចូលរួម (Copy Link)"}</span>
            </button>
          </div>
        </div>

        {/* Right Panel: Joined Members & Action Deck (Classic StudyPlay Layout) */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Quick Stats & Core Controls Frame */}
          <div className={`border rounded-[2.5rem] p-6 relative overflow-hidden flex flex-col justify-between shrink-0 transition-all duration-300 ${
            isDarkMode 
              ? 'bg-gradient-to-br from-[#121829] to-[#0a0e1a] border-indigo-950/80' 
              : 'bg-white border-slate-200/80 shadow-sm'
          }`}>
            <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-indigo-500/5 rounded-full animate-pulse pointer-events-none" />
            
            <div className={`flex justify-between items-center pb-4 border-b ${
              isDarkMode ? 'border-indigo-950/50' : 'border-slate-100'
            }`}>
              <div>
                <h3 className={`text-[10px] font-extrabold tracking-widest uppercase mb-1 ${
                  isDarkMode ? 'text-indigo-400' : 'text-indigo-650'
                }`}>ស្ថានភាពបន្ទប់ហ្គេម (GAME STATISTICS)</h3>
                <h2 className={`text-3xl font-black font-sans tracking-tight mt-1 flex items-baseline gap-2 ${
                  isDarkMode ? 'text-white' : 'text-slate-900'
                }`}>
                  {approvedStudents.length} 
                  <span className={`text-xs font-semibold ${isDarkMode ? 'text-indigo-300' : 'text-slate-500'}`}>នាក់បានចូលរួម (Connected)</span>
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {pendingApprovalStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={handleApproveAllStudents}
                    className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer active:scale-95 transition-all"
                    title="អនុញ្ញាតសិស្សដែលកំពុងរង់ចាំទាំងអស់"
                  >
                    <CheckCircle className="w-4 h-4" />
                    <span>ទទួលសិស្ស ({pendingApprovalStudents.length})</span>
                  </button>
                )}
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center animate-pulse border ${
                  isDarkMode 
                    ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20' 
                    : 'bg-indigo-50 text-indigo-600 border-indigo-200'
                }`}>
                  <Users className={`w-5 h-5 ${isDarkMode ? 'text-indigo-400' : 'text-indigo-505'}`} />
                </div>
              </div>
            </div>

            <div className={`grid grid-cols-2 gap-4 my-5 p-4 rounded-2xl text-xs font-semibold border ${
              isDarkMode 
                ? 'bg-slate-950/30 border-indigo-950/55 text-slate-300' 
                : 'bg-slate-50 border-slate-200/80 text-slate-750 text-slate-700'
            }`}>
              <div className="space-y-1">
                <span className="text-slate-400 block text-[10px] uppercase font-black">សកម្មភាពម៉ាស៊ីនបន្តផ្ទាល់</span>
                <span className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block shrink-0" />
                  កំពុងរង់ចាំសិស្សចូលរួម
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-slate-400 block text-[10px] uppercase font-black">សន្លឹកសំណួរក្នុងមេរៀន</span>
                <span className="text-indigo-300 font-bold flex items-center gap-1.5">
                  📚 {cards.filter(c => c.question).length} Quiz Cards
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <button
                type="button"
                onClick={handleStartGameFirst}
                disabled={cards.filter(c => c.question).length === 0}
                className="flex-1 flex items-center justify-center gap-2 py-3.5 px-6 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-sm rounded-2xl shadow-lg transition-all cursor-pointer active:scale-95 text-center border-none select-none text-center"
              >
                <Play className="w-4 h-4 text-white animate-pulse" />
                <span>ចាប់ផ្ដើមលេងសំណួរ Live 🚀 (Start Session)</span>
              </button>

              <button
                type="button"
                onClick={handleStartReveal}
                className="flex-1 flex items-center justify-center gap-2 py-3.5 px-6 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-sm rounded-2xl shadow-lg cursor-pointer active:scale-95 transition-all text-center border-none select-none text-center"
              >
                <Trophy className="w-4 h-4 text-slate-950 animate-bounce" />
                <span>🏆 បង្ហាញម្ចាស់ជ័យលាភី (Show Podium)</span>
              </button>
            </div>
          </div>

          {/* Connected Students Block Grid (StudyPlay Blocks Theme) */}
          <div className={`border rounded-[2.5rem] p-6 flex flex-col flex-1 min-h-[300px] transition-all duration-300 ${
            isDarkMode 
              ? 'bg-gradient-to-br from-[#121829] to-[#0a0e1a] border-indigo-950/80' 
              : 'bg-white border-slate-200/80 shadow-sm'
          }`}>
            <div className={`flex items-center justify-between border-b pb-4 mb-4 ${
              isDarkMode ? 'border-indigo-950/50' : 'border-slate-100'
            }`}>
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-5 bg-amber-500 rounded-full animate-pulse" />
                <h3 className={`text-xs font-bold tracking-wider uppercase ${
                  isDarkMode ? 'text-white' : 'text-slate-800'
                }`}>សិស្សដែលបានចូលរួម (CONNECTED STUDENT ROSTER)</h3>
              </div>
              <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                isDarkMode 
                  ? 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20' 
                  : 'text-indigo-700 bg-indigo-50 border-indigo-200'
              }`}>
                ចំនួន {approvedStudents.length} នាក់
              </span>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[340px] custom-scrollbar">
              {approvedStudents.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 p-1">
                  {sortedStudents.map((student, sIdx) => {
                    const blockColors = isDarkMode ? [
                      'from-[#ffd9a6]/8 to-[#ffd9a6]/15 hover:from-[#ffd9a6]/20 border-amber-950/45 text-amber-200',
                      'from-[#a8e6cf]/8 to-[#a8e6cf]/15 hover:from-[#a8e6cf]/20 border-emerald-950/45 text-emerald-250',
                      'from-[#dcedc1]/8 to-[#dcedc1]/15 hover:from-[#dcedc1]/20 border-lime-950/45 text-lime-200',
                      'from-[#ffd3b6]/8 to-[#ffd3b6]/15 hover:from-[#ffd3b6]/20 border-orange-950/45 text-orange-200',
                      'from-[#ff8b94]/8 to-[#ff8b94]/15 hover:from-[#ff8b94]/20 border-rose-950/45 text-rose-200',
                      'from-[#a8d8ea]/8 to-[#a8d8ea]/15 hover:from-[#a8d8ea]/20 border-sky-950/45 text-sky-200',
                      'from-[#aa96da]/8 to-[#aa96da]/15 hover:from-[#aa96da]/20 border-purple-950/45 text-purple-200'
                    ] : [
                      'from-[#ffd9a6]/15 to-[#ffd9a6]/40 hover:from-[#ffd9a6]/50 border-amber-200 text-amber-900',
                      'from-[#a8e6cf]/15 to-[#a8e6cf]/40 hover:from-[#a8e6cf]/50 border-emerald-200 text-emerald-900',
                      'from-[#dcedc1]/15 to-[#dcedc1]/40 hover:from-[#dcedc1]/50 border-lime-200 text-lime-900',
                      'from-[#ffd3b6]/15 to-[#ffd3b6]/40 hover:from-[#ffd3b6]/50 border-orange-200 text-orange-900',
                      'from-[#ff8b94]/15 to-[#ff8b94]/40 hover:from-[#ff8b94]/50 border-rose-200 text-rose-900',
                      'from-[#a8d8ea]/15 to-[#a8d8ea]/40 hover:from-[#a8d8ea]/50 border-sky-200 text-sky-900',
                      'from-[#aa96da]/15 to-[#aa96da]/40 hover:from-[#aa96da]/50 border-purple-200 text-purple-900'
                    ];
                    const gridColor = blockColors[sIdx % blockColors.length];
                    
                    return (
                      <div 
                        key={student.id || sIdx}
                        className={`flex flex-col items-center justify-center text-center p-4 rounded-2xl border bg-gradient-to-br transition-all hover:scale-[1.05] hover:-translate-y-0.5 relative overflow-hidden group shadow-md ${gridColor}`}
                      >
                        {/* Glow outline on group hover */}
                        <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                        
                        {/* Inline controls to edit name or delete student */}
                        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditStudentNameInLobby(student.id, student.name);
                            }}
                            className={`p-1.5 rounded-lg transition-colors border shadow-xs cursor-pointer flex items-center justify-center ${
                              isDarkMode 
                                ? 'bg-slate-900/85 border-slate-850 hover:bg-slate-800 text-slate-300 hover:text-indigo-400' 
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-indigo-600'
                            }`}
                            title="កែឈ្មោះសិស្ស (Edit Name)"
                          >
                            <Pencil className="w-3 h-3 text-slate-400 group-hover:text-indigo-400" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStudentFromLobby(student.id, student.name);
                            }}
                            className={`p-1.5 rounded-lg transition-colors border shadow-xs cursor-pointer flex items-center justify-center ${
                              isDarkMode 
                                ? 'bg-slate-900/85 border-slate-850 hover:bg-slate-800 text-slate-300 hover:text-red-400' 
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-605 group-hover:text-red-650 text-slate-600'
                            }`}
                            title="លុបសិស្ស (Delete Student)"
                          >
                            <Trash2 className="w-3 h-3 text-slate-400 group-hover:text-red-400" />
                          </button>
                        </div>

                        {/* 3D-feeling Character Avatar with customizable platform background */}
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl shadow-inner select-none mb-2 duration-300 group-hover:rotate-6 border ${
                          isDarkMode ? 'bg-slate-950/50 border-white/10' : 'bg-white/80 border-black/5'
                        }`}>
                          {student.emoji || "🧑‍🎓"}
                        </div>

                        <div className="min-w-0 w-full">
                          {editingLobbyStudentId === student.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleSaveStudentNameInLobby(student.id, student.name);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1"
                            >
                              <input
                                autoFocus
                                type="text"
                                value={editingLobbyStudentName}
                                onChange={(e) => setEditingLobbyStudentName(e.target.value)}
                                onBlur={() => handleSaveStudentNameInLobby(student.id, student.name)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingLobbyStudentId(null);
                                  }
                                }}
                                className={`w-full px-1.5 py-0.5 text-xs font-bold rounded border outline-none ${
                                  isDarkMode
                                    ? 'bg-slate-900 border-indigo-500 text-white'
                                    : 'bg-white border-indigo-500 text-slate-900'
                                }`}
                              />
                            </form>
                          ) : (
                            <p className={`text-xs font-black truncate leading-tight ${
                              isDarkMode ? 'text-white' : 'text-slate-800'
                            }`}>{student.name}</p>
                          )}
                          <p className={`text-[9px] font-mono font-bold mt-1 flex items-center justify-center gap-1 leading-none ${
                            isDarkMode ? 'text-slate-450 text-slate-400' : 'text-slate-500'
                          }`}>
                            <span className={isDarkMode ? 'text-indigo-350' : 'text-indigo-650 font-black'}>{student.score} XP</span>
                            {sIdx === 0 && <span className="text-[8px] bg-amber-500/20 text-amber-500 dark:text-amber-400 px-1 py-0.5 rounded border border-amber-500/10">👑 លេខ១</span>}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={`flex-1 flex flex-col items-center justify-center p-12 text-center ${
                  isDarkMode ? 'text-slate-500' : 'text-slate-400'
                }`}>
                  <div className="w-16 h-16 bg-indigo-500/5 rounded-full flex items-center justify-center border border-indigo-500/10 mb-4 animate-pulse">
                    <RefreshCw className="w-8 h-8 animate-spin text-indigo-500" />
                  </div>
                  <p className={`text-sm font-black ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}>មិនទាន់មានសិស្សភ្ជាប់លេងនៅឡើយទេ...</p>
                  <p className={`text-[10px] mt-1.5 max-w-sm mx-auto leading-relaxed ${
                    isDarkMode ? 'text-slate-500' : 'text-slate-500'
                  }`}>
                    ស្កេនរូប QR Code ឬចុចចម្លងតំណភ្ជាប់ហ្គេម ដើម្បីអញ្ជើញសិស្សឱ្យចូលរួមលេងជាមួយគ្នាភ្លាមៗ!
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* WINNERS PODIUM CEREMONY VIEW */}
      {showPodium && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-md overflow-hidden animate-fade-in no-print">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(79,70,229,0.15)_0%,transparent_100%)] pointer-events-none" />
          
          <div className="w-full max-w-4xl flex flex-col items-center justify-between h-[90vh] max-h-[850px] relative z-10 p-6">
            {/* Header Area */}
            <div className="text-center space-y-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-full text-xs font-black uppercase tracking-widest animate-pulse">
                <Crown className="w-3.5 h-3.5" />
                {getSubjectLeaderboardTitle()}
              </span>
              <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-none drop-shadow-md">
                ជណ្តើរពានរង្វាន់ - ម្ចាស់ជ័យលាភីទាំង៥នាក់
              </h2>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                លោកគ្រូ អ្នកគ្រូសូមអបអរសាទរសិស្សដែលទទួលបានពិន្ទុខ្ពស់ជាងគេក្នុងការលេង live!
              </p>
            </div>

            {/* Stair Structure Row (Left to Right: 5, 3, 1, 2, 4 with heights order 1 > 2 > 3 > 4 > 5) */}
            <div className="w-full flex-1 flex items-end justify-center gap-3 sm:gap-6 max-w-3xl my-6">
              {podiumSpots.map((spot, index) => {
                const isVisible = revealStep >= spot.stepVisible;
                return (
                  <div key={index} className="flex-1 flex flex-col items-center justify-end relative select-none">
                    {/* Character/Student Metadata */}
                    <div 
                      className={`mb-4 flex flex-col items-center text-center transition-all duration-1000 transform ${
                        isVisible 
                          ? 'opacity-100 translate-y-0 scale-100' 
                          : 'opacity-0 translate-y-24 scale-50 pointer-events-none'
                      }`}
                    >
                      {/* Emoji Profile */}
                      <div className="relative group">
                        <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-slate-800/80 border-4 border-slate-700 flex items-center justify-center text-3xl sm:text-5xl shadow-xl shadow-slate-950/60 relative z-10">
                          {spot.data.emoji || "👤"}
                        </div>
                        {spot.rank === 1 && (
                          <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 animate-bounce">
                            <Trophy className="w-9 h-9 text-amber-400 filter drop-shadow-[0_4px_6px_rgba(251,191,36,0.4)]" />
                          </div>
                        )}
                        {/* Glow effect on hover */}
                        <div className="absolute inset-0 rounded-full bg-indigo-500/20 blur opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>

                      {/* Name Plate */}
                      <p className="text-xs sm:text-sm font-black text-white mt-3 leading-tight truncate max-w-[110px] drop-shadow">
                        {spot.data.name}
                      </p>
                      
                      {/* Score Value */}
                      <p className="text-[10px] sm:text-xs font-black font-mono mt-0.5 text-amber-400 drop-shadow">
                        {spot.data.score} ពិន្ទុ
                      </p>
                    </div>

                    {/* Stair Stand Block Element */}
                    <div 
                      className={`w-full ${spot.height} ${spot.bgColor} rounded-t-[1.5rem] border-t-4 border-x-2 border-dashed shadow-2xl relative transition-all duration-1000 transform flex flex-col justify-between items-center py-4 ${
                        isVisible 
                          ? 'opacity-100 translate-y-0' 
                          : 'opacity-0 translate-y-48 scale-y-0 pointer-events-none'
                      }`}
                    >
                      {/* Stair Rank Number Tag */}
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-sm shadow-md border border-white/10 ${spot.badgeClass}`}>
                        {spot.rank}
                      </span>
                      
                      {/* Optional podium graphic layout standardizer */}
                      <span className="text-[10px] font-bold text-white/40 tracking-widest uppercase">
                        {spot.rank === 1 ? 'ជើងឯក (1st)' : `${spot.rank}nd`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Under-deck Dashboard controls */}
            <div className="flex items-center gap-4 text-center shrink-0 w-full justify-center">
              <button
                onClick={() => {
                  setShowPodium(false);
                  setRevealStep(0);
                }}
                className="px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl border border-slate-700 transition-all cursor-pointer select-none"
              >
                ចាកចេញ (Exit)
              </button>
              <button
                onClick={handleStartReveal}
                className="flex items-center gap-1.5 px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl transition-all cursor-pointer select-none shadow-md border-none"
              >
                <RefreshCw className="w-4 h-4 animate-spin-slow" />
                <span>បាញ់កាំជ្រួចម្តងទៀត (Replay)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
