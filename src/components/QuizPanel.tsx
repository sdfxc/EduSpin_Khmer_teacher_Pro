import React, { useState, useEffect, useRef } from 'react';
import { ensureExtraKhmerFontsLoaded } from '../lib/extraFonts';
ensureExtraKhmerFontsLoaded();
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { HelpCircle, Timer, CheckCircle, XCircle, Info, Trophy, AlertCircle, RotateCcw, BookOpen, Plus, Trash2, Layers, Folder, Edit3, Check, X, ChevronDown, Printer, Download, Sparkles, Settings, Eye, Pencil, Link as LinkIcon, Volume2, VolumeX, ArrowRight, Type, Sun, Moon } from 'lucide-react';
import { formatGoogleDriveImageUrl, DEFAULT_MOEYS_LOGO_URL, isLegacySchoolLogoUrl, getActiveSchoolLogoUrl } from '../lib/driveUtils';
import { removeWhiteBackgroundFromDataUrl } from '../lib/imageUtils';
import confetti from 'canvas-confetti';
import { Question, QuizCard, Student, QuizRoom, QuizChapter, QuizSubject } from '../types';
import { useConfirm } from '../context/ConfirmContext.tsx';
import FormulaRenderer, { renderFormulaToHtml, preprocessText } from './FormulaRenderer';
import { GlassLiquidOverlay } from './GlassLiquidCapsule';
import {
  convertFormulaTextToDocxChildren,
  DOCX_CORRECT_ANSWER_CELL_BORDERS,
  DOCX_CORRECT_ANSWER_CELL_MARGINS,
  DOCX_CORRECT_ANSWER_CELL_SHADING,
  DOCX_CORRECT_ANSWER_TEXT_COLOR,
} from '../lib/docxMathBuilder';
import { printWithFilename } from '../lib/printUtils';
import { 
  Document, 
  Packer, 
  Paragraph, 
  TextRun, 
  Math as DocxMath,
  Table, 
  TableRow, 
  TableCell, 
  AlignmentType, 
  BorderStyle, 
  WidthType, 
  VerticalAlign,
  ImageRun,
  UnderlineType
} from 'docx';

interface QuizPanelProps {
  cards: QuizCard[];
  onCardClick: (card: QuizCard) => void;
  onAnswer: (correct: boolean) => void;
  onReset: () => void;
  activeCard: QuizCard | null;
  onCloseActiveCard?: () => void;
  selectedStudent: Student | null;
  chapters: QuizChapter[];
  activeRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
  onCreateRoom: (chapterId: string, roomName: string) => void;
  onDeleteRoom: (roomId: string) => void;
  onRenameRoom: (roomId: string, newName: string) => void;
  onCreateChapter: (chapterName: string) => void;
  onRenameChapter: (chapterId: string, newName: string) => void;
  onDeleteChapter: (chapterId: string) => void;
  isDarkMode?: boolean;
  onUpdateCards?: (updatedCards: QuizCard[]) => void;
  
  // Subject properties and callbacks
  subjects?: QuizSubject[];
  activeSubjectId?: string | null;
  onSelectSubject?: (subjectId: string) => void;
  onCreateSubject?: (name: string) => void;
  onRenameSubject?: (subjectId: string, name: string) => void;
  onDeleteSubject?: (subjectId: string) => void;
  onOpenLessonModal?: () => void;
}

export const AVAILABLE_FONTS = [
  { id: 'Khmer OS', name: 'Khmer OS', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS', 'Hanuman', serif", wordFontName: 'Khmer OS', googleFontId: 'Hanuman' },
  { id: 'Khmer OS Content', name: 'Khmer OS Content', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS Content', 'Content', serif", wordFontName: 'Khmer OS Content', googleFontId: 'Content' },
  { id: 'Khmer OS Siemreap', name: 'Khmer OS Siemreap', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS Siemreap', 'Siemreap', serif", wordFontName: 'Khmer OS Siemreap', googleFontId: 'Siemreap' },
  { id: 'Khmer OS Battambang', name: 'Khmer OS Battambang', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS Battambang', 'Battambang', serif", wordFontName: 'Khmer OS Battambang', googleFontId: 'Battambang' },
  { id: 'Khmer OS Muol Light', name: 'Khmer OS Muol Light', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS Muol Light', 'Moul', serif", wordFontName: 'Khmer OS Muol Light', googleFontId: 'Moul' },
  { id: 'Khmer OS Muol', name: 'Khmer OS Muol', cssValue: "'Times New Roman', 'Tinos', 'Khmer OS Muol', 'Moul', serif", wordFontName: 'Khmer OS Muol', googleFontId: 'Moul' },
  { id: 'Battambang', name: 'បាត់ដំបង (Battambang)', cssValue: "'Times New Roman', 'Tinos', 'Battambang', 'Khmer OS Battambang', serif", wordFontName: 'Khmer OS Battambang', googleFontId: 'Battambang' },
  { id: 'Moul', name: 'អក្សរមូល (Moul)', cssValue: "'Times New Roman', 'Tinos', 'Moul', 'Khmer OS Muol Light', serif", wordFontName: 'Khmer OS Muol Light', googleFontId: 'Moul' },
  { id: 'Ang DaunTep', name: 'សន្លឹកសៀវភៅ (Ang DaunTep)', cssValue: "'Times New Roman', 'Tinos', 'Ang DaunTep', 'AngDaunTep', 'Khmer OS Ang DaunTep', serif", wordFontName: 'Khmer OS Ang DaunTep', googleFontId: 'AngDaunTep' },
  { id: 'Content', name: 'មាតិកា (Content)', cssValue: "'Times New Roman', 'Tinos', 'Content', 'Khmer OS Content', serif", wordFontName: 'Khmer OS Content', googleFontId: 'Content' },
  { id: 'Kantumruy Pro', name: 'កន្ទុយរុយ (Kantumruy Pro)', cssValue: "'Times New Roman', 'Tinos', 'Kantumruy Pro', serif", wordFontName: 'Kantumruy Pro', googleFontId: 'Kantumruy Pro' },
  { id: 'Siemreap', name: 'សៀមរាប (Siemreap)', cssValue: "'Times New Roman', 'Tinos', 'Siemreap', serif", wordFontName: 'Khmer OS Siemreap', googleFontId: 'Siemreap' },
  { id: 'Hanuman', name: 'ហនុមាន (Hanuman)', cssValue: "'Times New Roman', 'Tinos', 'Hanuman', serif", wordFontName: 'Khmer OS', googleFontId: 'Hanuman' },
  { id: 'Nokora', name: 'នគរ (Nokora)', cssValue: "'Times New Roman', 'Tinos', 'Nokora', serif", wordFontName: 'Khmer OS Bokor', googleFontId: 'Nokora' },
  { id: 'Odor Mean Chey', name: 'ឧត្តរមានជ័យ (Odor)', cssValue: "'Times New Roman', 'Tinos', 'Odor Mean Chey', serif", wordFontName: 'Khmer OS Metal Chrieng', googleFontId: 'Odor Mean Chey' },
  { id: 'Preahvihear', name: 'ព្រះវិហារ (Preahvihear)', cssValue: "'Times New Roman', 'Tinos', 'Preahvihear', serif", wordFontName: 'Khmer OS Freehand', googleFontId: 'Preahvihear' },
  { id: 'Koulen', name: 'កូលែន (Koulen)', cssValue: "'Times New Roman', 'Tinos', 'Koulen', serif", wordFontName: 'Koulen', googleFontId: 'Koulen' },
  { id: 'Angkor', name: 'អង្គរ (Angkor)', cssValue: "'Times New Roman', 'Tinos', 'Angkor', display", wordFontName: 'Angkor', googleFontId: 'Angkor' },
  { id: 'Bokor', name: 'បូកគោ (Bokor)', cssValue: "'Times New Roman', 'Tinos', 'Bokor', display", wordFontName: 'Bokor', googleFontId: 'Bokor' },
  { id: 'Fasthand', name: 'ដៃរហ័ស (Fasthand)', cssValue: "'Times New Roman', 'Tinos', 'Fasthand', cursive", wordFontName: 'Fasthand', googleFontId: 'Fasthand' }
];

export const FONT_SIZES = [5, 6, 7, 8, 9, 10, 10.5, 11, 11.5, 12, 13, 14, 15, 16, 18, 20, 24];

export interface QuizDisplayFontOption {
  id: string;
  label: string;
  shortLabel: string;
  group?: string;
  badge?: string;
  fontFamily: string;
  questionWeight: number;
  optionWeight: number;
}

export const QUIZ_DISPLAY_FONTS: QuizDisplayFontOption[] = [
  {
    id: 'battambang',
    label: 'Battambang',
    shortLabel: 'Battambang',
    badge: 'Default',
    fontFamily: "'Times New Roman', 'Tinos', 'Battambang', 'Khmer OS Battambang', serif",
    questionWeight: 700,
    optionWeight: 400
  },
  {
    id: 'kantumruy-regular',
    label: 'Kantumruy Pro (Regular)',
    shortLabel: 'Kantumruy Pro • Regular',
    group: 'Kantumruy Pro',
    badge: 'Regular',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    questionWeight: 400,
    optionWeight: 400
  },
  {
    id: 'kantumruy-medium',
    label: 'Kantumruy Pro (Medium)',
    shortLabel: 'Kantumruy Pro • Medium',
    group: 'Kantumruy Pro',
    badge: 'Medium',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    questionWeight: 500,
    optionWeight: 500
  },
  {
    id: 'kantumruy-bold',
    label: 'Kantumruy Pro (Bold)',
    shortLabel: 'Kantumruy Pro • Bold',
    group: 'Kantumruy Pro',
    badge: 'Bold',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    questionWeight: 700,
    optionWeight: 700
  },
  {
    id: 'khmer-os-siemreap',
    label: 'Khmer OS Siemreap',
    shortLabel: 'Khmer OS Siemreap',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS Siemreap', 'Siemreap', sans-serif",
    questionWeight: 400,
    optionWeight: 400
  },
  {
    id: 'khmer-os',
    label: 'Khmer OS',
    shortLabel: 'Khmer OS',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS', 'Khmer OS System', 'Khmer', 'Hanuman', serif",
    questionWeight: 400,
    optionWeight: 400
  },
  {
    id: 'khmer-os-content',
    label: 'Khmer OS Content',
    shortLabel: 'Khmer OS Content',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS Content', 'Content', serif",
    questionWeight: 400,
    optionWeight: 400
  }
];

export function stripPrefix(text: string): string {
  if (!text) return '';
  return text.trim().replace(/^[កខគឃង១២៣៤៥6789051234a-zA-Z]\s*[.\-\)៖:]\s*/, '').trim();
}

export default function QuizPanel({ 
  cards, 
  onCardClick, 
  onAnswer, 
  onReset,
  activeCard,
  onCloseActiveCard,
  selectedStudent,
  chapters = [],
  activeRoomId = null,
  onSelectRoom,
  onCreateRoom,
  onDeleteRoom,
  onRenameRoom,
  onCreateChapter,
  onRenameChapter,
  onDeleteChapter,
  isDarkMode = false,
  onUpdateCards,
  subjects = [],
  activeSubjectId = null,
  onSelectSubject,
  onCreateSubject,
  onRenameSubject,
  onDeleteSubject,
  onOpenLessonModal
}: QuizPanelProps) {
  const { confirmAction } = useConfirm();

  const activeRoom = chapters.reduce<QuizRoom | null>((found, ch) => {
    if (found) return found;
    return ch.rooms?.find(r => r.id === activeRoomId) || null;
  }, null);

  const activeChapter = chapters.find(ch => ch.rooms?.some(r => r.id === activeRoomId));

  const [questionTimerLimit, setQuestionTimerLimit] = useState<number>(() => {
    const saved = localStorage.getItem('khmer_quiz_timer_limit');
    return saved ? parseInt(saved, 10) || 25 : 25;
  });
  const [timeLeft, setTimeLeft] = useState<number>(questionTimerLimit);
  const [isSetTimerModalOpen, setIsSetTimerModalOpen] = useState(false);

  const updateTimerLimit = (sec: number) => {
    const newSec = Math.max(5, Math.min(300, sec));
    setQuestionTimerLimit(newSec);
    localStorage.setItem('khmer_quiz_timer_limit', String(newSec));
    if (activeCard && activeCard.status === 'idle' && !showResult) {
      setTimeLeft(newSec);
    }
  };
  const [shuffledOptions, setShuffledOptions] = useState<string[]>([]);
  const [correctIndex, setCorrectIndex] = useState<number>(0);
  const [showResult, setShowResult] = useState<'correct' | 'wrong' | null>(null);
  const [showCorrectFullScreenPopup, setShowCorrectFullScreenPopup] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [fullScreenDarkMode, setFullScreenDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eduspin_fullscreen_quiz_dark_mode') === 'true';
    } catch {
      return false;
    }
  });
  const toggleFullScreenDarkMode = () => {
    setFullScreenDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('eduspin_fullscreen_quiz_dark_mode', String(next));
      } catch {}
      return next;
    });
  };
  const [quizDisplayFontId, setQuizDisplayFontId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('khmer_quiz_display_font') || localStorage.getItem('edu_spin_app_font');
      if (saved && QUIZ_DISPLAY_FONTS.some(f => f.id === saved)) {
        return saved;
      }
    } catch {}
    return 'battambang';
  });
  const [isQuizFontDropdownOpen, setIsQuizFontDropdownOpen] = useState(false);
  const quizFontDropdownRef = useRef<HTMLDivElement | null>(null);
  const activeQuizFont = QUIZ_DISPLAY_FONTS.find(f => f.id === quizDisplayFontId) || QUIZ_DISPLAY_FONTS[0];

  useEffect(() => {
    const onGlobalFontChanged = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail && QUIZ_DISPLAY_FONTS.some(f => f.id === detail)) {
        setQuizDisplayFontId(detail);
      }
    };
    window.addEventListener('app-font-changed', onGlobalFontChanged);
    return () => window.removeEventListener('app-font-changed', onGlobalFontChanged);
  }, []);

  const handleSelectQuizDisplayFont = (fontId: string) => {
    setQuizDisplayFontId(fontId);
    setIsQuizFontDropdownOpen(false);
    try {
      localStorage.setItem('khmer_quiz_display_font', fontId);
    } catch {}
  };

  useEffect(() => {
    if (!isQuizFontDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (quizFontDropdownRef.current && !quizFontDropdownRef.current.contains(e.target as Node)) {
        setIsQuizFontDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isQuizFontDropdownOpen]);

  const audioCtxRef = useRef<AudioContext | null>(null);

  const getAudioContext = (): AudioContext | null => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const playTickSynth = () => {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(950, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch (e) {}
  };

  const playCorrectSynth = () => {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.50].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.18, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.3);
      });
    } catch (e) {}
  };

  const playWrongSynth = () => {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [320, 240].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.14, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.22);
      });
    } catch (e) {}
  };
  
  // Teacher QA editing states
  const [isEditQuestionsModalOpen, setIsEditQuestionsModalOpen] = useState(false);
  const [localEditCards, setLocalEditCards] = useState<QuizCard[]>([]);
  const [selectedEditIndex, setSelectedEditIndex] = useState<number>(0);

  // Sync copy of cards when edit modal is opened (keep empty if no questions exist)
  useEffect(() => {
    if (isEditQuestionsModalOpen) {
      if (cards.length > 0) {
        setLocalEditCards(JSON.parse(JSON.stringify(cards)));
      } else {
        setLocalEditCards([]);
      }
      setSelectedEditIndex(0);
    }
  }, [isEditQuestionsModalOpen, cards]);

  const [viewMode, setViewMode] = useState<'quiz' | 'manage'>('quiz');
  
  const handleDeleteLocalQuestion = (index: number) => {
    confirmAction({
      title: 'លុបសំណួរ',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសំណួរទី ${index + 1} នេះមែនទេ?`,
      confirmText: 'បាទ/ចាស លុប',
      variant: 'danger',
      onConfirm: () => {
        const updated = localEditCards.filter((_, idx) => idx !== index);
        const reindexed = updated.map((card, i) => ({
          ...card,
          number: i + 1
        }));
        setLocalEditCards(reindexed);
        if (selectedEditIndex >= reindexed.length) {
          setSelectedEditIndex(Math.max(0, reindexed.length - 1));
        }
      }
    });
  };

  const handleDeleteAllLocalQuestions = () => {
    confirmAction({
      title: 'លុបសំណួរទាំងអស់',
      message: 'តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសំណួរទាំងអស់ក្នុងបន្ទប់នេះមែនទេ?',
      confirmText: 'បាទ/ចាស លុបទាំងអស់',
      variant: 'danger',
      onConfirm: () => {
        setLocalEditCards([]);
        setSelectedEditIndex(0);
      }
    });
  };

  const handleDeleteAllMainQuestions = () => {
    confirmAction({
      title: 'លុបសំណួរទាំងអស់?',
      message: 'តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសំណួរទាំងអស់ក្នុងមេរៀននេះមែនទេ? សំណួរដែលបានលុបមិនអាចទាញយកមកវិញបានទេ។',
      confirmText: 'លុបសំណួរទាំងអស់',
      cancelText: 'បោះបង់',
      variant: 'danger',
      onConfirm: () => {
        if (onUpdateCards) {
          onUpdateCards([]);
        }
      }
    });
  };

  const handleAddLocalQuestion = () => {
    const newQuestionCard: QuizCard = {
      id: `c-added-${Date.now()}-${Math.random()}`,
      number: localEditCards.length + 1,
      question: {
        id: `q-added-${Date.now()}-${Math.random()}`,
        text: 'សំណួរថ្មី...',
        options: ['ចម្លើយទី ១', 'ចម្លើយទី ២', 'ចម្លើយទី ៣', 'ចម្លើយទី ៤'],
        correctIndex: 0,
        questionType: 'general'
      },
      isRevealed: false,
      status: 'idle'
    };
    const updated = [...localEditCards, newQuestionCard];
    setLocalEditCards(updated);
    setSelectedEditIndex(updated.length - 1);
  };

  const handleUpdateLocalQuestionText = (text: string) => {
    setLocalEditCards(prev => prev.map((card, idx) => {
      if (idx === selectedEditIndex) {
        return {
          ...card,
          question: {
            ...card.question,
            text
          }
        };
      }
      return card;
    }));
  };

  const handleUpdateLocalOption = (optIndex: number, value: string) => {
    setLocalEditCards(prev => prev.map((card, idx) => {
      if (idx === selectedEditIndex) {
        const newOptions = [...card.question.options];
        newOptions[optIndex] = value;
        return {
          ...card,
          question: {
            ...card.question,
            options: newOptions
          }
        };
      }
      return card;
    }));
  };

  const handleUpdateLocalCorrectIndex = (correctIndex: number) => {
    setLocalEditCards(prev => prev.map((card, idx) => {
      if (idx === selectedEditIndex) {
        return {
          ...card,
          question: {
            ...card.question,
            correctIndex
          }
        };
      }
      return card;
    }));
  };

  const handleUpdateLocalQuestionType = (questionType: 'general' | 'pisa') => {
    setLocalEditCards(prev => prev.map((card, idx) => {
      if (idx === selectedEditIndex) {
        return {
          ...card,
          question: {
            ...card.question,
            questionType
          }
        };
      }
      return card;
    }));
  };

  const [savedScrollTop, setSavedScrollTop] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [tempChapterName, setTempChapterName] = useState('');

  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [tempRoomName, setTempRoomName] = useState('');

  const [creatingRoomForChapterId, setCreatingRoomForChapterId] = useState<string | null>(null);
  const [newRoomNameMap, setNewRoomNameMap] = useState<Record<string, string>>({});

  const [isCreatingChapter, setIsCreatingChapter] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');
  const [openChapterDropdownId, setOpenChapterDropdownId] = useState<string | null>(null);

  // Subject local editing states
  const [isCreatingSubject, setIsCreatingSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [tempSubjectName, setTempSubjectName] = useState('');

  // Export & Print state
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [headerFont, setHeaderFont] = useState('Moul');
  const [bodyFont, setBodyFont] = useState('Battambang');
  const [headerFontSize, setHeaderFontSize] = useState(10.5);
  const [bodyFontSize, setBodyFontSize] = useState(11);
  const [pageSize, setPageSize] = useState<string>('A4');
  const [marginTop, setMarginTop] = useState<number>(0.5);
  const [marginBottom, setMarginBottom] = useState<number>(0.5);
  const [marginLeft, setMarginLeft] = useState<number>(0.5);
  const [marginRight, setMarginRight] = useState<number>(0.5);
  const [marginUnit, setMarginUnit] = useState<string>('in');
  const [headerLayout, setHeaderLayout] = useState<string>('5-1-5');
  const [customLeftSpan, setCustomLeftSpan] = useState<number>(5);
  const [customCenterSpan, setCustomCenterSpan] = useState<number>(2);
  const [customRightSpan, setCustomRightSpan] = useState<number>(5);
  const [examCenter, setExamCenter] = useState('សាលារៀនសុវណ្ណភូមិ');
  const [roomNumber, setRoomNumber] = useState('..................');
  const [subjectName, setSubjectName] = useState('');
  const [deskNumber, setDeskNumber] = useState('..................');
  
  const [examName, setExamName] = useState('...................................');
  const [gradeNumber, setGradeNumber] = useState('..................');
  const [examSession, setExamSession] = useState('......../......../........');
  const [studentName, setStudentName] = useState('.......................');
  const [durationTime, setDurationTime] = useState('................ នាទី');
  const [totalScore, setTotalScore] = useState('...... ពិន្ទុ');
  
  const [logoText1, setLogoText1] = useState('សាលារៀនសុវណ្ណភូមិ');
  const [logoText2, setLogoText2] = useState('ទីតាំងផ្សារដីហុយ');
  
  const [customLogo, setCustomLogo] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('teacher_custom_logo');
      if (saved && isLegacySchoolLogoUrl(saved)) {
        localStorage.removeItem('teacher_custom_logo');
        return null;
      }
      return saved || null;
    }
    return null;
  });
  const [logoUrlInput, setLogoUrlInput] = useState('');
  
  const [optionsLayout, setOptionsLayout] = useState<'inline' | 'stacked'>('inline');
  const [optionStyle, setOptionStyle] = useState<'khmer' | 'latin'>('khmer');
  const [highlightKey, setHighlightKey] = useState(false);
  const [imgSrc, setImgSrc] = useState(() => getActiveSchoolLogoUrl());
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const syncProfileLogo = () => {
      setCustomLogo(null);
      setImgSrc(getActiveSchoolLogoUrl());
      setImageFailed(false);
    };
    window.addEventListener('teacher-logo-updated', syncProfileLogo);
    return () => window.removeEventListener('teacher-logo-updated', syncProfileLogo);
  }, []);

  useEffect(() => {
    if (activeRoom) {
      setSubjectName(activeRoom.name);
    } else {
      setSubjectName('...................................');
    }
  }, [activeRoomId, activeRoom]);

  useEffect(() => {
    const syncSchoolFromProfile = () => {
      if (typeof window === 'undefined') return;
      const saved = localStorage.getItem('logged_in_teacher');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed?.schoolName) {
            setExamCenter(parsed.schoolName);
            setLogoText1(parsed.schoolName);
          }
        } catch (e) {}
      }
    };
    syncSchoolFromProfile();
    window.addEventListener('teacher-profile-updated', syncSchoolFromProfile);
    window.addEventListener('teacher-logo-updated', syncSchoolFromProfile);
    return () => {
      window.removeEventListener('teacher-profile-updated', syncSchoolFromProfile);
      window.removeEventListener('teacher-logo-updated', syncSchoolFromProfile);
    };
  }, []);

  const SovannaphumiLogoSVG = () => (
    <img
      src={DEFAULT_MOEYS_LOGO_URL}
      alt="MoEYS Logo"
      className="w-16 h-16 object-contain pointer-events-none mx-auto"
    />
  );

  const getOptionPrefix = (index: number) => {
    if (optionStyle === 'khmer') {
      const khmerPrefixes = ['ក', 'ខ', 'គ', 'ឃ', 'ង'];
      return khmerPrefixes[index] || String.fromCharCode(65 + index);
    }
    return String.fromCharCode(65 + index);
  };

  const getExportFilenameBase = () => {
    const safeRoomName = (activeRoom ? activeRoom.name : 'ប្រឡង').replace(/[/\\?%*:|"<>]/g, '_');
    return `វិញ្ញាសា_${safeRoomName}`;
  };

  const triggerPrint = () => {
    printWithFilename(getExportFilenameBase());
  };

  const getWordPageSize = (size: string) => {
    switch (size) {
      case 'A3': return 'size: 11.69in 16.54in;';
      case 'B4': return 'size: 9.84in 13.90in;';
      case 'B5': return 'size: 6.93in 9.84in;';
      case 'Letter': return 'size: 8.50in 11.00in;';
      case 'A4':
      default:
        return 'size: 8.27in 11.69in;';
    }
  };

  const generateDocHtml = (selectedHeaderFontObj: any, selectedBodyFontObj: any, questionCards: any[]) => {
    const grouped = {
      choice: questionCards, // Treat all as choice to enforce multiple choice layout
      matching: [] as any[],
      fill_blank: [] as any[],
      theory: [] as any[],
      exercise: [] as any[],
    };

    let globalIdx = 0;
    let questionsHtml = '';

    // 1. Choice Section
    if (grouped.choice.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ១៖ សំណួរ គូសធីក ចំនួន ${grouped.choice.length}
        </div>
      `;
      grouped.choice.forEach((card) => {
        globalIdx++;
        let optionsHtml = '';
        if (optionsLayout === 'inline') {
          optionsHtml = `
            <table class="options-table">
              <tr>
                <td class="option-cell ${highlightKey && card.question.correctIndex === 0 ? 'correct-highlight' : ''}">
                  ${getOptionPrefix(0)}. ${renderFormulaToHtml(card.question.options[0] || '')}
                </td>
                <td class="option-cell ${highlightKey && card.question.correctIndex === 1 ? 'correct-highlight' : ''}">
                  ${getOptionPrefix(1)}. ${renderFormulaToHtml(card.question.options[1] || '')}
                </td>
              </tr>
              <tr>
                <td class="option-cell ${highlightKey && card.question.correctIndex === 2 ? 'correct-highlight' : ''}">
                  ${getOptionPrefix(2)}. ${renderFormulaToHtml(card.question.options[2] || '')}
                </td>
                <td class="option-cell ${highlightKey && card.question.correctIndex === 3 ? 'correct-highlight' : ''}">
                  ${getOptionPrefix(3)}. ${renderFormulaToHtml(card.question.options[3] || '')}
                </td>
              </tr>
            </table>
          `;
        } else {
          optionsHtml = `
            <table class="options-table">
              ${card.question.options.map((opt: string, oIdx: number) => `
                <tr>
                  <td class="option-cell ${highlightKey && card.question.correctIndex === oIdx ? 'correct-highlight' : ''}" style="width: 100%;">
                    ${getOptionPrefix(oIdx)}. ${renderFormulaToHtml(opt)}
                  </td>
                </tr>
              `).join('')}
            </table>
          `;
        }

        questionsHtml += `
          <div class="question-block">
            <div class="question-text font-bold">សំណួរទី ${globalIdx}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${card.question.points || 2} ពិន្ទុ)</span></div>
            ${optionsHtml}
          </div>
        `;
      });
    }

    // 2. Matching Section
    if (grouped.matching.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ២៖ ផ្គូផ្គង សំណួរ-ចម្លើយ ចំនួន ${grouped.matching.length} សំណួរ
        </div>
      `;
      grouped.matching.forEach((card) => {
        globalIdx++;
        const lhs = [card.question.options[0], card.question.options[1]].filter(Boolean);
        const rhs = card.question.options.slice(2).filter(Boolean);
        const maxRows = Math.max(lhs.length, rhs.length);
        
        let rowHtml = "";
        for (let i = 0; i < maxRows; i++) {
          const leftText = lhs[i] || "";
          const rightText = rhs[i] || "";
          const leftLetter = i === 0 ? "១" : i === 1 ? "២" : i === 2 ? "៣" : String(i + 1);
          const rightLetter = i === 0 ? "ក" : i === 1 ? "ខ" : i === 2 ? "គ" : i === 3 ? "ឃ" : String.fromCharCode(97 + i);

          const tdLeft = leftText ? `<div style="display: flex; gap: 4px;"><b>${leftLetter}.</b> <span>${stripPrefix(leftText)}</span></div>` : "";
          const tdRight = rightText ? `<div style="display: flex; gap: 4px;"><b>${rightLetter}.</b> <span>${stripPrefix(rightText)}</span></div>` : "";
          const tdAns = i < lhs.length ? `<b>${leftLetter} ➔ </b> .........` : "";

          rowHtml += `
            <tr style="border-bottom: 1px solid #000;">
              <td style="width: 40%; border-right: 1px solid #000; padding: 6.5px; text-align: left; font-size: 9.5pt; vertical-align: middle;">${tdLeft}</td>
              <td style="width: 42%; border-right: 1px solid #000; padding: 6.5px; text-align: left; font-size: 9.5pt; vertical-align: middle;">${tdRight}</td>
              <td style="width: 18%; padding: 6.5px; text-align: center; font-size: 9.5pt; vertical-align: middle;">${tdAns}</td>
            </tr>
          `;
        }

        questionsHtml += `
          <div class="question-block">
            <div class="question-text font-bold">សំណួរទី ${globalIdx}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${card.question.points || 2} ពិន្ទុ)</span></div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 12px; max-width: 550px; margin-left: auto; margin-right: auto; border: 2px solid #000;">
              <thead>
                <tr style="background-color: #f3f4f6; border-bottom: 2px solid #000;">
                  <th style="width: 40%; border-right: 1px solid #000; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">A</th>
                  <th style="width: 42%; border-right: 1px solid #000; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">B</th>
                  <th style="width: 18%; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">ចម្លើយ</th>
                </tr>
              </thead>
              <tbody>
                ${rowHtml}
              </tbody>
            </table>
          </div>
        `;
      });
    }

    // 3. Fill Blank Section
    if (grouped.fill_blank.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ៣៖ សំណួរ បំពេញចន្លោះ ចំនួន ${grouped.fill_blank.length}
        </div>
      `;
      grouped.fill_blank.forEach((card) => {
        globalIdx++;
        questionsHtml += `
          <div class="question-block">
            <div class="question-text font-bold">សំណួរទី ${globalIdx}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${card.question.points || 2} ពិន្ទុ)</span></div>
          </div>
        `;
      });
    }

    // 4. Theory Section
    if (grouped.theory.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ៤៖ សំណួរ ទូទៅទ្រឹស្ដី និងការរស់នៅអំពីមេរៀន ចំនួន ${grouped.theory.length}
        </div>
      `;
      grouped.theory.forEach((card) => {
        globalIdx++;
        questionsHtml += `
          <div class="question-block">
            <div class="question-text font-bold">សំណួរទី ${globalIdx}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${card.question.points || 2} ពិន្ទុ)</span></div>
            <div style="margin-top: 8px; font-size: 10pt; color: #999;">
              <div>............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
            </div>
          </div>
        `;
      });
    }

    // 5. Exercise Section
    if (grouped.exercise.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ៥៖ លំហាត់ ចំនួន ${grouped.exercise.length}
        </div>
      `;
      grouped.exercise.forEach((card) => {
        globalIdx++;
        questionsHtml += `
          <div class="question-block">
            <div class="question-text font-bold">សំណួរទី ${globalIdx}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${card.question.points || 2} ពិន្ទុ)</span></div>
            <div style="margin-top: 8px; font-size: 10pt; color: #999;">
              <div>............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
              <div style="margin-top: 8px;">............................................................................................................................................................................</div>
            </div>
          </div>
        `;
      });
    }

    const headerGoogleFont = selectedHeaderFontObj.googleFontId || selectedHeaderFontObj.id;
    const bodyGoogleFont = selectedBodyFontObj.googleFontId || selectedBodyFontObj.id;

    return `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset="utf-8">
      <title>វិញ្ញាសាប្រឡង</title>
      <!--[if gte mso 9]>
      <xml>
        <w:WordDocument>
          <w:View>Print</w:View>
          <w:Zoom>100</w:Zoom>
          <w:DoNotOptimizeForBrowser/>
        </w:WordDocument>
      </xml>
      <![endif]-->
      <style>
        @import url('https://fonts.googleapis.com/css2?family=${headerGoogleFont.replace(/ /g, '+')}&family=${bodyGoogleFont.replace(/ /g, '+')}&display=swap');
        
        @page Section1 {
          ${getWordPageSize(pageSize)}
          margin: ${marginTop}${marginUnit} ${marginRight}${marginUnit} ${marginBottom}${marginUnit} ${marginLeft}${marginUnit};
          mso-header-margin: 0.5in;
          mso-footer-margin: 0.5in;
          mso-footer: f1;
        }
        div.Section1 {
          page: Section1;
        }
        p.MsoFooter, li.MsoFooter, div.MsoFooter {
          margin: 0in;
          margin-bottom: .0001pt;
          mso-pagination: widow-orphan;
          font-size: 10.0pt;
          font-family: ${selectedBodyFontObj.cssValue};
          text-align: center;
          color: #4b5563;
        }
        table#hrdftrtbl {
          display: none;
        }
        
        body {
          font-family: ${selectedBodyFontObj.cssValue};
          line-height: 1.5;
          padding: 20px;
        }
        .header-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 5px;
        }
        .header-cell {
          font-family: ${selectedHeaderFontObj.cssValue};
          font-size: ${headerFontSize}pt;
          vertical-align: top;
          padding: 4px;
        }
        .center-text {
          text-align: center;
        }
        .bold-text {
          font-weight: bold;
        }
        .school-title {
          font-family: ${selectedHeaderFontObj.cssValue};
          font-weight: bold;
          font-size: ${headerFontSize}pt;
          margin-top: 4px;
        }
        .divider {
          border-bottom: 3px double #000000;
          margin-top: 10px;
          margin-bottom: 20px;
          height: 1px;
        }
        .exam-title-container {
          text-align: center;
          margin-bottom: 20px;
          font-family: ${selectedBodyFontObj.cssValue};
        }
        .exam-title {
          font-family: ${selectedBodyFontObj.cssValue};
          font-weight: bold;
          font-size: ${bodyFontSize + 2}pt;
          text-decoration: underline;
        }
        .question-block {
          margin-bottom: 16px;
          page-break-inside: avoid;
        }
        .question-text {
          font-family: ${selectedBodyFontObj.cssValue};
          font-weight: bold;
          margin-bottom: 6px;
          font-size: ${bodyFontSize}pt;
        }
        .options-table {
          width: 100%;
          border-collapse: collapse;
          margin-left: 15px;
        }
        .option-cell {
          font-family: ${selectedBodyFontObj.cssValue};
          padding: 3px;
          vertical-align: top;
          font-size: ${bodyFontSize}pt;
        }
        .correct-highlight {
          color: #14532D;
          font-weight: bold;
          background-color: #F0FDF4;
          border: 2px solid #15803D;
          border-radius: 6px;
          padding: 4px 8px;
        }
      </style>
    </head>
    <body>
      <div class="Section1">
        <table class="header-table">
          <tr>
            <td class="header-cell" style="width: 30%;">
              <div>មណ្ឌលប្រឡង៖ <span class="bold-text">${examCenter}</span></div>
              <div style="margin-top: 6px;">លេខបន្ទប់៖ <span class="bold-text">${roomNumber}</span></div>
              <div style="margin-top: 6px;">វិញ្ញាសា៖ <span class="bold-text">${subjectName}</span></div>
              <div style="margin-top: 6px;">លេខតុ៖ <span class="bold-text">${deskNumber}</span></div>
            </td>
            <td class="header-cell center-text" style="width: 32%;">
              <div style="height: 60px; text-align: center;">
                ${customLogo ? `
                  <img src="${customLogo}" width="45" height="45" style="object-fit: contain; max-height: 45px; max-width: 100px; display: inline-block;" />
                ` : `
                  <div style="display: inline-block; width: 45px; height: 45px; border-radius: 50%; border: 3px solid #1e40af; background-color: #0284c7; color: white; text-align: center; line-height: 40px; font-weight: bold; font-size: 8pt;">
                    SPS
                  </div>
                `}
              </div>
              <div class="school-title">${logoText1}</div>
              <div style="font-size: 9pt; margin-top: 2px;">${logoText2}</div>
            </td>
            <td class="header-cell" style="width: 38%; text-align: left; padding-left: 10px;">
              <div>ប្រឡង៖ <span class="bold-text">${examName}</span></div>
              <div style="margin-top: 6px;">ថ្នាក់ទី៖ <span class="bold-text">${gradeNumber}</span></div>
              <div style="margin-top: 6px;">សម័យប្រឡង៖ <span class="bold-text">${examSession}</span></div>
              <div style="margin-top: 6px;">ឈ្មោះ៖ <span class="bold-text">${studentName}</span></div>
              <div style="margin-top: 6px;">រយៈពេល៖ <span class="bold-text">${durationTime}</span> ${totalScore ? `<span style="font-size: 9pt;">(${totalScore})</span>` : ''}</div>
            </td>
          </tr>
        </table>
        
        <div class="divider"></div>
        
        <div class="exam-title-container">
          <div class="exam-title">សន្លឹកកិច្ចការវិញ្ញាសា</div>
          <div style="font-size: 10pt; font-weight: bold; margin-top: 5px; color: #1e293b;">
            សេចក្តីណែនាំ៖ ចូរគូសរង្វង់លើចម្លើយត្រឹមត្រូវតែមួយគត់
          </div>
          <div style="font-size: 7.5pt; color: #7f1d1d; margin-top: 6px; font-weight: normal; font-style: italic;">
            (បម្រាម៖ បេក្ខជនណាមើលសំណៅឯកសារ ចម្លងគ្នា មើលគ្នា មិនធ្វើតាមបទបញ្ជាផ្ទៃក្នុងអនុរក្សនឹងត្រូវបានពិន្ទុសូន្យ។)
          </div>
        </div>
  
        <div class="questions-container">
          ${questionsHtml}
        </div>

        <!-- MSO Footers for MS Word exports -->
        <table id="hrdftrtbl" border="0" cellspacing="0" cellpadding="0" style="display:none;">
          <tr>
            <td>
              <div style="mso-element:footer" id="f1">
                <p class="MsoFooter">
                  <span style="mso-field-code:'PAGE'"></span>
                </p>
              </div>
            </td>
          </tr>
        </table>
      </div>
    </body>
    </html>
    `;
  };

  const exportToWord = async () => {
    const selectedHeaderFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0]) };
    const selectedBodyFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0]) };
    selectedHeaderFontObj.name = selectedHeaderFontObj.wordFontName || selectedHeaderFontObj.name;
    selectedBodyFontObj.name = selectedBodyFontObj.wordFontName || selectedBodyFontObj.name;
    const questionCards = cards.filter(c => c.question) as (QuizCard & { question: Question })[];

    // Fetch logo as ArrayBuffer if available for Embedding in Docx
    const imagePath = customLogo || imgSrc;
    let logoImageRun: any = null;
    if (imagePath && typeof imagePath === 'string') {
      try {
        const response = await fetch(imagePath);
        if (response.ok) {
          const buffer = await response.arrayBuffer();
          let imageType: "png" | "jpg" | "gif" | "bmp" = "png";
          if (imagePath.toLowerCase().endsWith(".jpg") || imagePath.toLowerCase().endsWith(".jpeg")) {
            imageType = "jpg";
          } else if (imagePath.toLowerCase().endsWith(".gif")) {
            imageType = "gif";
          } else if (imagePath.toLowerCase().endsWith(".bmp")) {
            imageType = "bmp";
          }
          logoImageRun = new ImageRun({
            data: buffer,
            type: imageType,
            transformation: {
              width: 50,
              height: 50,
            }
          });
        }
      } catch (e) {
        console.warn("Failed to load logo for docx export:", e);
      }
    }

    // Helper: Twips conversions (1 inch = 1440 dxa, 1 cm = 567 dxa)
    const getDocxMargin = (val: number, unit: string) => {
      if (unit === 'in') {
        return val * 1440;
      }
      return val * 567; // cm
    };

    const getDocxPageDimensions = (size: string) => {
      switch (size) {
        case 'A3': return { width: 16834, height: 23818 };
        case 'B4': return { width: 14170, height: 20016 };
        case 'B5': return { width: 9979, height: 14170 };
        case 'Letter': return { width: 12240, height: 15840 };
        case 'A4':
        default:
          return { width: 11906, height: 16838 };
      }
    };

    // Helper: Convert mixed Khmer text, LaTeX, and MoEYS Physics/Math formulas into native Word OMML (<m:oMath>) Equations & TextRuns
    const convertHtmlToTextRuns = (
      text: string,
      fontName: string,
      fontSizePt: number,
      bold: boolean = false,
      italic: boolean = false,
      fontColor?: string
    ): Array<TextRun | DocxMath> => {
      if (!text) return [];
      const children = convertFormulaTextToDocxChildren(text, {
        khmerFont: fontName,
        latinFont: "Times New Roman",
        size: fontSizePt * 2,
        bold,
        italics: italic,
        color: fontColor,
      });
      if (children.length === 0) {
        return [
          new TextRun({
            text: "",
            font: fontName,
            size: fontSizePt * 2,
          }),
        ];
      }
      return children;
    };

    // Document Table Layout widths calculations (Summing up to 90%, leaving 10% for the Score box)
    const totalSpan = customLeftSpan + customCenterSpan + customRightSpan;
    
    let pctLeft = 38;
    let pctCenter = 15;
    let pctRight = 37;
    let pctScore = 10;
    
    if (headerLayout === '5-1-5') {
      pctLeft = 44;
      pctCenter = 10;
      pctRight = 36;
      pctScore = 10;
    } else if (headerLayout === '5-2-5') {
      pctLeft = 38;
      pctCenter = 20;
      pctRight = 32;
      pctScore = 10;
    } else if (headerLayout === '4-4-4') {
      pctLeft = 33;
      pctCenter = 33;
      pctRight = 24;
      pctScore = 10;
    } else if (headerLayout === '4-2-6') {
      pctLeft = 33;
      pctCenter = 17;
      pctRight = 40;
      pctScore = 10;
    } else if (headerLayout === '5-1-6') {
      pctLeft = 38;
      pctCenter = 10;
      pctRight = 42;
      pctScore = 10;
    } else if (headerLayout === 'custom') {
      pctLeft = Math.round((customLeftSpan / totalSpan) * 90);
      pctCenter = Math.round((customCenterSpan / totalSpan) * 90);
      pctRight = 90 - pctLeft - pctCenter;
      pctScore = 10;
    }

    // Borderless Style Definition
    const borderNone = {
      style: BorderStyle.NONE,
      size: 0,
      color: "auto"
    };

    const tableBordersNone = {
      top: borderNone,
      bottom: borderNone,
      left: borderNone,
      right: borderNone,
      insideHorizontal: borderNone,
      insideVertical: borderNone,
    };

    // Header Blocks Child Definitions
    const leftCellChildren = [
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "មណ្ឌលប្រឡង៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: examCenter || ".....................................................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "លេខបន្ទប់៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: roomNumber || "..................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "វិញ្ញាសា៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: subjectName || ".....................................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "លេខតុ៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: deskNumber || "..................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      })
    ];

    const centerCellChildren: Paragraph[] = [];
    if (logoImageRun) {
      centerCellChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [logoImageRun]
      }));
    } else {
      centerCellChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [
          new TextRun({ text: "« LOGO »", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true })
        ]
      }));
    }
    
    centerCellChildren.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: logoText1 || "", font: selectedHeaderFontObj.name, size: 18, bold: true })
      ]
    }));
    
    if (headerLayout !== '5-1-6') {
      centerCellChildren.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40 },
        children: [
          new TextRun({ text: logoText2 || "", font: selectedHeaderFontObj.name, size: 16, bold: true })
        ]
      }));
    }

    const rightCellChildren = [
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "ប្រឡង៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: examName || "..................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "ថ្នាក់ទី៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: gradeNumber || "...............", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "សម័យប្រឡង៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: examSession || "......../......../........", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({ text: "ឈ្មោះ៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: studentName || ".......................", font: selectedHeaderFontObj.name, size: headerFontSize * 2 })
        ]
      }),
      new Paragraph({
        children: [
          new TextRun({ text: "រយៈពេល៖ ", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true }),
          new TextRun({ text: durationTime ? `${durationTime}` : "................ នាទី", font: selectedHeaderFontObj.name, size: headerFontSize * 2 }),
          new TextRun({ text: totalScore ? ` (${totalScore})` : " (...... ពិន្ទុ)", font: selectedHeaderFontObj.name, size: headerFontSize * 2, bold: true })
        ]
      })
    ];

    const headerTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: tableBordersNone,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: pctLeft, type: WidthType.PERCENTAGE },
              borders: tableBordersNone,
              children: leftCellChildren,
            }),
            new TableCell({
              width: { size: pctCenter, type: WidthType.PERCENTAGE },
              borders: tableBordersNone,
              children: centerCellChildren,
            }),
            new TableCell({
              width: { size: pctRight + pctScore, type: WidthType.PERCENTAGE },
              borders: tableBordersNone,
              margins: { left: 200 },
              children: rightCellChildren,
            })
          ]
        })
      ]
    });

    const dividerPara = new Paragraph({
      spacing: { before: 120, after: 120 },
      border: {
        bottom: {
          style: BorderStyle.DOUBLE,
          size: 24,
          space: 1,
          color: "000000",
        }
      },
      children: []
    });

    const titleParas = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 80 },
        children: [
          new TextRun({
            text: "សន្លឹកកិច្ចការវិញ្ញាសា",
            font: selectedBodyFontObj.name,
            size: (bodyFontSize + 2) * 2,
            bold: true,
            underline: { type: UnderlineType.SINGLE },
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 40 },
        children: [
          new TextRun({
            text: "សេចក្តីណែនាំ៖ ចូរគូសរង្វង់លើចម្លើយត្រឹមត្រូវតែមួយគត់",
            font: selectedBodyFontObj.name,
            size: 20,
            bold: true,
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 180 },
        children: [
          new TextRun({
            text: "(បម្រាម៖ បេក្ខជនណាមើលសំណៅឯកសារ ចម្លងគ្នា មើលគ្នា មិនធ្វើតាមបទបញ្ជាផ្ទៃក្នុងអនុរក្សនឹងត្រូវបានពិន្ទុសូន្យ।)",
            font: selectedBodyFontObj.name,
            size: 16,
            color: "7f1d1d",
            italics: true,
          })
        ]
      })
    ];

    const childrenElements: any[] = [
      headerTable,
      dividerPara,
      ...titleParas
    ];

    const grouped = {
      choice: questionCards, // Treat all as choice to enforce multiple choice layout
      matching: [] as any[],
      fill_blank: [] as any[],
      theory: [] as any[],
      exercise: [] as any[],
    };

    let globalIdx = 0;

    const createSectionHeader = (title: string) => {
      return new Paragraph({
        spacing: { before: 300, after: 120 },
        keepNext: true,
        border: {
          bottom: {
            style: BorderStyle.SINGLE,
            size: 12,
            space: 4,
            color: "000000",
          }
        },
        children: [
          new TextRun({
            text: title,
            font: selectedHeaderFontObj.name,
            size: (bodyFontSize + 1) * 2,
            bold: true,
          })
        ]
      });
    };

    // 1. Choice Section
    if (grouped.choice.length > 0) {
      childrenElements.push(createSectionHeader(`ផ្នែកទី ១៖ សំណួរ គូសធីក ចំនួន ${grouped.choice.length}`));
      grouped.choice.forEach((card) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `សំណួរទី ${globalIdx}៖ `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...convertHtmlToTextRuns(card.question.text, selectedBodyFontObj.name, bodyFontSize),
              new TextRun({
                text: ` (${card.question.points || 2} ពិន្ទុ)`,
                font: selectedBodyFontObj.name,
                size: (bodyFontSize - 1) * 2,
                color: "555555",
              })
            ]
          })
        );

        if (optionsLayout === 'inline') {
          const rows: TableRow[] = [];
          for (let i = 0; i < card.question.options.length; i += 2) {
            const opt1 = card.question.options[i];
            const opt2 = card.question.options[i + 1];

            const isCorrect1 = highlightKey && card.question.correctIndex === i;
            const isCorrect2 = highlightKey && card.question.correctIndex === (i + 1);

            const cells = [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: isCorrect1 ? DOCX_CORRECT_ANSWER_CELL_BORDERS : tableBordersNone,
                shading: isCorrect1 ? DOCX_CORRECT_ANSWER_CELL_SHADING : undefined,
                margins: isCorrect1
                  ? DOCX_CORRECT_ANSWER_CELL_MARGINS
                  : { top: 60, bottom: 60, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    spacing: { before: 40, after: 40 },
                    children: [
                      new TextRun({
                        text: `${getOptionPrefix(i)}. `,
                        font: selectedBodyFontObj.name,
                        size: bodyFontSize * 2,
                        bold: true,
                        color: isCorrect1 ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined,
                      }),
                      ...convertHtmlToTextRuns(
                        opt1,
                        selectedBodyFontObj.name,
                        bodyFontSize,
                        isCorrect1,
                        false,
                        isCorrect1 ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined
                      )
                    ]
                  })
                ]
              })
            ];

            if (opt2 !== undefined) {
              cells.push(
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: isCorrect2 ? DOCX_CORRECT_ANSWER_CELL_BORDERS : tableBordersNone,
                  shading: isCorrect2 ? DOCX_CORRECT_ANSWER_CELL_SHADING : undefined,
                  margins: isCorrect2
                    ? DOCX_CORRECT_ANSWER_CELL_MARGINS
                    : { top: 60, bottom: 60, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      spacing: { before: 40, after: 40 },
                      children: [
                        new TextRun({
                          text: `${getOptionPrefix(i + 1)}. `,
                          font: selectedBodyFontObj.name,
                          size: bodyFontSize * 2,
                          bold: true,
                          color: isCorrect2 ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined,
                        }),
                        ...convertHtmlToTextRuns(
                          opt2,
                          selectedBodyFontObj.name,
                          bodyFontSize,
                          isCorrect2,
                          false,
                          isCorrect2 ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined
                        )
                      ]
                    })
                  ]
                })
              );
            }

            rows.push(new TableRow({ children: cells }));
          }

          childrenElements.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: tableBordersNone,
              margins: { left: 450 },
              rows,
            })
          );
        } else {
          card.question.options.forEach((opt: string, oIdx: number) => {
            const isCorrect = highlightKey && card.question.correctIndex === oIdx;
            childrenElements.push(
              new Paragraph({
                indent: { left: 450 },
                spacing: { before: 60, after: 60 },
                border: isCorrect ? DOCX_CORRECT_ANSWER_CELL_BORDERS : undefined,
                shading: isCorrect ? DOCX_CORRECT_ANSWER_CELL_SHADING : undefined,
                children: [
                  new TextRun({
                    text: `${getOptionPrefix(oIdx)}. `,
                    font: selectedBodyFontObj.name,
                    size: bodyFontSize * 2,
                    bold: true,
                    color: isCorrect ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined,
                  }),
                  ...convertHtmlToTextRuns(
                    opt,
                    selectedBodyFontObj.name,
                    bodyFontSize,
                    isCorrect,
                    false,
                    isCorrect ? DOCX_CORRECT_ANSWER_TEXT_COLOR : undefined
                  )
                ]
              })
            );
          });
        }
      });
    }

    // 2. Matching Section
    if (grouped.matching.length > 0) {
      childrenElements.push(createSectionHeader(`ផ្នែកទី ២៖ ផ្គូផ្គង សំណួរ-ចម្លើយ ចំនួន ${grouped.matching.length} សំណួរ`));
      grouped.matching.forEach((card) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `សំណួរទី ${globalIdx}៖ `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...convertHtmlToTextRuns(card.question.text, selectedBodyFontObj.name, bodyFontSize),
              new TextRun({
                text: ` (${card.question.points || 2} ពិន្ទុ)`,
                font: selectedBodyFontObj.name,
                size: (bodyFontSize - 1) * 2,
                color: "555555",
              })
            ]
          })
        );

        const lhsOptions = [card.question.options[0], card.question.options[1]].filter(Boolean);
        const rhsOptions = card.question.options.slice(2).filter(Boolean);
        const maxExportRows = Math.max(lhsOptions.length, rhsOptions.length);
        
        const tableRows = [
          // Header Row
          new TableRow({
            children: [
              new TableCell({
                width: { size: 40, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "A",
                        font: selectedBodyFontObj.name,
                        size: bodyFontSize * 2,
                        bold: true,
                      })
                    ]
                  })
                ],
                margins: { top: 120, bottom: 120, left: 160, right: 160 }
              }),
              new TableCell({
                width: { size: 42, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "B",
                        font: selectedBodyFontObj.name,
                        size: bodyFontSize * 2,
                        bold: true,
                      })
                    ]
                  })
                ],
                margins: { top: 120, bottom: 120, left: 160, right: 160 }
              }),
              new TableCell({
                width: { size: 18, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "ចម្លើយ",
                        font: selectedBodyFontObj.name,
                        size: bodyFontSize * 2,
                        bold: true,
                      })
                    ]
                  })
                ],
                margins: { top: 120, bottom: 120, left: 160, right: 160 }
              })
            ]
          })
        ];

        for (let i = 0; i < maxExportRows; i++) {
          const leftText = lhsOptions[i] || "";
          const rightText = rhsOptions[i] || "";
          const leftLetter = i === 0 ? "១" : i === 1 ? "២" : i === 2 ? "៣" : String(i + 1);
          const rightLetter = i === 0 ? "ក" : i === 1 ? "ខ" : i === 2 ? "គ" : i === 3 ? "ឃ" : String.fromCharCode(97 + i);

          const leftCellParagraphs = [];
          if (leftText) {
            leftCellParagraphs.push(
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${leftLetter}. ${stripPrefix(leftText)}`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                  })
                ]
              })
            );
          } else {
            leftCellParagraphs.push(new Paragraph({ children: [] }));
          }

          const rightCellParagraphs = [];
          if (rightText) {
            rightCellParagraphs.push(
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${rightLetter}. ${stripPrefix(rightText)}`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                  })
                ]
              })
            );
          } else {
            rightCellParagraphs.push(new Paragraph({ children: [] }));
          }

          const answerCellParagraphs = [];
          if (i < lhsOptions.length) {
            answerCellParagraphs.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${leftLetter} ➔ .........`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                  })
                ]
              })
            );
          } else {
            answerCellParagraphs.push(new Paragraph({ children: [] }));
          }

          tableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 40, type: WidthType.PERCENTAGE },
                  children: leftCellParagraphs,
                  margins: { top: 120, bottom: 120, left: 160, right: 160 }
                }),
                new TableCell({
                  width: { size: 42, type: WidthType.PERCENTAGE },
                  children: rightCellParagraphs,
                  margins: { top: 120, bottom: 120, left: 160, right: 160 }
                }),
                new TableCell({
                  width: { size: 18, type: WidthType.PERCENTAGE },
                  children: answerCellParagraphs,
                  margins: { top: 120, bottom: 120, left: 160, right: 160 }
                })
              ]
            })
          );
        }

        childrenElements.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            borders: {
              top: { style: BorderStyle.SINGLE, size: 12, color: "000000" },
              bottom: { style: BorderStyle.SINGLE, size: 12, color: "000000" },
              left: { style: BorderStyle.SINGLE, size: 12, color: "000000" },
              right: { style: BorderStyle.SINGLE, size: 12, color: "000000" },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 8, color: "444444" },
              insideVertical: { style: BorderStyle.SINGLE, size: 12, color: "000000" },
            },
            rows: tableRows
          })
        );
      });
    }

    // 3. Fill Blank Section
    if (grouped.fill_blank.length > 0) {
      childrenElements.push(createSectionHeader(`ផ្នែកទី ៣៖ សំណួរ បំពេញចន្លោះ ចំនួន ${grouped.fill_blank.length}`));
      grouped.fill_blank.forEach((card) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `សំណួរទី ${globalIdx}៖ `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...convertHtmlToTextRuns(card.question.text, selectedBodyFontObj.name, bodyFontSize),
              new TextRun({
                text: ` (${card.question.points || 2} ពិន្ទុ)`,
                font: selectedBodyFontObj.name,
                size: (bodyFontSize - 1) * 2,
                color: "555555",
              })
            ]
          })
        );
      });
    }

    // 4. Theory Section
    if (grouped.theory.length > 0) {
      childrenElements.push(createSectionHeader(`ផ្នែកទី ៤៖ សំណួរ ទូទៅទ្រឹស្ដី និងការរស់នៅអំពីមេរៀន ចំនួន ${grouped.theory.length}`));
      grouped.theory.forEach((card) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `សំណួរទី ${globalIdx}៖ `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...convertHtmlToTextRuns(card.question.text, selectedBodyFontObj.name, bodyFontSize),
              new TextRun({
                text: ` (${card.question.points || 2} ពិន្ទុ)`,
                font: selectedBodyFontObj.name,
                size: (bodyFontSize - 1) * 2,
                color: "555555",
              })
            ]
          })
        );

        for (let l = 0; l < 5; l++) {
          childrenElements.push(
            new Paragraph({
              spacing: { before: 120, after: 120 },
              children: [
                new TextRun({
                  text: "............................................................................................................................................................................",
                  font: selectedBodyFontObj.name,
                  size: (bodyFontSize - 1) * 2,
                  color: "888888",
                })
              ]
            })
          );
        }
      });
    }

    // 5. Exercise Section
    if (grouped.exercise.length > 0) {
      childrenElements.push(createSectionHeader(`ផ្នែកទី ៥៖ លំហាត់ ចំនួន ${grouped.exercise.length}`));
      grouped.exercise.forEach((card) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `សំណួរទី ${globalIdx}៖ `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...convertHtmlToTextRuns(card.question.text, selectedBodyFontObj.name, bodyFontSize),
              new TextRun({
                text: ` (${card.question.points || 2} ពិន្ទុ)`,
                font: selectedBodyFontObj.name,
                size: (bodyFontSize - 1) * 2,
                color: "555555",
              })
            ]
          })
        );

        for (let l = 0; l < 8; l++) {
          childrenElements.push(
            new Paragraph({
              spacing: { before: 120, after: 120 },
              children: [
                new TextRun({
                  text: "............................................................................................................................................................................",
                  font: selectedBodyFontObj.name,
                  size: (bodyFontSize - 1) * 2,
                  color: "888888",
                })
              ]
            })
          );
        }
      });
    }

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: getDocxPageDimensions(pageSize),
            margin: {
              top: getDocxMargin(marginTop, marginUnit),
              bottom: getDocxMargin(marginBottom, marginUnit),
              left: getDocxMargin(marginLeft, marginUnit),
              right: getDocxMargin(marginRight, marginUnit),
            }
          }
        },
        children: childrenElements,
      }]
    });

    try {
      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${getExportFilenameBase()}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("docx Packer failed, falling back to legacy format: ", err);
      exportToHtmlDoc();
    }
  };

  const exportToHtmlDoc = () => {
    const selectedHeaderFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0]) };
    const selectedBodyFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0]) };
    selectedHeaderFontObj.name = selectedHeaderFontObj.wordFontName || selectedHeaderFontObj.name;
    selectedBodyFontObj.name = selectedBodyFontObj.wordFontName || selectedBodyFontObj.name;
    const questionCards = cards.filter(c => c.question) as (QuizCard & { question: Question })[];
    const docHtml = generateDocHtml(selectedHeaderFontObj, selectedBodyFontObj, questionCards);

    const blob = new Blob(['\ufeff' + docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${getExportFilenameBase()}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const startRenameChapter = (chapter: QuizChapter) => {
    setEditingChapterId(chapter.id);
    setTempChapterName(chapter.name);
  };

  const saveChapterRenameLocal = (chapterId: string) => {
    if (tempChapterName.trim()) {
      onRenameChapter(chapterId, tempChapterName.trim());
    }
    setEditingChapterId(null);
  };

  const startRenameRoom = (room: QuizRoom) => {
    setEditingRoomId(room.id);
    setTempRoomName(room.name);
  };

  const saveRoomRenameLocal = (roomId: string) => {
    if (tempRoomName.trim()) {
      onRenameRoom(roomId, tempRoomName.trim());
    }
    setEditingRoomId(null);
  };

  const submitCreateChapter = () => {
    const trimmed = newChapterName.trim();
    const finalName = trimmed || `ជំពូកទី${chapters.length + 1}`;
    onCreateChapter(finalName);
    setNewChapterName('');
    setIsCreatingChapter(false);
  };

  const submitCreateRoomForChapter = (chapterId: string) => {
    const trimmed = (newRoomNameMap[chapterId] || '').trim();
    const chapter = chapters.find(ch => ch.id === chapterId);
    const roomsCount = chapter ? chapter.rooms.length : 0;
    const finalName = trimmed || `មេរៀនទី${roomsCount + 1}`;
    onCreateRoom(chapterId, finalName);
    setNewRoomNameMap(prev => ({ ...prev, [chapterId]: '' }));
    setCreatingRoomForChapterId(null);
  };

  const enterManageMode = () => {
    if (containerRef.current) {
      setSavedScrollTop(containerRef.current.scrollTop);
    }
    setViewMode('manage');
    setTimeout(() => {
      if (containerRef.current) {
        containerRef.current.scrollTop = 0;
      }
    }, 30);
  };

  const exitManageMode = () => {
    setViewMode('quiz');
  };

  useEffect(() => {
    if (viewMode === 'quiz' && containerRef.current && savedScrollTop > 0) {
      const el = containerRef.current;
      const timer = setTimeout(() => {
        el.scrollTop = savedScrollTop;
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [viewMode, savedScrollTop]);

  // Guard to prevent double-answering or duplicate submissions on rapid Enter key presses
  const isSubmittingAnswerRef = useRef(false);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (activeCard && activeCard.status === 'idle' && !activeCard.isRevealed && timeLeft > 0 && !showResult && !isSubmittingAnswerRef.current) {
      timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            return 0;
          }
          if (prev <= 6) {
            playTickSynth();
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timeLeft === 0 && !showResult && !isSubmittingAnswerRef.current) {
      playWrongSynth();
      handleAnswer(-1); // Timeout
    }
    return () => clearInterval(timer);
  }, [activeCard?.id, activeCard?.status, activeCard?.isRevealed, timeLeft, showResult, soundEnabled]);

  useEffect(() => {
    if (activeCard && activeCard.question && !activeCard.isRevealed && activeCard.status === 'idle') {
      isSubmittingAnswerRef.current = false;
      const originalOptions = activeCard.question.options;
      const originalCorrect = activeCard.question.correctIndex;
      
      // Map options to pair with correct status
      const items = originalOptions.map((opt, index) => ({
        opt,
        isCorrect: index === originalCorrect
      }));
      
      // Perform a clean Fisher-Yates shuffle
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      
      setShuffledOptions(items.map(item => item.opt));
      const newCorrectIdx = items.findIndex(item => item.isCorrect);
      setCorrectIndex(newCorrectIdx >= 0 ? newCorrectIdx : 0);
      
      setTimeLeft(questionTimerLimit);
      setShowResult(null);
      setShowCorrectFullScreenPopup(false);
    } else if (!activeCard || activeCard.isRevealed) {
      isSubmittingAnswerRef.current = false;
      setShowResult(null);
      setShowCorrectFullScreenPopup(false);
    }
  }, [activeCard?.id]);

  const handleAnswer = (index: number) => {
    if (!activeCard?.question || showResult !== null || isSubmittingAnswerRef.current || activeCard.isRevealed) return;

    // Immediately remove focus from any button so pressing Enter doesn't trigger a synthetic click
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const isCorrect = index === correctIndex;
    setShowResult(isCorrect ? 'correct' : 'wrong');

    if (isCorrect) {
      playCorrectSynth();
      setShowCorrectFullScreenPopup(true);
      confetti({
        particleCount: 220,
        spread: 90,
        origin: { y: 0.5 },
        colors: ['#4F46E5', '#10B981', '#F59E0B', '#EC4899', '#06B6D4']
      });
      setTimeout(() => {
        confetti({
          particleCount: 140,
          angle: 60,
          spread: 75,
          origin: { x: 0, y: 0.6 }
        });
        confetti({
          particleCount: 140,
          angle: 120,
          spread: 75,
          origin: { x: 1, y: 0.6 }
        });
      }, 300);
    } else {
      playWrongSynth();
    }
  };

  const handleContinue = () => {
    if (isSubmittingAnswerRef.current) return;
    if (showResult !== null) {
      isSubmittingAnswerRef.current = true;
      const wasCorrect = showResult === 'correct';
      setShowCorrectFullScreenPopup(false);
      setShowResult(null);
      
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      onAnswer(wasCorrect);
    }
  };

  const handleCloseModal = () => {
    if (isSubmittingAnswerRef.current) return;
    isSubmittingAnswerRef.current = true;
    setShowCorrectFullScreenPopup(false);
    setShowResult(null);
    
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (onCloseActiveCard) {
      onCloseActiveCard();
    } else {
      onAnswer(false);
    }
  };

  useEffect(() => {
    if (!activeCard || activeCard.isRevealed) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showCorrectFullScreenPopup) {
          setShowCorrectFullScreenPopup(false);
        } else {
          handleCloseModal();
        }
      } else if (showCorrectFullScreenPopup) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          handleContinue();
        }
      } else if (showResult !== null) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          handleContinue();
        }
      } else if (activeCard.status === 'idle' && !isSubmittingAnswerRef.current) {
        const key = e.key.toUpperCase();
        if (key === 'A' || key === '1') {
          e.preventDefault();
          e.stopPropagation();
          handleAnswer(0);
        } else if (key === 'B' || key === '2') {
          e.preventDefault();
          e.stopPropagation();
          handleAnswer(1);
        } else if (key === 'C' || key === '3') {
          e.preventDefault();
          e.stopPropagation();
          handleAnswer(2);
        } else if (key === 'D' || key === '4') {
          e.preventDefault();
          e.stopPropagation();
          handleAnswer(3);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCard?.id, activeCard?.isRevealed, activeCard?.status, showResult, showCorrectFullScreenPopup, correctIndex, onCloseActiveCard]);

  const selectedHeaderFontObj = AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0];
  const selectedBodyFontObj = AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0];

  const getLayoutClasses = (layout: string) => {
    switch (layout) {
      case '4-4-4':
        return {
          left: { className: 'col-span-4', style: {} },
          center: { className: 'col-span-4', style: {} },
          right: { className: 'col-span-4', style: {} }
        };
      case '4-2-6':
        return {
          left: { className: 'col-span-4', style: {} },
          center: { className: 'col-span-2', style: {} },
          right: { className: 'col-span-6', style: {} }
        };
      case '5-1-6':
        return {
          left: { className: 'col-span-5', style: {} },
          center: { className: 'col-span-1', style: {} },
          right: { className: 'col-span-6', style: {} }
        };
      case 'custom':
        return {
          left: { className: '', style: { gridColumn: `span ${customLeftSpan} / span ${customLeftSpan}` } },
          center: { className: '', style: { gridColumn: `span ${customCenterSpan} / span ${customCenterSpan}` } },
          right: { className: '', style: { gridColumn: `span ${customRightSpan} / span ${customRightSpan}` } }
        };
      case '5-1-5':
        return {
          left: { className: 'col-span-5', style: {} },
          center: { className: 'col-span-1', style: {} },
          right: { className: 'col-span-5', style: {} }
        };
      case '5-2-5':
        return {
          left: { className: 'col-span-12 md:col-span-5', style: {} },
          center: { className: 'col-span-12 md:col-span-2', style: {} },
          right: { className: 'col-span-12 md:col-span-5', style: {} }
        };
      default:
        // Set default to 5-1-5 layout
        return {
          left: { className: 'col-span-5', style: {} },
          center: { className: 'col-span-1', style: {} },
          right: { className: 'col-span-5', style: {} }
        };
    }
  };

  const renderDotField = (value: string, fallbackDots: string) => {
    const actualVal = (value || '').trim() === '' ? fallbackDots : value;
    // Checks if the field is empty or contains purely dots/separators
    const isPureDots = /^[.\s៖\-/_​]*$/.test(actualVal) || actualVal === fallbackDots;

    if (isPureDots) {
      return (
        <span 
          style={{ 
            fontWeight: 300, 
            color: '#64748b', 
            letterSpacing: '1.2px', 
            fontSize: '8.5px',
            fontFamily: 'sans-serif'
          }} 
          className="print-dots inline-block border-b border-dotted border-slate-350 dark:border-slate-700 min-w-[20px] max-w-full"
        >
          {actualVal}
        </span>
      );
    }

    return (
      <span 
        style={{ 
          fontWeight: 'normal', 
          borderBottom: '1px dotted rgba(100, 116, 139, 0.4)' 
        }} 
        className="px-0.5 pb-[0.5px]"
      >
        {actualVal}
      </span>
    );
  };

  const headerInlineStyle = {
    fontFamily: selectedHeaderFontObj.cssValue,
    fontSize: `${headerFontSize}pt`
  };

  const bodyInlineStyle = {
    fontFamily: selectedBodyFontObj.cssValue,
    fontSize: `${bodyFontSize}pt`
  };

  const totalCount = cards.length;
  const remainingCount = cards.filter(c => !c.isRevealed).length;
  const layoutWidths = getLayoutClasses(headerLayout);

  return (
    <>
    <div 
      ref={containerRef}
      className="flex-1 flex flex-col px-8 pt-8 pb-[500px] bg-transparent overflow-y-auto custom-scrollbar transition-colors duration-300"
    >
      {viewMode === 'quiz' ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3 border-b border-slate-100 dark:border-slate-800/60 pb-3">
            <div className="flex-1">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">ក្ដារសំណួរ</h2>
                {cards.length > 0 && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="flex items-center gap-1 px-2 py-1 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white border border-slate-200 dark:border-slate-750 hover:bg-slate-50 rounded-lg transition-all font-bold text-[10px] shadow-sm active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3 text-indigo-500" />
                    ធ្វើម្ដងទៀត
                  </button>
                )}
              </div>
              <p className="text-slate-400 dark:text-slate-500 text-xs">
                សូមជ្រើសរើសសន្លឹកប័ណ្ណមួយដើម្បីចាប់ផ្ដើម។ នៅសល់ {remainingCount}/{totalCount} សំណួរ។
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
              {/* Small tab for setting question remaining time limit */}
              <button
                type="button"
                onClick={() => setIsSetTimerModalOpen(true)}
                className="flex items-center justify-center p-2.5 bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-600 hover:from-sky-600 hover:to-purple-700 text-white rounded-xl shadow-md shadow-indigo-500/20 cursor-pointer active:scale-95 transition-all shrink-0"
                title={`កំណត់រយ:ពេលឆ្លើយសំណួរនីមួយៗ (${questionTimerLimit}វ)`}
              >
                <Timer className="w-4 h-4 text-sky-200 animate-pulse" />
              </button>

              {onOpenLessonModal && (
                <button
                  type="button"
                  onClick={onOpenLessonModal}
                  className="flex items-center gap-1.5 px-3 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-xl font-black text-xs shadow-md shadow-orange-500/15 cursor-pointer active:scale-95 transition-all shrink-0"
                  title="បង្កើតសំណួរដោយ AI"
                >
                  <Sparkles className="w-4 h-4" />
                  <span className="hidden sm:inline">បង្កើតសំណួរ AI</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsEditQuestionsModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-xs shadow-md shadow-amber-500/10 cursor-pointer active:scale-95 transition-all shrink-0"
                title="បង្កើត ឬកែសម្រួលសំណួរ & ចម្លើយ"
              >
                <Edit3 className="w-4 h-4" />
                <span className="hidden sm:inline">{cards.length > 0 ? 'កែសម្រួលសំណួរ' : 'បង្កើតសំណួរ'}</span>
              </button>

              {cards.filter(c => c.question).length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsExportModalOpen(true)}
                    className="flex items-center justify-center p-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-md shadow-emerald-500/10 cursor-pointer active:scale-95 transition-all"
                    title="នាំចេញ និងបោះពុម្ពវិញ្ញាសា (PDF/Word)"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteAllMainQuestions}
                    className="flex items-center justify-center p-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-md shadow-rose-600/10 cursor-pointer active:scale-95 transition-all"
                    title="លុបសំណួរទាំងអស់ក្នុងមេរៀននេះ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={enterManageMode}
                className="flex items-center justify-center p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md shadow-indigo-600/10 cursor-pointer active:scale-95 transition-all"
                title="រៀបចំជំពូក និងមេរៀន"
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Chapter & Lesson Header */}
          {activeChapter && activeRoom ? (
            <div className="mb-4 px-3 py-2 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/15 border border-indigo-100/60 dark:border-indigo-900/40 flex items-center justify-between gap-3 shadow-none min-h-[44px] relative overflow-hidden">
              <div className="flex items-center gap-2.5 relative z-10 min-w-0">
                <div className="w-7 h-7 bg-indigo-600 text-white rounded-lg flex items-center justify-center font-bold text-sm shadow-sm border border-indigo-400/20 shrink-0">
                  <Folder className="w-4 h-4 text-indigo-100" />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wide bg-indigo-100/50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-md shrink-0">
                    {activeChapter.name}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600 text-[10px] font-bold shrink-0">/</span>
                  <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-indigo-200 truncate pr-1">
                    {activeRoom.name}
                  </h3>
                </div>
              </div>
              
              <div className="flex items-center gap-2 relative z-10 select-none shrink-0">
                <button
                  type="button"
                  onClick={() => setIsSetTimerModalOpen(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-white/90 dark:bg-slate-900/90 hover:bg-sky-50 dark:hover:bg-indigo-950/60 border border-sky-200 dark:border-indigo-800 text-sky-700 dark:text-indigo-300 rounded-lg text-[10px] font-black shadow-xs transition-all cursor-pointer active:scale-95"
                  title="ចុចដើម្បីកំណត់ពេលនៅសល់សំណួរ"
                >
                  <Timer className="w-3 h-3 text-sky-500 dark:text-indigo-400" />
                  <span>ពេលកំណត់៖ {questionTimerLimit}វ</span>
                  <span className="bg-sky-500 dark:bg-indigo-600 text-white text-[9px] px-1 rounded font-bold">កែ</span>
                </button>
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 bg-white/80 dark:bg-slate-900/60 shadow-sm border border-slate-100 dark:border-slate-800/80 px-2 py-1 rounded-lg">
                  នៅសល់ {remainingCount}/{totalCount} សំណួរ
                </span>
              </div>
            </div>
          ) : (
            <div className="mb-4 px-3 py-2 rounded-2xl bg-amber-50/65 dark:bg-amber-950/10 border border-amber-100 dark:border-amber-900/40 flex items-center justify-between gap-3 shadow-none">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 bg-amber-500 text-white rounded-lg flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4 text-amber-100" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-black text-amber-800 dark:text-amber-400">មិនទាន់ជ្រើសរើសមេរៀន</h3>
                  <p className="text-[10px] font-medium text-slate-400 dark:text-slate-500 hidden sm:block truncate">សូមចុចប៊ូតុង "រៀបចំជំពូក និងមេរៀន" ដើម្បីជ្រើសរើសមេរៀន។</p>
                </div>
              </div>
              <button
                type="button"
                onClick={enterManageMode}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-bold text-[10px] select-none shadow-sm cursor-pointer active:scale-95 transition-all shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>រៀបចំឥឡូវនេះ</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7 gap-6">
            {cards.map((card) => (
              <motion.button
                key={card.id}
                whileHover={!card.isRevealed ? { y: -5, scale: 1.05 } : {}}
                whileTap={!card.isRevealed ? { scale: 0.95 } : {}}
                onClick={() => !card.isRevealed && onCardClick(card)}
                disabled={card.isRevealed}
                className={`aspect-square rounded-[2rem] flex flex-col items-center justify-center relative transition-all shadow-md overflow-hidden group border ${
                  card.isRevealed
                    ? card.status === 'correct'
                      ? 'bg-green-500 border-green-500 text-white shadow-green-500/20 cursor-default'
                      : 'bg-red-500 border-red-500 text-white shadow-red-500/20 cursor-default'
                    : 'bg-slate-950 border-slate-900 hover:border-indigo-500 hover:ring-4 hover:ring-indigo-500/20 cursor-pointer text-white shadow-lg'
                }`}
              >
                {card.isRevealed ? (
                  card.status === 'correct' ? <CheckCircle className="w-12 h-12" /> : <XCircle className="w-12 h-12" />
                ) : (
                  <span className="text-3xl font-black drop-shadow-sm">{card.number}</span>
                )}
              </motion.button>
            ))}
          </div>
          
          {cards.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-12">
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-8 rounded-3xl shadow-xl shadow-slate-100/50 dark:shadow-none max-w-md">
                <Info className="w-16 h-16 text-indigo-300 dark:text-indigo-400 mx-auto mb-6" />
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-2">មិនទាន់មានសំណួរនៅឡើយទេ</h3>
                <p className="text-slate-500 dark:text-slate-400 text-xs mb-6 italic leading-relaxed">លោកគ្រូ អ្នកគ្រូ សូមប្រើប្រាស់ឧបករណ៍ AI ដើម្បីបង្កើតសំណួរចេញពីអត្ថបទមេរៀន ឬបង្កើតសំណួរដោយដៃ!</p>
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  {onOpenLessonModal && (
                    <button
                      type="button"
                      onClick={onOpenLessonModal}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black rounded-xl text-xs shadow-lg shadow-orange-500/20 transition-all cursor-pointer active:scale-95"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>បង្កើតសំណួរ AI ឥឡូវនេះ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsEditQuestionsModalOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    <span>បង្កើតសំណួរដោយដៃ</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="animate-in fade-in slide-in-from-bottom-3 duration-250">
          {/* Header of Manage Page */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-205 dark:border-slate-800 pb-4 mb-8 gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={exitManageMode}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs cursor-pointer transition-all active:scale-95 border border-slate-200 dark:border-slate-700"
              >
                ← ត្រឡប់ទៅក្ដារសំណួរ
              </button>
              <div className="h-5 w-[1px] bg-slate-300 dark:bg-slate-700 hidden sm:block" />
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-500" />
                <h3 className="text-lg font-black tracking-wide text-slate-800 dark:text-white">
                  ការរៀបចំជំពូក និងមេរៀន
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Add New Chapter Button */}
              {!isCreatingChapter ? (
                <button
                  type="button"
                  onClick={() => setIsCreatingChapter(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl text-xs hover:bg-indigo-700 transition-all cursor-pointer shadow-md shadow-indigo-600/10 active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>បង្កើតជំពូកថ្មី</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm animate-in fade-in-25 duration-100 shrink-0">
                  <input
                    type="text"
                    placeholder={`ជំពូកទី${chapters.length + 1}`}
                    value={newChapterName}
                    onChange={(e) => setNewChapterName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitCreateChapter();
                      if (e.key === 'Escape') setIsCreatingChapter(false);
                    }}
                    autoFocus
                    className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-100 w-36 sm:w-44"
                  />
                  <button
                    type="button"
                    onClick={submitCreateChapter}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-all active:scale-95"
                  >
                    បង្កើត
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatingChapter(false)}
                    className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 hover:text-slate-700 text-xs font-bold rounded-lg cursor-pointer transition-all active:scale-95"
                  >
                    បោះបង់
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Subject Selection Section */}
          <div className="mb-6 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-visible">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h4 className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest flex items-center gap-1.5">
                  📚 មុខវិជ្ជាសកម្ម (Active Subject) ៖
                </h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold leading-relaxed">
                  សូមជ្រើសរើស មុខវិជ្ជាសកម្ម ដើម្បីមើលជំពូក និងមេរៀនរបស់មុខវិជ្ជានោះ។
                </p>
              </div>

              {!isCreatingSubject ? (
                <div className="flex items-center gap-2 shrink-0 self-start md:self-auto">
                  {onOpenLessonModal && (
                    <motion.button
                      type="button"
                      onClick={onOpenLessonModal}
                      whileHover={{ scale: 1.04, y: -1 }}
                      whileTap={{ scale: 0.94, scaleY: 0.9, scaleX: 1.05 }}
                      transition={{ type: "spring", stiffness: 500, damping: 20 }}
                      className="relative px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer select-none whitespace-nowrap transition-all duration-200 focus:outline-none text-white isolate overflow-hidden group shrink-0 shadow-[0_6px_20px_rgba(249,115,22,0.45)] border border-orange-300/40 active:scale-95"
                      title="បង្កើតសំណួរដោយស្វ័យប្រវត្តពីមេរៀនដោយប្រើ AI (Gemini AI Question Generator)"
                    >
                      <GlassLiquidOverlay isDarkMode={isDarkMode} variant="orange-glass" className="rounded-xl" />
                      <Sparkles className="w-4 h-4 text-orange-100 group-hover:rotate-12 transition-transform duration-300 shrink-0 relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]" />
                      <span className="font-extrabold tracking-wide text-white relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">បង្កើតសំណួរ AI</span>
                    </motion.button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingSubject(true);
                      setNewSubjectName('');
                    }}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md shadow-emerald-600/10 active:scale-95 flex items-center gap-1.5 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>បន្ថែមមុខវិជ្ជា</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 p-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs animate-in fade-in-25 duration-100 shrink-0">
                  <input
                    type="text"
                    placeholder="ឈ្មោះមុខវិជ្ជាថ្មី..."
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (newSubjectName.trim() && onCreateSubject) {
                          onCreateSubject(newSubjectName.trim());
                        }
                        setIsCreatingSubject(false);
                      }
                      if (e.key === 'Escape') setIsCreatingSubject(false);
                    }}
                    autoFocus
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 text-slate-800 dark:text-slate-100 w-36 sm:w-44 font-black"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newSubjectName.trim() && onCreateSubject) {
                        onCreateSubject(newSubjectName.trim());
                      }
                      setIsCreatingSubject(false);
                    }}
                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-all active:scale-95"
                  >
                    បន្ថែម
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatingSubject(false)}
                    className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 hover:text-slate-700 text-xs font-bold rounded-lg cursor-pointer transition-all active:scale-95"
                  >
                    បោះបង់
                  </button>
                </div>
              )}
            </div>

            {/* List of subjects as pills */}
            <div className="mt-4 flex flex-wrap gap-3">
              {subjects.map((sub) => {
                const isActive = sub.id === activeSubjectId;
                const isEditing = editingSubjectId === sub.id;

                if (isEditing) {
                  return (
                    <div 
                      key={sub.id} 
                      className="flex items-center gap-1.5 p-1 bg-indigo-500/5 border border-indigo-500 rounded-xl animate-in zoom-in-95 duration-100"
                    >
                      <input
                        type="text"
                        value={tempSubjectName}
                        onChange={(e) => setTempSubjectName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (tempSubjectName.trim() && onRenameSubject) {
                              onRenameSubject(sub.id, tempSubjectName.trim());
                            }
                            setEditingSubjectId(null);
                          }
                          if (e.key === 'Escape') setEditingSubjectId(null);
                        }}
                        autoFocus
                        className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-900 dark:text-white font-bold w-32"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (tempSubjectName.trim() && onRenameSubject) {
                            onRenameSubject(sub.id, tempSubjectName.trim());
                          }
                          setEditingSubjectId(null);
                        }}
                        className="p-1 text-green-600 bg-green-50 dark:bg-green-950/30 hover:bg-green-100 rounded-md cursor-pointer shrink-0 transition-all active:scale-90"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSubjectId(null)}
                        className="p-1 text-slate-500 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-md cursor-pointer shrink-0 transition-all active:scale-90"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                const subEmoji = sub.name === 'រូបវិទ្យា' ? '🧬' : sub.name === 'គីមីវិទ្យា' ? '🧪' : '📚';

                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      if (!isActive && onSelectSubject) {
                        onSelectSubject(sub.id);
                      }
                    }}
                    className={`group px-3.5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer border flex items-center gap-2.5 hover:shadow-xs relative select-none ${
                      isActive
                        ? 'bg-indigo-600/20 dark:bg-indigo-600/30 border-indigo-500 text-indigo-900 dark:text-white font-extrabold ring-1 ring-indigo-500/30 shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100/80 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-white'
                    }`}
                  >
                    <span className="text-slate-900 dark:text-white">{subEmoji} {sub.name}</span>
                    
                    {/* Tiny action block inside pills */}
                    <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-1 pl-1 border-l border-slate-300 dark:border-slate-700">
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingSubjectId(sub.id);
                          setTempSubjectName(sub.name);
                        }}
                        className="p-0.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-950 rounded cursor-pointer transition-transform active:scale-90"
                        title="កែឈ្មោះមុខវិជ្ជា"
                      >
                        <Pencil className="w-3 h-3" />
                      </span>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onDeleteSubject) {
                            onDeleteSubject(sub.id);
                          }
                        }}
                        className="p-0.5 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 rounded cursor-pointer transition-transform active:scale-90"
                        title="លុបមុខវិជ្ជា"
                      >
                        <Trash2 className="w-3 h-3" />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Info Box */}
          <div className="mb-6 p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/10 border border-indigo-200 dark:border-indigo-900/30 text-indigo-800 dark:text-indigo-400 text-xs font-bold flex items-center gap-2">
            <Info className="w-4.5 h-4.5 text-indigo-500 shrink-0" />
            <span>សូមជ្រើសរើសមេរៀនណាមួយខាងក្រោម រួចចុច "ត្រឡប់ទៅក្ដារសំណួរ" ដើម្បីសួរដេញដោលសិស្ស។</span>
          </div>

          {/* Active indicator */}
          {activeChapter && activeRoom && (
            <div className="mb-6 px-4 py-3.5 bg-green-500/5 dark:bg-green-400/5 border border-green-200/30 dark:border-green-900/30 rounded-2xl flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse shrink-0"></span>
                <span>មេរៀនសកម្ម៖</span> 
                <span className="text-indigo-600 dark:text-indigo-400 font-black ml-1 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1 rounded-lg">
                  [{activeChapter.name}] ➔ {activeRoom.name}
                </span>
              </span>
              <button
                type="button"
                onClick={exitManageMode}
                className="text-indigo-600 dark:text-indigo-400 hover:underline font-black cursor-pointer bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:shadow-xs"
              >
                ទៅកាន់ក្ដារសំណួរឥឡូវនេះ ➔
              </button>
            </div>
          )}

          {/* Chapters list */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {chapters.map((chapter) => {
              const hasRooms = chapter.rooms && chapter.rooms.length > 0;
              const activeRoomInThisChapter = chapter.rooms.find(r => r.id === activeRoomId);

              return (
                <div 
                  key={chapter.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 rounded-2xl shadow-sm relative overflow-visible"
                >
                  {/* Chapter Title / Header */}
                  <div className="flex items-center justify-between px-4 py-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 select-none">
                    <div className="flex items-center gap-2 flex-1 mr-2">
                      <Folder className="w-4.5 h-4.5 text-amber-500 shrink-0" />
                      {editingChapterId === chapter.id ? (
                        <div className="flex items-center gap-1.5 w-full bg-slate-50 dark:bg-slate-950 p-1 rounded-lg border border-indigo-400" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={tempChapterName}
                            onChange={(e) => setTempChapterName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveChapterRenameLocal(chapter.id);
                              if (e.key === 'Escape') setEditingChapterId(null);
                            }}
                            autoFocus
                            className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-50 font-bold w-full"
                          />
                          <button
                            type="button"
                            onClick={() => saveChapterRenameLocal(chapter.id)}
                            className="p-1 transform active:scale-95 text-green-600 bg-green-50 dark:bg-green-950/40 hover:bg-green-100 dark:hover:bg-green-900 rounded-md transition-all cursor-pointer shrink-0"
                            title="រក្សាទុក"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingChapterId(null)}
                            className="p-1 transform active:scale-95 text-slate-500 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md transition-all cursor-pointer shrink-0"
                            title="បោះបង់"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <span className="text-xs font-black text-slate-800 dark:text-slate-200 tracking-wide truncate">
                            {chapter.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => startRenameChapter(chapter)}
                            className="p-1 px-2 flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold text-[10px] bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/45 dark:hover:bg-indigo-900/50 rounded-lg border border-indigo-100 dark:border-indigo-900/40 hover:border-indigo-200 transition-all cursor-pointer shrink-0"
                            title="ប្ដូរឈ្មោះជំពូក"
                          >
                            <Edit3 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            <span>ប្ដូរឈ្មោះ</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Actions for Chapter */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenLessonModal && (
                        <motion.button
                          type="button"
                          onClick={onOpenLessonModal}
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.95 }}
                          className="relative px-2.5 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer select-none whitespace-nowrap text-white isolate overflow-hidden group shrink-0 shadow-sm border border-orange-300/40 active:scale-95"
                          title="បង្កើតសំណួរ AI សម្រាប់ជំពូកនេះ"
                        >
                          <GlassLiquidOverlay isDarkMode={isDarkMode} variant="orange-glass" className="rounded-lg" />
                          <Sparkles className="w-3 h-3 text-orange-100 relative z-10" />
                          <span className="font-extrabold text-white relative z-10">បង្កើតសំណួរ AI</span>
                        </motion.button>
                      )}
                      {chapters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteChapter(chapter.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-all cursor-pointer"
                          title="លុបជំពូកនេះចោល"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Lessons list inside Chapter as a DROPDOWN */}
                  <div className="p-4 flex flex-col gap-3 relative overflow-visible">
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      មេរៀន៖
                    </span>

                    {hasRooms ? (
                      <div className="relative overflow-visible">
                        {/* Dropdown triggers */}
                        <button 
                          type="button"
                          onClick={() => setOpenChapterDropdownId(openChapterDropdownId === chapter.id ? null : chapter.id)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border transition-all text-xs font-bold select-none cursor-pointer ${
                            chapter.rooms.some(r => r.id === activeRoomId)
                              ? 'bg-indigo-50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-900 text-indigo-600 dark:text-indigo-400'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate pr-2">
                            <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                            <span className="truncate">
                              {activeRoomInThisChapter 
                                ? activeRoomInThisChapter.name 
                                : `ជ្រើសរើសមេរៀនក្នុងជំពូកនេះ (${chapter.rooms.length})`}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[10px] font-normal px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-full">
                              {chapter.rooms.some(r => r.id === activeRoomId) ? 'សកម្ម' : 'មិនទាន់រើស'}
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </button>

                        {/* Dropdown list popup */}
                        {openChapterDropdownId === chapter.id && (
                          <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-30 max-h-[220px] overflow-y-auto custom-scrollbar">
                            <div className="p-1 flex flex-col gap-1">
                              {chapter.rooms.map((room) => {
                                const isActive = room.id === activeRoomId;
                                return (
                                  <div
                                    key={room.id}
                                    onClick={() => {
                                      if (editingRoomId !== room.id) {
                                        onSelectRoom(room.id);
                                        setOpenChapterDropdownId(null);
                                      }
                                    }}
                                    className={`group/room relative flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-all text-xs font-bold select-none cursor-pointer ${
                                      editingRoomId === room.id
                                        ? 'bg-slate-50 dark:bg-slate-900 border border-indigo-400/80 shadow-inner'
                                        : isActive
                                          ? 'bg-indigo-600 text-white shadow-sm'
                                          : 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 flex-grow pr-3 truncate" onClick={(e) => {
                                      if (editingRoomId === room.id || isActive) {
                                        e.stopPropagation();
                                      }
                                    }}>
                                      <BookOpen className={`w-3.5 h-3.5 shrink-0 ${isActive && editingRoomId !== room.id ? 'text-indigo-200' : 'text-slate-400'}`} />
                                      
                                      {editingRoomId === room.id ? (
                                        <div className="flex items-center gap-1 w-full" onClick={(e) => e.stopPropagation()}>
                                          <input
                                            type="text"
                                            value={tempRoomName}
                                            onChange={(e) => setTempRoomName(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                saveRoomRenameLocal(room.id);
                                              }
                                              if (e.key === 'Escape') {
                                                setEditingRoomId(null);
                                              }
                                            }}
                                            autoFocus
                                            className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-950 dark:text-slate-50 font-bold w-full"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => saveRoomRenameLocal(room.id)}
                                            className="p-1 transform active:scale-95 text-green-600 bg-green-50 dark:bg-green-950/40 hover:bg-green-100 dark:hover:bg-green-905 rounded-md transition-all cursor-pointer shrink-0"
                                            title="រក្សាទុក"
                                          >
                                            <Check className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingRoomId(null)}
                                            className="p-1 transform active:scale-95 text-slate-500 bg-slate-200/50 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 rounded-md transition-all cursor-pointer shrink-0"
                                            title="បោះបង់"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5 truncate">
                                          <span className="truncate">{room.name}</span>
                                          <span className={`text-[10px] font-black shrink-0 ${isActive ? 'text-indigo-100 bg-indigo-700' : 'text-slate-400 bg-slate-100 dark:bg-slate-800'} px-1.5 py-0.5 rounded-md`}>
                                            {room.cards ? room.cards.length : 0} សំណួរ
                                          </span>
                                        </div>
                                      )}
                                    </div>

                                    {/* Actions for Room (only if not renaming and always visible so user can easily rename) */}
                                    {editingRoomId !== room.id && (
                                      <div className="flex items-center gap-1 opacity-100 shrink-0 select-none" onClick={(e) => e.stopPropagation()}>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            startRenameRoom(room);
                                          }}
                                          className={`p-1.5 px-2 flex items-center justify-center gap-1 rounded-lg transition-all cursor-pointer font-bold text-[10px] ${
                                            isActive
                                              ? 'bg-indigo-700 text-indigo-50 hover:bg-indigo-800 hover:text-white border border-indigo-500'
                                              : 'bg-indigo-50/70 border border-indigo-100 text-indigo-600 hover:bg-indigo-100 hover:text-indigo-800 dark:bg-indigo-950/45 dark:border-indigo-900/40 dark:text-indigo-400 dark:hover:bg-indigo-900/50'
                                          }`}
                                          title="ប្ដូរឈ្មោះមេរៀន"
                                        >
                                          <Edit3 className="w-2.5 h-2.5 shrink-0" />
                                          <span>ប្ដូរឈ្មោះ</span>
                                        </button>
                                        
                                        {chapters.reduce((total, ch) => total + ch.rooms.length, 0) > 1 && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onDeleteRoom(room.id);
                                            }}
                                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                              isActive
                                                ? 'hover:bg-rose-700 text-indigo-300 hover:text-white'
                                                : 'hover:bg-rose-100 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-500'
                                            }`}
                                            title="លុបឈ្មោះមេរៀន"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center p-4 text-center border-2 border-dashed border-slate-150 dark:border-slate-800 rounded-xl mb-1">
                        <p className="text-[11px] font-medium text-slate-400 italic">មិនទាន់មានមេរៀននៅឡើយទេ</p>
                      </div>
                    )}

                    {/* Add New Room inside Chapter Form/Button */}
                    <div className="mt-1 text-right">
                      {creatingRoomForChapterId === chapter.id ? (
                        <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-950 p-1.5 border border-slate-200 dark:border-slate-800 rounded-xl animate-in slide-in-from-bottom-2 duration-150 relative z-10">
                          <input
                            type="text"
                            placeholder={`មេរៀនទី${(chapter.rooms || []).length + 1}`}
                            value={newRoomNameMap[chapter.id] || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewRoomNameMap(prev => ({ ...prev, [chapter.id]: val }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') submitCreateRoomForChapter(chapter.id);
                              if (e.key === 'Escape') setCreatingRoomForChapterId(null);
                            }}
                            autoFocus
                            className="px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-slate-100 flex-1 font-bold"
                          />
                          <button
                            type="button"
                            onClick={() => submitCreateRoomForChapter(chapter.id)}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-all active:scale-95"
                          >
                            បង្កើត
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreatingRoomForChapterId(null)}
                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 hover:text-slate-700 text-xs font-bold rounded-lg cursor-pointer transition-all active:scale-95"
                          >
                            បោះបង់
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCreatingRoomForChapterId(chapter.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-lg transition-all font-black text-[11px] cursor-pointer active:scale-95 border border-dashed border-amber-300 dark:border-amber-800"
                        >
                          <Plus className="w-3 h-3" />
                          <span>បង្កើតមេរៀនថ្មី</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edit Questions & Answers Modal */}
      <AnimatePresence>
        {isEditQuestionsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px] overflow-y-auto no-print">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 bg-amber-500 text-white rounded-xl flex items-center justify-center shadow-lg shadow-amber-500/25">
                    <Edit3 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-white">កែសម្រួលសំណួរ & ចម្លើយមេរៀន</h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500">លោកគ្រូ អ្នកគ្រូអាចកែប្រែសំណួរ ជម្រើសចម្លើយ និងជ្រើសរើសចម្លើយត្រឹមត្រូវមុនពេលនាំចេញ ឬសិស្សឆ្លើយ</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditQuestionsModalOpen(false)}
                  className="p-1 px-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer font-bold text-xs flex items-center gap-1 border border-transparent hover:border-slate-200 shrink-0"
                >
                  <X className="w-4 h-4" />
                  <span>បិទ</span>
                </button>
              </div>

              {/* Modal Content - Split layout */}
              <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-0">
                {/* Left side list of questions */}
                <div className="md:col-span-4 border-r border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/20 flex flex-col h-full min-h-0">
                  <div className="p-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 shrink-0 flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleAddLocalQuestion}
                        className="flex items-center justify-center gap-1 py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs transition-all cursor-pointer active:scale-95 border-none"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>បន្ថែមថ្មី</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteAllLocalQuestions}
                        disabled={localEditCards.length === 0}
                        className="flex items-center justify-center gap-1 py-2 px-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs transition-all cursor-pointer active:scale-95 border-none"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>លុបទាំងអស់</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                    {localEditCards.map((card, idx) => (
                      <div
                        key={card.id || idx}
                        onClick={() => setSelectedEditIndex(idx)}
                        className={`group p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                          idx === selectedEditIndex
                            ? 'bg-amber-500/10 border-amber-500 text-amber-900 dark:text-amber-200 shadow-sm font-bold'
                            : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-800/60 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-xs shrink-0 select-none ${
                            idx === selectedEditIndex
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-100 dark:bg-slate-805 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}>
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-bold truncate pr-1 block">
                              {card.question?.text || '(គ្មានសំណួរ)'}
                            </span>
                            <span className={`inline-block text-[9px] font-black px-1.5 py-0.5 rounded-md mt-1 ${
                              card.question?.questionType === 'pisa'
                                ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/10'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/10'
                            }`}>
                              {card.question?.questionType === 'pisa' ? '🎯 PISA' : '📚 ទូទៅ'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLocalQuestion(idx);
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-all shrink-0 cursor-pointer border-none block"
                          title="លុបសំណួរ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}

                    {localEditCards.length === 0 && (
                      <div className="text-center py-12 text-xs italic text-slate-400 dark:text-slate-500">
                        មិនទាន់មានសំណួរនៅឡើយទេ
                      </div>
                    )}
                  </div>
                </div>

                {/* Right side editing form workspace */}
                <div className="md:col-span-8 flex flex-col h-full overflow-y-auto p-6 bg-white dark:bg-slate-900 custom-scrollbar min-h-0">
                  {localEditCards[selectedEditIndex] ? (
                    <div className="space-y-6">
                      {/* Form Header */}
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 shrink-0">
                        <span className="text-xs font-black uppercase tracking-widest text-amber-655 text-amber-600 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-400 px-3 py-1.5 rounded-xl border border-amber-100 dark:border-amber-900/30">
                          កែសម្រួលសំណួរទី {selectedEditIndex + 1}
                        </span>
                      </div>

                       {/* Question text */}
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          ខ្លឹមសារសំណួរ៖
                        </label>
                        <textarea
                          rows={3}
                          value={localEditCards[selectedEditIndex].question?.text || ''}
                          onChange={(e) => handleUpdateLocalQuestionText(e.target.value)}
                          placeholder="បញ្ចូលខ្លឹមសារសំណួរ..."
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-850 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 shadow-sm"
                        />
                      </div>

                      {/* Question category selector */}
                      <div className="space-y-2.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                          ប្រភេទសំណួរ (Question Category)៖
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleUpdateLocalQuestionType('general')}
                            className={`px-4 py-3 rounded-2xl text-xs font-black transition-all cursor-pointer border flex flex-col items-center gap-1 text-center justify-center ${
                              (localEditCards[selectedEditIndex].question?.questionType || 'general') === 'general'
                                ? 'bg-amber-500/10 border-amber-500 text-amber-900 dark:text-amber-300 font-black'
                                : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800/60 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="text-sm">📚 សំណួរបែបទូទៅនៃមេរៀន</span>
                            <span className="text-[10px] opacity-75 font-semibold">General Lesson Question</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateLocalQuestionType('pisa')}
                            className={`px-4 py-3 rounded-2xl text-xs font-black transition-all cursor-pointer border flex flex-col items-center gap-1 text-center justify-center ${
                              localEditCards[selectedEditIndex].question?.questionType === 'pisa'
                                ? 'bg-indigo-500/10 border-indigo-500 text-indigo-900 dark:text-white font-black'
                                : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800/60 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="text-sm">🎯 សំណួរបែបតេស្ត PISA</span>
                            <span className="text-[10px] opacity-75 font-semibold">PISA Test Question</span>
                          </button>
                        </div>
                      </div>

                      {/* Option Inputs */}
                      <div className="space-y-3">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          ជម្រើសចម្លើយ និងជម្រើសចម្លើយត្រឹមត្រូវ៖
                        </label>
                        {Array.from({ length: 4 }).map((_, oIdx) => {
                          const prefix = getOptionPrefix(oIdx);
                          const isCorrect = localEditCards[selectedEditIndex].question?.correctIndex === oIdx;
                          return (
                            <div
                              key={oIdx}
                              className={`flex items-center gap-3 p-2 rounded-2xl border transition-all ${
                                isCorrect
                                  ? 'bg-emerald-500/10 border-emerald-500 dark:border-emerald-600'
                                  : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleUpdateLocalCorrectIndex(oIdx)}
                                className={`w-8 h-8 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 transition-all select-none cursor-pointer border-none ${
                                  isCorrect
                                    ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/20'
                                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                                }`}
                                title="កំណត់ជាចម្លើយត្រឹមត្រូវ"
                              >
                                {prefix}
                              </button>

                              <input
                                type="text"
                                value={localEditCards[selectedEditIndex].question?.options[oIdx] || ''}
                                onChange={(e) => handleUpdateLocalOption(oIdx, e.target.value)}
                                placeholder={`បញ្ចូលជម្រើសចម្លើយ (${prefix})...`}
                                className="flex-1 bg-transparent border-none text-slate-805 text-slate-800 dark:text-slate-200 focus:outline-none text-sm font-semibold select-all"
                              />

                              <button
                                type="button"
                                onClick={() => handleUpdateLocalCorrectIndex(oIdx)}
                                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black tracking-wider transition-all cursor-pointer border-none ${
                                  isCorrect
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-slate-200/50 dark:bg-slate-800 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isCorrect ? '✅ ត្រឹមត្រូវ' : 'កំណត់ត្រូវ'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-grow flex flex-col items-center justify-center text-center p-12">
                      <HelpCircle className="w-16 h-16 text-slate-300 dark:text-slate-600 mb-4 animate-bounce" />
                      <h3 className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">មិនទាន់មានសំណួរជ្រើសរើសទេ</h3>
                      <p className="text-xs text-slate-400 dark:text-slate-500">សូមចុច "+ បន្ថែមសំណួរថ្មី" នៅផ្នែកខាងឆ្វេងដើម្បីបង្កើតសំណួរថ្មី។</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal footer */}
              <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
                <p className="text-[11px] text-slate-400 dark:text-slate-500 font-semibold italic">
                  * ការកែប្រែនឹងត្រូវរក្សាទុកទៅក្នុងប្រព័ន្ធផ្ទុកទិន្នន័យ (Cloud/Local Cache) ស្វ័យប្រវត្តិ។
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsEditQuestionsModalOpen(false)}
                    className="px-4 py-2 bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateCards?.(localEditCards);
                      setIsEditQuestionsModalOpen(false);
                    }}
                    className="flex items-center gap-1.5 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs shadow-md shadow-amber-500/10 cursor-pointer active:scale-95 transition-all border-none"
                  >
                    <Check className="w-4 h-4" />
                    <span>រក្សាទុកទាំងអស់</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Export & Print Preview Modal */}
      <AnimatePresence>
        {isExportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto no-print">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 bg-emerald-600 text-white rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/25">
                    <Printer className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-white">នាំចេញនិងបោះពុម្ពវិញ្ញាសាប្រឡង</h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500">បង្កើតសន្លឹកកិច្ចការជាទម្រង់ PDF សម្រាប់ព្រីន ឬ Word .doc សម្រាប់យកទៅកែសម្រួល</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(false)}
                  className="p-1 px-2.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all cursor-pointer font-bold text-xs flex items-center gap-1 border border-transparent hover:border-slate-200 shrink-0"
                >
                  <X className="w-4 h-4" />
                  <span>បិទ</span>
                </button>
              </div>

              {/* Modal Content - Two splits */}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-slate-50/50 dark:bg-slate-950/20">
                
                {/* Left controls panel */}
                <div className="lg:col-span-5 flex flex-col gap-5">
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Settings className="w-4 h-4 text-indigo-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">ព័ត៌មានក្បាលសន្លឹក (Header Settings)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      {/* Left col fields */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">ផ្នែកខាងឆ្វេង</span>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">មណ្ឌលប្រឡង</label>
                          <input
                            type="text"
                            value={examCenter}
                            onChange={(e) => setExamCenter(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">លេខបន្ទប់</label>
                          <input
                            type="text"
                            value={roomNumber}
                            onChange={(e) => setRoomNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">វិញ្ញាសា</label>
                          <input
                            type="text"
                            value={subjectName}
                            onChange={(e) => setSubjectName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">លេខតុ</label>
                          <input
                            type="text"
                            value={deskNumber}
                            onChange={(e) => setDeskNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                      </div>

                      {/* Right col fields */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">ផ្នែកខាងស្ដាំ</span>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">ប្រឡង</label>
                          <input
                            type="text"
                            value={examName}
                            onChange={(e) => setExamName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">ថ្នាក់ទី</label>
                          <input
                            type="text"
                            value={gradeNumber}
                            onChange={(e) => setGradeNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">សម័យប្រឡង</label>
                          <input
                            type="text"
                            value={examSession}
                            onChange={(e) => setExamSession(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">ឈ្មោះ</label>
                          <input
                            type="text"
                            value={studentName}
                            onChange={(e) => setStudentName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">រយៈពេល & ពិន្ទុ</label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={durationTime}
                              onChange={(e) => setDurationTime(e.target.value)}
                              placeholder="រយៈពេល"
                              className="w-1/2 px-2 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                            <input
                              type="text"
                              value={totalScore}
                              onChange={(e) => setTotalScore(e.target.value)}
                              placeholder="ពិន្ទុ"
                              className="w-1/2 px-2 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Logo Config fields */}
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
                      <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">ព័ត៌មានសាលារៀន & ឡូហ្គោ (School Info & Logo)</span>
                      <div className="grid grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">ឈ្មោះសាលា</label>
                          <input
                            type="text"
                            value={logoText1}
                            onChange={(e) => setLogoText1(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">សាខា/អក្សរជួរទីពីរ</label>
                          <input
                            type="text"
                            value={logoText2}
                            onChange={(e) => setLogoText2(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                      </div>

                      {/* Logo File Selector and management block */}
                      <div className="bg-slate-50 dark:bg-slate-950/40 p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">រូបសញ្ញាសាលារៀន (School Logo)</label>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomLogo(null);
                              localStorage.removeItem('teacher_custom_logo');
                              setImgSrc(DEFAULT_MOEYS_LOGO_URL);
                              setImageFailed(false);
                            }}
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                            title="កំណត់យកឡូហ្គោក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS) លំនាំដើម"
                          >
                            <Sparkles className="w-3 h-3 text-amber-500" />
                            <span>ប្រើឡូហ្គោ MoEYS លំនាំដើម</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-3">
                          {customLogo ? (
                            <div className="relative w-12 h-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-center p-1 overflow-hidden group shrink-0 shadow-xs">
                              <img src={customLogo} alt="Custom School Logo Preview" className="w-full h-full object-contain" />
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomLogo(null);
                                  localStorage.removeItem('teacher_custom_logo');
                                }}
                                className="absolute inset-0 bg-red-600/90 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-[9px] font-bold"
                                title="លុបឡូហ្គោចេញ"
                              >
                                លុបចេញ
                              </button>
                            </div>
                          ) : (
                            <div className="w-12 h-12 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-center text-slate-400 text-[9px] font-black uppercase shrink-0">
                              គំរូដើម
                            </div>
                          )}
                          <div className="flex-1 min-w-0 space-y-2">
                            {/* Google Drive / Web link input */}
                            <div className="flex items-center gap-1.5">
                              <div className="relative flex-1">
                                <LinkIcon className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                  type="url"
                                  placeholder="បិទភ្ជាប់ Google Drive Link ឬ Image URL..."
                                  value={logoUrlInput}
                                  onChange={(e) => setLogoUrlInput(e.target.value)}
                                  onKeyDown={async (e) => {
                                    if (e.key === 'Enter' && logoUrlInput.trim()) {
                                      e.preventDefault();
                                      const formatted = formatGoogleDriveImageUrl(logoUrlInput.trim());
                                      const transparentPng = await removeWhiteBackgroundFromDataUrl(formatted);
                                      setCustomLogo(transparentPng);
                                      localStorage.setItem('teacher_custom_logo', transparentPng);
                                      setLogoUrlInput('');
                                    }
                                  }}
                                  className="w-full pl-8 pr-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white placeholder:text-slate-400"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (logoUrlInput.trim()) {
                                    const formatted = formatGoogleDriveImageUrl(logoUrlInput.trim());
                                    const transparentPng = await removeWhiteBackgroundFromDataUrl(formatted);
                                    setCustomLogo(transparentPng);
                                    localStorage.setItem('teacher_custom_logo', transparentPng);
                                    setLogoUrlInput('');
                                  }
                                }}
                                disabled={!logoUrlInput.trim()}
                                className="px-2.5 py-1 bg-indigo-600 disabled:opacity-40 text-white rounded-lg text-[10px] font-bold cursor-pointer transition-all hover:bg-indigo-700 shrink-0"
                              >
                                ដាក់ចូល
                              </button>
                            </div>

                            {/* File Upload Button */}
                            <div className="flex items-center gap-2">
                              <input
                                type="file"
                                accept="image/png, image/jpeg, image/gif"
                                id="custom-logo-uploader"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    const reader = new FileReader();
                                    reader.onload = async (event) => {
                                      const base64 = event.target?.result as string;
                                      const transparentPng = await removeWhiteBackgroundFromDataUrl(base64);
                                      setCustomLogo(transparentPng);
                                      localStorage.setItem('teacher_custom_logo', transparentPng);
                                    };
                                    reader.readAsDataURL(file);
                                  }
                                }}
                              />
                              <label
                                htmlFor="custom-logo-uploader"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold rounded-lg cursor-pointer transition-all active:scale-95"
                              >
                                📂 ជ្រើសរើស File ពីកុំព្យូទ័រ
                              </label>
                              <span className="text-[9px] text-slate-400">គាំទ្រ Google Drive, Web Link, PNG, JPG</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Layout & answer style configurations */}
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Sparkles className="w-4 h-4 text-emerald-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">ជម្រើសទម្រង់សន្លឹកកិច្ចការ</span>
                    </div>

                    <div className="space-y-3.5 text-xs text-slate-700 dark:text-slate-300">
                      {/* Option styles toggle */}
                      <div className="flex items-center justify-between">
                        <span className="font-bold">ប្រភេទលេខចម្លើយ (Labels)៖</span>
                        <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800 shadow-inner">
                          <button
                            type="button"
                            onClick={() => setOptionStyle('khmer')}
                            className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              optionStyle === 'khmer'
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            ក, ខ, គ, ឃ
                          </button>
                          <button
                            type="button"
                            onClick={() => setOptionStyle('latin')}
                            className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              optionStyle === 'latin'
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            A, B, C, D
                          </button>
                        </div>
                      </div>

                      {/* Options breakdown toggle */}
                      <div className="flex items-center justify-between">
                        <span className="font-bold">របៀបតម្រៀបចម្លើយ៖</span>
                        <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800 shadow-inner">
                          <button
                            type="button"
                            onClick={() => setOptionsLayout('inline')}
                            className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              optionsLayout === 'inline'
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            ជាជួរដេក (២ក្នុងមួយជួរ)
                          </button>
                          <button
                            type="button"
                            onClick={() => setOptionsLayout('stacked')}
                            className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              optionsLayout === 'stacked'
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            ចុះជួរថ្មី (១ក្នុងមួយជួរ)
                          </button>
                        </div>
                      </div>

                      {/* Highlight key for teachers checklist */}
                      <label className="flex items-center gap-3.5 p-3 rounded-xl border border-dashed border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 cursor-pointer select-none transition-all w-full">
                        <input
                          type="checkbox"
                          checked={highlightKey}
                          onChange={(e) => setHighlightKey(e.target.checked)}
                          className="w-4.5 h-4.5 text-emerald-600 bg-white dark:bg-slate-900 border-slate-300 rounded focus:ring-emerald-500 focus:ring-1 cursor-pointer"
                        />
                        <div className="flex-1">
                          <div className="font-black text-emerald-800 dark:text-emerald-400">បង្ហាញគំរូចម្លើយ (Answer Key)</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">គូសចំណាំពណ៌បៃតងលើចម្លើយត្រឹមត្រូវ (សម្រាប់លោកគ្រូ អ្នកគ្រូកែ)</div>
                        </div>
                      </label>
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Layers className="w-4 h-4 text-purple-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">ការរៀបចំទំព័រ និងគែមក្រដាស (Page & Margins)</span>
                    </div>

                    <div className="space-y-4 text-xs">
                      {/* Paper Size & Margins Settings Card */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="font-bold text-slate-700 dark:text-slate-300">ទំហំក្រដាស (Paper Size)៖</label>
                          <select
                            value={pageSize}
                            onChange={(e) => setPageSize(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                          >
                            <option value="A4" className="bg-white text-black dark:bg-slate-900 dark:text-white">A4 (ធម្មតា)</option>
                            <option value="A3" className="bg-white text-black dark:bg-slate-900 dark:text-white">A3 (ធំ)</option>
                            <option value="B4" className="bg-white text-black dark:bg-slate-900 dark:text-white">B4 (មធ្យមធំ)</option>
                            <option value="B5" className="bg-white text-black dark:bg-slate-900 dark:text-white">B5 (តូចបង្គួរ)</option>
                            <option value="Letter" className="bg-white text-black dark:bg-slate-900 dark:text-white">Letter (កាត់តម្រឹម)</option>
                          </select>
                        </div>

                        {/* Margin Unit selector */}
                        <div className="space-y-2">
                          <label className="font-bold text-slate-700 dark:text-slate-300">ខ្នាតរង្វាស់ (Unit)៖</label>
                          <select
                            value={marginUnit}
                            onChange={(e) => {
                              const newUnit = e.target.value;
                              setMarginUnit(newUnit);
                              if (newUnit === 'in') {
                                setMarginTop(0.60);
                                setMarginBottom(0.60);
                                setMarginLeft(0.80);
                                setMarginRight(0.60);
                              } else {
                                setMarginTop(1.5);
                                setMarginBottom(1.5);
                                setMarginLeft(2.0);
                                setMarginRight(1.5);
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-755 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                          >
                            <option value="cm" className="bg-white text-black dark:bg-slate-900 dark:text-white">សង់ទីម៉ែត្រ (cm)</option>
                            <option value="in" className="bg-white text-black dark:bg-slate-900 dark:text-white">អ៊ីញ (inches)</option>
                          </select>
                        </div>
                      </div>

                      {/* Header Layout Choice */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2 col-span-2">
                          <label className="font-bold text-slate-700 dark:text-slate-300">ប្លង់ក្បាលសន្លឹកកិច្ចការ (Header Layout)៖</label>
                          <select
                            value={headerLayout}
                            onChange={(e) => setHeaderLayout(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                          >
                            <option value="5-1-5" className="bg-white text-black dark:bg-slate-900 dark:text-white">ប្លង់ 5:1:5 (ឡូហ្គោតូច / សង្ខាងធំ - លំនាំដើម)</option>
                            <option value="5-2-5" className="bg-white text-black dark:bg-slate-900 dark:text-white">ប្លង់ 5:2:5 (ឡូហ្គោល្មម / សង្ខាងធំ)</option>
                            <option value="4-4-4" className="bg-white text-black dark:bg-slate-900 dark:text-white">ប្លង់ 4:4:4 (ឡូហ្គោធំ / ស្មើគ្នា)</option>
                            <option value="4-2-6" className="bg-white text-black dark:bg-slate-900 dark:text-white">ប្លង់ 4:2:6 (ឡូហ្គោតូច / ស្ដាំធំ)</option>
                            <option value="5-1-6" className="bg-white text-black dark:bg-slate-900 dark:text-white">ប្លង់ 5:1:6 (ឡូហ្គោតូចបំផុត / ស្ដាំធំ)</option>
                            <option value="custom" className="bg-white text-black dark:bg-slate-900 dark:text-white">កំណត់ដោយខ្លួនឯង (Custom Layout)</option>
                          </select>
                        </div>

                        {/* Custom layout configuration inputs displayed when "custom" is active */}
                        {headerLayout === 'custom' && (
                          <div className="col-span-2 p-3 bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 mt-1">
                            <span className="font-bold block text-[11px] text-slate-600 dark:text-slate-400">សមាមាត្រកម្រាស់ជួរឈរ (Grid Column Spans out of 12)៖</span>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-semibold text-center">ឆ្វេង (Left)</label>
                                <input
                                  type="number"
                                  min="1"
                                  max="12"
                                  value={customLeftSpan}
                                  onChange={(e) => setCustomLeftSpan(Math.max(1, Math.min(12, parseInt(e.target.value) || 1)))}
                                  className="w-full text-center px-1.5 py-1 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-550 mb-1 font-semibold text-center">ឡូហ្គោ (Center)</label>
                                <input
                                  type="number"
                                  min="1"
                                  max="12"
                                  value={customCenterSpan}
                                  onChange={(e) => setCustomCenterSpan(Math.max(1, Math.min(12, parseInt(e.target.value) || 1)))}
                                  className="w-full text-center px-1.5 py-1 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-550 mb-1 font-semibold text-center">ស្ដាំ (Right)</label>
                                <input
                                  type="number"
                                  min="1"
                                  max="12"
                                  value={customRightSpan}
                                  onChange={(e) => setCustomRightSpan(Math.max(1, Math.min(12, parseInt(e.target.value) || 1)))}
                                  className="w-full text-center px-1.5 py-1 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                                />
                              </div>
                            </div>
                            <div className="text-[9px] text-slate-400 dark:text-slate-550 text-center select-none pt-1">
                              *ផលបូកសរុបគួរតែស្មើនឹង ១២ (ឧទាហរណ៍ ៥ + ២ + ៥) ដើម្បីឱ្យស៊ីគ្នាល្អ
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Margins Inputs */}
                      <div className="space-y-2">
                        <span className="font-bold block text-slate-755 dark:text-slate-300">គម្លាតគែមក្រដាស (Margins)៖</span>
                        <div className="grid grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[10px] text-slate-550 text-center mb-1">ឆ្វេង (Left)</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={marginLeft}
                              onChange={(e) => setMarginLeft(parseFloat(e.target.value) || 0)}
                              className="w-full text-center px-1 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-550 text-center mb-1">ស្ដាំ (Right)</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={marginRight}
                              onChange={(e) => setMarginRight(parseFloat(e.target.value) || 0)}
                              className="w-full text-center px-1 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-550 text-center mb-1">លើ (Top)</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={marginTop}
                              onChange={(e) => setMarginTop(parseFloat(e.target.value) || 0)}
                              className="w-full text-center px-1 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-550 text-center mb-1">ក្រោម (Bottom)</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={marginBottom}
                              onChange={(e) => setMarginBottom(parseFloat(e.target.value) || 0)}
                              className="w-full text-center px-1 py-1 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>



                  {/* Font & Font Size Configurations */}
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Sparkles className="w-4 h-4 text-indigo-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">កំណត់ពុម្ពអក្សរ និងទំហំ (Typography)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-xs">

                      {/* Header Font and Size */}
                      <div className="space-y-2">
                        <label className="font-bold text-slate-700 dark:text-slate-300">ពុម្ពអក្សរក្បាលលើ (Header Font)៖</label>
                        <select
                          value={headerFont}
                          onChange={(e) => setHeaderFont(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-750 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                        >
                          {AVAILABLE_FONTS.map(f => (
                            <option key={f.id} value={f.id} className="bg-white text-black dark:bg-slate-900 dark:text-white">{f.name}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-2">
                        <label className="font-bold text-slate-700 dark:text-slate-300">ទំហំក្បាលលើ (Header Size)៖</label>
                        <select
                          value={headerFontSize}
                          onChange={(e) => setHeaderFontSize(Number(e.target.value))}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-755 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                        >
                          {FONT_SIZES.map(sz => (
                            <option key={sz} value={sz} className="bg-white text-black dark:bg-slate-900 dark:text-white">{sz} pt</option>
                          ))}
                        </select>
                      </div>

                      {/* Body Font and Size */}
                      <div className="space-y-2 col-span-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">ពុម្ពអក្សរវិញ្ញាសា (Exam Body Font)៖</label>
                        <select
                          value={bodyFont}
                          onChange={(e) => setBodyFont(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-755 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                        >
                          {AVAILABLE_FONTS.map(f => (
                            <option key={f.id} value={f.id} className="bg-white text-black dark:bg-slate-900 dark:text-white">{f.name}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-2 col-span-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">ទំហំអក្សរវិញ្ញាសា (Body Size)៖</label>
                        <select
                          value={bodyFontSize}
                          onChange={(e) => setBodyFontSize(Number(e.target.value))}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-755 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl font-medium focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer"
                        >
                          {FONT_SIZES.map(sz => (
                            <option key={sz} value={sz} className="bg-white text-black dark:bg-slate-900 dark:text-white">{sz} pt</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>


                {/* Right page visual preview panel */}
                <div className="lg:col-span-7 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs font-black text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-slate-450" />
                      <span>ផ្ទាំងឯកសារមើលជាមុន (A4 Print Layout Preview)</span>
                    </span>
                    <span className="text-[10px] font-medium text-slate-400">សន្លឹកកិច្ចការនឹងព្រីនចេញទម្រង់ដូចគ្នាទាំងស្រុងនេះ</span>
                  </div>

                  {/* Standard A4 Styled Document Mock Card */}
                  <div 
                    style={{
                      paddingTop: `${marginTop}${marginUnit}`,
                      paddingBottom: `${marginBottom}${marginUnit}`,
                      paddingLeft: `${marginLeft}${marginUnit}`,
                      paddingRight: `${marginRight}${marginUnit}`,
                    }}
                    className="bg-white text-black rounded-2xl border border-slate-200 shadow-lg min-h-[500px] overflow-y-auto max-h-[60vh] custom-scrollbar text-[11px] sm:text-[12px] leading-relaxed select-text font-serif"
                  >
                    {/* Live preview header columns identical to actual layout */}
                    <div className="grid grid-cols-12 gap-1 pb-4">
                      {/* Left Block */}
                      <div className={`${layoutWidths.left.className} flex flex-col gap-1.5 text-left font-black text-slate-950 font-sans leading-snug`} style={{ ...headerInlineStyle, ...layoutWidths.left.style }}>
                        <div className="truncate">មណ្ឌលប្រឡង៖ {renderDotField(examCenter, '.....................................................')}</div>
                        <div className="truncate">លេខបន្ទប់៖ {renderDotField(roomNumber, '..................')}</div>
                        <div className="truncate">វិញ្ញាសា៖ {renderDotField(subjectName, '.....................................')}</div>
                        <div className="truncate">លេខតុ៖ {renderDotField(deskNumber, '..................')}</div>
                      </div>

                      {/* Middle Logo block */}
                      <div className={`${layoutWidths.center.className} flex flex-col items-center justify-start text-center`} style={{ ...headerInlineStyle, ...layoutWidths.center.style }}>
                        <div className="w-12 h-12 mb-1 flex items-center justify-center">
                          {customLogo ? (
                            <img
                              src={customLogo}
                              alt="Custom Logo"
                              className="w-12 h-12 object-contain pointer-events-none mx-auto"
                            />
                          ) : !imgSrc ? null : imageFailed ? (
                            <SovannaphumiLogoSVG />
                          ) : (
                            <img
                              src={imgSrc}
                              alt="School Logo"
                              className="w-12 h-12 object-contain pointer-events-none mx-auto"
                              onError={() => {
                                if (imgSrc !== DEFAULT_MOEYS_LOGO_URL) {
                                  setImgSrc(DEFAULT_MOEYS_LOGO_URL);
                                } else {
                                  setImageFailed(true);
                                }
                              }}
                            />
                          )}
                        </div>
                        <div className="font-black text-[9px] text-slate-900 leading-tight font-sans tracking-wide truncate max-w-full">{logoText1}</div>
                        {headerLayout !== '5-1-6' && (
                          <div className="text-[8px] font-semibold text-slate-800 leading-tight tracking-tight mt-0.5 truncate max-w-full">{logoText2}</div>
                        )}
                      </div>

                      {/* Right Block */}
                      <div className={`${layoutWidths.right.className} flex items-start justify-between gap-1.5 text-left font-black text-slate-950 pl-2 leading-snug font-sans`} style={{ ...headerInlineStyle, ...layoutWidths.right.style }}>
                        <div className="flex-1 flex flex-col gap-1.5 min-w-0 font-sans">
                          <div className="flex justify-between items-center w-full truncate">
                            <span>ប្រឡង៖ {renderDotField(examName, '..................')}</span>
                            <span>ថ្នាក់ទី៖ {renderDotField(gradeNumber, '...............')}</span>
                          </div>
                          <div className="truncate">សម័យប្រឡង៖ {renderDotField(examSession, '......../......../........')}</div>
                          <div className="truncate">រយៈពេល៖ {renderDotField(durationTime, '................ នាទី')} <span className="font-black text-[9px]">({totalScore || '...... ពិន្ទុ'})</span></div>
                        </div>

                        {/* Score Oval Place */}
                        <div className="border-double border-[3px] border-slate-900 rounded-[50%/50%] w-[84px] h-[64px] flex flex-col items-center justify-center shrink-0 self-end mt-4 p-1 translate-y-3" title="រង្វង់សម្រាប់ដាក់ពិន្ទុ">
                          <div className="border-t border-dashed border-slate-700 w-[55px] my-auto"></div>
                        </div>
                      </div>
                    </div>

                    {/* Separator exact border double black line */}
                    <div className="border-b-4 border-double border-black my-2"></div>

                    {/* Visual Preview Header title */}
                    <div className="text-center mb-4" style={bodyInlineStyle}>
                      <div className="font-black text-slate-900 uppercase tracking-wider text-[11px] sm:text-xs font-sans">
                        សន្លឹកកិច្ចការវិញ្ញាសា
                      </div>
                      <div className="text-[10px] sm:text-[10.5px] font-black text-slate-700 dark:text-slate-300 mt-1">
                        សេចក្តីណែនាំ៖ ចូរគូសរង្វង់លើចម្លើយត្រឹមត្រូវតែមួយគត់
                      </div>
                      <div className="text-[8.5px] sm:text-[9px] text-red-700 dark:text-red-400 font-medium leading-relaxed text-center italic mt-1.5 block">
                        (បម្រាម៖ បេក្ខជនណាមើលសំណៅឯកសារ ចម្លងគ្នា មើលគ្នា មិនធ្វើតាមបទបញ្ជាផ្ទៃក្នុងអនុរក្សនឹងត្រូវបានពិន្ទុសូន្យ។)
                      </div>
                    </div>

                    {/* Preview list of questions */}
                    <div className="space-y-4 text-slate-900 mt-2 font-sans text-black" style={bodyInlineStyle}>
                      {cards.filter(c => c.question).map((card, qIdx) => (
                        <div key={card.id}>
                          <div className="font-bold text-slate-800 flex items-start gap-1">
                            <span className="shrink-0 font-black">សំណួរទី {qIdx + 1}៖</span>
                            <span><FormulaRenderer text={card.question?.text || ''} /></span>
                          </div>
                          
                          <div className={`mt-2 pl-4 grid gap-x-4 gap-y-1 ${optionsLayout === 'inline' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                            {card.question?.options.map((opt, oIdx) => {
                              const isCorrectIdx = oIdx === card.question?.correctIndex;
                              return (
                                <div 
                                  key={oIdx} 
                                  className={`flex items-start gap-1.5 py-1 px-2.5 rounded-lg ${
                                    highlightKey && isCorrectIdx 
                                      ? 'answer-key-correct-box bg-[#F0FDF4] text-[#14532D] font-bold border-2 border-[#15803D]' 
                                      : 'text-slate-700'
                                  }`}
                                >
                                  <span className="font-black shrink-0">{getOptionPrefix(oIdx)}.</span>
                                  <span><FormulaRenderer text={opt} /></span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      {cards.filter(c => c.question).length === 0 && (
                        <div className="text-center py-8 italic text-slate-400">
                          មិនទាន់បង្កើតសំណួរក្នុងមេរៀនសកម្មនេះនៅឡើយទេ
                        </div>
                      )}
                    </div>

                    {/* Helpful tip box for print output */}
                    {cards.filter(c => c.question).length > 0 && (
                      <div className="mt-6 p-3.5 bg-amber-50/70 dark:bg-amber-950/25 border border-dashed border-amber-200 dark:border-amber-900/30 rounded-xl flex items-start gap-2 text-[10.5px] leading-relaxed text-amber-800 dark:text-amber-300 font-medium">
                        <span className="text-xs shrink-0 select-none">💡</span>
                        <div>
                          <strong className="font-bold text-amber-900 dark:text-amber-200">គន្លឹះបោះពុម្ពជា PDF៖</strong> ដើម្បីលុបអាសយដ្ឋានក្បាល/បាតគេហទំព័រ និងកាលបរិច្ឆេទដែលកម្មវិធីរុករក (Browser) បន្ថែមដោយស្វ័យប្រវត្តិចេញ សូមដោះធីក (Uncheck) <span className="font-extrabold underline decoration-amber-400">"Headers and footers"</span> នៅក្នុងផ្នែក More Settings នៃផ្ទាំង Print Window របស់លោកអ្នក។
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Modal Actions Footer */}
              <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row items-center justify-between gap-4 shrink-0">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 rounded-xl border border-indigo-100 dark:border-indigo-900/30 pr-3 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>សំណួរសរុប៖ {cards.filter(c => c.question).length} សំណួរ</span>
                  </span>

                  <label className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl cursor-pointer select-none transition-all hover:bg-emerald-100/50 dark:hover:bg-emerald-900/30">
                    <input
                      type="checkbox"
                      checked={highlightKey}
                      onChange={(e) => setHighlightKey(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 bg-white dark:bg-slate-900 border-slate-300 rounded focus:ring-emerald-500 cursor-pointer"
                    />
                    <span className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                      បង្ហាញចម្លើយ (ទាំងសំណួរនិងចម្លើយ)
                    </span>
                  </label>
                </div>
                
                <div className="flex flex-wrap items-center justify-end gap-3 w-full xl:w-auto">
                  <button
                    type="button"
                    onClick={() => setIsExportModalOpen(false)}
                    className="px-4 py-2 bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95"
                  >
                    បោះបង់
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsExportModalOpen(false);
                      setIsEditQuestionsModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold text-xs shadow-md shadow-purple-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>បង្កើតសំណួរវិញ្ញាសារ</span>
                  </button>
                  
                  <button
                    type="button"
                    onClick={exportToWord}
                    disabled={cards.filter(c => c.question).length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-md shadow-blue-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយកជា Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={exportToHtmlDoc}
                    disabled={cards.filter(c => c.question).length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-md shadow-indigo-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយកជា Word (HTML .doc)</span>
                  </button>

                  <button
                    type="button"
                    onClick={triggerPrint}
                    disabled={cards.filter(c => c.question).length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-md shadow-emerald-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>បោះពុម្ព ឬរក្សាទុកជា PDF</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Hidden layout rendered only at print-time */}
      <style>{`
        @media print {
          @page {
            size: ${pageSize};
            margin: ${marginTop}${marginUnit} ${marginRight}${marginUnit} ${marginBottom}${marginUnit} ${marginLeft}${marginUnit} !important;
          }
        }
      `}</style>
      <div className="hidden print:block printable-sheet bg-white text-black p-0 font-sans w-full max-w-4xl mx-auto min-h-screen text-[12px] sm:text-[13px] leading-relaxed select-text">
        <div className="grid grid-cols-12 gap-2 w-full text-black">
          {/* Left Column */}
          <div className={`${layoutWidths.left.className} flex flex-col justify-start text-left font-black gap-2 mt-2`} style={{ ...headerInlineStyle, ...layoutWidths.left.style }}>
            <div>មណ្ឌលប្រឡង៖ {renderDotField(examCenter, '.....................................................')}</div>
            <div>លេខបន្ទប់៖ {renderDotField(roomNumber, '..................')}</div>
            <div>វិញ្ញាសា៖ {renderDotField(subjectName, '.....................................')}</div>
            <div>លេខតុ៖ {renderDotField(deskNumber, '..................')}</div>
          </div>
          
          {/* Middle Column (Logo and school titles) */}
          <div className={`${layoutWidths.center.className} flex flex-col items-center text-center justify-start`} style={{ ...headerInlineStyle, ...layoutWidths.center.style }}>
            <div className="mb-2">
              {customLogo ? (
                <img 
                  src={customLogo} 
                  alt="Custom Logo" 
                  className="w-16 h-16 object-contain pointer-events-none mx-auto"
                />
              ) : !imgSrc ? null : imageFailed ? (
                <SovannaphumiLogoSVG />
              ) : (
                <img 
                  src={imgSrc} 
                  alt="School Logo" 
                  className="w-16 h-16 object-contain pointer-events-none mx-auto"
                  onError={() => {
                    if (imgSrc !== DEFAULT_MOEYS_LOGO_URL) {
                      setImgSrc(DEFAULT_MOEYS_LOGO_URL);
                    } else {
                      setImageFailed(true);
                    }
                  }}
                />
              )}
            </div>
            <div className="font-black text-xs text-slate-900 leading-tight tracking-wide font-sans truncate max-w-full">{logoText1}</div>
            {headerLayout !== '5-1-6' && (
              <div className="text-[10px] font-medium text-slate-800 leading-tight mt-0.5 truncate max-w-full">{logoText2}</div>
            )}
          </div>
          
          {/* Right Column */}
          <div className={`${layoutWidths.right.className} flex items-start justify-between gap-1.5 mt-[6px] pl-4`} style={{ ...headerInlineStyle, ...layoutWidths.right.style }}>
            <div className="flex-1 flex flex-col justify-start text-left font-black gap-2 min-w-0">
              <div className="flex justify-between items-center w-full">
                <span>ប្រឡង៖ {renderDotField(examName, '..................')}</span>
                <span>ថ្នាក់ទី៖ {renderDotField(gradeNumber, '...............')}</span>
              </div>
              <div className="truncate">សម័យប្រឡង៖ {renderDotField(examSession, '......../......../........')}</div>
              <div className="truncate">រយៈពេល៖ {renderDotField(durationTime, '................ នាទី')} <span className="font-medium">({totalScore || '...... ពិន្ទុ'})</span></div>
            </div>

            {/* Score Oval Place */}
            <div className="border-double border-[3px] border-black rounded-[50%/50%] w-[88px] h-[66px] flex flex-col items-center justify-center shrink-0 self-end mt-4 p-1 translate-y-3" title="រង្វង់សម្រាប់ដាក់ពិន្ទុ">
              <div className="border-t border-dashed border-black w-[58px] my-auto"></div>
            </div>
          </div>
        </div>
        
        {/* Horizontal separator */}
        <div className="border-b-4 border-double border-black my-4 w-full"></div>
        
        {/* Document Body */}
        <div className="text-center mb-6" style={bodyInlineStyle}>
          <div className="font-black text-[13px] tracking-wider uppercase text-slate-900">
            សន្លឹកកិច្ចការវិញ្ញាសា
          </div>
          <div className="text-[11.5px] font-black text-slate-800 mt-1.5">
            សេចក្តីណែនាំ៖ ចូរគូសរង្វង់លើចម្លើយត្រឹមត្រូវតែមួយគត់
          </div>
          <div className="text-[9.5px] text-red-800 font-medium leading-relaxed text-center italic mt-2 block">
            (បម្រាម៖ បេក្ខជនណាមើលសំណៅឯកសារ ចម្លងគ្នា មើលគ្នា មិនធ្វើតាមបទបញ្ជាផ្ទៃក្នុងអនុរក្សនឹងត្រូវបានពិន្ទុសូន្យ។)
          </div>
        </div>
        
        <div className="space-y-6 text-black mt-4" style={bodyInlineStyle}>
          {cards.filter(c => c.question).map((card, qIdx) => (
            <div key={card.id} className="break-inside-avoid">
              <div className="font-black text-slate-950 flex items-start gap-1">
                <span className="shrink-0">សំណួរទី {qIdx + 1}៖</span>
                <span className="leading-relaxed"><FormulaRenderer text={card.question?.text || ''} /></span>
              </div>
              
              <div className={`mt-3 pl-4 ${optionsLayout === 'inline' ? 'grid grid-cols-2 gap-x-6 gap-y-2' : 'space-y-2'}`}>
                {card.question?.options.map((opt, oIdx) => {
                  const isCorrectIdx = oIdx === card.question?.correctIndex;
                  return (
                    <div 
                      key={oIdx} 
                      className={`flex items-start gap-2.5 py-1.5 px-2.5 rounded-lg ${
                        highlightKey && isCorrectIdx 
                          ? 'answer-key-correct-box bg-[#F0FDF4] text-[#14532D] font-bold border-2 border-[#15803D]' 
                          : ''
                      }`}
                    >
                      <span className="font-black shrink-0">{getOptionPrefix(oIdx)}.</span>
                      <span className="leading-relaxed"><FormulaRenderer text={opt} /></span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>

    {/* Fullscreen Question & Answer Modal with High-Contrast Light (Default) & Dark Mode */}
    {activeCard && !activeCard.isRevealed && typeof document !== 'undefined' && createPortal(
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`fixed inset-0 z-[9999] flex flex-col justify-between overflow-y-auto p-4 sm:p-6 md:p-10 select-none custom-scrollbar transition-colors duration-300 ${
            fullScreenDarkMode
              ? 'bg-[#0F172A] text-[#FFFFFF]'
              : 'bg-[#FFFFFF] text-[#111827]'
          }`}
        >
          {/* Top Navigation & Status Bar */}
          <div
            className={`w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b pb-4 shrink-0 transition-colors duration-300 ${
              fullScreenDarkMode ? 'border-[#334155]' : 'border-[#E2E8F0]'
            }`}
          >
            {/* Left: Card badge & metadata */}
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <motion.div 
                initial={{ scale: 0.8, rotate: -5 }}
                animate={{ scale: 1, rotate: 0 }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-indigo-600 border border-indigo-400/40 text-white flex items-center justify-center font-black text-2xl sm:text-3xl shadow-xl shadow-indigo-600/25 shrink-0"
              >
                {activeCard.number}
              </motion.div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[11px] sm:text-xs uppercase tracking-widest font-black ${
                    fullScreenDarkMode ? 'text-indigo-300' : 'text-indigo-700'
                  }`}>
                    សន្លឹកប័ណ្ណសំណួរលេខ {activeCard.number}
                  </span>
                  <span className={`text-[10px] sm:text-xs font-black px-2.5 py-0.5 rounded-full border ${
                    activeCard.question?.questionType === 'pisa'
                      ? fullScreenDarkMode
                        ? 'text-indigo-200 bg-indigo-950/70 border-indigo-500/50'
                        : 'text-indigo-800 bg-indigo-50 border-indigo-200'
                      : fullScreenDarkMode
                        ? 'text-amber-200 bg-amber-950/70 border-amber-500/50'
                        : 'text-amber-900 bg-amber-50 border-amber-200'
                  }`}>
                    {activeCard.question?.questionType === 'pisa' ? '🎯 តេស្ត PISA' : '📚 មេរៀនទូទៅ'}
                  </span>
                </div>
                <h3 className={`text-base sm:text-xl font-black tracking-tight ${
                  fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                }`}>
                  ផ្ទាំងសំណួរ និងចម្លើយពេញអេក្រង់
                </h3>
              </div>

              {/* Selected Student Tag if present */}
              {selectedStudent && (
                <div className={`hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                  fullScreenDarkMode
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-amber-50 border-amber-300 text-[#111827]'
                }`}>
                  <span className={`text-xs font-semibold ${
                    fullScreenDarkMode ? 'text-amber-300' : 'text-amber-800'
                  }`}>សិស្សឆ្លើយ៖</span>
                  <span className="text-sm font-black">{selectedStudent.name}</span>
                  {selectedStudent.emoji && <span className="text-base">{selectedStudent.emoji}</span>}
                </div>
              )}
            </div>

            {/* Right: Big Timer, iPhone-Style Light/Dark Toggle, Sound Toggle, and Close Button */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 ml-auto">
              {/* High Visibility Jumping Countdown Timer */}
              <div className={`flex flex-col items-end px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl border transition-all ${
                timeLeft <= 5
                  ? fullScreenDarkMode
                    ? 'bg-red-500/20 border-red-500 text-red-200 shadow-lg shadow-red-500/30 animate-pulse'
                    : 'bg-red-50 border-red-400 text-red-700 shadow-md shadow-red-500/15 animate-pulse'
                  : fullScreenDarkMode
                    ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827]'
              }`}>
                <div className="flex items-center gap-2">
                  <Timer className={`w-5 h-5 sm:w-6 sm:h-6 ${
                    timeLeft <= 5
                      ? fullScreenDarkMode ? 'text-red-400 animate-spin' : 'text-red-600 animate-spin'
                      : fullScreenDarkMode ? 'text-indigo-400' : 'text-indigo-600'
                  }`} />
                  <span className={`text-xs sm:text-sm font-bold ${
                    fullScreenDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}>
                    នៅសល់៖
                  </span>
                  <motion.span
                    key={timeLeft}
                    initial={{ scale: 1.25, y: -2 }}
                    animate={{ scale: 1, y: 0 }}
                    className={`text-2xl sm:text-3xl md:text-4xl font-black font-mono tracking-tight ${
                      timeLeft <= 5
                        ? fullScreenDarkMode ? 'text-red-400' : 'text-red-600'
                        : fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                    }`}
                  >
                    {timeLeft}
                  </motion.span>
                  <span className={`text-xs font-bold ${
                    fullScreenDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}>វិនាទី</span>
                </div>
                <div className={`w-32 sm:w-44 h-1.5 rounded-full overflow-hidden mt-1 ${
                  fullScreenDarkMode ? 'bg-slate-700' : 'bg-slate-200'
                }`}>
                  <motion.div 
                    initial={{ width: '100%' }}
                    animate={{ width: `${Math.min(100, Math.max(0, (timeLeft / questionTimerLimit) * 100))}%` }}
                    className={`h-full transition-all duration-300 ${
                      timeLeft <= 5 ? 'bg-red-500' : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
                    }`}
                  />
                </div>
                <div className="flex items-center gap-1 mt-1">
                  <button
                    type="button"
                    onClick={() => setTimeLeft(prev => prev + 10)}
                    className={`px-1.5 py-0.5 border text-[9px] font-bold rounded cursor-pointer transition-all active:scale-90 ${
                      fullScreenDarkMode
                        ? 'bg-indigo-500/30 hover:bg-indigo-500/50 border-indigo-400/40 text-indigo-100'
                        : 'bg-indigo-100 hover:bg-indigo-200 border-indigo-200 text-indigo-800'
                    }`}
                    title="បន្ថែម ១០វិនាទី"
                  >
                    +10s
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeLeft(prev => Math.max(1, prev - 5))}
                    className={`px-1.5 py-0.5 border text-[9px] font-bold rounded cursor-pointer transition-all active:scale-90 ${
                      fullScreenDarkMode
                        ? 'bg-rose-500/30 hover:bg-rose-500/50 border-rose-400/40 text-rose-100'
                        : 'bg-rose-100 hover:bg-rose-200 border-rose-200 text-rose-800'
                    }`}
                    title="បន្ថយ ៥វិនាទី"
                  >
                    -5s
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSetTimerModalOpen(true)}
                    className={`px-1.5 py-0.5 border text-[9px] font-bold rounded cursor-pointer transition-all active:scale-90 ${
                      fullScreenDarkMode
                        ? 'bg-sky-500/30 hover:bg-sky-500/50 border-sky-400/40 text-sky-100'
                        : 'bg-sky-100 hover:bg-sky-200 border-sky-200 text-sky-800'
                    }`}
                    title="កំណត់ពេលដើមសំណួរ"
                  >
                    ⚙️ {questionTimerLimit}s
                  </button>
                </div>
              </div>

              {/* iPhone-Style Light / Dark Mode Pill Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={fullScreenDarkMode}
                aria-label={fullScreenDarkMode ? 'Dark Mode On — Switch to Light Mode' : 'Light Mode On — Switch to Dark Mode'}
                onClick={toggleFullScreenDarkMode}
                title={fullScreenDarkMode ? 'ប្ដូរទៅផ្ទៃភ្លឺ (Light Mode)' : 'ប្ដូរទៅផ្ទៃងងឹត (Dark Mode)'}
                className={`relative inline-flex items-center w-[62px] h-8 sm:w-[68px] sm:h-9 rounded-full p-1 border transition-colors duration-300 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  fullScreenDarkMode
                    ? 'bg-indigo-600 border-indigo-400/60 shadow-inner'
                    : 'bg-slate-200 border-slate-300 shadow-inner'
                }`}
              >
                <span className="absolute left-2 flex items-center justify-center pointer-events-none">
                  <Sun className={`w-3.5 h-3.5 transition-opacity duration-200 ${fullScreenDarkMode ? 'text-indigo-200/75 opacity-80' : 'opacity-0'}`} />
                </span>
                <span className="absolute right-2 flex items-center justify-center pointer-events-none">
                  <Moon className={`w-3.5 h-3.5 transition-opacity duration-200 ${fullScreenDarkMode ? 'opacity-0' : 'text-slate-500 opacity-85'}`} />
                </span>
                <span
                  className={`relative z-10 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white shadow-md flex items-center justify-center transition-transform duration-300 ease-out ${
                    fullScreenDarkMode ? 'translate-x-[28px] sm:translate-x-[30px]' : 'translate-x-0'
                  }`}
                >
                  {fullScreenDarkMode ? (
                    <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-700" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500" />
                  )}
                </span>
              </button>

              {/* Sound Toggle */}
              <button
                type="button"
                onClick={() => setSoundEnabled(prev => !prev)}
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                  soundEnabled
                    ? fullScreenDarkMode
                      ? 'bg-[#1E293B] hover:bg-slate-700 border-[#334155] text-[#FFFFFF]'
                      : 'bg-[#F8FAFC] hover:bg-slate-200/80 border-[#E2E8F0] text-[#111827]'
                    : fullScreenDarkMode
                      ? 'bg-red-950/60 border-red-500/40 text-red-400'
                      : 'bg-red-50 border-red-300 text-red-600'
                }`}
                title={soundEnabled ? 'បិទសំឡេង' : 'បើកសំឡេង'}
              >
                {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={handleCloseModal}
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-sm shrink-0 ${
                  fullScreenDarkMode
                    ? 'bg-[#1E293B] hover:bg-red-600 hover:border-red-500 border-[#334155] text-[#FFFFFF]'
                    : 'bg-[#F8FAFC] hover:bg-red-600 hover:border-red-600 border-[#E2E8F0] text-[#111827] hover:text-white'
                }`}
                title="បិទ (Esc)"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>
          </div>

          {/* Center Content: Huge Clear Question + Large Clear Options */}
          <div className="w-full max-w-5xl mx-auto my-auto py-6 sm:py-8 flex flex-col justify-center flex-1">
            {/* Question Box */}
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className={`relative w-full rounded-3xl sm:rounded-[2.5rem] border-2 p-6 sm:p-10 md:p-14 flex flex-col items-center justify-center text-center mb-6 sm:mb-8 transition-colors duration-300 ${
                fullScreenDarkMode
                  ? 'bg-[#1E293B] border-[#334155] shadow-2xl shadow-black/40'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] shadow-lg shadow-slate-200/70'
              }`}
            >
              <div className="absolute inset-0 rounded-3xl sm:rounded-[2.5rem] overflow-hidden pointer-events-none">
                <HelpCircle className={`absolute -top-10 -right-10 w-48 h-48 sm:w-64 sm:h-64 rotate-12 ${
                  fullScreenDarkMode ? 'text-white/5' : 'text-slate-900/[0.04]'
                }`} />
              </div>

              <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-5 relative z-30">
                <div className="hidden sm:block sm:w-48" />

                <span
                  className={`mx-auto text-xs uppercase tracking-widest border px-3.5 py-1 rounded-full ${
                    fullScreenDarkMode
                      ? 'text-indigo-200 bg-indigo-500/20 border-indigo-400/40'
                      : 'text-indigo-800 bg-indigo-50 border-indigo-200'
                  }`}
                  style={{ fontFamily: activeQuizFont.fontFamily, fontWeight: activeQuizFont.questionWeight }}
                >
                  សំណួរលេខ {activeCard.number}
                </span>

                {/* Font Selector Dropdown */}
                <div
                  ref={quizFontDropdownRef}
                  className="relative sm:w-48 flex justify-end mx-auto sm:mx-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setIsQuizFontDropdownOpen(prev => !prev)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer shadow-sm max-w-full ${
                      fullScreenDarkMode
                        ? 'bg-[#0F172A] hover:bg-slate-800 border-[#334155] hover:border-indigo-400 text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] hover:bg-slate-50 border-[#E2E8F0] hover:border-indigo-400 text-[#111827]'
                    }`}
                    title="ប្ដូរពុម្ពអក្សរខ្មែរ (អង់គ្លេស/លេខ/រូបមន្ត៖ Times New Roman)"
                  >
                    <Type className={`w-3.5 h-3.5 shrink-0 ${fullScreenDarkMode ? 'text-indigo-300' : 'text-indigo-600'}`} />
                    <span className="truncate font-medium" style={{ fontFamily: activeQuizFont.fontFamily }}>
                      {activeQuizFont.shortLabel}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      fullScreenDarkMode ? 'text-slate-400' : 'text-slate-500'
                    } ${isQuizFontDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {isQuizFontDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.14 }}
                        className={`absolute right-0 top-full mt-2 w-64 sm:w-72 rounded-2xl border p-1.5 text-left z-50 ${
                          fullScreenDarkMode
                            ? 'bg-[#1E293B] border-[#334155] shadow-2xl shadow-black/60'
                            : 'bg-[#FFFFFF] border-[#E2E8F0] shadow-xl shadow-slate-900/15'
                        }`}
                      >
                        <div className={`px-2.5 py-1.5 border-b mb-1 ${
                          fullScreenDarkMode ? 'border-[#334155]' : 'border-[#E2E8F0]'
                        }`}>
                          <div className={`text-[11px] font-semibold ${
                            fullScreenDarkMode ? 'text-indigo-300' : 'text-indigo-700'
                          }`}>ជ្រើសរើសពុម្ពអក្សរខ្មែរ (Font)</div>
                          <div className={`text-[10px] ${
                            fullScreenDarkMode ? 'text-slate-300' : 'text-slate-500'
                          }`} style={{ fontFamily: "'Times New Roman', serif" }}>
                            English, 0-9 & Formula: Times New Roman
                          </div>
                        </div>

                        <div className="space-y-0.5 max-h-72 overflow-y-auto custom-scrollbar">
                          {QUIZ_DISPLAY_FONTS.map((fontOpt) => {
                            const isSelected = fontOpt.id === activeQuizFont.id;
                            return (
                              <button
                                key={fontOpt.id}
                                type="button"
                                onClick={() => handleSelectQuizDisplayFont(fontOpt.id)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                                    : fullScreenDarkMode
                                      ? 'text-[#FFFFFF] hover:bg-slate-700/70'
                                      : 'text-[#111827] hover:bg-slate-100'
                                }`}
                              >
                                <div className="flex flex-col min-w-0">
                                  <span
                                    className="text-sm truncate leading-snug"
                                    style={{
                                      fontFamily: fontOpt.fontFamily,
                                      fontWeight: fontOpt.questionWeight
                                    }}
                                  >
                                    {fontOpt.label}
                                  </span>
                                  <span
                                    className={`text-[11px] truncate ${
                                      isSelected
                                        ? 'text-indigo-100'
                                        : fullScreenDarkMode ? 'text-slate-300' : 'text-slate-500'
                                    }`}
                                    style={{
                                      fontFamily: fontOpt.fontFamily,
                                      fontWeight: fontOpt.optionWeight
                                    }}
                                  >
                                    សំណួរខ្មែរ • ABC 123 (x² + y)
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {fontOpt.badge && (
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                                      isSelected
                                        ? 'bg-white/20 text-white'
                                        : fullScreenDarkMode
                                          ? 'bg-slate-700 text-indigo-200'
                                          : 'bg-slate-100 text-indigo-700'
                                    }`}>
                                      {fontOpt.badge}
                                    </span>
                                  )}
                                  {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <h2
                className={`relative z-10 text-2xl sm:text-3xl md:text-4xl lg:text-5xl leading-relaxed md:leading-relaxed max-w-4xl break-words whitespace-normal word-break-break-word ${
                  fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                }`}
                style={{
                  fontFamily: activeQuizFont.fontFamily,
                  fontWeight: activeQuizFont.questionWeight
                }}
              >
                <FormulaRenderer text={activeCard.question?.text || ''} />
              </h2>
            </motion.div>

            {/* Options Grid (Huge, high contrast buttons) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6">
              {shuffledOptions.map((option, idx) => {
                const isSelectedCorrect = idx === correctIndex && showResult !== null;
                const isSelectedWrong = showResult === 'wrong' && idx !== correctIndex;
                const optionLetter = String.fromCharCode(65 + idx);

                return (
                  <motion.button
                    key={idx}
                    whileHover={showResult === null ? { scale: 1.02, y: -2 } : {}}
                    whileTap={showResult === null ? { scale: 0.98 } : {}}
                    onClick={() => handleAnswer(idx)}
                    disabled={showResult !== null}
                    className={`relative p-5 sm:p-6 md:p-7 rounded-2xl sm:rounded-3xl border-2 text-left transition-all group overflow-hidden cursor-pointer flex items-center gap-4 sm:gap-6 ${
                      showResult === null
                        ? fullScreenDarkMode
                          ? 'bg-[#1E293B] hover:bg-indigo-950/90 border-[#334155] hover:border-indigo-400 shadow-lg hover:shadow-2xl hover:shadow-indigo-500/20 text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] hover:bg-indigo-50/70 border-[#E2E8F0] hover:border-indigo-500 shadow-md hover:shadow-xl hover:shadow-indigo-500/10 text-[#111827]'
                        : isSelectedCorrect
                          ? fullScreenDarkMode
                            ? 'bg-emerald-900/50 border-emerald-400 text-[#FFFFFF] shadow-2xl shadow-emerald-500/25 scale-[1.02] ring-4 ring-emerald-500/30'
                            : 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-xl shadow-emerald-500/15 scale-[1.02] ring-4 ring-emerald-500/20'
                          : isSelectedWrong
                            ? fullScreenDarkMode
                              ? 'bg-red-950/40 border-red-500/40 opacity-50 text-slate-300'
                              : 'bg-red-50/60 border-red-200 opacity-55 text-slate-600'
                            : fullScreenDarkMode
                              ? 'bg-[#1E293B]/60 border-[#334155] opacity-40 text-slate-400'
                              : 'bg-slate-100 border-[#E2E8F0] opacity-50 text-slate-500'
                    }`}
                  >
                    {/* Option Letter Badge */}
                    <span
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl font-bold text-xl sm:text-2xl flex items-center justify-center shrink-0 shadow-md transition-all ${
                        isSelectedCorrect
                          ? 'bg-emerald-600 text-white ring-4 ring-emerald-400/35'
                          : showResult !== null
                            ? fullScreenDarkMode
                              ? 'bg-slate-800 text-slate-400'
                              : 'bg-slate-200 text-slate-600'
                            : 'bg-indigo-600 group-hover:bg-indigo-500 text-white group-hover:ring-4 group-hover:ring-indigo-400/30'
                      }`}
                      style={{ fontFamily: "'Times New Roman', 'Tinos', serif" }}
                    >
                      {optionLetter}
                    </span>

                    {/* Option Text with Math Formula rendering */}
                    <span
                      className={`text-lg sm:text-xl md:text-2xl tracking-tight leading-snug flex-1 break-words whitespace-normal ${
                        isSelectedCorrect
                          ? fullScreenDarkMode ? 'text-emerald-200' : 'text-emerald-950'
                          : showResult !== null
                            ? fullScreenDarkMode ? 'text-slate-300' : 'text-slate-600'
                            : fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                      }`}
                      style={{
                        fontFamily: activeQuizFont.fontFamily,
                        fontWeight: activeQuizFont.optionWeight
                      }}
                    >
                      <FormulaRenderer text={option} />
                    </span>
                  </motion.button>
                );
              })}
            </div>

            {/* Result Feedback Banner */}
            <AnimatePresence>
              {showResult && (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0, y: 20 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  className={`flex flex-col sm:flex-row items-center justify-between gap-6 p-6 sm:p-8 rounded-3xl border-2 shadow-xl ${
                    showResult === 'correct'
                      ? fullScreenDarkMode
                        ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100 shadow-emerald-500/20'
                        : 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-emerald-500/15'
                      : fullScreenDarkMode
                        ? 'bg-red-950/90 border-red-400 text-red-100 shadow-red-500/20'
                        : 'bg-red-50 border-red-400 text-red-950 shadow-red-500/15'
                  }`}
                  style={{ fontFamily: activeQuizFont.fontFamily }}
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      {showResult === 'correct' ? (
                        <CheckCircle className={`w-9 h-9 shrink-0 ${fullScreenDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                      ) : (
                        <XCircle className={`w-9 h-9 shrink-0 ${fullScreenDarkMode ? 'text-red-400' : 'text-red-600'}`} />
                      )}
                      <h4 className={`text-xl sm:text-2xl font-bold uppercase tracking-tight ${
                        fullScreenDarkMode
                          ? 'text-[#FFFFFF]'
                          : showResult === 'correct' ? 'text-emerald-950' : 'text-red-950'
                      }`}>
                        {showResult === 'correct' ? '🎉 អស្ចារ្យណាស់! ចម្លើយត្រឹមត្រូវ (+៥ ពិន្ទុ)' : '❌ គួរឲ្យសោកស្ដាយ! មិនទាន់ត្រឹមត្រូវទេ'}
                      </h4>
                    </div>

                    {showResult === 'wrong' && (
                      <div className={`flex items-start gap-2 p-3.5 rounded-2xl mt-3 max-w-2xl border ${
                        fullScreenDarkMode
                          ? 'text-red-100 bg-red-900/40 border-red-500/35'
                          : 'text-red-950 bg-[#FFFFFF] border-red-200'
                      }`}>
                        <Info className={`w-5 h-5 shrink-0 mt-0.5 ${fullScreenDarkMode ? 'text-red-300' : 'text-red-600'}`} />
                        <p className="text-sm sm:text-base" style={{ fontWeight: activeQuizFont.optionWeight }}>
                          ចម្លើយត្រឹមត្រូវគឺ៖{' '}
                          <span
                            className={`underline ${fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'}`}
                            style={{ fontWeight: activeQuizFont.questionWeight }}
                          >
                            <FormulaRenderer text={shuffledOptions[correctIndex] || ''} />
                          </span>
                        </p>
                      </div>
                    )}

                    {activeCard?.question?.explanation && (
                      <div className={`mt-3 p-4 border rounded-2xl max-w-2xl ${
                        fullScreenDarkMode
                          ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                          : 'bg-[#FFFFFF] border-[#E2E8F0] text-[#111827]'
                      }`}>
                        <div className={`text-xs font-bold uppercase mb-1 tracking-wide ${
                          fullScreenDarkMode ? 'text-indigo-300' : 'text-indigo-700'
                        }`}>
                          💡 ការពន្យល់ស្ដង់ដា (Explanation)៖
                        </div>
                        <p className="text-sm sm:text-base leading-relaxed" style={{ fontWeight: activeQuizFont.optionWeight }}>
                          <FormulaRenderer text={activeCard.question.explanation} />
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {showResult === 'correct' && (
                      <motion.div 
                        animate={{ rotate: [0, 10, -10, 0] }}
                        transition={{ repeat: Infinity, duration: 1 }}
                        className="p-4 bg-emerald-500 text-white rounded-full hidden md:block shadow-xl shadow-emerald-500/30"
                      >
                        <Trophy className="w-10 h-10 text-yellow-300" />
                      </motion.div>
                    )}

                    <button
                      type="button"
                      onClick={handleContinue}
                      className={`px-8 py-4 rounded-2xl font-black text-lg shadow-xl transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-2 ${
                        showResult === 'correct'
                          ? fullScreenDarkMode
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/30'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25'
                          : fullScreenDarkMode
                            ? 'bg-white hover:bg-slate-100 text-slate-950 shadow-white/20'
                            : 'bg-[#111827] hover:bg-slate-800 text-white shadow-slate-900/20'
                      }`}
                    >
                      <span>បន្តទៅទៀត (Enter)</span>
                      <span>➔</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom Keyboard Hint Bar */}
          <div className={`w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs border-t pt-3 shrink-0 transition-colors duration-300 ${
            fullScreenDarkMode
              ? 'text-slate-300 border-[#334155]'
              : 'text-slate-600 border-[#E2E8F0]'
          }`}>
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                fullScreenDarkMode
                  ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827] font-semibold'
              }`}>A, B, C, D</span>
              <span>ឬ</span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                fullScreenDarkMode
                  ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827] font-semibold'
              }`}>1, 2, 3, 4</span>
              <span>ដើម្បីជ្រើសរើសចម្លើយ</span>
            </div>
            <div className="flex items-center gap-3">
              <span>ចុច <kbd className={`px-1.5 py-0.5 rounded text-[11px] font-mono border ${
                fullScreenDarkMode
                  ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827] font-semibold'
              }`}>Enter</kbd> ដើម្បីបន្ត</span>
              <span>•</span>
              <span>ចុច <kbd className={`px-1.5 py-0.5 rounded text-[11px] font-mono border ${
                fullScreenDarkMode
                  ? 'bg-[#1E293B] border-[#334155] text-[#FFFFFF]'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#111827] font-semibold'
              }`}>Esc</kbd> ដើម្បីចាកចេញ</span>
            </div>
          </div>

          {/* Fullscreen Correct Answer Celebration Modal */}
          <AnimatePresence>
            {showCorrectFullScreenPopup && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className={`fixed inset-0 z-[10000] overflow-y-auto backdrop-blur-xl p-3 sm:p-6 md:p-8 flex flex-col justify-start sm:justify-center items-center ${
                  fullScreenDarkMode ? 'bg-[#0F172A]/95' : 'bg-white/95'
                }`}
              >
                <motion.div
                  initial={{ scale: 0.9, y: 20, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  exit={{ scale: 0.9, y: 20, opacity: 0 }}
                  transition={{ type: "spring", damping: 25, stiffness: 350 }}
                  className={`relative my-auto w-full max-w-3xl border-2 rounded-3xl p-5 sm:p-8 text-center ${
                    fullScreenDarkMode
                      ? 'bg-linear-to-b from-[#1E293B] via-[#1E293B] to-emerald-950/95 border-emerald-400/80 shadow-[0_0_80px_rgba(16,185,129,0.3)]'
                      : 'bg-[#FFFFFF] border-emerald-500 shadow-2xl shadow-emerald-500/15'
                  }`}
                >
                  {/* Decorative glowing backdrops */}
                  <div className="absolute -top-24 -left-24 w-72 h-72 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                  <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

                  {/* Top celebration icon */}
                  <motion.div
                    animate={{ rotate: [0, 6, -6, 0], scale: [1, 1.05, 1] }}
                    transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-linear-to-tr from-emerald-500 to-teal-400 p-1 shadow-xl shadow-emerald-500/35 mx-auto mb-4 flex items-center justify-center ring-4 ring-emerald-400/35"
                  >
                    <Trophy className="w-9 h-9 sm:w-12 sm:h-12 text-yellow-300 fill-yellow-300 drop-shadow-md" />
                  </motion.div>

                  {/* Heading 1: អក្សរធំៗ ចម្លើយរបស់អ្នកត្រឹមត្រូវ */}
                  <h1 className={`text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-snug ${
                    fullScreenDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}>
                    ចម្លើយរបស់អ្នកត្រឹមត្រូវ
                  </h1>

                  {/* Heading 2: អបអរសាទរអ្នកទទួលបាន 5 ពិន្ទុ */}
                  <div className={`mt-3 sm:mt-4 inline-flex items-center gap-2 sm:gap-2.5 px-5 sm:px-7 py-2 sm:py-2.5 rounded-full border shadow-sm ${
                    fullScreenDarkMode
                      ? 'bg-emerald-500/20 border-emerald-400/80 text-[#FFFFFF]'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  }`}>
                    <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="text-lg sm:text-2xl font-black tracking-wide">
                      អបអរសាទរអ្នកទទួលបាន 5 ពិន្ទុ
                    </span>
                    <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500 fill-amber-400 shrink-0" />
                  </div>

                  {/* Selected Student information if present */}
                  {selectedStudent && (
                    <div className={`mt-4 inline-flex items-center gap-3 px-4 py-2 rounded-2xl border ${
                      fullScreenDarkMode
                        ? 'bg-[#0F172A]/80 border-[#334155]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0]'
                    }`}>
                      {selectedStudent.avatarUrl ? (
                        <img
                          src={selectedStudent.avatarUrl}
                          alt={selectedStudent.name}
                          className="w-9 h-9 rounded-xl object-cover ring-2 ring-emerald-500"
                        />
                      ) : (
                        <span className="text-xl">{selectedStudent.emoji || '🧑‍🎓'}</span>
                      )}
                      <div className="text-left">
                        <div className={`text-[11px] font-bold ${
                          fullScreenDarkMode ? 'text-slate-300' : 'text-slate-600'
                        }`}>សិស្សឡើងឆ្លើយ៖</div>
                        <div className={`text-sm sm:text-base font-black ${
                          fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                        }`}>{selectedStudent.name}</div>
                      </div>
                      <span className="ml-1.5 px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs shadow-xs">
                        +5 ពិន្ទុ (សកម្មភាព)
                      </span>
                    </div>
                  )}

                  {/* Correct answer preview box */}
                  <div
                    className={`mt-4 max-w-2xl mx-auto px-4 py-3 rounded-xl border text-left ${
                      fullScreenDarkMode
                        ? 'bg-[#0F172A] border-emerald-500/40'
                        : 'bg-[#F8FAFC] border-emerald-300'
                    }`}
                    style={{ fontFamily: activeQuizFont.fontFamily }}
                  >
                    <div className={`text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1.5 ${
                      fullScreenDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                    }`}>
                      <CheckCircle className={`w-4 h-4 shrink-0 ${fullScreenDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                      <span>ចម្លើយត្រឹមត្រូវ (ជម្រើស {String.fromCharCode(65 + correctIndex)})៖</span>
                    </div>
                    <div
                      className={`text-sm sm:text-lg leading-relaxed break-words ${
                        fullScreenDarkMode ? 'text-[#FFFFFF]' : 'text-[#111827]'
                      }`}
                      style={{ fontWeight: activeQuizFont.optionWeight }}
                    >
                      <FormulaRenderer text={shuffledOptions[correctIndex] || ''} />
                    </div>
                    {activeCard?.question?.explanation && (
                      <div
                        className={`mt-2 pt-2 border-t text-xs sm:text-sm ${
                          fullScreenDarkMode
                            ? 'border-[#334155] text-slate-200'
                            : 'border-[#E2E8F0] text-slate-700'
                        }`}
                        style={{ fontWeight: activeQuizFont.optionWeight }}
                      >
                        <span className={`font-bold ${fullScreenDarkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>💡 ការពន្យល់៖</span>{' '}
                        <FormulaRenderer text={activeCard.question.explanation} />
                      </div>
                    )}
                  </div>

                  {/* Action buttons: Continue / Review */}
                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCorrectFullScreenPopup(false);
                        handleContinue();
                      }}
                      className={`w-full sm:w-auto px-7 sm:px-10 py-3.5 sm:py-4 rounded-2xl font-black text-base sm:text-xl shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2.5 ${
                        fullScreenDarkMode
                          ? 'bg-linear-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-emerald-500/35'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25'
                      }`}
                    >
                      <span>យល់ព្រម / បន្តបន្ទាប់ (Enter)</span>
                      <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCorrectFullScreenPopup(false)}
                      className={`w-full sm:w-auto px-5 py-3 rounded-2xl border font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                        fullScreenDarkMode
                          ? 'bg-[#0F172A] hover:bg-slate-800 border-[#334155] text-[#FFFFFF]'
                          : 'bg-[#F8FAFC] hover:bg-slate-100 border-[#E2E8F0] text-[#111827]'
                      }`}
                    >
                      ពិនិត្យផ្ទាំងសំណួរឡើងវិញ
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>,
      document.body
    )}

    {/* Question Timer Setting Modal */}
    <AnimatePresence>
      {isSetTimerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl relative overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
                  <Timer className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800 dark:text-white">កំណត់រយ:ពេលនៅសល់សំណួរ</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500">កំណត់ចំនួនវិនាទីរាប់ថយក្រោយសម្រាប់សំណួរនីមួយៗ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSetTimerModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Current Active Timer Display */}
            <div className="mb-6 p-4 rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 dark:from-indigo-950/40 dark:to-sky-950/30 border border-indigo-100 dark:border-indigo-900/50 text-center relative overflow-hidden">
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1">រយ:ពេលដែលបានកំណត់បច្ចុប្បន្ន</div>
              <div className="text-4xl font-black font-mono text-indigo-700 dark:text-indigo-300 tracking-tight">
                {questionTimerLimit} <span className="text-base font-bold text-slate-500">វិនាទី</span>
              </div>
            </div>

            {/* Quick Presets Grid */}
            <div className="mb-5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">
                ជ្រើសរើសរយ:ពេលរហ័ស (Preset Seconds)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 15, 20, 25, 30, 45, 60, 90, 120].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateTimerLimit(sec)}
                    className={`py-2 px-1 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 ${
                      questionTimerLimit === sec
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 scale-105 ring-2 ring-indigo-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {sec >= 60 ? `${sec / 60} នាទី` : `${sec} វិនាទី`}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Seconds Slider & Input */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  កំណត់វិនាទីផ្ទាល់ខ្លួន (Custom Input)
                </label>
                <span className="text-xs font-black text-indigo-600 dark:text-indigo-400">{questionTimerLimit}s</span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="5"
                  max="180"
                  step="5"
                  value={questionTimerLimit}
                  onChange={(e) => updateTimerLimit(parseInt(e.target.value, 10) || 25)}
                  className="flex-1 accent-indigo-600 cursor-pointer h-2 bg-slate-200 dark:bg-slate-700 rounded-lg"
                />
                <input
                  type="number"
                  min="5"
                  max="300"
                  value={questionTimerLimit}
                  onChange={(e) => updateTimerLimit(parseInt(e.target.value, 10) || 5)}
                  className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white font-black text-xs text-center focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
            </div>

            {/* Close / Done Button */}
            <button
              type="button"
              onClick={() => setIsSetTimerModalOpen(false)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-black text-sm shadow-lg shadow-indigo-500/20 active:scale-98 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>រក្សាទុក និងបញ្ចប់</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </>
  );
}
