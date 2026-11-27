import React, { useState, useEffect } from 'react';
import { 
  Award, Trophy, Smartphone, Sparkles, User, RefreshCw, CheckCircle2, 
  XCircle, Timer, AlertCircle, HelpCircle, ArrowRight, Heart
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, safeSetDoc, safeOnSnapshot, safeGetDocs, cleanFirestoreData } from '../lib/firebase';
import { doc, collection, setDoc, getDoc, getDocs, deleteDoc, onSnapshot } from 'firebase/firestore';
import {
  StudyGameRealtimeClient,
  StudyGameRoomSnapshot,
  StudyGameServerMessage,
  fetchStudyGameState,
  postStudyGameApi,
} from '../lib/studyGameRealtimeClient';
import { Student, QuizCard, Question } from '../types';
import confetti from 'canvas-confetti';
import FormulaRenderer from './FormulaRenderer';

export default function StudentPlayView() {
  const urlParams = new URLSearchParams(window.location.search);
  const classId = urlParams.get('classId') || '';
  const teacherId = urlParams.get('teacherId') || '';

  const [studentId, setStudentId] = useState<string | null>(() => {
    return localStorage.getItem(`my_student_id_${classId}`) || null;
  });

  const [name, setName] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState('🧑‍🎓');
  const [joinedStudent, setJoinedStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [approvalNotice, setApprovalNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Live game/class state
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [activeCardState, setActiveCardState] = useState<'answering' | 'revealed'>('answering');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<any[]>([]);
  const [classCards, setClassCards] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [directActiveCard, setDirectActiveCard] = useState<QuizCard | null>(null);
  const [classAutoApprove, setClassAutoApprove] = useState<boolean>(false);
  const [wsCardIndex, setWsCardIndex] = useState<number>(-1);
  const [wsTotalCards, setWsTotalCards] = useState<number>(0);

  // Local play state
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [currentCard, setCurrentCard] = useState<QuizCard | null>(null);
  const [answeredState, setAnsweredState] = useState<'correct' | 'wrong' | 'timeout' | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [pointsEarned, setPointsEarned] = useState<number>(0);
  const [localTimeLeft, setLocalTimeLeft] = useState(25);

  const realtimeClientRef = React.useRef<StudyGameRealtimeClient | null>(null);
  const studentIdRef = React.useRef<string | null>(studentId);
  studentIdRef.current = studentId;
  const joinedStudentRef = React.useRef<Student | null>(joinedStudent);
  joinedStudentRef.current = joinedStudent;
  const lastQuestionCardIdRef = React.useRef<string | null>(null);

  const activeRoomCards = (() => {
    if (activeRoomId && chapters.length > 0) {
      for (const ch of chapters) {
        const room = ch.rooms?.find((r: any) => r.id === activeRoomId);
        if (room) return room.cards || [];
      }
    }
    return classCards || [];
  })();

  const localCardIdx = activeRoomCards.findIndex((c: any) => c.id === activeCardId);
  const currentCardIndex = localCardIdx !== -1 ? localCardIdx : wsCardIndex;
  const totalCardsCount = activeRoomCards.length > 0 ? activeRoomCards.length : wsTotalCards;

  const emojisList = ["🧑‍🎓", "🦊", "🦁", "🐼", "🐨", "🦄", "👑", "🚀", "⚡", "🔥", "⚽", "⭐", "🎉", "👾", "🤖", "🐻", "🐝", "🐙", "💎", "🎯"];

  // Chime Sound synthesizers
  const playChime = (correct: boolean) => {
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      if (correct) {
        // High melody chord
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
        osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        osc.start(now);
        osc.stop(now + 0.5);
      } else {
        // Buzz sound
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.3);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch (err) {
      console.warn('Audio blocked');
    }
  };

  // Helper to apply authoritative question state from WebSocket/REST instantly
  const applyRealtimeQuestionState = React.useCallback(
    (payload: {
      activeRoomId?: string | null;
      activeCardId?: string | null;
      activeCardState?: 'answering' | 'revealed';
      activeCard?: QuizCard | null;
      cardIndex?: number;
      totalCards?: number;
      questionStartedAt?: number | null;
    }) => {
      if (payload.activeRoomId !== undefined) {
        setActiveRoomId(payload.activeRoomId || null);
      }
      if (payload.activeCard !== undefined) {
        setDirectActiveCard(payload.activeCard || null);
      }
      if (payload.activeCardId !== undefined) {
        setActiveCardId(payload.activeCardId || null);
      }
      if (payload.activeCardState) {
        setActiveCardState(payload.activeCardState);
      }
      if (typeof payload.cardIndex === 'number') {
        setWsCardIndex(payload.cardIndex);
      }
      if (typeof payload.totalCards === 'number' && payload.totalCards > 0) {
        setWsTotalCards(payload.totalCards);
      }
      // Sync countdown smoothly when joining an in-progress question
      if (
        payload.activeCardId &&
        payload.activeCardId !== lastQuestionCardIdRef.current &&
        payload.questionStartedAt
      ) {
        const elapsedSec = Math.max(0, Math.floor((Date.now() - payload.questionStartedAt) / 1000));
        const remaining = Math.max(1, 25 - elapsedSec);
        setLocalTimeLeft(remaining);
      }
    },
    []
  );

  // 0. PRIMARY REAL-TIME ENGINE: WebSocket + HTTP fallback for <50ms approval & question delivery
  useEffect(() => {
    if (!classId || !teacherId) return;

    let wsConnected = false;

    const applyServerSnapshot = (snap: StudyGameRoomSnapshot) => {
      setClassAutoApprove(!!snap.autoApprove);
      applyRealtimeQuestionState(snap);

      if (Array.isArray(snap.students) && snap.students.length > 0) {
        setAllStudents((prev) => {
          const map = new Map<string, Student>();
          prev.forEach((s) => { if (s?.id) map.set(s.id, s); });
          snap.students.forEach((s) => {
            if (!s?.id) return;
            const existing = map.get(s.id);
            map.set(s.id, existing ? { ...existing, ...s, score: Math.max(Number(existing.score || 0), Number(s.score || 0)) } : s);
          });
          return Array.from(map.values());
        });

        const curId = studentIdRef.current;
        if (curId) {
          const me = snap.students.find((s) => s.id === curId);
          if (me) {
            setJoinedStudent((prev) => {
              const mergedApproved = prev?.isApproved === true || me.isApproved === true ? true : me.isApproved;
              return { ...(prev || {}), ...me, isApproved: mergedApproved, score: Math.max(Number(prev?.score || 0), Number(me.score || 0)) };
            });
          }
        }
      }
    };

    const client = new StudyGameRealtimeClient({
      teacherId,
      classId,
      role: 'student',
      studentId: studentIdRef.current,
      onConnectionChange: (connected) => {
        wsConnected = connected;
        if (connected && joinedStudentRef.current) {
          // Ensure server room knows about this student after reconnect
          client.send({ type: 'student:join', student: joinedStudentRef.current });
        }
      },
      onMessage: (msg: StudyGameServerMessage) => {
        if (msg.type === 'room:state') {
          applyServerSnapshot(msg);
        } else if (msg.type === 'game:question_state') {
          applyRealtimeQuestionState(msg);
        } else if (msg.type === 'room:auto_approve_updated') {
          setClassAutoApprove(!!msg.autoApprove);
        } else if (msg.type === 'student:joined') {
          if (msg.state) applyServerSnapshot(msg.state);
          if (msg.student) {
            setStudentId(msg.student.id);
            localStorage.setItem(`my_student_id_${classId}`, msg.student.id);
            setJoinedStudent(msg.student);
          }
        } else if (msg.type === 'student:approved') {
          if (msg.student) {
            setJoinedStudent((prev) => ({ ...(prev || {}), ...msg.student, isApproved: true }));
          }
          applyRealtimeQuestionState(msg);
        } else if (msg.type === 'student:declined') {
          if (msg.studentId && msg.studentId === studentIdRef.current) {
            localStorage.removeItem(`my_student_id_${classId}`);
            setStudentId(null);
            setJoinedStudent(null);
            setErrorMsg('សំណើចូលរួមត្រូវបានបដិសេធដោយគ្រូ។ សូមសាកល្បងចុះឈ្មោះម្ដងទៀត។');
          }
        } else if (msg.type === 'room:students_updated') {
          setClassAutoApprove(!!msg.autoApprove);
          if (Array.isArray(msg.students)) {
            setAllStudents(msg.students);
            const curId = studentIdRef.current;
            if (curId) {
              const me = msg.students.find((s) => s.id === curId);
              if (me) {
                setJoinedStudent((prev) => {
                  const mergedApproved = prev?.isApproved === true || me.isApproved === true ? true : me.isApproved;
                  return { ...(prev || {}), ...me, isApproved: mergedApproved, score: Math.max(Number(prev?.score || 0), Number(me.score || 0)) };
                });
              }
            }
          }
        }
      },
    });
    realtimeClientRef.current = client;

    // Immediate initial HTTP state fetch so room state & active question appear instantaneously
    fetchStudyGameState(teacherId, classId).then((snap) => {
      if (snap) applyServerSnapshot(snap);
    });

    // Fallback HTTP sync ONLY when WebSocket is disconnected (e.g. restricted school firewall)
    const fallbackTimer = setInterval(() => {
      if (!wsConnected) {
        fetchStudyGameState(teacherId, classId).then((snap) => {
          if (snap) applyServerSnapshot(snap);
        });
      }
    }, 2000);

    return () => {
      clearInterval(fallbackTimer);
      client.close();
      if (realtimeClientRef.current === client) {
        realtimeClientRef.current = null;
      }
    };
  }, [classId, teacherId, applyRealtimeQuestionState]);

  // Keep WebSocket client informed whenever studentId changes
  useEffect(() => {
    if (studentId) {
      realtimeClientRef.current?.setStudentId(studentId);
    }
  }, [studentId]);

  // 1. Snapshot Live Class & Active Card metadata (Firestore backup)
  useEffect(() => {
    if (!classId || !teacherId) return;

    const classDocRef = doc(db, 'teachers', teacherId, 'classes', classId);
    const unsubscribe = onSnapshot(classDocRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();

        let loadedChapters = data.chapters || [];

        if (loadedChapters.length === 0 && Array.isArray(data.subjects) && data.subjects.length > 0) {
          loadedChapters = data.subjects.flatMap((s: any) => s.chapters || []);
        }

        // Build fallback chapter structure if data has legacy rooms or legacy cards directly
        if (loadedChapters.length === 0) {
          if (data.rooms && data.rooms.length > 0) {
            loadedChapters = [{
              id: 'chapter-default-legacy',
              name: 'ជំពូកទី១',
              rooms: data.rooms,
              createdAt: Date.now()
            }];
          } else if (data.cards && data.cards.length > 0) {
            loadedChapters = [{
              id: 'chapter-default-legacy',
              name: 'ជំពូកទី១',
              rooms: [{
                id: data.activeRoomId || 'room-default-legacy',
                name: 'មេរៀនទី១',
                cards: data.cards,
                pickedIds: data.pickedIds || [],
                createdAt: Date.now()
              }],
              createdAt: Date.now()
            }];
          }
        }

        setChapters(loadedChapters);
        setClassCards(data.cards || []);
        setActiveRoomId(data.activeRoomId || null);
        // Only apply Firestore activeCard updates when WS is not actively connected (prevents stale Firestore snapshots from reverting fresh WS questions)
        if (!realtimeClientRef.current?.connected) {
          setActiveCardId(data.activeCardId || null);
          setActiveCardState(data.activeCardState || 'answering');
          setDirectActiveCard(data.activeCard || null);
          setClassAutoApprove(!!data.autoApproveStudents);
        } else if (data.activeCard && !directActiveCard) {
          setDirectActiveCard(data.activeCard);
        }
      }
    }, (err) => {
      console.error("Live Class snapshot failed:", err);
    });

    return () => unsubscribe();
  }, [classId, teacherId]);

  // 2. Snapshot Live-Connected Student List (Firestore backup for classroom rankings)
  useEffect(() => {
    if (!classId || !teacherId) return;

    const studentsCollRef = collection(db, 'teachers', teacherId, 'classes', classId, 'students');
    const unsubscribe = onSnapshot(
      studentsCollRef,
      (snapshot) => {
        let roster: Student[] = [];
        snapshot.forEach(docSnap => {
          const raw = docSnap.data() as Student;
          if (!raw) return;
          roster.push({ ...raw, id: raw.id || docSnap.id });
        });
        setAllStudents((prev) => {
          const map = new Map<string, Student>();
          roster.forEach((s) => map.set(s.id, s));
          prev.forEach((s) => {
            if (!s?.id) return;
            const cloud = map.get(s.id);
            if (!cloud) {
              map.set(s.id, s);
            } else {
              const isApproved = cloud.isApproved === true || s.isApproved === true ? true : cloud.isApproved;
              map.set(s.id, {
                ...cloud,
                ...s,
                isApproved,
                score: Math.max(Number(cloud.score || 0), Number(s.score || 0)),
              });
            }
          });
          return Array.from(map.values());
        });
        
        // Sync joined student stats (never downgrade isApproved from true to false)
        if (studentId) {
          const found = roster.find(s => s.id === studentId);
          if (found) {
            setJoinedStudent((prev) => {
              const mergedApproved = prev?.isApproved === true || found.isApproved === true ? true : found.isApproved;
              return { ...(prev || {}), ...found, isApproved: mergedApproved, score: Math.max(Number(prev?.score || 0), Number(found.score || 0)) };
            });
          }
        }
      },
      (err) => {
        console.warn('[StudentPlayView] Roster snapshot warning:', err);
      }
    );

    return () => unsubscribe();
  }, [classId, teacherId, studentId]);

  // 2b. Dedicated real-time Firestore listener on this student's own document (backup when WS is disconnected)
  useEffect(() => {
    if (!classId || !teacherId || !studentId) return;
    const studentDocRef = doc(db, 'teachers', teacherId, 'classes', classId, 'students', studentId);

    let unsubscribe = () => {};
    try {
      unsubscribe = onSnapshot(
        studentDocRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data() as Student;
            setJoinedStudent((prev) => {
              const mergedApproved = prev?.isApproved === true || data.isApproved === true ? true : data.isApproved;
              return { ...(prev || {}), ...data, id: data.id || docSnap.id, isApproved: mergedApproved };
            });
          }
        },
        (err) => {
          console.warn('[StudentPlayView] Own student doc snapshot warning:', err);
        }
      );
    } catch {}

    return () => {
      unsubscribe();
    };
  }, [classId, teacherId, studentId]);

  // 3. Sync Active Question and Options
  useEffect(() => {
    if (!activeCardId) {
      lastQuestionCardIdRef.current = null;
      setCurrentQuestion(null);
      setCurrentCard(null);
      setAnsweredState(null);
      setSelectedOption(null);
      setPointsEarned(0);
      setLocalTimeLeft(25);
      return;
    }

    // Locate card with multi-tier lookup strategies
    let targetCard: QuizCard | null = null;

    // Strategy 0: Direct activeCard pushed via WebSocket or class doc (fastest & freshest!)
    if (directActiveCard && directActiveCard.id === activeCardId) {
      targetCard = directActiveCard;
    }

    // Strategy A: Match activeRoomId inside chapters (ONLY if Strategy 0 didn't already find it!)
    if (!targetCard && activeRoomId && chapters.length > 0) {
      for (const ch of chapters) {
        const room = ch.rooms?.find((r: any) => r.id === activeRoomId);
        if (room) {
          const card = room.cards?.find((c: any) => c.id === activeCardId);
          if (card) {
            targetCard = card;
            break;
          }
        }
      }
    }

    // Strategy B: Mismatched or non-existing activeRoomId - search through ANY room/chapter
    if (!targetCard && chapters.length > 0) {
      for (const ch of chapters) {
        if (ch.rooms) {
          for (const room of ch.rooms) {
            const card = room.cards?.find((c: any) => c.id === activeCardId);
            if (card) {
              targetCard = card;
              break;
            }
          }
        }
        if (targetCard) break;
      }
    }

    // Strategy C: Search top-level unstructured/class-level cards
    if (!targetCard && classCards && classCards.length > 0) {
      const card = classCards.find((c: any) => c.id === activeCardId);
      if (card) {
        targetCard = card;
      }
    }

    if (targetCard && targetCard.question) {
      const isCardSwitch = lastQuestionCardIdRef.current !== activeCardId;
      lastQuestionCardIdRef.current = activeCardId;
      setCurrentCard(targetCard);
      setCurrentQuestion(targetCard.question);

      if (isCardSwitch) {
        // Load previous answered status for this card from localStorage to prevent duplicate submissions
        const savedAnswer = localStorage.getItem(`answered_${classId}_${activeCardId}`);
        if (savedAnswer) {
          const parsed = JSON.parse(savedAnswer);
          setAnsweredState(parsed.state);
          setSelectedOption(parsed.option);
          setPointsEarned(parsed.points || 0);
        } else {
          setAnsweredState(null);
          setSelectedOption(null);
          setPointsEarned(0);
          setLocalTimeLeft(25);
        }
      }
    } else {
      setCurrentQuestion(null);
      setCurrentCard(null);
    }
  }, [activeCardId, chapters, activeRoomId, classId, classCards, directActiveCard]);

  // 4. Timer Countdown effect
  useEffect(() => {
    if (!currentQuestion || answeredState !== null) return;

    const timer = setInterval(() => {
      setLocalTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          // Handle timeout!
          handleTimeout();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [currentQuestion, answeredState]);

  // 5. Watch for teacher-triggered activeCardState === 'revealed' to force timeout/submission
  useEffect(() => {
    if (activeCardState === 'revealed' && answeredState === null && currentQuestion) {
      handleTimeout();
    }
  }, [activeCardState, answeredState, currentQuestion]);

  const handleTimeout = async () => {
    if (answeredState !== null || !studentId || !joinedStudent || !activeCardId) return;
    
    setAnsweredState('timeout');
    playChime(false);

    const answerPayload = {
      state: 'timeout',
      option: null,
      points: 0
    };
    localStorage.setItem(`answered_${classId}_${activeCardId}`, JSON.stringify(answerPayload));

    // Push instant timeout answer over WebSocket / HTTP fallback
    const wsPayload = {
      studentId,
      cardId: activeCardId,
      answerIndex: -1,
      isCorrect: false,
      score: joinedStudent.score || 0,
      status: 'កំពុងរីកចម្រើន',
      studentName: joinedStudent.name,
      emoji: joinedStudent.emoji,
    };
    const sent = realtimeClientRef.current?.send({ type: 'student:answer', payload: wsPayload });
    if (!sent) {
      postStudyGameApi('answer', { teacherId, classId, ...wsPayload }).catch(() => {});
    }
    
    // Set status and answer values on Firestore
    try {
      await safeSetDoc(doc(db, 'teachers', teacherId, 'classes', classId, 'students', studentId), {
        status: 'កំពុងរីកចម្រើន',
        currentAnswerCardId: activeCardId,
        currentAnswerIndex: -1,
        currentAnswerIsCorrect: false
      }, { merge: true });
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectOption = async (optIndex: number) => {
    if (!currentQuestion || answeredState !== null || !studentId || !joinedStudent || !activeCardId || activeCardState === 'revealed') return;

    const isCorrect = optIndex === currentQuestion.correctIndex;
    setSelectedOption(optIndex);
    
    let calculatedPoints = 0;
    if (isCorrect) {
      // Speed multiplier (from 25s down): 50 base points + up to 50 speed points!
      calculatedPoints = 50 + Math.round((localTimeLeft / 25) * 50);
      setPointsEarned(calculatedPoints);
      setAnsweredState('correct');
      playChime(true);
      
      // Local burst
      confetti({
        particleCount: 80,
        spread: 60,
        origin: { y: 0.85 }
      });
    } else {
      setPointsEarned(0);
      setAnsweredState('wrong');
      playChime(false);
    }

    const answerPayload = {
      state: isCorrect ? 'correct' : 'wrong',
      option: optIndex,
      points: calculatedPoints
    };
    localStorage.setItem(`answered_${classId}_${activeCardId}`, JSON.stringify(answerPayload));

    const nextScore = (joinedStudent.score || 0) + calculatedPoints;
    setJoinedStudent((prev) => (prev ? { ...prev, score: nextScore } : prev));

    // Push instant answer over WebSocket (or HTTP fallback) so teacher sees live count immediately
    const wsPayload = {
      studentId,
      cardId: activeCardId,
      answerIndex: optIndex,
      isCorrect,
      score: nextScore,
      pointsEarned: calculatedPoints,
      status: isCorrect ? 'ឆ្នើម' : 'កំពុងរីកចម្រើន',
      studentName: joinedStudent.name,
      emoji: joinedStudent.emoji,
    };
    const sent = realtimeClientRef.current?.send({ type: 'student:answer', payload: wsPayload });
    if (!sent) {
      postStudyGameApi('answer', { teacherId, classId, ...wsPayload }).catch(() => {});
    }

    // Update student's score & active answer state in Firestore subcollection
    try {
      await safeSetDoc(doc(db, 'teachers', teacherId, 'classes', classId, 'students', studentId), {
        score: nextScore,
        status: isCorrect ? 'ឆ្នើម' : 'កំពុងរីកចម្រើន',
        currentAnswerCardId: activeCardId,
        currentAnswerIndex: optIndex,
        currentAnswerIsCorrect: isCorrect
      }, { merge: true });
    } catch (err) {
      console.error("Firestore score update failed:", err);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setErrorMsg('');
    setApprovalNotice('');

    try {
      const cleanName = name.trim();
      const candidateId = `student-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      const candidateStudent: Student = {
        id: candidateId,
        name: cleanName,
        score: 0,
        emoji: selectedEmoji,
        gender: 'ប្រុស',
        status: 'សកម្ម',
        isApproved: classAutoApprove === true,
        classId: classId
      };

      // 1. Instant authoritative join via real-time server (HTTP + WebSocket) so teacher sees Tick/Approve in <50ms!
      const joinResp = await postStudyGameApi<{ student: Student | null; state: StudyGameRoomSnapshot }>('join', {
        teacherId,
        classId,
        student: candidateStudent,
      });

      if (joinResp && joinResp.student) {
        const finalStud = joinResp.student;
        localStorage.setItem(`my_student_id_${classId}`, finalStud.id);
        setStudentId(finalStud.id);
        setJoinedStudent(finalStud);
        realtimeClientRef.current?.setStudentId(finalStud.id);
        realtimeClientRef.current?.send({ type: 'student:join', student: finalStud });

        if (joinResp.state) {
          setClassAutoApprove(!!joinResp.state.autoApprove);
          applyRealtimeQuestionState(joinResp.state);
        }

        // Persist to Firestore in background so teacher's cloud roster stays in sync
        const docRef = doc(db, 'teachers', teacherId, 'classes', classId, 'students', finalStud.id);
        setDoc(docRef, cleanFirestoreData(finalStud), { merge: true }).catch(() => {});
        return;
      }

      // 2. Fallback to direct Firestore registration if server API is unreachable
      let latestAutoApprove = classAutoApprove === true;
      try {
        const clsSnap = await Promise.race([
          getDoc(doc(db, 'teachers', teacherId, 'classes', classId)),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))
        ]);
        if (clsSnap && clsSnap.exists()) {
          latestAutoApprove = !!clsSnap.data()?.autoApproveStudents;
          setClassAutoApprove(latestAutoApprove);
        }
      } catch {}

      const stdColl = collection(db, 'teachers', teacherId, 'classes', classId, 'students');
      let matchedStudent: Student | null = null;
      try {
        const stdSnap = await Promise.race([
          getDocs(stdColl),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
        ]);
        if (stdSnap) {
          stdSnap.forEach(snap => {
            const dat = snap.data() as Student;
            if (dat.name?.trim().toLowerCase() === cleanName.toLowerCase()) {
              matchedStudent = { ...dat, id: dat.id || snap.id };
            }
          });
        }
      } catch {}

      if (matchedStudent) {
        const extId = (matchedStudent as Student).id;
        localStorage.setItem(`my_student_id_${classId}`, extId);
        setStudentId(extId);
        setJoinedStudent(matchedStudent);
        realtimeClientRef.current?.send({ type: 'student:join', student: matchedStudent });
      } else {
        const newStud: Student = { ...candidateStudent, isApproved: latestAutoApprove };
        const docRef = doc(db, 'teachers', teacherId, 'classes', classId, 'students', newStud.id);
        await Promise.race([
          setDoc(docRef, cleanFirestoreData(newStud)),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000))
        ]);
        localStorage.setItem(`my_student_id_${classId}`, newStud.id);
        setStudentId(newStud.id);
        setJoinedStudent(newStud);
        realtimeClientRef.current?.send({ type: 'student:join', student: newStud });
      }
    } catch (err: any) {
      console.error('[StudentPlayView] Registration failed:', err);
      setErrorMsg(
        err?.message === 'timeout'
          ? 'ការភ្ជាប់អ៊ីនធឺណិតយឺត សូមព្យាយាមចុចចូលរួមម្ដងទៀត! (Connection timed out, please retry)'
          : 'បរាជ័យក្នុងការផ្ញើឈ្មោះទៅអេក្រង់គ្រូ សូមព្យាយាមម្ដងទៀត! (Could not connect to classroom)'
      );
    } finally {
      setLoading(false);
    }
  };

  // Calculate Rank standing
  const currentRank = [...allStudents]
    .sort((a,b) => b.score - a.score)
    .findIndex(s => s.id === studentId) + 1;

  // Find classmates' response results for active card
  const approvedStudents = allStudents.filter(s => s.isApproved !== false);
  const answeredStudents = approvedStudents.filter(s => s.currentAnswerCardId === activeCardId);
  const correctStudents = answeredStudents.filter(s => s.currentAnswerIsCorrect === true);
  const wrongStudents = answeredStudents.filter(s => s.currentAnswerIsCorrect === false || s.currentAnswerIndex === -1);
  const pendingStudents = approvedStudents.filter(s => s.currentAnswerCardId !== activeCardId);

  if (!classId || !teacherId) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-6 text-center select-none">
        <Smartphone className="w-16 h-16 text-red-400 mb-4 animate-bounce" />
        <h3 className="text-xl font-black text-white">តំណភ្ជាប់មិនត្រឹមត្រូវ (Invalid Join link)</h3>
        <p className="text-xs text-slate-400 max-w-sm mt-2 font-semibold">
          សូមទាក់ទងលោកគ្រូ-អ្នកគ្រូរបស់អ្នក ដើម្បីសុំ QR Code ឬ Copy Link សម្រាប់តភ្ជាប់ចូលរួមឆ្លើយសំណួរម្ដងទៀត!
        </p>
      </div>
    );
  }

  // Registration/Sign-up View
  if (!studentId || !joinedStudent) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col p-6 items-center justify-center relative select-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.06)_0%,transparent_100%)] pointer-events-none" />
        
        <form onSubmit={handleRegister} className="w-full max-w-sm bg-slate-900/40 border border-slate-800/80 p-8 rounded-[2.5rem] shadow-2xl relative z-10 space-y-6">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-indigo-600/30 border-2 border-indigo-500/30 flex items-center justify-center text-3xl">
              🦁
            </div>
            <h3 className="text-xl font-black text-white">ចុះឈ្មោះចូលបន្ទប់ Study Game</h3>
            <p className="text-[10px] uppercase font-black tracking-wider text-indigo-400">Smart student response cell</p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Name Field */}
          <div className="space-y-1.5 text-left">
            <label className="text-xs font-black text-slate-400">ឈ្មោះរបស់អ្នក (Your Name in Khmer)៖</label>
            <input 
              type="text" 
              required
              placeholder="វាយបញ្ចូលឈ្មោះ..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 bg-slate-950/70 border border-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 rounded-2xl text-sm text-slate-100 outline-none transition-all font-black"
            />
          </div>

          {/* Avatar Field */}
          <div className="space-y-2 text-left">
            <label className="text-xs font-black text-slate-400 flex justify-between">
              <span>ជ្រើសរើសរូបតំណាង (Choose Emoji)៖</span>
              <span className="text-indigo-400 font-mono font-black">{selectedEmoji}</span>
            </label>
            <div className="grid grid-cols-5 gap-2 max-h-[110px] overflow-y-auto p-1 custom-scrollbar">
              {emojisList.map(em => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setSelectedEmoji(em)}
                  className={`py-2 text-xl rounded-xl transition-all cursor-pointer border-none select-none ${
                    selectedEmoji === em 
                      ? 'bg-indigo-600 shadow-md scale-105' 
                      : 'bg-slate-950/40 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-2xl select-none cursor-pointer transition-all border-none flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/15 uppercase tracking-widest disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
            <span>ចូលរួមបន្ទប់ឆ្លើយ (JOIN)</span>
          </button>
        </form>
      </div>
    );
  }

  // Waiting for Approval state
  if (studentId && joinedStudent && joinedStudent.isApproved === false) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col p-6 items-center justify-center relative select-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.06)_0%,transparent_100%)] pointer-events-none" />
        
        <div className="w-full max-w-sm bg-slate-900/40 border border-slate-800/80 p-8 rounded-[2.5rem] shadow-2xl relative z-10 space-y-6 text-center">
          <div className="relative">
            <div className="w-20 h-20 bg-indigo-600/10 border-2 border-indigo-500/20 rounded-[2rem] flex items-center justify-center text-3xl mx-auto animate-pulse">
              {joinedStudent.emoji || "🧑‍🎓"}
            </div>
            <div className="absolute -top-1 -right-1 w-6 h-6 bg-amber-500 rounded-full flex items-center justify-center text-xs text-white font-black animate-bounce shadow-md">
              ⏳
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xl font-black text-white">{joinedStudent.name}</h3>
            <p className="text-xs text-amber-400 font-bold bg-amber-500/10 px-4 py-2 rounded-full inline-block border border-amber-500/20">
              កំពុងរង់ចាំគ្រូអនុញ្ញាតចូលឆ្លើយ...
            </p>
            <p className="text-[10px] uppercase font-black tracking-wider text-slate-400 mt-2">
              (Waiting for teacher approval)
            </p>
          </div>

          <div className="p-4 bg-slate-950/60 rounded-2xl text-left text-xs border border-slate-900/80 leading-relaxed font-semibold text-slate-300">
            👋 សូមរង់ចាំលោកគ្រូ-អ្នកគ្រូអនុញ្ញាត! ឈ្មោះរបស់អ្នកបានទៅដល់អេក្រង់លោកគ្រូ-អ្នកគ្រូរួចរាល់ហើយ។ នៅពេលលោកគ្រូ-អ្នកគ្រូចុច Tick ឬ ទទួល អ្នកនឹងចូលរួមឆ្លើយភ្លាមៗ។
          </div>

          {approvalNotice && (
            <div className="px-3 py-2 bg-indigo-500/15 border border-indigo-500/30 rounded-xl text-[11px] font-bold text-indigo-200">
              {approvalNotice}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={checkingApproval}
              onClick={async () => {
                setCheckingApproval(true);
                setApprovalNotice('');
                try {
                  // 1. Check real-time server state & re-broadcast join so teacher sees immediately
                  const serverSnap = await fetchStudyGameState(teacherId, classId);
                  if (serverSnap) {
                    applyRealtimeQuestionState(serverSnap);
                    const meOnServer = serverSnap.students?.find((s) => s.id === studentId);
                    if (meOnServer && meOnServer.isApproved === true) {
                      setJoinedStudent({ ...joinedStudent, ...meOnServer, isApproved: true });
                      return;
                    }
                    if (!meOnServer) {
                      await postStudyGameApi('join', { teacherId, classId, student: joinedStudent });
                      realtimeClientRef.current?.send({ type: 'student:join', student: joinedStudent });
                    }
                  }

                  // 2. Also check Firestore backup
                  const studentDocRef = doc(db, 'teachers', teacherId, 'classes', classId, 'students', studentId);
                  const snap = await Promise.race([
                    getDoc(studentDocRef),
                    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
                  ]);
                  if (snap && snap.exists()) {
                    const dat = snap.data() as Student;
                    if (dat.isApproved === true) {
                      setJoinedStudent({ ...dat, id: dat.id || snap.id, isApproved: true });
                      return;
                    }
                    setApprovalNotice('កំពុងរង់ចាំគ្រូចុចអនុញ្ញាត... (Still waiting for teacher)');
                  } else {
                    await setDoc(studentDocRef, cleanFirestoreData(joinedStudent)).catch(() => {});
                    setApprovalNotice('បានផ្ញើសំណើចូលឆ្លើយម្ដងទៀតទៅអេក្រង់គ្រូហើយ! (Resent to teacher)');
                  }
                } catch (e) {
                  setApprovalNotice('មិនអាចភ្ជាប់ទៅប្រព័ន្ធបានទេ សូមពិនិត្យអ៊ីនធឺណិត!');
                } finally {
                  setCheckingApproval(false);
                }
              }}
              className="w-full py-2.5 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 font-black text-xs rounded-xl border border-indigo-500/30 transition-all cursor-pointer select-none flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingApproval ? 'animate-spin' : ''}`} />
              <span>{checkingApproval ? 'កំពុងពិនិត្យ...' : 'ពិនិត្យស្ថានភាពអនុញ្ញាត (Check Approval)'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  realtimeClientRef.current?.send({ type: 'student:leave', studentId });
                  postStudyGameApi('decline', { teacherId, classId, studentId }).catch(() => {});
                  const docRef = doc(db, 'teachers', teacherId, 'classes', classId, 'students', studentId);
                  deleteDoc(docRef).catch(() => {});
                  localStorage.removeItem(`my_student_id_${classId}`);
                  setStudentId(null);
                  setJoinedStudent(null);
                  setApprovalNotice('');
                } catch (err) {
                  console.error(err);
                }
              }}
              className="w-full py-2.5 bg-red-500/20 hover:bg-red-500/30 text-red-300 font-black text-xs rounded-xl transition-all cursor-pointer select-none border border-red-500/30 text-center"
            >
              បោះបង់ ឬចុះឈ្មោះឡើងវិញ (Cancel/Re-register)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col relative select-none">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.04)_0%,transparent_100%)] pointer-events-none" />

      {/* Header Deck */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 border-b border-slate-900 bg-slate-950/40 flex items-center justify-between shrink-0 relative z-10 backdrop-blur">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <span className="text-xl sm:text-2xl select-none">{joinedStudent.emoji || "🧑‍🎓"}</span>
          <div>
            <h4 className="text-[11px] sm:text-xs font-black text-white leading-none">{joinedStudent.name}</h4>
            <p className="text-[9px] sm:text-[10px] font-black text-slate-400 mt-1 uppercase flex items-center gap-1 sm:gap-1.5">
              <span>{allStudents.length} នាក់ក្នុងថ្នាក់</span>
              {currentRank > 0 && <span>• លេខ {currentRank}</span>}
            </p>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 text-amber-400 px-2.5 py-0.5 sm:px-3 sm:py-1 bg-gradient-to-r from-amber-500/5 to-amber-500/15 rounded-full flex items-center gap-1">
          <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-bounce" />
          <span className="text-[9px] sm:text-[10px] font-black font-mono leading-none">{joinedStudent.score || 0} ពិន្ទុ</span>
        </div>
      </header>

      {/* Core Play Area */}
      <main className="flex-1 p-3.5 sm:p-6 flex flex-col justify-center items-center relative z-10 overflow-y-auto">
        {!currentQuestion ? (
          /* Waiting Screen Workspace */
          <div className="text-center p-4 sm:p-8 space-y-4 sm:space-y-6 max-w-sm">
            <div className="relative">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-indigo-600/10 border-2 border-indigo-500/20 rounded-2xl sm:rounded-[2rem] flex items-center justify-center text-indigo-400 mx-auto animate-pulse">
                <RefreshCw className="w-6 h-6 sm:w-8 sm:h-8 animate-spin-slow" />
              </div>
              <div className="absolute top-0 right-1/4 w-2.5 h-2.5 bg-indigo-400 rounded-full animate-ping" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-black text-white">រង់ចាំលោកគ្រូ-អ្នកគ្រូ...</h3>
              <p className="text-[9px] sm:text-[10px] font-black uppercase text-indigo-400 tracking-wider">សកម្មភាពរបស់អ្នកៈ រួចរាល់</p>
              <p className="text-[11px] sm:text-xs text-slate-400 max-w-xs mx-auto leading-relaxed font-semibold">
                សូមរង់ចាំនៅលើអេក្រង់នេះ លោកគ្រូ-អ្នកគ្រូកំពុងរៀបចំ បើកសន្លឹកសំណួរនៅលើក្ដារសំណួរ! វានឹងដំណើរការស្វ័យប្រវត្ត។
              </p>
            </div>

            {/* Minor Score Board */}
            <div className="p-3 sm:p-4 bg-slate-900/40 border border-slate-900 rounded-2xl sm:rounded-3xl space-y-2 text-left">
              <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-black text-slate-400">
                <span>ចំណាត់ថ្នាក់របស់អ្នក (Class Rank)៖</span>
                <span className="text-indigo-400">លេខ {currentRank} / {allStudents.length}</span>
              </div>
              <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-black text-slate-400">
                <span>ពិន្ទុសរុប (Cumulative Points)៖</span>
                <span className="text-amber-400 font-mono text-[11px] sm:text-xs">{joinedStudent.score || 0} ពិន្ទុ</span>
              </div>
            </div>
          </div>
        ) : answeredState !== null ? (
          /* Answer Feedback Screen Workspace */
          <div className="text-center p-4 sm:p-8 max-w-sm bg-slate-900/35 border border-slate-800 rounded-2xl sm:rounded-[2.5rem] space-y-4 sm:space-y-6">
            <div className="space-y-3">
              {answeredState === 'correct' ? (
                <>
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-emerald-500/10 border border-emerald-500/20 rounded-xl sm:rounded-2xl flex items-center justify-center text-emerald-400 mx-auto">
                    <CheckCircle2 className="w-8 h-8 sm:w-10 sm:h-10 animate-bounce" />
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-emerald-400">ចម្លើយរបស់អ្នកត្រឹមត្រូវ</h3>
                  <div className="inline-flex items-center gap-1.5 py-1 px-3.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 rounded-full text-xs font-bold shadow-xs">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                    <span>អបអរសាទរអ្នកទទួលបាន {pointsEarned} ពិន្ទុ</span>
                  </div>
                </>
              ) : answeredState === 'wrong' ? (
                <>
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-red-500/10 border border-red-500/20 rounded-xl sm:rounded-2xl flex items-center justify-center text-red-400 mx-auto">
                    <XCircle className="w-8 h-8 sm:w-10 sm:h-10" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-red-400">😢 មិនត្រឹមត្រូវទេ!</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400">កុំបារម្ភ! ព្យាយាមម្ដងទៀតនៅសំណួរបន្ទាប់។</p>
                </>
              ) : (
                <>
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-orange-500/10 border border-orange-500/20 rounded-xl sm:rounded-2xl flex items-center justify-center text-orange-400 mx-auto">
                    <Timer className="w-8 h-8 sm:w-10 sm:h-10" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-orange-400">⏳ អស់រយៈពេលឆ្លើយ!</h3>
                  <p className="text-[11px] sm:text-xs text-slate-400">សំណួរផុតកំណត់រយៈពេល ២៥វិនាទី។</p>
                </>
              )}
            </div>

            <div className="p-3 sm:p-4 bg-slate-950/60 rounded-xl sm:rounded-2xl text-left text-[11px] sm:text-xs border border-slate-900/80">
              <h5 className="font-bold text-slate-400 mb-1">ចម្លើយត្រឹមត្រូវគឺ៖</h5>
              <p className="text-slate-200 font-black">
                <FormulaRenderer text={currentQuestion.options[currentQuestion.correctIndex] || ''} />
              </p>
            </div>

            {/* Show other students' results on mobile too! */}
            <div className="text-left space-y-2.5 p-3 sm:p-4 bg-slate-950/40 rounded-xl sm:rounded-2xl border border-slate-900 text-[10px] sm:text-xs">
              <div>
                <p className="text-[9px] sm:text-[10px] font-black text-emerald-400 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <span className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  សិស្សឆ្លើយត្រូវ ({correctStudents.length} នាក់)
                </p>
                {correctStudents.length > 0 ? (
                  <div className="flex flex-wrap gap-1 max-h-[60px] sm:max-h-[80px] overflow-y-auto custom-scrollbar">
                    {correctStudents.map(s => (
                      <span key={s.id} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-emerald-500/10 text-emerald-300 rounded-full text-[9px] sm:text-[10px] font-bold border border-emerald-500/15">
                        <span>{s.emoji || "🧑‍🎓"}</span>
                        <span className="truncate max-w-[65px] sm:max-w-[70px]">{s.name}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[9px] sm:text-[10px] text-slate-500 italic">គ្មានសិស្សឆ្លើយត្រូវទេ 😔</p>
                )}
              </div>

              <div className="border-t border-slate-900/80 my-1.5 sm:my-2" />

              <div>
                <p className="text-[9px] sm:text-[10px] font-black text-red-400 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <span className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-red-400 animate-pulse" />
                  សិស្សឆ្លើយខុស / មិនឆ្លើយ ({wrongStudents.length + pendingStudents.length} នាក់)
                </p>
                {wrongStudents.length > 0 || pendingStudents.length > 0 ? (
                  <div className="flex flex-wrap gap-1 max-h-[60px] sm:max-h-[80px] overflow-y-auto custom-scrollbar">
                    {wrongStudents.map(s => (
                      <span key={s.id} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-red-500/10 text-red-300 rounded-full text-[9px] sm:text-[10px] font-bold border border-red-500/15">
                        <span>{s.emoji || "🧑‍🎓"}</span>
                        <span className="truncate max-w-[65px] sm:max-w-[70px]">{s.name}</span>
                      </span>
                    ))}
                    {pendingStudents.map(s => (
                      <span key={s.id} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-slate-500/10 text-slate-400 rounded-full text-[9px] sm:text-[10px] font-bold border border-slate-800">
                        <span>{s.emoji || "🧑‍🎓"}</span>
                        <span className="truncate max-w-[65px] sm:max-w-[70px]">{s.name}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[9px] sm:text-[10px] text-slate-500 italic">គ្មានសិស្សណាឆ្លើយខុសទេ! 🎉</p>
                )}
              </div>
            </div>

            <div className="text-center text-[9px] sm:text-[10px] text-slate-500 animate-pulse font-bold">
              កំពុងរង់ចាំលោកគ្រូ-អ្នកគ្រូបើកសំនួរបន្ទាប់...
            </div>
          </div>
        ) : (
          /* Active Question Workspace for Student answering */
          <div className="w-full max-w-sm flex flex-col justify-start gap-2.5 sm:gap-4">
            {/* Question status header */}
            <div className="flex items-center justify-between mb-0.5 sm:mb-1 shrink-0">
              <span className="text-[9px] sm:text-[10px] font-black uppercase text-indigo-400 bg-indigo-500/10 border border-indigo-500/10 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full flex items-center gap-1">
                <HelpCircle className="w-3 sm:w-3.5 h-3 sm:h-3.5 text-indigo-400" />
                សំណួរ៖ {currentCardIndex !== -1 ? (currentCardIndex + 1) : (currentCard?.number || 1)} / {totalCardsCount || 1}
              </span>

              {/* Countdown Progress Bar */}
              <div className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-xl transition-all duration-300 ${
                localTimeLeft <= 5 ? 'bg-red-500/10 border border-red-500/20 animate-bounce scale-110' : ''
              }`}>
                <Timer className={`w-3.5 sm:w-4 h-3.5 sm:h-4 ${localTimeLeft <= 5 ? 'text-red-550 animate-pulse' : 'text-slate-400'}`} />
                <span className={`text-[11px] sm:text-xs font-black font-mono tracking-tight transition-all ${localTimeLeft <= 5 ? 'text-red-400 text-xs sm:text-sm' : 'text-slate-300'}`}>
                  {localTimeLeft} វិនាទី
                </span>
              </div>
            </div>

            {/* Question description card */}
            <div className="bg-slate-900/40 border border-slate-800/80 p-3.5 sm:p-6 rounded-2xl sm:rounded-[2rem] flex flex-col items-center justify-center text-center shadow-lg min-h-[75px] sm:min-h-[120px] max-h-[140px] overflow-y-auto">
              <h2 className="text-xs sm:text-sm md:text-base font-bold text-white leading-relaxed break-words w-full">
                <FormulaRenderer text={currentQuestion.text || ''} />
              </h2>
            </div>

            {/* Answer Options Action Deck */}
            <div className="grid grid-cols-1 gap-1.5 sm:gap-2.5 shrink-0">
              {currentQuestion.options.map((opt, i) => {
                const colors = [
                  'bg-emerald-600 hover:bg-emerald-700 hover:scale-[1.01]',
                  'bg-indigo-600 hover:bg-indigo-700 hover:scale-[1.01]',
                  'bg-sky-600 hover:bg-sky-700 hover:scale-[1.01]',
                  'bg-violet-600 hover:bg-violet-700 hover:scale-[1.01]'
                ];
                const activeColor = colors[i % colors.length];
                const optPrefix = ["A", "B", "C", "D"][i];

                return (
                  <button
                    key={i}
                    onClick={() => handleSelectOption(i)}
                    className={`w-full p-2.5 sm:p-4 rounded-xl sm:rounded-2xl flex items-center gap-2 sm:gap-3 text-left transition-all text-white cursor-pointer select-none border-none shadow-md ${activeColor}`}
                  >
                    <span className="w-5.5 h-5.5 sm:w-7 sm:h-7 rounded-md sm:rounded-xl bg-black/20 flex items-center justify-center font-black text-[9px] sm:text-xs shrink-0 select-none">
                      {optPrefix}
                    </span>
                    <span className="text-[10px] sm:text-xs font-bold select-none leading-snug break-words whitespace-normal flex-1">
                      <FormulaRenderer text={opt || ''} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>
      
      {/* Footer copyright */}
      <footer className="py-4 text-center shrink-0 border-t border-slate-900/60 font-mono text-[9px] text-slate-500 font-bold tracking-widest">
        ACTIVE MOBILE LIVE TERMINAL
      </footer>
    </div>
  );
}
