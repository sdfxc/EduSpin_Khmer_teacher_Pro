import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Printer, 
  Edit3, 
  Plus, 
  Trash2, 
  Calendar, 
  FileText, 
  Check, 
  X, 
  Sparkles, 
  School, 
  Clock, 
  Save, 
  BookOpen, 
  ChevronRight,
  GraduationCap,
  Download,
  CheckCircle2,
  FileCode,
  Languages,
  Settings,
  Eye,
  Layers,
  Link as LinkIcon,
  FolderDown,
  Copy,
  Pin,
  HelpCircle,
  Sliders,
  Upload,
  Award,
  Compass,
  Cpu,
  Calculator,
  Loader2,
  Paperclip,
  Brain,
  Flame,
  Image as ImageIcon,
  Square
} from 'lucide-react';
import { formatGoogleDriveImageUrl, DEFAULT_GOOGLE_DRIVE_LOGO_LINK } from '../lib/driveUtils';
import { removeWhiteBackgroundFromDataUrl } from '../lib/imageUtils';
import { useLanguage } from '../context/LanguageContext';
import { generateQuestions, stopGenerateQuestions, FileData } from '../lib/gemini';
import { appToast } from '../lib/toast';
import { useConfirm } from '../context/ConfirmContext.tsx';
import { PREBUILT_LESSONS } from '../lib/templates';
import { Question, ClassInfo, QuizSubject } from '../types';
import FormulaRenderer, { renderFormulaToHtml, preprocessText } from './FormulaRenderer';
import ExamPaperView from './ExamPaperView';
import LessonsPanel from './lessons/LessonsPanel';
import ExternalDocumentsPanel from './external-docs/ExternalDocumentsPanel';
import { GlassLiquidOverlay } from './GlassLiquidCapsule';
import { db, safeSetDoc, safeGetDoc, safeOnSnapshot } from '../lib/firebase';
import { doc } from 'firebase/firestore';
import { safeSetItem, safeSetJSON } from '../lib/storageUtils';
import { getDeletedExamIds, markExamAsDeleted, unmarkExamAsDeleted } from '../lib/deletionRegistry';
import { 
  Document, 
  Packer, 
  Paragraph, 
  TextRun, 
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

export function stripPrefix(text: string): string {
  if (!text) return '';
  return text.trim().replace(/^[កខគឃង១២៣៤៥6789051234a-zA-Z]\s*[.\-\)៖:]\s*/, '').trim();
}

export const MOEYS_SUBJECTS = [
  { id: 'math', name: 'គណិតវិទ្យា', icon: '📐', group: 'stem' },
  { id: 'physics', name: 'រូបវិទ្យា', icon: '⚡', group: 'stem' },
  { id: 'chemistry', name: 'គីមីវិទ្យា', icon: '🧪', group: 'stem' },
  { id: 'biology', name: 'ជីវវិទ្យា', icon: '🌿', group: 'stem' },
  { id: 'earth_science', name: 'ផែនដីវិទ្យា', icon: '🌍', group: 'stem' },
  { id: 'khmer', name: 'ភាសាខ្មែរ', icon: '🇰🇭', group: 'social' },
  { id: 'essay', name: 'តែងសេចក្ដី', icon: '✍️', group: 'social' },
  { id: 'dictation', name: 'សរសេរតាមអាន', icon: '📝', group: 'social' },
  { id: 'english', name: 'ភាសាអង់គ្លេស', icon: '🇬🇧', group: 'social' },
  { id: 'french', name: 'ភាសាបារាំង', icon: '🇫🇷', group: 'social' },
  { id: 'history', name: 'ប្រវត្តិវិទ្យា', icon: '🏛️', group: 'social' },
  { id: 'geography', name: 'ភូមិវិទ្យា', icon: '🗺️', group: 'social' },
  { id: 'morality', name: 'សីលធម៌–ពលរដ្ឋវិជ្ជា', icon: '🤝', group: 'social' },
  { id: 'stem', name: 'STEM', icon: '🔬', group: 'stem' },
  { id: 'ict', name: 'កុំព្យូទ័រ / ICT', icon: '💻', group: 'stem' },
  { id: 'technology', name: 'បច្ចេកវិទ្យា', icon: '⚙️', group: 'stem' },
  { id: 'home_economics', name: 'គេហវិទ្យា', icon: '🏡', group: 'vocational' },
  { id: 'sports', name: 'អប់រំកាយ និងកីឡា', icon: '⚽', group: 'vocational' },
  { id: 'other', name: 'មុខវិជ្ជាផ្សេងៗ', icon: '📚', group: 'social' },
];

export const MOEYS_GRADES = [
  'ថ្នាក់ទី ១', 'ថ្នាក់ទី ២', 'ថ្នាក់ទី ៣', 'ថ្នាក់ទី ៤', 'ថ្នាក់ទី ៥', 'ថ្នាក់ទី ៦',
  'ថ្នាក់ទី ៧', 'ថ្នាក់ទី ៨', 'ថ្នាក់ទី ៩', 'ថ្នាក់ទី ១០', 'ថ្នាក់ទី ១១', 'ថ្នាក់ទី ១២'
];

export const QUESTION_TYPES = [
  { id: 'all_mixed', name: 'ចម្រុះទាំងអស់', desc: 'បន្សំគ្រប់ប្រភេទសំណួរ (QCM, T/F, Short, Problem, HOTS, PISA, STEM...)', icon: '✨' },
  { id: 'qcm', name: 'QCM / MCQ', desc: 'ជម្រើស 4 (A, B, C, D) ឆ្លាស់ចម្លើយត្រឹមត្រូវ', icon: '🔘' },
  { id: 'true_false', name: 'True / False', desc: 'ត្រូវ ឬ ខុស រហ័ស', icon: '⚖️' },
  { id: 'short_answer', name: 'Short Answer', desc: 'សំណួរចម្លើយខ្លីៗ ចំគោលដៅ', icon: '📝' },
  { id: 'problem_solving', name: 'Problem Solving', desc: 'លំហាត់គណនា រូបមន្ត និងដំណោះស្រាយ', icon: '🧮' },
  { id: 'application', name: 'Application & Scenario', desc: 'ការអនុវត្តជាក់ស្តែង & ជីវភាពរស់នៅ', icon: '🌱' },
  { id: 'hots', name: 'HOTS', desc: 'ការគិតកម្រិតខ្ពស់ (Higher Order Thinking)', icon: '💡' },
  { id: 'pisa', name: 'PISA-style', desc: 'ស្ដង់ដារតេស្ត PISA អន្តរជាតិ MoEYS', icon: '🎯' },
  { id: 'stem', name: 'STEM Project', desc: 'គម្រោង STEM & សមត្ថភាពអនុវត្ត', icon: '🔬' },
];

export const BLOOM_LEVELS = [
  { id: 'all', name: 'ចម្រុះ', desc: 'L1-L6', icon: '✨' },
  { id: 'remember', name: 'ចងចាំ', desc: 'Level 1', icon: '🧠' },
  { id: 'understand', name: 'យល់ដឹង', desc: 'Level 2', icon: '💡' },
  { id: 'apply', name: 'អនុវត្ត', desc: 'Level 3', icon: '⚙️' },
  { id: 'analyze', name: 'វិភាគ', desc: 'Level 4', icon: '🔍' },
  { id: 'evaluate', name: 'វាយតម្លៃ', desc: 'Level 5', icon: '⚖️' },
  { id: 'create', name: 'បង្កើតថ្មី', desc: 'Level 6', icon: '🚀' },
];

export const DIFFICULTY_LEVELS = [
  { id: 'all', name: 'ចម្រុះ (Mixed)', color: 'bg-slate-600' },
  { id: 'easy', name: 'ងាយស្រួល (Easy)', color: 'bg-emerald-600' },
  { id: 'medium', name: 'មធ្យម (Medium)', color: 'bg-amber-600' },
  { id: 'hard', name: 'ពិបាក (Hard)', color: 'bg-rose-600' },
];

export const getMimeTypeFromExtension = (filename: string): string => {
  const ext = filename.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'pdf': return 'application/pdf';
    case 'docx': return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc': return 'application/msword';
    case 'pptx': return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'ppt': return 'application/vnd.ms-powerpoint';
    case 'xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls': return 'text/csv';
    case 'csv': return 'text/csv';
    case 'txt': return 'text/plain';
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'webp': return 'image/webp';
    default: return 'application/octet-stream';
  }
};

export interface ExamQuestion {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
  questionType?: 'general' | 'pisa';
  category?: 'choice' | 'matching' | 'fill_blank' | 'theory' | 'exercise';
  explanation?: string;
  points?: number;
}

export interface ExamSubject {
  id: string;
  name: string; // e.g. "រូបវិទ្យា", "គីមីវិទ្យា", "ជីវវិទ្យា", "គណិតវិទ្យា"
  questions: ExamQuestion[];
}

export interface ExamPaper {
  id: string;
  title: string; // e.g., "វិញ្ញាសាខែវិច្ឆិកា", "វិញ្ញាសាខែតុលា", "ឆមាសទី១"
  type: 'monthly' | 'semester';
  schoolName: string;
  timeLimit: string; // e.g., "60 នាទី"
  examDate: string; // e.g., "2026-06-20"
  subjects: ExamSubject[];
  createdAt: number;
}

interface ExamsPanelProps {
  activeClassId: string;
  activeClassName: string;
  isDarkMode: boolean;
  teacher: any;
  classes?: ClassInfo[];
  onSwitchClass?: (classId: string) => void;
  activeSubjectId?: string;
  activeSubjectName?: string;
  subjects?: QuizSubject[];
  onSelectSubject?: (subjectId: string) => void;
}

const DEFAULT_PHYSICS_QUESTIONS: ExamQuestion[] = [];
const DEFAULT_CHEMISTRY_QUESTIONS: ExamQuestion[] = [];
const DEFAULT_EXAMS: ExamPaper[] = [];

export interface ExamSectionPreset {
  id: string;
  name: string;
  desc: string;
  icon: string;
  counts: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number };
  points?: { choice: number; matching: number; fill_blank: number; theory: number; exercise: number };
}

export const SECTION_PRESETS: ExamSectionPreset[] = [
  {
    id: 'moeys_standard',
    name: 'ស្តង់ដារក្រសួង MoEYS',
    desc: 'បន្សំគ្រប់ផ្នែក (QCM 5, ផ្គូផ្គង 4, បំពេញ 4, ទ្រឹស្ដី 2, លំហាត់ 2)',
    icon: '🌟',
    counts: { choice: 5, matching: 4, fill_blank: 4, theory: 2, exercise: 2 },
    points: { choice: 2, matching: 2, fill_blank: 2, theory: 2, exercise: 3 }
  },
  {
    id: 'monthly_exam',
    name: 'វិញ្ញាសាប្រចាំខែ',
    desc: 'QCM 5, ផ្គូផ្គង 2, បំពេញ 3, ទ្រឹស្ដី 2, លំហាត់ 2 (សរុប 14)',
    icon: '📅',
    counts: { choice: 5, matching: 2, fill_blank: 3, theory: 2, exercise: 2 },
    points: { choice: 2, matching: 2, fill_blank: 2, theory: 2, exercise: 3 }
  },
  {
    id: 'semester_exam',
    name: 'វិញ្ញាសាឆមាស',
    desc: 'QCM 8, ផ្គូផ្គង 4, បំពេញ 4, ទ្រឹស្ដី 4, លំហាត់ 4 (សរុប 24)',
    icon: '🎓',
    counts: { choice: 8, matching: 4, fill_blank: 4, theory: 4, exercise: 4 },
    points: { choice: 2, matching: 2, fill_blank: 2, theory: 2, exercise: 3 }
  },
  {
    id: 'pure_qcm',
    name: 'ពហុជ្រើសរើសសុទ្ធ (QCM)',
    desc: 'QCM 20 សំណួរសុទ្ធ មិនមានផ្នែកផ្សេង',
    icon: '🔘',
    counts: { choice: 20, matching: 0, fill_blank: 0, theory: 0, exercise: 0 },
    points: { choice: 2, matching: 2, fill_blank: 2, theory: 2, exercise: 3 }
  },
  {
    id: 'stem_exercise',
    name: 'ផ្តោតលើលំហាត់ STEM',
    desc: 'QCM 4, ផ្គូផ្គង 2, បំពេញ 2, ទ្រឹស្ដី 2, លំហាត់ 5 (សរុប 15)',
    icon: '🧮',
    counts: { choice: 4, matching: 2, fill_blank: 2, theory: 2, exercise: 5 },
    points: { choice: 2, matching: 2, fill_blank: 2, theory: 2, exercise: 3 }
  }
];

// Helper to detect demo questions so they are removed cleanly without deleting real teacher questions
const isDemoQuestion = (q: ExamQuestion): boolean => {
  if (!q) return false;
  const demoIds = ['ep-p1', 'ep-p2', 'ep-p3', 'ep-p4', 'ep-p5', 'ep-c1', 'ep-c2', 'ep-c3', 'ep-c4', 'ep-c5'];
  if (demoIds.includes(q.id)) return true;
  if (q.id && (q.id.startsWith('ep-p') || q.id.startsWith('ep-c') || q.id.startsWith('demo-'))) return true;
  return false;
};

// Purge any demo exams, demo questions, and deleted exams from stored array
const sanitizeExams = (rawExams: ExamPaper[], fallbackSchool: string): ExamPaper[] => {
  if (!Array.isArray(rawExams)) return [];
  const demoExamIds = ['exam-oct', 'exam-nov', 'exam-sem1'];
  const delExamSet = getDeletedExamIds();
  
  return rawExams
    .filter(e => {
      if (!e || !e.id || delExamSet.has(String(e.id))) return false;
      // If it is a default demo exam with only demo questions
      if (demoExamIds.includes(e.id)) {
        const hasCustom = e.subjects?.some(s => s.questions?.some(q => !isDemoQuestion(q)));
        return !!hasCustom;
      }
      return true;
    })
    .map(e => ({
      ...e,
      schoolName: e.schoolName || fallbackSchool,
      subjects: (e.subjects || [])
        .map(s => ({
          ...s,
          questions: (s.questions || []).filter(q => !isDemoQuestion(q))
        }))
        .filter(s => {
          // Remove leftover demo subject if it has no questions left
          if (s.id === 'sub-p' && s.questions.length === 0) return false;
          return true;
        })
    }));
};

export default function ExamsPanel({ 
  activeClassId, 
  activeClassName, 
  isDarkMode, 
  teacher,
  classes = [],
  onSwitchClass,
  activeSubjectId: propActiveSubjectId,
  activeSubjectName: propActiveSubjectName,
  subjects = [],
  onSelectSubject
}: ExamsPanelProps) {
  const { language, setLanguage, t } = useLanguage();
  const { confirmAction } = useConfirm();
  const defaultSchool = teacher?.schoolName || 'សាលារៀនសុវណ្ណភូមិ';

  const formatSchoolName = (name?: string) => {
    if (!name || name.includes('ព្រះស៊ីសុវត្តិ') || name.includes('ជំនាន់ថ្មី')) {
      return defaultSchool;
    }
    return name;
  };

  const currentSubjectId = propActiveSubjectId || 'general';
  const examsStorageKey = propActiveSubjectId 
    ? `khmer_exams_${activeClassId || 'general'}_${propActiveSubjectId}`
    : `khmer_exams_${activeClassId || 'general'}`;
  const fallbackExamsStorageKey = `khmer_exams_${activeClassId || 'general'}`;

  const [exams, setExams] = useState<ExamPaper[]>(() => {
    const saved = localStorage.getItem(examsStorageKey) || localStorage.getItem(fallbackExamsStorageKey);
    if (saved) {
      try {
        const parsed: ExamPaper[] = JSON.parse(saved);
        return sanitizeExams(parsed, defaultSchool);
      } catch (e) {
        console.error("Failed to parse exams", e);
      }
    }
    return [];
  });

  const [activeMainTab, setActiveMainTab] = useState<'exams' | 'lessons' | 'external'>('exams');
  const [activeType, setActiveType] = useState<'monthly' | 'semester'>('monthly');
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // Active Subject selector
  const [activeSubjectId, setActiveSubjectId] = useState<string>('');

  // Copy exam from another class state
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [copySourceClassId, setCopySourceClassId] = useState('');
  const [sourceExams, setSourceExams] = useState<ExamPaper[]>([]);
  const [selectedExamToCopyId, setSelectedExamToCopyId] = useState('');

  // Load exams when source class selected in copy modal
  useEffect(() => {
    if (!copySourceClassId) {
      setSourceExams([]);
      setSelectedExamToCopyId('');
      return;
    }
    const subjectKey = propActiveSubjectId ? `khmer_exams_${copySourceClassId}_${propActiveSubjectId}` : '';
    const legacyKey = `khmer_exams_${copySourceClassId}`;
    const saved = (subjectKey && localStorage.getItem(subjectKey)) || localStorage.getItem(legacyKey);
    if (saved) {
      try {
        const parsed: ExamPaper[] = JSON.parse(saved);
        setSourceExams(parsed);
        if (parsed.length > 0) setSelectedExamToCopyId(parsed[0].id);
      } catch {
        setSourceExams([]);
      }
    } else {
      setSourceExams([]);
    }
  }, [copySourceClassId, propActiveSubjectId]);

  const handleCopyExamFromClass = () => {
    const examToClone = sourceExams.find(e => e.id === selectedExamToCopyId);
    if (!examToClone) return;

    const clonedExam: ExamPaper = {
      ...examToClone,
      id: `exam-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      title: `${examToClone.title} (ចម្លង)`,
      createdAt: Date.now(),
      subjects: examToClone.subjects.map(s => ({
        ...s,
        id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        questions: s.questions.map(q => ({
          ...q,
          id: `eq-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
        }))
      }))
    };

    const updated = [clonedExam, ...exams];
    unmarkExamAsDeleted(clonedExam.id);
    saveState(updated);
    setSelectedExamId(clonedExam.id);
    setIsCopyModalOpen(false);
    appToast(`បានចម្លងវិញ្ញាសា «${examToClone.title}» ចូលក្នុងថ្នាក់ ${activeClassName} ដោយជោគជ័យ!`, 'success');
  };

  // Edit Exams Modal (Creator / Metadata editor)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<'monthly' | 'semester'>('monthly');
  const [newSchool, setNewSchool] = useState(defaultSchool);
  const [newTime, setNewTime] = useState('60 នាទី');
  const [newDate, setNewDate] = useState('2026-06-25');

  // Active Exam being viewed/edited
  const activeExam = exams.find(e => e.id === selectedExamId) || exams[0];

  useEffect(() => {
    if (activeExam) {
      // Keep subject selector matched if the subject exists, otherwise pick first
      const exists = activeExam.subjects.some(s => s.id === activeSubjectId);
      if (!exists && activeExam.subjects.length > 0) {
        setActiveSubjectId(activeExam.subjects[0].id);
      }
    }
  }, [selectedExamId, activeExam]);

  // Edit Questions Modal
  const [isEditQuestionsOpen, setIsEditQuestionsOpen] = useState(false);
  const [localQuestions, setLocalQuestions] = useState<ExamQuestion[]>([]);
  const [selectedQIndex, setSelectedQIndex] = useState(0);

  // Print Mode Layout
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);

  // Hidden/Active states for export and customize layouts (migrated from QuizPanel)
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
  
  const [examCenter, setExamCenter] = useState(defaultSchool);
  const [roomNumber, setRoomNumber] = useState('..................');
  const [subjectName, setSubjectName] = useState('');
  const [deskNumber, setDeskNumber] = useState('..................');
  
  const [examName, setExamName] = useState('...................................');
  const [gradeNumber, setGradeNumber] = useState('..................');
  const [examSession, setExamSession] = useState('......../......../........');
  const [studentName, setStudentName] = useState('.......................');
  const [durationTime, setDurationTime] = useState('................ នាទី');
  const [totalScore, setTotalScore] = useState('...... ពិន្ទុ');
  
  const [logoText1, setLogoText1] = useState(defaultSchool);
  const [logoText2, setLogoText2] = useState('ទីតាំងផ្សារដីហុយ');
  
  const [customLogo, setCustomLogo] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('teacher_custom_logo');
      if (saved && (saved.includes('1AHlIse7sV5KwQ9EOzhLl6ZPuJhvUz1km') || saved.includes('1dEG3MOdFHToMpHs6gm-B3VjUOaIvIlWf'))) {
        localStorage.setItem('teacher_custom_logo', '/sovannaphumi.png');
        return '/sovannaphumi.png';
      }
      return saved || null;
    }
    return null;
  });
  const [logoUrlInput, setLogoUrlInput] = useState('');
  
  const [optionsLayout, setOptionsLayout] = useState<'inline' | 'stacked'>('inline');
  const [optionStyle, setOptionStyle] = useState<'khmer' | 'latin'>('khmer');
  const [highlightKey, setHighlightKey] = useState(false);
  const [imgSrc, setImgSrc] = useState('/sovannaphumi.png');
  const [imageFailed, setImageFailed] = useState(false);

  const activeSubject = activeExam?.subjects.find(s => s.id === activeSubjectId) || activeExam?.subjects[0];

  // Auto sync layout configurations when selected exam or subject changes
  useEffect(() => {
    if (activeExam) {
      const activeSchool = activeExam.schoolName || defaultSchool;
      setExamCenter(activeSchool);
      setExamName(activeExam.title || '...................................');
      setGradeNumber(activeClassName || '..................');
      setExamSession(activeExam.examDate || '......../......../........');
      setDurationTime(activeExam.timeLimit || '................ នាទី');
      setLogoText1(activeSchool);
    }
    if (activeSubject) {
      setSubjectName(activeSubject.name || '');
      const qCount = activeSubject.questions.length;
      setTotalScore(`${qCount * 2} ពិន្ទុ`);
    }
  }, [activeExam?.id, activeSubject?.id, activeClassName, activeExam?.schoolName, defaultSchool]);

  // Reload exams from localStorage and Firestore whenever activeClassId or propActiveSubjectId changes to keep each classroom and subject separate
  useEffect(() => {
    const key = examsStorageKey;
    const saved = localStorage.getItem(key) || localStorage.getItem(fallbackExamsStorageKey);
    let loadedExams: ExamPaper[] = [];
    if (saved) {
      try {
        const parsed: ExamPaper[] = JSON.parse(saved);
        loadedExams = sanitizeExams(parsed, defaultSchool);
      } catch (e) {
        console.error("Failed to parse exams", e);
        loadedExams = [];
      }
    } else {
      loadedExams = [];
    }
    setExams(loadedExams);
    
    // Auto select corresponding exam paper
    const matched = loadedExams.filter(e => e.type === activeType);
    if (matched.length > 0) {
      setSelectedExamId(matched[0].id);
    } else if (loadedExams.length > 0) {
      setSelectedExamId(loadedExams[0].id);
    } else {
      setSelectedExamId('');
    }

    // Real-time Cloud Synchronization for exams (across devices)
    if (teacher?.id && activeClassId) {
      const subjectDocKey = propActiveSubjectId ? `papers_${propActiveSubjectId}` : 'papers';
      const papersRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'examsData', subjectDocKey);
      const legacyPapersRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'examsData', 'papers');
      const classDocRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId);

      const applyCloudExams = (rawExams: any[]) => {
        if (!Array.isArray(rawExams)) return;
        const formatted = sanitizeExams(rawExams, defaultSchool);
        setExams(prevLocal => {
          // Never wipe non-empty local exams with an empty cloud array
          if (formatted.length === 0 && prevLocal.length > 0) {
            return prevLocal;
          }
          // Merge local and cloud exams by ID so newly created local exams are never overwritten
          const mergedMap = new Map<string, ExamPaper>();
          formatted.forEach(e => mergedMap.set(e.id, e));
          prevLocal.forEach(localExam => {
            if (!mergedMap.has(localExam.id)) {
              mergedMap.set(localExam.id, localExam);
            } else {
              const cloudExam = mergedMap.get(localExam.id)!;
              const localQCount = (localExam.subjects || []).reduce((acc, s) => acc + (s.questions?.length || 0), 0);
              const cloudQCount = (cloudExam.subjects || []).reduce((acc, s) => acc + (s.questions?.length || 0), 0);
              if (localQCount > cloudQCount || (localExam.subjects?.length || 0) > (cloudExam.subjects?.length || 0)) {
                mergedMap.set(localExam.id, localExam);
              }
            }
          });
          const merged = Array.from(mergedMap.values());
          safeSetJSON(key, merged);
          setSelectedExamId(prevId => {
            if (prevId && merged.some((e: any) => e.id === prevId)) return prevId;
            const cloudMatched = merged.filter((e: any) => e.type === activeType);
            return cloudMatched[0]?.id || merged[0]?.id || '';
          });
          return merged;
        });
      };

      const unsubPapers = safeOnSnapshot(papersRef, (snap: any) => {
        if (snap && snap.exists()) {
          const data = snap.data();
          if (data && Array.isArray(data.exams)) {
            applyCloudExams(data.exams);
          }
        }
      }, (err: any) => {
        console.warn("Notice: Real-time cloud exams listener notice:", err);
      });

      const unsubLegacyPapers = safeOnSnapshot(legacyPapersRef, (snap: any) => {
        if (snap && snap.exists() && (!localStorage.getItem(key))) {
          const data = snap.data();
          if (data && Array.isArray(data.exams)) {
            applyCloudExams(data.exams);
          }
        }
      }, () => {});

      const unsubClass = safeOnSnapshot(classDocRef, (snap: any) => {
        if (snap && snap.exists() && (!localStorage.getItem(key))) {
          const data = snap.data();
          if (data && Array.isArray(data.exams) && data.exams.length > 0) {
            applyCloudExams(data.exams);
          }
        }
      }, () => {});

      return () => {
        if (typeof unsubPapers === 'function') unsubPapers();
        if (typeof unsubLegacyPapers === 'function') unsubLegacyPapers();
        if (typeof unsubClass === 'function') unsubClass();
      };
    }
  }, [activeClassId, propActiveSubjectId, teacher?.id]);

  // expert AI states (aligned with MoEYS Assessment Model)
  const [isExpertAiModalOpen, setIsExpertAiModalOpen] = useState(false);
  const [expertAiTab, setExpertAiTab] = useState<'curriculum' | 'sections' | 'bloom' | 'files'>('curriculum');
  const [expertAiGrade, setExpertAiGrade] = useState(() => {
    return activeClassName?.includes('ថ្នាក់ទី') ? activeClassName : 'ថ្នាក់ទី ៨';
  });
  const [expertAiSubject, setExpertAiSubject] = useState('គណិតវិទ្យា');
  const [expertAiChapter, setExpertAiChapter] = useState('');
  const [expertAiLesson, setExpertAiLesson] = useState('');
  const [expertAiTopic, setExpertAiTopic] = useState('');
  const [expertAiQuestionType, setExpertAiQuestionType] = useState('all_mixed');
  const [expertAiBloomLevel, setExpertAiBloomLevel] = useState('all');
  const [expertAiDifficulty, setExpertAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [expertAiLanguage, setExpertAiLanguage] = useState<'khmer' | 'english' | 'bilingual'>('khmer');
  const [expertAiPointsPerQuestion, setExpertAiPointsPerQuestion] = useState(2);
  const [expertAiExamType, setExpertAiExamType] = useState<'monthly' | 'semester'>('monthly');
  const [expertAiCount, setExpertAiCount] = useState(10);
  const [expertAiSectionMode, setExpertAiSectionMode] = useState<'by_section' | 'total'>('by_section');
  const [expertAiSectionCounts, setExpertAiSectionCounts] = useState({
    choice: 5,     // ផ្នែកទី ១៖ សំណួរពហុជ្រើសរើស (QCM / Multiple Choice)
    matching: 4,   // ផ្នែកទី ២៖ សំណួរផ្គូផ្គង (Matching)
    fill_blank: 4, // ផ្នែកទី ៣៖ សំណួរបំពេញចន្លោះ (Fill in the blanks)
    theory: 2,     // ផ្នែកទី ៤៖ សំណួរទ្រឹស្ដី & ការរស់នៅ (General Theory & Concepts)
    exercise: 2    // ផ្នែកទី ៥៖ លំហាត់ & ដោះស្រាយបញ្ហា (Exercises & Problem Solving)
  });
  const [expertAiSectionPoints, setExpertAiSectionPoints] = useState({
    choice: 2,
    matching: 2,
    fill_blank: 2,
    theory: 2,
    exercise: 3
  });
  const [expertAiIncludeExplanation, setExpertAiIncludeExplanation] = useState(true);
  const [expertAiInstructions, setExpertAiInstructions] = useState('');
  const [expertAiText, setExpertAiText] = useState('');
  const [expertAiActiveConfigTab, setExpertAiActiveConfigTab] = useState<'prompt_builder' | 'attachments'>('prompt_builder');
  const [expertAiUploadedImages, setExpertAiUploadedImages] = useState<FileData[]>([]);
  const [expertAiUploadedPdfs, setExpertAiUploadedPdfs] = useState<FileData[]>([]);
  const [expertAiUploadedOfficeFiles, setExpertAiUploadedOfficeFiles] = useState<FileData[]>([]);
  const [isExpertDragging, setIsExpertDragging] = useState(false);
  const expertFileInputRef = useRef<HTMLInputElement>(null);
  const [isExpertGenerating, setIsExpertGenerating] = useState(false);

  // Sync default grade and subject when active exam/classroom shifts
  useEffect(() => {
    if (activeClassName && activeClassName.includes('ថ្នាក់ទី')) {
      setExpertAiGrade(activeClassName);
    }
    if (activeSubject?.name) {
      setExpertAiSubject(activeSubject.name);
    } else if (propActiveSubjectName) {
      setExpertAiSubject(propActiveSubjectName);
    }
  }, [activeClassName, activeSubject?.name, propActiveSubjectName]);

  const handleExpertRemoveImage = (index: number) => {
    const fileName = expertAiUploadedImages[index]?.name || `រូបភាព ${index + 1}`;
    confirmAction({
      title: 'លុបរូបភាព',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់ដករូបភាព «${fileName}» នេះចេញមែនទេ?`,
      confirmText: 'បាទ/ចាស ដកចេញ',
      variant: 'danger',
      onConfirm: () => {
        setExpertAiUploadedImages(prev => prev.filter((_, i) => i !== index));
      }
    });
  };

  const handleExpertRemovePdf = (index: number) => {
    const fileName = expertAiUploadedPdfs[index]?.name || `ឯកសារ PDF ${index + 1}`;
    confirmAction({
      title: 'លុបឯកសារ PDF',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់ដកឯកសារ «${fileName}» នេះចេញមែនទេ?`,
      confirmText: 'បាទ/ចាស ដកចេញ',
      variant: 'danger',
      onConfirm: () => {
        setExpertAiUploadedPdfs(prev => prev.filter((_, i) => i !== index));
      }
    });
  };

  const handleExpertRemoveOfficeFile = (index: number) => {
    const fileName = expertAiUploadedOfficeFiles[index]?.name || `ឯកសារ ${index + 1}`;
    confirmAction({
      title: 'លុបឯកសារ',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់ដកឯកសារ «${fileName}» នេះចេញមែនទេ?`,
      confirmText: 'បាទ/ចាស ដកចេញ',
      variant: 'danger',
      onConfirm: () => {
        setExpertAiUploadedOfficeFiles(prev => prev.filter((_, i) => i !== index));
      }
    });
  };

  const removeExpertImage = (idx: number) => {
    setExpertAiUploadedImages(prev => prev.filter((_, i) => i !== idx));
  };
  const removeExpertPdf = (idx: number) => {
    setExpertAiUploadedPdfs(prev => prev.filter((_, i) => i !== idx));
  };
  const removeExpertOfficeFile = (idx: number) => {
    setExpertAiUploadedOfficeFiles(prev => prev.filter((_, i) => i !== idx));
  };

  const processExpertFiles = (files: File[]) => {
    files.forEach(file => {
      const nameLower = file.name.toLowerCase();
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string; 
        const fileData: FileData = {
          name: file.name,
          mimeType: file.type || getMimeTypeFromExtension(nameLower),
          data: base64String
        };

        if (nameLower.endsWith('.pdf')) {
          setExpertAiUploadedPdfs(prev => {
            if (prev.some(p => p.name === file.name)) return prev;
            return [...prev, fileData];
          });
        } else if (
          nameLower.endsWith('.docx') ||
          nameLower.endsWith('.doc') ||
          nameLower.endsWith('.pptx') ||
          nameLower.endsWith('.ppt') ||
          nameLower.endsWith('.xlsx') ||
          nameLower.endsWith('.xls') ||
          nameLower.endsWith('.csv') ||
          nameLower.endsWith('.txt') ||
          file.type.includes('word') ||
          file.type.includes('presentation') ||
          file.type.includes('spreadsheet') ||
          file.type.includes('text')
        ) {
          setExpertAiUploadedOfficeFiles(prev => {
            if (prev.some(of => of.name === file.name)) return prev;
            return [...prev, fileData];
          });
        } else if (file.type.startsWith('image/')) {
          setExpertAiUploadedImages(prev => {
            if (prev.some(img => img.name === file.name)) return prev;
            return [...prev, fileData];
          });
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleExpertDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsExpertDragging(true);
  };

  const handleExpertDragLeave = () => {
    setIsExpertDragging(false);
  };

  const handleExpertDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsExpertDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processExpertFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleExpertFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processExpertFiles(Array.from(e.target.files));
    }
  };

  const handleExpertImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processExpertFiles(Array.from(e.target.files));
    }
  };

  const handleExpertDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processExpertFiles(Array.from(e.target.files));
    }
  };

  const handleExpertAiGenerate = async () => {
    const totalCountToRequest = expertAiSectionMode === 'by_section'
      ? (expertAiSectionCounts.choice + expertAiSectionCounts.matching + expertAiSectionCounts.fill_blank + expertAiSectionCounts.theory + expertAiSectionCounts.exercise)
      : expertAiCount;

    if (totalCountToRequest <= 0) {
      appToast("សូមកំណត់ចំនួនសំណួរយ៉ាងហោចណាស់ ១ សំណួរ ឬ ១ លំហាត់!", 'warning');
      return;
    }

    setIsExpertGenerating(true);
    try {
      const categoryCountsParam = expertAiSectionMode === 'by_section' ? {
        choice: expertAiSectionCounts.choice,
        matching: expertAiSectionCounts.matching,
        fill_blank: expertAiSectionCounts.fill_blank,
        theory: expertAiSectionCounts.theory,
        exercise: expertAiSectionCounts.exercise
      } : undefined;

      const generated = await generateQuestions({
        lessonText: expertAiText || '',
        count: totalCountToRequest,
        images: expertAiUploadedImages,
        pdfs: expertAiUploadedPdfs,
        officeFiles: expertAiUploadedOfficeFiles,
        questionType: expertAiQuestionType,
        pisaLanguage: expertAiLanguage,
        categoryCounts: categoryCountsParam,
        grade: expertAiGrade || activeClassName,
        subject: expertAiSubject,
        chapter: expertAiChapter,
        lesson: expertAiLesson,
        topic: expertAiTopic,
        bloomLevel: expertAiBloomLevel,
        difficulty: expertAiDifficulty,
        points: expertAiPointsPerQuestion,
        includeExplanation: expertAiIncludeExplanation,
        customInstructions: `${expertAiExamType === 'monthly' ? 'វិញ្ញាសាប្រលងប្រចាំខែ (Monthly Exam)' : 'វិញ្ញាសាប្រឡងឆមាស (Semester Exam)'}។ ${expertAiInstructions}`,
      });
      
      if (generated && generated.length > 0) {
        const mappedQuestions: ExamQuestion[] = generated.map((g, idx) => {
          const cat = (g.category as any) || (
            expertAiQuestionType === 'problem_solving' || expertAiQuestionType === 'stem' ? 'exercise' :
            expertAiQuestionType === 'short_answer' || expertAiQuestionType === 'hots' ? 'theory' :
            expertAiQuestionType === 'true_false' ? 'choice' :
            'choice'
          );

          const allocatedPoints = expertAiSectionMode === 'by_section'
            ? (expertAiSectionPoints[cat as keyof typeof expertAiSectionPoints] || expertAiPointsPerQuestion || 2)
            : (g.points || expertAiPointsPerQuestion || 2);

          const rawOpts = Array.isArray(g.options) && g.options.length > 0 ? [...g.options] : [];
          const stepByStep = String(g.solutionStepByStep || '').trim();
          const expl = String(g.explanation || '').trim();
          const fullModelAnswer = [stepByStep, expl].filter(Boolean).join('\n');

          if ((cat === 'theory' || cat === 'exercise') && fullModelAnswer && rawOpts.length <= 1) {
            if (rawOpts.length === 0 || (rawOpts[0] && rawOpts[0].length < fullModelAnswer.length)) {
              rawOpts[0] = fullModelAnswer;
            }
          }

          return {
            id: `eq-ai-expert-${Date.now()}-${idx}-${Math.random()}`,
            text: g.text,
            options: rawOpts,
            correctIndex: typeof g.correctIndex === 'number' ? g.correctIndex : 0,
            questionType: (g.questionType === 'pisa' || expertAiQuestionType === 'pisa') ? 'pisa' : 'general',
            category: cat,
            explanation: expl || stepByStep || "",
            points: allocatedPoints
          };
        });

        let targetExamId = activeExam?.id || '';
        let targetExamType: 'monthly' | 'semester' = activeExam?.type || expertAiExamType || activeType;
        let targetSubId = '';
        let updatedExams: ExamPaper[] = [];

        if (!activeExam) {
          targetExamId = `exam-${Date.now()}`;
          targetSubId = `sub-ai-${Date.now()}`;
          targetExamType = expertAiExamType || activeType;
          const autoExam: ExamPaper = {
            id: targetExamId,
            title: `${targetExamType === 'monthly' ? 'វិញ្ញាសាប្រឡងប្រចាំខែ' : 'វិញ្ញាសាប្រឡងឆមាស'} - ${expertAiSubject}`,
            type: targetExamType,
            schoolName: defaultSchool,
            timeLimit: '60 នាទី',
            examDate: new Date().toISOString().slice(0, 10),
            createdAt: Date.now(),
            subjects: [
              {
                id: targetSubId,
                name: expertAiSubject,
                questions: mappedQuestions
              }
            ]
          };
          unmarkExamAsDeleted(autoExam.id);
          updatedExams = [autoExam, ...exams];
        } else {
          updatedExams = exams.map(e => {
            if (e.id === activeExam.id) {
              const subjectIdx = e.subjects.findIndex(s => s.name === expertAiSubject);
              let updatedSubjects = [...e.subjects];

              if (subjectIdx !== -1) {
                targetSubId = updatedSubjects[subjectIdx].id;
                updatedSubjects[subjectIdx] = {
                  ...updatedSubjects[subjectIdx],
                  questions: [...updatedSubjects[subjectIdx].questions, ...mappedQuestions]
                };
              } else {
                targetSubId = `sub-ai-${Date.now()}`;
                const newSub: ExamSubject = {
                  id: targetSubId,
                  name: expertAiSubject,
                  questions: mappedQuestions
                };
                updatedSubjects.push(newSub);
              }

              return {
                ...e,
                subjects: updatedSubjects
              };
            }
            return e;
          });
        }

        saveState(updatedExams);
        setActiveType(targetExamType);
        if (targetExamId) setSelectedExamId(targetExamId);
        if (targetSubId) setActiveSubjectId(targetSubId);
        appToast(`សំណួរ & លំហាត់ជំនាញ AI MoEYS ចំនួន ${mappedQuestions.length} ត្រូវបានបង្កើត និងបញ្ចូលទៅក្នុងមុខវិជ្ជា «${expertAiSubject}» ដោយជោគជ័យ!`, 'success');
        setIsExpertAiModalOpen(false);
      } else {
        throw new Error("No questions returned");
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('abort')) {
        return;
      }
      console.error(err);
      appToast(`កំហុសក្នុងការបង្កើត៖ ${err?.message || "សូមព្យាយាមម្ដងទៀត"}`, 'error');
    } finally {
      setIsExpertGenerating(false);
    }
  };

  const handleStopExpertGenerate = () => {
    stopGenerateQuestions();
    setIsExpertGenerating(false);
  };

  // Gemini AI state
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [showAiConfig, setShowAiConfig] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('សូមបង្កើតសំណួរជ្រើសរើសចម្លើយ ៥ សំណួរអំពីមេរៀននេះ');

  // Save state helper
  const saveState = (updatedExams: ExamPaper[]) => {
    setExams(updatedExams);
    safeSetJSON(examsStorageKey, updatedExams);

    if (teacher?.id && activeClassId) {
      const subjectDocKey = propActiveSubjectId ? `papers_${propActiveSubjectId}` : 'papers';
      safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'examsData', subjectDocKey), {
        exams: updatedExams,
        subjectId: propActiveSubjectId || null,
        subjectName: propActiveSubjectName || null,
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(err => console.error("Cloud exams save error:", err));

      safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'examsData', 'papers'), {
        exams: updatedExams,
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(err => console.error("Cloud exams backup save error:", err));

      safeSetDoc(doc(db, 'teachers', teacher.id, 'classes', activeClassId), {
        exams: updatedExams,
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(err => console.error("Cloud class exams save error:", err));
    }
  };

  // Create new exam paper
  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    const initialSubName = propActiveSubjectName || expertAiSubject || 'គណិតវិទ្យា';
    const finalTitle = newTitle.trim() || `${newType === 'monthly' ? 'វិញ្ញាសាប្រឡងប្រចាំខែ' : 'វិញ្ញាសាប្រឡងឆមាស'} - ${initialSubName}`;
    const defaultSub: ExamSubject = {
      id: `sub-init-${Date.now()}`,
      name: initialSubName,
      questions: []
    };

    const newExam: ExamPaper = {
      id: `exam-${Date.now()}`,
      title: finalTitle,
      type: newType,
      schoolName: newSchool.trim() || defaultSchool,
      timeLimit: newTime.trim() || '60 នាទី',
      examDate: newDate,
      createdAt: Date.now(),
      subjects: [defaultSub]
    };

    const updated = [newExam, ...exams];
    unmarkExamAsDeleted(newExam.id);
    saveState(updated);
    setActiveType(newType);
    setSelectedExamId(newExam.id);
    setActiveSubjectId(defaultSub.id);
    setIsCreateModalOpen(false);
    // Reset inputs
    setNewTitle('');
    appToast(`បានបង្កើតវិញ្ញាសាថ្មី «${finalTitle}» ដោយជោគជ័យ!`, 'success');
  };

  // Edit current exam title or meta details inline
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSchool, setEditSchool] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editDate, setEditDate] = useState('');

  const startEditingMeta = () => {
    if (!activeExam) return;
    setEditTitle(activeExam.title);
    setEditSchool(activeExam.schoolName);
    setEditTime(activeExam.timeLimit);
    setEditDate(activeExam.examDate);
    setIsEditingMeta(true);
  };

  const saveMetaEdits = () => {
    if (!activeExam) return;
    const updated = exams.map(e => {
      if (e.id === activeExam.id) {
        return {
          ...e,
          title: editTitle.trim() || e.title,
          schoolName: editSchool.trim() || e.schoolName,
          timeLimit: editTime.trim() || e.timeLimit,
          examDate: editDate || e.examDate
        };
      }
      return e;
    });
    saveState(updated);
    setIsEditingMeta(false);
  };

  // Delete Exam Paper
  const handleDeleteExam = (id: string) => {
    const targetExam = exams.find(e => e.id === id);
    const examTitle = targetExam?.title || 'វិញ្ញាសានេះ';
    confirmAction({
      title: 'លុបវិញ្ញាសា',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបវិញ្ញាសា «${examTitle}» នេះមែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។`,
      confirmText: 'បាទ/ចាស លុបវិញ្ញាសា',
      variant: 'danger',
      onConfirm: () => {
        markExamAsDeleted(id, activeClassId);
        const remaining = exams.filter(e => e.id !== id);
        saveState(remaining);
        if (selectedExamId === id && remaining.length > 0) {
          setSelectedExamId(remaining[0].id);
        }
      }
    });
  };

  // Add custom new subject
  const [isAddingSubject, setIsAddingSubject] = useState(false);
  const [customSubjectName, setCustomSubjectName] = useState('');

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSubjectName.trim() || !activeExam) return;

    const newSubId = `sub-custom-${Date.now()}`;
    const newSubject: ExamSubject = {
      id: newSubId,
      name: customSubjectName.trim(),
      questions: [
        {
          id: `eq-sc-${Date.now()}`,
          text: `សំណួរទី ១ សម្រាប់មុខវិជ្ជា ${customSubjectName.trim()}`,
          options: ['ជម្រើសទី ១', 'ជម្រើសទី ២', 'ជម្រើសទី ៣', 'ជម្រើសទី ៤'],
          correctIndex: 0,
          points: 2
        }
      ]
    };

    const updated = exams.map(e => {
      if (e.id === activeExam.id) {
        return {
          ...e,
          subjects: [...e.subjects, newSubject]
        };
      }
      return e;
    });

    saveState(updated);
    setActiveSubjectId(newSubId);
    setCustomSubjectName('');
    setIsAddingSubject(false);
  };

  // Delete Subject
  const handleDeleteSubject = (subjectId: string) => {
    if (!activeExam) return;

    const targetSub = activeExam.subjects.find(s => s.id === subjectId);
    const subName = targetSub ? targetSub.name : 'មុខវិជ្ជានេះ';

    confirmAction({
      title: 'លុបមុខវិជ្ជា',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបមុខវិជ្ជា «${subName}» នេះមែនទេ?`,
      confirmText: 'បាទ/ចាស លុបមុខវិជ្ជា',
      variant: 'danger',
      onConfirm: () => {
        const updated = exams.map(e => {
          if (e.id === activeExam.id) {
            const filtered = e.subjects.filter(s => s.id !== subjectId);
            return {
              ...e,
              subjects: filtered
            };
          }
          return e;
        });

        const currentExam = updated.find(e => e.id === activeExam.id);
        if (currentExam && currentExam.subjects.length > 0) {
          if (!currentExam.subjects.some(s => s.id === activeSubjectId)) {
            setActiveSubjectId(currentExam.subjects[0].id);
          }
        }

        saveState(updated);
      }
    });
  };

  // Edit questions handler - open modal (auto-creates exam/subject if none exists yet)
  const openQuestionsEditor = () => {
    const starterQuestion: ExamQuestion = {
      id: `eq-added-${Date.now()}-${Math.random()}`,
      text: 'សំណួរទី ១...',
      options: ['ជម្រើសចម្លើយ ទី ១', 'ជម្រើសចម្លើយ ទី ២', 'ជម្រើសចម្លើយ ទី ៣', 'ជម្រើសចម្លើយ ទី ៤'],
      correctIndex: 0,
      points: 2,
      category: 'choice'
    };

    if (!activeExam) {
      const initialSubName = propActiveSubjectName || expertAiSubject || 'គណិតវិទ្យា';
      const defaultSub: ExamSubject = {
        id: `sub-init-${Date.now()}`,
        name: initialSubName,
        questions: [starterQuestion]
      };
      const autoExam: ExamPaper = {
        id: `exam-${Date.now()}`,
        title: `${activeType === 'monthly' ? 'វិញ្ញាសាប្រឡងប្រចាំខែ' : 'វិញ្ញាសាប្រឡងឆមាស'} - ${initialSubName}`,
        type: activeType,
        schoolName: defaultSchool,
        timeLimit: '60 នាទី',
        examDate: new Date().toISOString().slice(0, 10),
        createdAt: Date.now(),
        subjects: [defaultSub]
      };
      unmarkExamAsDeleted(autoExam.id);
      const updated = [autoExam, ...exams];
      saveState(updated);
      setSelectedExamId(autoExam.id);
      setActiveSubjectId(defaultSub.id);
      setLocalQuestions([starterQuestion]);
      setSelectedQIndex(0);
      setIsEditQuestionsOpen(true);
      return;
    }

    let actSub = activeExam.subjects.find(s => s.id === activeSubjectId) || activeExam.subjects[0];
    if (!actSub) {
      const initialSubName = propActiveSubjectName || expertAiSubject || 'គណិតវិទ្យា';
      actSub = {
        id: `sub-init-${Date.now()}`,
        name: initialSubName,
        questions: []
      };
      const updated = exams.map(e =>
        e.id === activeExam.id ? { ...e, subjects: [actSub!] } : e
      );
      saveState(updated);
    }

    setActiveSubjectId(actSub.id);
    const initialQuestions = actSub.questions && actSub.questions.length > 0
      ? JSON.parse(JSON.stringify(actSub.questions))
      : [starterQuestion];
    setLocalQuestions(initialQuestions);
    setSelectedQIndex(0);
    setIsEditQuestionsOpen(true);
  };

  // Save edited questions
  const saveQuestionsEdits = () => {
    if (!activeExam) return;
    const targetSubId = activeSubjectId || activeExam.subjects[0]?.id;
    const updated = exams.map(e => {
      if (e.id === activeExam.id) {
        if (e.subjects.length === 0) {
          const newSubId = `sub-init-${Date.now()}`;
          setActiveSubjectId(newSubId);
          return {
            ...e,
            subjects: [
              {
                id: newSubId,
                name: propActiveSubjectName || expertAiSubject || 'គណិតវិទ្យា',
                questions: localQuestions
              }
            ]
          };
        }
        const updatedSubjects = e.subjects.map(s => {
          if (s.id === targetSubId) {
            return {
              ...s,
              questions: localQuestions
            };
          }
          return s;
        });
        return {
          ...e,
          subjects: updatedSubjects
        };
      }
      return e;
    });

    saveState(updated);
    setIsEditQuestionsOpen(false);
    appToast('បានរក្សាទុកសំណួរវិញ្ញាសាដោយជោគជ័យ!', 'success');
  };

  // Add question to temporary local list
  const handleAddLocalQuestion = () => {
    const newQ: ExamQuestion = {
      id: `eq-added-${Date.now()}-${Math.random()}`,
      text: 'សំណួរថ្មី...',
      options: ['ជម្រើសចម្លើយ ទី ១', 'ជម្រើសចម្លើយ ទី ២', 'ជម្រើសចម្លើយ ទី ៣', 'ជម្រើសចម្លើយ ទី ៤'],
      correctIndex: 0,
      points: 2
    };
    setLocalQuestions(prev => [...prev, newQ]);
    setSelectedQIndex(localQuestions.length);
  };

  // Delete question from temporary local list
  const handleDeleteLocalQuestion = (index: number) => {
    confirmAction({
      title: 'លុបសំណួរ',
      message: `តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសំណួរទី ${index + 1} នេះមែនទេ?`,
      confirmText: 'បាទ/ចាស លុប',
      variant: 'danger',
      onConfirm: () => {
        const filtered = localQuestions.filter((_, idx) => idx !== index);
        setLocalQuestions(filtered);
        setSelectedQIndex(Math.max(0, index - 1));
      }
    });
  };

  const handleDeleteAllLocalQuestions = () => {
    confirmAction({
      title: 'លុបសំណួរទាំងអស់',
      message: 'តើលោកគ្រូ អ្នកគ្រូ ពិតជាចង់លុបសំណួរទាំងអស់ក្នុងវិញ្ញាសានេះមែនទេ?',
      confirmText: 'បាទ/ចាស លុបទាំងអស់',
      variant: 'danger',
      onConfirm: () => {
        setLocalQuestions([]);
        setSelectedQIndex(0);
      }
    });
  };

  // AI Generation triggers
  const handleAiGenerate = async () => {
    setIsAiGenerating(true);
    try {
      const subjectName = activeExam?.subjects.find(s => s.id === activeSubjectId)?.name || 'ភាសាខ្មែរ';
      const currentSelectedCategory = localQuestions[selectedQIndex]?.category || 'choice';
      const generated = await generateQuestions({
        lessonText: aiPrompt,
        count: 5,
        questionType: currentSelectedCategory === 'exercise' ? 'problem' : currentSelectedCategory === 'fill_blank' ? 'fill_blank' : 'qcm',
        categoryCounts: {
          choice: currentSelectedCategory === 'choice' ? 5 : 0,
          matching: currentSelectedCategory === 'matching' ? 5 : 0,
          fill_blank: currentSelectedCategory === 'fill_blank' ? 5 : 0,
          theory: currentSelectedCategory === 'theory' ? 5 : 0,
          exercise: currentSelectedCategory === 'exercise' ? 5 : 0,
        },
        pisaLanguage: 'khmer',
        grade: activeClassName,
        subject: subjectName
      });

      if (generated && generated.length > 0) {
        const mappedQuestions: ExamQuestion[] = generated.map((g, idx) => {
          const cat = (g.category as any) || currentSelectedCategory;
          const rawOpts = Array.isArray(g.options) && g.options.length > 0 ? [...g.options] : [];
          const stepByStep = String(g.solutionStepByStep || '').trim();
          const expl = String(g.explanation || '').trim();
          const fullModelAnswer = [stepByStep, expl].filter(Boolean).join('\n');
          if ((cat === 'theory' || cat === 'exercise') && fullModelAnswer && rawOpts.length === 0) {
            rawOpts[0] = fullModelAnswer;
          }
          return {
            id: `eq-ai-${Date.now()}-${idx}`,
            text: g.text,
            options: rawOpts,
            correctIndex: typeof g.correctIndex === 'number' ? g.correctIndex : 0,
            category: cat,
            explanation: expl || stepByStep || "",
            points: g.points || (cat === 'exercise' ? 10 : cat === 'theory' ? 5 : 2)
          };
        });

        setLocalQuestions(prev => [...prev, ...mappedQuestions]);
        setSelectedQIndex(localQuestions.length);
        appToast('សំណួរ AI ចំនួន ៥ ត្រូវបានបង្កើតជោគជ័យ!', 'success');
      } else {
        throw new Error("No questions returned");
      }
    } catch (e: any) {
      console.error(e);
      appToast(e?.message || 'កំហុសក្នុងការបង្កើតសំណួរ AI! សូមព្យាយាមម្តងទៀត។', 'error');
    } finally {
      setIsAiGenerating(false);
    }
  };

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
        return {
          left: { className: 'col-span-5', style: {} },
          center: { className: 'col-span-1', style: {} },
          right: { className: 'col-span-5', style: {} }
        };
    }
  };

  const getOptionPrefix = (index: number) => {
    if (optionStyle === 'khmer') {
      const khmerPrefixes = ['ក', 'ខ', 'គ', 'ឃ', 'ង'];
      return khmerPrefixes[index] || String.fromCharCode(65 + index);
    }
    return String.fromCharCode(65 + index);
  };

  const toKhmerNum = (num: number | string) => {
    const khmerDigits = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];
    return String(num).split('').map(char => {
      const digit = parseInt(char, 10);
      return isNaN(digit) ? char : khmerDigits[digit];
    }).join('');
  };

  const getMatchingAnswerForIndex = (q: any, index: number) => {
    if (!q.explanation) {
      if (q.correctIndex === 3) {
        return index === 1 ? 'ខ' : 'ក';
      } else {
        return index === 1 ? 'ក' : 'ខ';
      }
    }
    
    const explanation = q.explanation.toLowerCase();
    const numKh = index === 1 ? '១' : index === 2 ? '២' : index === 3 ? '៣' : String(index);
    const numEn = String(index);
    
    const khmerLetters = ['ក', 'ខ', 'គ', 'ឃ'];
    const englishLetters = ['a', 'b', 'c', 'd'];
    
    const cleanExp = explanation.replace(/\s+/g, '');
    
    for (let lIdx = 0; lIdx < khmerLetters.length; lIdx++) {
      const khL = khmerLetters[lIdx];
      const enL = englishLetters[lIdx];
      
      const khRegex = new RegExp(`${numKh}[➔\\-=>:]+${khL}`);
      const khRegexReverse = new RegExp(`${khL}[➔\\-=>:]+${numKh}`);
      const enRegex = new RegExp(`${numEn}[➔\\-=>:]+${enL}`);
      
      if (khRegex.test(cleanExp) || khRegexReverse.test(cleanExp) || enRegex.test(cleanExp)) {
        return khL;
      }
    }
    
    const leftText = (q.options[index - 1] || '').trim();
    if (leftText) {
      let bestRhsIdx = -1;
      let minDistance = Infinity;
      
      const leftWords = leftText.replace(/^[0-9១២៣៤៥៦៧៨៩០.\s]+/, '').substring(0, 10).toLowerCase();
      
      if (leftWords.length >= 3) {
        const leftPos = explanation.indexOf(leftWords);
        if (leftPos !== -1) {
          for (let rIdx = 0; rIdx < 2; rIdx++) {
            const rightText = (q.options[2 + rIdx] || '').trim();
            const rightWords = rightText.replace(/^[ក-ឃa-d.\s]+/, '').substring(0, 10).toLowerCase();
            if (rightWords.length >= 3) {
              const rightPos = explanation.indexOf(rightWords);
              if (rightPos !== -1) {
                const distance = Math.abs(leftPos - rightPos);
                if (distance < minDistance) {
                  minDistance = distance;
                  bestRhsIdx = rIdx;
                }
              }
            }
          }
        }
      }
      
      if (bestRhsIdx !== -1) {
        return khmerLetters[bestRhsIdx];
      }
    }
    
    if (q.correctIndex === 3) {
      return index === 1 ? 'ខ' : 'ក';
    } else {
      return index === 1 ? 'ក' : 'ខ';
    }
  };

  const triggerPrint = () => {
    window.print();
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
      choice: [] as any[],
      matching: [] as any[],
      fill_blank: [] as any[],
      theory: [] as any[],
      exercise: [] as any[],
    };

    questionCards.forEach(card => {
      const q = card.question;
      const cat = q.category || 'choice';
      if (grouped[cat]) {
        grouped[cat].push(card);
      } else {
        grouped['choice'].push(card);
      }
    });

    let globalIdx = 0;
    let questionsHtml = '';

    // 1. Choice Section
    if (grouped.choice.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ១៖ ជ្រើសរើសចម្លើយត្រឹមត្រូវ (Multiple Choice Questions) — ${toKhmerNum(grouped.choice.length)} សំណួរ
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
            <div class="question-text">សំណួរទី ${toKhmerNum(globalIdx)}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${toKhmerNum(card.question.points || 2)} ពិន្ទុ)</span></div>
            ${optionsHtml}
          </div>
        `;
      });
    }

    // 2. Matching Section
    if (grouped.matching.length > 0) {
      const totalPoints = grouped.matching.reduce((acc, c) => acc + (c.question.points || 4), 0);
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ២៖ សំណួរផ្គូផ្គង (${toKhmerNum(totalPoints)} ពិន្ទុ)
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
          
          const matchingAns = highlightKey ? `<span style="color: #059669; font-weight: bold; background-color: #ecfdf5; padding: 1px 6px; border: 1px solid #a7f3d0; border-radius: 4px; font-family: sans-serif;">${getMatchingAnswerForIndex(card.question, i + 1)}</span>` : ".........";
          const tdAns = i < lhs.length ? `<b>${leftLetter} ➔ </b> ${matchingAns}` : "";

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
            <div class="question-text">សំណួរទី ${toKhmerNum(globalIdx)}៖ ${renderFormulaToHtml(card.question.text || 'ចូរផ្គូផ្គងល្បារ ឬនិមិត្តសញ្ញានៅជួរ (A) ទៅនឹងនិយមន័យ ឬការពិពណ៌នាដែលត្រូវគ្នានៅជួរ (B) ឱ្យបានត្រឹមត្រូវ៖')} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${toKhmerNum(card.question.points || 4)} ពិន្ទុ)</span></div>
            <table style="width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 12px; max-width: 550px; margin-left: auto; margin-right: auto; border: 2px solid #000;">
              <thead>
                <tr style="background-color: #f3f4f6; border-bottom: 2px solid #000;">
                  <th style="width: 40%; border-right: 1px solid #000; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">ជួរ (A)</th>
                  <th style="width: 42%; border-right: 1px solid #000; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">ជួរ (B)</th>
                  <th style="width: 18%; padding: 6px; text-align: center; font-size: 9.5pt; font-weight: bold;">ចម្លើយផ្គូផ្គង</th>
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
      const totalPoints = grouped.fill_blank.reduce((acc, card) => acc + (card.question.points || 2), 0);
      const allOptions = Array.from(new Set(
        grouped.fill_blank.flatMap(card => card.question.options || [])
      )).filter(Boolean);
      if (allOptions.length === 0) {
        grouped.fill_blank.forEach(card => {
          const ans = (card.question.options && card.question.options[card.question.correctIndex]) ? card.question.options[card.question.correctIndex] : '';
          if (ans) allOptions.push(ans);
        });
      }

      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី៣៖ សំណួរបំពេញចន្លោះ (${toKhmerNum(totalPoints)} ពិន្ទុ)
        </div>
        <div style="font-size: ${bodyFontSize}pt; font-weight: bold; margin-bottom: 8px; text-align: left; color: #1e293b;">
          ចូរជ្រើសរើសពាក្យក្នុងប្រអប់ខាងក្រោម ទៅបំពេញក្នុងចន្លោះនៃល្បារនីមួយៗខាងក្រោមឱ្យបានត្រឹមត្រូវ៖
        </div>
        ${allOptions.length > 0 ? `
          <div style="margin: 10px 0; padding: 8px 16px; border: 1px dashed #cbd5e1; background-color: #f8fafc; border-radius: 6px; text-align: center; font-weight: bold; font-size: ${bodyFontSize}pt; color: #1e293b;">
            ( ${allOptions.join(', ')} )
          </div>
        ` : ''}
      `;

      grouped.fill_blank.forEach((card, qIdx) => {
        globalIdx++;
        
        let fillBlankText = card.question.text;
        const ans = (card.question.options && card.question.options[card.question.correctIndex]) ? card.question.options[card.question.correctIndex] : '';
        if (ans && highlightKey) {
          const blankRegex = /_{3,}|\.{3,}|-{3,}/g;
          if (blankRegex.test(fillBlankText)) {
            fillBlankText = fillBlankText.replace(blankRegex, `<span style="color: #059669; font-weight: 900; background-color: #ecfdf5; padding: 2px 6px; border: 1px solid #a7f3d0; border-radius: 4px; font-family: sans-serif; display: inline-block; margin: 0 4px;">${ans}</span>`);
          } else {
            fillBlankText = `${fillBlankText} ➔ <span style="color: #059669; font-weight: 900; background-color: #ecfdf5; padding: 2px 6px; border: 1px solid #a7f3d0; border-radius: 4px; font-family: sans-serif; display: inline-block; margin-left: 6px;">${ans}</span>`;
          }
        }

        questionsHtml += `
          <div class="question-block" style="margin-bottom: 12px;">
            <div class="question-text" style="font-size: ${bodyFontSize}pt; line-height: 1.6; text-align: left;">
              <span style="font-weight: bold;">${toKhmerNum(qIdx + 1)}. </span>${renderFormulaToHtml(fillBlankText)} 
              <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${toKhmerNum(card.question.points || 2)} ពិន្ទុ)</span>
            </div>
          </div>
        `;
      });
    }

    // 4. Theory Section
    if (grouped.theory.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ៤៖ សំណួរទ្រឹស្ដី ឬចម្លើយខ្លី (Theory Questions) — ${toKhmerNum(grouped.theory.length)} សំណួរ
        </div>
      `;
      grouped.theory.forEach((card) => {
        globalIdx++;
        
        let theoryAnsHtml = '';
        if (highlightKey) {
          const modelAns = card.question.options && card.question.options[card.question.correctIndex] ? card.question.options[card.question.correctIndex] : card.question.explanation || "មិនទាន់មានចម្លើយគំរូ";
          theoryAnsHtml = `
            <div style="margin-top: 10px; padding: 12px; background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; text-align: left; font-family: inherit;">
              <div style="font-size: 8.5pt; font-weight: bold; color: #065f46; margin-bottom: 6px; text-transform: uppercase;">● ចម្លើយគំរូ (Model Answer)</div>
              <div style="font-size: 10pt; color: #1e293b; line-height: 1.6; white-space: pre-wrap;">${renderFormulaToHtml(modelAns)}</div>
              ${card.question.explanation && card.question.options && card.question.options[card.question.correctIndex] && card.question.explanation !== modelAns ? `
                <div style="font-size: 8.5pt; color: #64748b; margin-top: 8px; border-top: 1px dashed #d1fae5; padding-top: 6px; font-style: italic;">
                  💡 ការពន្យល់បន្ថែម៖ ${renderFormulaToHtml(card.question.explanation)}
                </div>
              ` : ''}
            </div>
          `;
        } else {
          theoryAnsHtml = `
            <div style="margin-top: 8px; font-size: 10pt; color: #999; line-height: 2;">
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
            </div>
          `;
        }

        questionsHtml += `
          <div class="question-block">
            <div class="question-text">សំណួរទី ${toKhmerNum(globalIdx)}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${toKhmerNum(card.question.points || 2)} ពិន្ទុ)</span></div>
            ${theoryAnsHtml}
          </div>
        `;
      });
    }

    // 5. Exercise Section
    if (grouped.exercise.length > 0) {
      questionsHtml += `
        <div style="font-family: ${selectedHeaderFontObj.cssValue}; font-weight: bold; font-size: ${bodyFontSize + 1}pt; border-bottom: 2px solid #000; padding-bottom: 3px; margin-top: 20px; margin-bottom: 10px; color: #000;">
          ផ្នែកទី ៥៖ លំហាត់គណនា ឬអនុវត្ត (Exercises / Problems) — ${toKhmerNum(grouped.exercise.length)} លំហាត់
        </div>
      `;
      grouped.exercise.forEach((card) => {
        globalIdx++;
        
        let exerciseAnsHtml = '';
        if (highlightKey) {
          const modelSol = card.question.options && card.question.options[card.question.correctIndex] ? card.question.options[card.question.correctIndex] : card.question.explanation || "មិនទាន់មានដំណោះស្រាយគំរូ";
          exerciseAnsHtml = `
            <div style="margin-top: 10px; padding: 12px; background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; text-align: left; font-family: inherit;">
              <div style="font-size: 8.5pt; font-weight: bold; color: #065f46; margin-bottom: 6px; text-transform: uppercase;">● ដំណោះស្រាយគំរូ (Model Solution)</div>
              <div style="font-size: 10pt; color: #1e293b; line-height: 1.6; white-space: pre-wrap;">${renderFormulaToHtml(modelSol)}</div>
              ${card.question.explanation && card.question.options && card.question.options[card.question.correctIndex] && card.question.explanation !== modelSol ? `
                <div style="font-size: 8.5pt; color: #64748b; margin-top: 8px; border-top: 1px dashed #d1fae5; padding-top: 6px; font-style: italic;">
                  💡 គន្លឹះដោះស្រាយ៖ ${renderFormulaToHtml(card.question.explanation)}
                </div>
              ` : ''}
            </div>
          `;
        } else {
          exerciseAnsHtml = `
            <div style="margin-top: 8px; font-size: 10pt; color: #999; line-height: 2;">
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
              <div>............................................................................................................................................................................</div>
            </div>
          `;
        }

        questionsHtml += `
          <div class="question-block">
            <div class="question-text">សំណួរទី ${toKhmerNum(globalIdx)}៖ ${renderFormulaToHtml(card.question.text)} <span style="font-size: 8.5pt; font-weight: normal; color: #555;">(${toKhmerNum(card.question.points || 5)} ពិន្ទុ)</span></div>
            ${exerciseAnsHtml}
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
          color: #059669;
          font-weight: bold;
          background-color: #ecfdf5;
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
            (បម្រាម៖ បេក្ខជនណាមើលសំណៅឯកសារ ចម្លងគ្នា មើលគ្នា មិនធ្វើតាមបទបញ្ជាផ្ទៃក្នុងអនុរក្សនឹងត្រូវបានពិន្ទុសូន្យ।)
          </div>
        </div>
  
        <div class="questions-container">
          ${questionsHtml}
        </div>

        <!-- Footer Signatures in Word doc -->
        <table style="width: 100%; border-collapse: collapse; margin-top: 30px; page-break-inside: avoid;">
          <tr>
            <td colspan="2" style="text-align: right; font-style: italic; font-size: 9.5pt; padding-bottom: 15px;">
              ថ្ងៃ.................. ទី......... ខែ............... ឆ្នាំ២០២.......
            </td>
          </tr>
          <tr>
            <td style="width: 50%; text-align: center; vertical-align: top; font-size: 10pt;">
              <div style="font-weight: bold; font-family: ${selectedHeaderFontObj.cssValue}; margin-bottom: 50px;">ហត្ថលេខា និងឈ្មោះគ្រូបង្រៀន</div>
              <div style="color: #94a3b8; font-size: 9pt;">.........................................................</div>
            </td>
            <td style="width: 50%; text-align: center; vertical-align: top; font-size: 10pt;">
              <div style="font-weight: bold; font-family: ${selectedHeaderFontObj.cssValue};">
                <div>បានឃើញ និងឯកភាព</div>
                <div style="font-size: 9pt; font-weight: normal;">ប្រធានគណៈកម្មការ / នាយកសាលា</div>
              </div>
              <div style="margin-top: 40px; color: #94a3b8; font-size: 9pt;">.........................................................</div>
            </td>
          </tr>
        </table>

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

  const exportToHtmlDoc = () => {
    if (!activeExam || !activeSubject) return;
    const selectedHeaderFontObj = AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0];
    const selectedBodyFontObj = AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0];

    // Map activeSubject questions with full properties
    const mappedCards = activeSubject.questions.map(q => ({
      id: q.id,
      question: q
    }));

    const htmlContent = generateDocHtml(selectedHeaderFontObj, selectedBodyFontObj, mappedCards);
    const blob = new Blob(['\ufeff' + htmlContent], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeSub = activeSubject.name.replace(/[/\\?%*:|"<>]/g, '_');
    const safeTitle = activeExam.title.replace(/[/\\?%*:|"<>]/g, '_');
    link.download = `ExamPaper_${safeSub}_${safeTitle}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportToWord = async () => {
    if (!activeExam || !activeSubject) return;
    const selectedHeaderFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0]) };
    const selectedBodyFontObj = { ...(AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0]) };
    selectedHeaderFontObj.name = selectedHeaderFontObj.wordFontName || selectedHeaderFontObj.name;
    selectedBodyFontObj.name = selectedBodyFontObj.wordFontName || selectedBodyFontObj.name;

    // Map activeSubject questions
    const questionCards = activeSubject.questions.map(q => ({
      id: q.id,
      question: {
        text: q.text,
        options: q.options,
        correctIndex: q.correctIndex,
        category: q.category,
        points: q.points
      }
    }));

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

    // Helper: Parse and convert LaTeX, Math formulas, Sub/Superscripts on-the-fly to beautiful edit-ready Docx TextRuns
    const convertHtmlToTextRuns = (
      text: string, 
      fontName: string, 
      fontSizePt: number, 
      bold: boolean = false, 
      italic: boolean = false, 
      fontColor?: string,
      isSub: boolean = false,
      isSup: boolean = false
    ): TextRun[] => {
      if (!text) return [];

      let processed = preprocessText(text);

      // Normalize ^{...} to <sup>...</sup>
      processed = processed.replace(/\^\{([^}]*)\}/g, "<sup>$1</sup>");
      // Normalize _{...} to <sub>...</sub>
      processed = processed.replace(/_\{([^}]*)\}/g, "<sub>$1</sub>");

      // Normalize simple ^... to <sup>...</sup>
      processed = processed.replace(/\^([0-9a-zA-Z+\-≈=#*]+)/g, "<sup>$1</sup>");
      // Normalize simple _... to <sub>...</sub>
      processed = processed.replace(/_([0-9a-zA-Z\x7f-\xff]+)/g, "<sub>$1</sub>");

      const runs: TextRun[] = [];
      let index = 0;

      while (index < processed.length) {
        const subIdx = processed.indexOf("<sub>", index);
        const supIdx = processed.indexOf("<sup>", index);
        const fracIdx = processed.indexOf("\\frac", index);
        const sqrtIdx = processed.indexOf("\\sqrt", index);

        const candidates = [
          { type: "sub", idx: subIdx },
          { type: "sup", idx: supIdx },
          { type: "frac", idx: fracIdx },
          { type: "sqrt", idx: sqrtIdx }
        ].filter(c => c.idx !== -1);

        if (candidates.length === 0) {
          const remainingText = processed.substring(index);
          runs.push(new TextRun({
            text: remainingText,
            font: fontName,
            size: fontSizePt * 2,
            bold,
            italics: italic,
            color: fontColor,
            subScript: isSub,
            superScript: isSup,
          }));
          break;
        }

        candidates.sort((a, b) => a.idx - b.idx);
        const nextMatch = candidates[0];

        if (nextMatch.idx > index) {
          const textBefore = processed.substring(index, nextMatch.idx);
          runs.push(new TextRun({
            text: textBefore,
            font: fontName,
            size: fontSizePt * 2,
            bold,
            italics: italic,
            color: fontColor,
            subScript: isSub,
            superScript: isSup,
          }));
        }

        index = nextMatch.idx;

        if (nextMatch.type === "sub" || nextMatch.type === "sup") {
          const isSubscript = nextMatch.type === "sub";
          const startTag = isSubscript ? "<sub>" : "<sup>";
          const endTag = isSubscript ? "</sub>" : "</sup>";
          const startIdx = index + startTag.length;
          const endIdx = processed.indexOf(endTag, startIdx);

          if (endIdx === -1) {
            runs.push(new TextRun({
              text: startTag,
              font: fontName,
              size: fontSizePt * 2,
              bold,
              italics: italic,
              color: fontColor,
              subScript: isSub,
              superScript: isSup,
            }));
            index = startIdx;
          } else {
            const innerText = processed.substring(startIdx, endIdx);
            const innerRuns = convertHtmlToTextRuns(
              innerText,
              fontName,
              fontSizePt,
              bold,
              italic,
              fontColor,
              isSub || isSubscript,
              isSup || !isSubscript
            );
            runs.push(...innerRuns);
            index = endIdx + endTag.length;
          }
        } else if (nextMatch.type === "sqrt") {
          let innerText = "";
          let nextCharIdx = index + 5; // skip "\sqrt"
          while (nextCharIdx < processed.length && /\s/.test(processed[nextCharIdx])) {
            nextCharIdx++;
          }
          if (processed[nextCharIdx] === "{") {
            let braceCount = 1;
            let scanIdx = nextCharIdx + 1;
            while (scanIdx < processed.length && braceCount > 0) {
              if (processed[scanIdx] === "{") braceCount++;
              else if (processed[scanIdx] === "}") braceCount--;
              scanIdx++;
            }
            if (braceCount === 0) {
              innerText = processed.substring(nextCharIdx + 1, scanIdx - 1);
              index = scanIdx;
            } else {
              innerText = processed.substring(nextCharIdx + 1);
              index = processed.length;
            }
          } else {
            innerText = processed[nextCharIdx] || "";
            index = nextCharIdx + 1;
          }

          runs.push(new TextRun({
            text: "√(",
            font: fontName,
            size: fontSizePt * 2,
            bold: true,
            italics: italic,
            color: fontColor,
            subScript: isSub,
            superScript: isSup,
          }));

          const innerRuns = convertHtmlToTextRuns(
            innerText,
            fontName,
            fontSizePt,
            bold,
            italic,
            fontColor,
            isSub,
            isSup
          );
          runs.push(...innerRuns);

          runs.push(new TextRun({
            text: ")",
            font: fontName,
            size: fontSizePt * 2,
            bold: true,
            italics: italic,
            color: fontColor,
            subScript: isSub,
            superScript: isSup,
          }));
        } else if (nextMatch.type === "frac") {
          let numText = "";
          let denText = "";
          let scanIdx = index + 5; // skip "\frac"
          
          const parseCurlyBlock = () => {
            while (scanIdx < processed.length && /\s/.test(processed[scanIdx])) {
              scanIdx++;
            }
            if (processed[scanIdx] === "{") {
              let braceCount = 1;
              let startBlock = scanIdx + 1;
              scanIdx++;
              while (scanIdx < processed.length && braceCount > 0) {
                if (processed[scanIdx] === "{") braceCount++;
                else if (processed[scanIdx] === "}") braceCount--;
                scanIdx++;
              }
              if (braceCount === 0) {
                return processed.substring(startBlock, scanIdx - 1);
              }
            }
            return "";
          };

          numText = parseCurlyBlock();
          denText = parseCurlyBlock();

          if (numText || denText) {
            index = scanIdx;
            
            runs.push(new TextRun({
              text: "(",
              font: fontName,
              size: fontSizePt * 2,
              bold,
              italics: italic,
              color: fontColor,
              subScript: isSub,
              superScript: isSup,
            }));

            const numRuns = convertHtmlToTextRuns(
              numText,
              fontName,
              fontSizePt,
              bold,
              italic,
              fontColor,
              isSub,
              isSup
            );
            runs.push(...numRuns);

            runs.push(new TextRun({
              text: " / ",
              font: fontName,
              size: fontSizePt * 2,
              bold: true,
              italics: italic,
              color: fontColor,
              subScript: isSub,
              superScript: isSup,
            }));

            const denRuns = convertHtmlToTextRuns(
              denText,
              fontName,
              fontSizePt,
              bold,
              italic,
              fontColor,
              isSub,
              isSup
            );
            runs.push(...denRuns);

            runs.push(new TextRun({
              text: ")",
              font: fontName,
              size: fontSizePt * 2,
              bold,
              italics: italic,
              color: fontColor,
              subScript: isSub,
              superScript: isSup,
            }));
          } else {
            runs.push(new TextRun({
              text: "\\frac",
              font: fontName,
              size: fontSizePt * 2,
              bold,
              italics: italic,
              color: fontColor,
              subScript: isSub,
              superScript: isSup,
            }));
            index = index + 5;
          }
        }
      }

      if (runs.length === 0) {
        runs.push(new TextRun({
          text: "",
          font: fontName,
          size: fontSizePt * 2,
        }));
      }

      return runs;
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
      color: "FFFFFF"
    };

    const cellBordersNone = {
      top: borderNone,
      bottom: borderNone,
      left: borderNone,
      right: borderNone,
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
              borders: cellBordersNone,
              children: leftCellChildren,
            }),
            new TableCell({
              width: { size: pctCenter, type: WidthType.PERCENTAGE },
              borders: cellBordersNone,
              children: centerCellChildren,
            }),
            new TableCell({
              width: { size: pctRight + pctScore, type: WidthType.PERCENTAGE },
              borders: cellBordersNone,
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
      choice: [] as any[],
      matching: [] as any[],
      fill_blank: [] as any[],
      theory: [] as any[],
      exercise: [] as any[],
    };

    questionCards.forEach(card => {
      const q = card.question;
      const cat = q.category || 'choice';
      if (grouped[cat]) {
        grouped[cat].push(card);
      } else {
        grouped['choice'].push(card);
      }
    });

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
                borders: cellBordersNone,
                children: [
                   new Paragraph({
                    spacing: { before: 40, after: 40 },
                    children: [
                      new TextRun({
                        text: `${getOptionPrefix(i)}. `,
                        font: selectedBodyFontObj.name,
                        size: bodyFontSize * 2,
                        bold: true,
                        color: isCorrect1 ? "047857" : undefined,
                      }),
                      ...convertHtmlToTextRuns(opt1, selectedBodyFontObj.name, bodyFontSize, isCorrect1, false, isCorrect1 ? "047857" : undefined)
                    ]
                  })
                ]
              })
            ];

            if (opt2 !== undefined) {
              cells.push(
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: cellBordersNone,
                  children: [
                    new Paragraph({
                      spacing: { before: 40, after: 40 },
                      children: [
                        new TextRun({
                          text: `${getOptionPrefix(i + 1)}. `,
                          font: selectedBodyFontObj.name,
                          size: bodyFontSize * 2,
                          bold: true,
                          color: isCorrect2 ? "047857" : undefined,
                        }),
                        ...convertHtmlToTextRuns(opt2, selectedBodyFontObj.name, bodyFontSize, isCorrect2, false, isCorrect2 ? "047857" : undefined)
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
                spacing: { before: 40, after: 40 },
                children: [
                  new TextRun({
                    text: `${getOptionPrefix(oIdx)}. `,
                    font: selectedBodyFontObj.name,
                    size: bodyFontSize * 2,
                    bold: true,
                    color: isCorrect ? "047857" : undefined,
                  }),
                  ...convertHtmlToTextRuns(opt, selectedBodyFontObj.name, bodyFontSize, isCorrect, false, isCorrect ? "047857" : undefined)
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
                    text: `${leftLetter} ➔ `,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                  }),
                  highlightKey ? new TextRun({
                    text: `${getMatchingAnswerForIndex(card.question, i + 1)}`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                    color: "059669"
                  }) : new TextRun({
                    text: ".........",
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 0.5) * 2,
                    bold: true,
                    color: "888888"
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
      const totalPoints = grouped.fill_blank.reduce((acc, card) => acc + (card.question.points || 2), 0);
      const allOptions = Array.from(new Set(
        grouped.fill_blank.flatMap(card => card.question.options || [])
      )).filter(Boolean);
      if (allOptions.length === 0) {
        grouped.fill_blank.forEach(card => {
          const ans = (card.question.options && card.question.options[card.question.correctIndex]) ? card.question.options[card.question.correctIndex] : '';
          if (ans) allOptions.push(ans);
        });
      }

      childrenElements.push(createSectionHeader(`ផ្នែកទី៣៖ សំណួរបំពេញចន្លោះ (${toKhmerNum(totalPoints)} ពិន្ទុ)`));
      
      // Instruction
      childrenElements.push(
        new Paragraph({
          spacing: { before: 120, after: 60 },
          children: [
            new TextRun({
              text: "ចូរជ្រើសរើសពាក្យក្នុងប្រអប់ខាងក្រោម ទៅបំពេញក្នុងចន្លោះនៃល្បារនីមួយៗខាងក្រោមឱ្យបានត្រឹមត្រូវ៖",
              font: selectedBodyFontObj.name,
              size: bodyFontSize * 2,
              bold: true,
            })
          ]
        })
      );

      // Options
      if (allOptions.length > 0) {
        childrenElements.push(
          new Paragraph({
            spacing: { before: 60, after: 120 },
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `( ${allOptions.join(', ')} )`,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              })
            ]
          })
        );
      }

      grouped.fill_blank.forEach((card, qIdx) => {
        globalIdx++;
        childrenElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: `${toKhmerNum(qIdx + 1)}. `,
                font: selectedBodyFontObj.name,
                size: bodyFontSize * 2,
                bold: true,
              }),
              ...(() => {
                let fillBlankText = card.question.text;
                const ans = (card.question.options && card.question.options[card.question.correctIndex]) ? card.question.options[card.question.correctIndex] : '';
                if (ans && highlightKey) {
                  const blankRegex = /_{3,}|\.{3,}|-{3,}/g;
                  if (blankRegex.test(fillBlankText)) {
                    fillBlankText = fillBlankText.replace(blankRegex, ` [${ans}] `);
                  } else {
                    fillBlankText = `${fillBlankText} ➔ [${ans}]`;
                  }
                }
                return convertHtmlToTextRuns(fillBlankText, selectedBodyFontObj.name, bodyFontSize);
              })(),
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

        if (highlightKey) {
          const modelAns = card.question.options && card.question.options[card.question.correctIndex] ? card.question.options[card.question.correctIndex] : card.question.explanation || "មិនទាន់មានចម្លើយគំរូ";
          childrenElements.push(
            new Paragraph({
              spacing: { before: 120, after: 120 },
              children: [
                new TextRun({
                  text: "ចម្លើយគំរូ (Model Answer)៖ ",
                  font: selectedBodyFontObj.name,
                  size: bodyFontSize * 2,
                  bold: true,
                  color: "059669",
                }),
                ...convertHtmlToTextRuns(modelAns, selectedBodyFontObj.name, bodyFontSize)
              ]
            })
          );
          if (card.question.explanation && card.question.options && card.question.options[card.question.correctIndex]) {
            childrenElements.push(
              new Paragraph({
                spacing: { before: 60, after: 120 },
                children: [
                  new TextRun({
                    text: `💡 ការពន្យល់បន្ថែម៖ ${card.question.explanation}`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 1) * 2,
                    italics: true,
                    color: "555555"
                  })
                ]
              })
            );
          }
        } else {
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

        if (highlightKey) {
          const modelSol = card.question.options && card.question.options[card.question.correctIndex] ? card.question.options[card.question.correctIndex] : card.question.explanation || "មិនទាន់មានដំណោះស្រាយគំរូ";
          childrenElements.push(
            new Paragraph({
              spacing: { before: 120, after: 120 },
              children: [
                new TextRun({
                  text: "ដំណោះស្រាយគំរូ (Model Solution)៖ ",
                  font: selectedBodyFontObj.name,
                  size: bodyFontSize * 2,
                  bold: true,
                  color: "059669",
                }),
                ...convertHtmlToTextRuns(modelSol, selectedBodyFontObj.name, bodyFontSize)
              ]
            })
          );
          if (card.question.explanation && card.question.options && card.question.options[card.question.correctIndex]) {
            childrenElements.push(
              new Paragraph({
                spacing: { before: 60, after: 120 },
                children: [
                  new TextRun({
                    text: `💡 គន្លឹះដោះស្រាយ៖ ${card.question.explanation}`,
                    font: selectedBodyFontObj.name,
                    size: (bodyFontSize - 1) * 2,
                    italics: true,
                    color: "555555"
                  })
                ]
              })
            );
          }
        } else {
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
      const safeSub = activeSubject.name.replace(/[/\\?%*:|"<>]/g, '_');
      const safeTitle = activeExam.title.replace(/[/\\?%*:|"<>]/g, '_');
      link.download = `ExamPaper_${safeSub}_${safeTitle}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("docx Packer failed, falling back to legacy format: ", err);
      exportToHtmlDoc();
    }
  };

  const selectedHeaderFontObj = AVAILABLE_FONTS.find(f => f.id === headerFont) || AVAILABLE_FONTS[0];
  const selectedBodyFontObj = AVAILABLE_FONTS.find(f => f.id === bodyFont) || AVAILABLE_FONTS[0];

  const headerInlineStyle = {
    fontFamily: selectedHeaderFontObj.cssValue,
    fontSize: `${headerFontSize}pt`
  };

  const bodyInlineStyle = {
    fontFamily: selectedBodyFontObj.cssValue,
    fontSize: `${bodyFontSize}pt`
  };

  const layoutWidths = getLayoutClasses(headerLayout);

  const renderDotField = (val: string, fallback: string) => {
    return val && val.trim() !== '' ? val : fallback;
  };

  const SovannaphumiLogoSVG = () => (
    <svg viewBox="0 0 100 100" className="w-12 h-12 mx-auto">
      <circle cx="50" cy="50" r="45" fill="#f8fafc" stroke="#1e40af" strokeWidth="3" />
      <circle cx="50" cy="50" r="38" fill="#0284c7" />
      <text x="50" y="55" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900" fontFamily="sans-serif">SPS</text>
    </svg>
  );

  const filteredExams = exams.filter(e => e.type === activeType);

  return (
    <div className="p-4 sm:p-6 w-full max-w-7xl mx-auto space-y-6">
      
      {/* Header and Layout Meta */}
      <div className={`p-6 rounded-3xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all duration-300 shadow-sm relative overflow-hidden ${
        isDarkMode ? 'bg-[#111827] border-indigo-950/80' : 'bg-white border-slate-200'
      }`}>
        <div className="flex items-center gap-4 relative z-10">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black shadow-md shadow-indigo-600/20">
            {activeMainTab === 'exams' ? (
              <GraduationCap className="w-6 h-6 animate-pulse" />
            ) : activeMainTab === 'lessons' ? (
              <BookOpen className="w-6 h-6 animate-pulse" />
            ) : (
              <FolderDown className="w-6 h-6 animate-pulse" />
            )}
          </div>
          <div className="text-left">
            <h1 className="text-xl sm:text-2xl font-black font-sans tracking-tight text-indigo-600 dark:text-indigo-400">
              {activeMainTab === 'exams'
                ? 'បន្ទប់វិញ្ញាសាប្រឡង'
                : activeMainTab === 'lessons'
                ? 'បន្ទប់មេរៀន និងឯកសារបង្រៀន'
                : 'ឯកសារពីខាងក្រៅ (PDF & PowerPoint)'}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
              {activeMainTab === 'exams'
                ? 'រៀបចំ បង្កើត និងកែសម្រួលវិញ្ញាសាប្រចាំខែ និងឆមាស សម្រាប់ថ្នាក់រៀន'
                : activeMainTab === 'lessons'
                ? 'គ្រប់គ្រងឯកសារ Word, ស្លាយបង្រៀន, និងកិច្ចតែងការបង្រៀន ៥ ជំហាន'
                : 'បញ្ចូលឯកសារ PDF និងស្លាយ PowerPoint ពីក្រៅ ជាមួយការបើកមើលជា Visual PowerPoint'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 relative z-10">
          <span className="text-[11px] font-black font-mono px-3 py-1.5 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/10">
            {activeClassName ? `ថ្នាក់៖ ${activeClassName}` : 'ថ្នាក់រៀនគ្មានឈ្មោះ'}
          </span>
          {activeMainTab === 'exams' && (
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="flex items-center gap-2 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black font-sans text-xs transition-all cursor-pointer active:scale-95 shadow-md shadow-indigo-600/10 shrink-0 border-none"
            >
              <Plus className="w-4 h-4" />
              <span>បង្កើតវិញ្ញាសាថ្មី</span>
            </button>
          )}
        </div>
      </div>

      {/* Classroom Switcher Bar for fast class switching & isolation */}
      {classes && classes.length > 0 && (
        <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
          isDarkMode ? 'bg-[#111827] border-indigo-950/80' : 'bg-white border-slate-200'
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
              <School className="w-4 h-4 text-indigo-500" />
              <span>ជ្រើសរើសថ្នាក់រៀន៖</span>
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {classes.map((cls) => {
                const isActive = cls.id === activeClassId;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => onSwitchClass?.(cls.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20'
                        : isDarkMode
                        ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {cls.isPinned && (
                      <Pin className={`w-3 h-3 -rotate-45 shrink-0 ${isActive ? 'text-amber-300 fill-amber-300' : 'text-amber-500 fill-amber-500'}`} />
                    )}
                    <span>{cls.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {classes.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const other = classes.find(c => c.id !== activeClassId);
                if (other) setCopySourceClassId(other.id);
                setIsCopyModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/60 transition-all cursor-pointer shrink-0"
              title="ចម្លងវិញ្ញាសាពីថ្នាក់រៀនផ្សេងមកប្រើប្រាស់ក្នុងថ្នាក់នេះ"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>ចម្លងវិញ្ញាសាពីថ្នាក់ផ្សេង...</span>
            </button>
          )}
        </div>
      )}

      {/* Subject Switcher Bar for Subject Scoping */}
      {subjects && subjects.length > 0 && (
        <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
          isDarkMode ? 'bg-[#111827] border-indigo-950/80' : 'bg-white border-slate-200'
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0">
              <BookOpen className="w-4 h-4 text-emerald-500" />
              <span>មុខវិជ្ជា៖</span>
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {subjects.map((subj) => {
                const isActive = subj.id === propActiveSubjectId;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => onSelectSubject?.(subj.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/20'
                        : isDarkMode
                        ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    <span>{subj.icon || '📚'}</span>
                    <span>{subj.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {propActiveSubjectName && (
            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
              វិញ្ញាសាដាច់ដោយឡែកសម្រាប់៖ {propActiveSubjectName}
            </span>
          )}
        </div>
      )}

      {/* Main Mode Navigation Tabs (បន្ទប់វិញ្ញាសា និង មេរៀន) */}
      <div className={`p-1.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
        isDarkMode ? 'bg-[#111827] border-indigo-950/80' : 'bg-white border-slate-200'
      }`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveMainTab('exams')}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl font-black font-sans text-xs sm:text-sm transition-all cursor-pointer border-none shrink-0 ${
              activeMainTab === 'exams'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>បន្ទប់វិញ្ញាសា</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
              activeMainTab === 'exams' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}>
              {exams.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMainTab('lessons')}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl font-black font-sans text-xs sm:text-sm transition-all cursor-pointer border-none shrink-0 ${
              activeMainTab === 'lessons'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>មេរៀន</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-sans font-bold ${
              activeMainTab === 'lessons'
                ? 'bg-white/20 text-white'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
            }`}>
              Word • ស្លាយ • កិច្ចតែងការ
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMainTab('external')}
            className={`flex items-center gap-2.5 px-5 py-2.5 rounded-xl font-black font-sans text-xs sm:text-sm transition-all cursor-pointer border-none shrink-0 ${
              activeMainTab === 'external'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
            }`}
          >
            <FolderDown className="w-4 h-4" />
            <span>ឯកសារពីខាងក្រៅ</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-sans font-bold ${
              activeMainTab === 'external'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
            }`}>
              PDF • PowerPoint
            </span>
          </button>
        </div>
      </div>

      {activeMainTab === 'exams' ? (
      /* Main split dashboard view */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Exams Categorization & lists */}
        <div className="lg:col-span-4 space-y-4">
          <div className={`p-4 rounded-3xl border transition-all duration-300 bg-white dark:bg-[#111827] ${
            isDarkMode ? 'border-indigo-950/80' : 'border-slate-200'
          }`}>
            <h3 className="text-xs font-black font-sans text-slate-400 dark:text-slate-500 uppercase tracking-wilder mb-3 pl-1">
              ប្រភេទវិញ្ញាសាប្រឡង
            </h3>
            <div className="grid grid-cols-2 gap-2 bg-slate-100 dark:bg-slate-900/40 p-1 rounded-2xl border border-slate-200/50 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActiveType('monthly');
                  const list = exams.filter(e => e.type === 'monthly');
                  if (list.length > 0) setSelectedExamId(list[0].id);
                }}
                className={`py-2 rounded-xl text-center text-xs font-bold transition-all cursor-pointer ${
                  activeType === 'monthly'
                    ? 'bg-indigo-600 text-white shadow-sm font-extrabold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                វិញ្ញាសាប្រចាំខែ
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveType('semester');
                  const list = exams.filter(e => e.type === 'semester');
                  if (list.length > 0) setSelectedExamId(list[0].id);
                }}
                className={`py-2 rounded-xl text-center text-xs font-bold transition-all cursor-pointer ${
                  activeType === 'semester'
                    ? 'bg-indigo-600 text-white shadow-sm font-extrabold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                វិញ្ញាសាឆមាស
              </button>
            </div>
          </div>

          {/* List of active exams */}
          <div className="space-y-2">
            {filteredExams.length === 0 ? (
              <div className={`p-8 text-center rounded-3xl border ${
                isDarkMode ? 'bg-[#111827]/40 border-slate-800/80 text-slate-500' : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}>
                <FileText className="w-8 h-8 mx-auto opacity-30 mb-2" />
                <p className="text-xs font-bold">មិនទាន់មានវិញ្ញាសាបង្កើតនៅឡើយទេ</p>
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="mt-2 text-[11px] font-black text-indigo-600 hover:underline"
                >
                  ចុចបង្កើតសំណួរឥឡូវនេះ
                </button>
              </div>
            ) : (
              filteredExams.map((exam) => {
                const isActive = exam.id === selectedExamId;
                return (
                  <div
                    key={exam.id}
                    onClick={() => setSelectedExamId(exam.id)}
                    className={`p-4 rounded-3xl border transition-all duration-300 cursor-pointer flex items-center justify-between gap-3 text-left relative overflow-hidden group ${
                      isActive 
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-600/10' 
                        : isDarkMode
                          ? 'bg-[#111827] border-indigo-950/80 text-slate-300 hover:border-indigo-800/50'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-white/10 text-white' : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400'
                      }`}>
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-extrabold text-xs sm:text-sm truncate">
                          {exam.title}
                        </h4>
                        <p className={`text-[10px] mt-0.5 truncate ${isActive ? 'text-indigo-100' : 'text-slate-400'}`}>
                          សាលា៖ {formatSchoolName(exam.schoolName)} • {exam.subjects.length} មុខវិជ្ជា
                        </p>
                      </div>
                    </div>
                    
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteExam(exam.id);
                      }}
                      className={`p-1.5 rounded-lg shrink-0 opacity-0 group-hover:opacity-100 transition-all ${
                        isActive 
                          ? 'hover:bg-white/10 text-white/80 hover:text-white' 
                          : 'hover:bg-red-500/10 text-slate-400 hover:text-red-500'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Manage active exam & questions table */}
        <div className="lg:col-span-8">
          {activeExam ? (
            <div className={`rounded-3xl border p-5 space-y-6 transition-all duration-300 bg-white dark:bg-[#111827] ${
              isDarkMode ? 'border-indigo-950/80 shadow-none' : 'border-slate-200 shadow-sm'
            }`}>
              
              {/* Header inside specific Exam detailed workspace */}
              {isEditingMeta ? (
                <div className="border-b pb-5 dark:border-slate-800/80 w-full">
                  <div className="bg-slate-50 dark:bg-slate-900/60 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-4 w-full text-left">
                    <h3 className="font-sans font-bold text-xs sm:text-sm text-indigo-600 dark:text-indigo-400">
                      កែសម្រួលព័ត៌មានទូទៅនៃវិញ្ញាសា (Edit Exam Metadata)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase">ឈ្មោះខែ/វិញ្ញាសា</label>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-bold dark:text-white outline-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase">ឈ្មោះសាលា</label>
                        <input
                          type="text"
                          value={editSchool}
                          onChange={(e) => setEditSchool(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-bold dark:text-white outline-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase">រយៈពេលប្រឡង</label>
                        <input
                          type="text"
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-bold dark:text-white outline-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase">កាលបរិច្ឆេទ</label>
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-xs font-bold dark:text-white outline-indigo-500"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setIsEditingMeta(false)}
                        className="flex items-center gap-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer border-none shadow-none"
                      >
                        <X className="w-4 h-4" />
                        បោះបង់
                      </button>
                      <button
                        type="button"
                        onClick={saveMetaEdits}
                        className="flex items-center gap-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer border-none shadow-sm shadow-emerald-500/10"
                      >
                        <Check className="w-4 h-4" />
                        រក្សាទុក
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b pb-4 dark:border-slate-800/80">
                  <div className="text-left min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base sm:text-lg font-black text-indigo-600 dark:text-indigo-400 truncate">
                        {activeExam.title} 
                      </h2>
                      <button
                        type="button"
                        onClick={startEditingMeta}
                        title="កែសម្រួលឈ្មោះខែ ឬឈ្មោះកម្មវិធីប្រឡង"
                        className="p-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-850 text-indigo-500 hover:text-indigo-650 transition-all border-none cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    
                    {/* Meta lists in Cambodian row pattern */}
                    <div className="flex flex-wrap items-center gap-y-1.5 gap-x-4 mt-2 text-[11px] font-bold text-slate-400 dark:text-slate-500">
                      <span className="flex items-center gap-1">
                        <School className="w-3 h-3 text-indigo-500" />
                        {formatSchoolName(activeExam.schoolName)}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-indigo-505" />
                        រយៈពេល៖ {activeExam.timeLimit}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-indigo-505" />
                        កាលបរិច្ឆេទ៖ {activeExam.examDate}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 w-full sm:w-80 xl:w-96 shrink-0 self-stretch">
                    <button
                      type="button"
                      onClick={() => setIsExpertAiModalOpen(true)}
                      className="flex items-center gap-2 px-4 py-2.5 bg-amber-650 hover:bg-amber-750 text-white rounded-xl font-black text-xs sm:text-sm shadow-md shadow-amber-500/15 cursor-pointer active:scale-95 transition-all outline-none border-none bg-amber-600 hover:bg-amber-700"
                    >
                      <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
                      <span className="truncate">បង្កើតសំណួរវិញ្ញាសារ (AI Expert)</span>
                    </button>
                    <button
                      type="button"
                      onClick={openQuestionsEditor}
                      className="flex items-center gap-2 px-4 py-2.5 bg-purple-650 hover:bg-purple-750 text-white rounded-xl font-black text-xs sm:text-sm shadow-md shadow-purple-650/15 cursor-pointer active:scale-95 transition-all outline-none border-none bg-purple-600 hover:bg-purple-700"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="truncate">បង្កើតសំណួរវិញ្ញាសារ (ធម្មតា)</span>
                    </button>
                    <button
                      type="button"
                      onClick={openQuestionsEditor}
                      className="flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-xs sm:text-sm shadow-md shadow-amber-500/15 cursor-pointer active:scale-95 transition-all outline-none border-none"
                    >
                      <Edit3 className="w-4 h-4 shrink-0" />
                      <span className="truncate">កែសម្រួលសំណួរ & ចម្លើយ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPrintPreviewOpen(true);
                        window.scrollTo({ top: 300, behavior: 'smooth' });
                      }}
                      className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black text-xs sm:text-sm shadow-md shadow-indigo-600/15 cursor-pointer active:scale-95 transition-all outline-none border-none"
                    >
                      <Printer className="w-4 h-4 shrink-0" />
                      <span className="truncate">ទម្រង់ព្រីនរៀបចំវិញ្ញាសារ</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Subject Tabs - រៀបចំវិញ្ញាសារ */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border dark:border-slate-800 px-3 py-0.5 rounded-xl font-bold text-[11px] text-slate-500">
                    <BookOpen className="w-3 h-3 text-indigo-500" />
                    រៀបចំវិញ្ញាសារមុខវិជ្ជា៖
                  </div>
                  <div className="flex items-center gap-1">
                    {isAddingSubject ? (
                      <form onSubmit={handleAddSubject} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          placeholder="ឈ្មោះមុខវិជ្ជាថ្មី..."
                          value={customSubjectName}
                          onChange={(e) => setCustomSubjectName(e.target.value)}
                          className="px-2.5 py-1 border border-slate-300 dark:border-slate-800 rounded-lg text-xs font-bold dark:bg-slate-900 dark:text-white outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 bg-emerald-600 text-white rounded-lg text-[10px] font-extrabold cursor-pointer transition-all border-none"
                        >
                          បន្ថែម
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddingSubject(false)}
                          className="px-2 py-1 bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-white rounded-lg text-[10px] font-extrabold cursor-pointer transition-all border-none"
                        >
                          បិទ
                        </button>
                      </form>
                    ) : (
                      <button
                        onClick={() => setIsAddingSubject(true)}
                        className="flex items-center gap-1 px-2.5 py-1 border border-dashed border-indigo-505 dark:border-indigo-400 bg-indigo-500/5 hover:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-extrabold rounded-lg cursor-pointer transition-all border-indigo-500"
                      >
                        <Plus className="w-3 h-3" />
                        <span>បន្ថែមមុខវិជ្ជាប្រឡង</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeExam.subjects.length === 0 ? (
                    <div className="w-full py-4 px-5 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-slate-400 text-xs">
                      មិនទាន់មានមុខវិជ្ជាប្រឡងនៅឡើយទេ សូមចុច «+ បន្ថែមមុខវិជ្ជាប្រឡង» ខាងលើ
                    </div>
                  ) : (
                    activeExam.subjects.map((sub) => {
                      const isSelected = sub.id === activeSubjectId;
                      return (
                        <div key={sub.id} className="relative flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActiveSubjectId(sub.id)}
                            className={`px-4 py-2.5 rounded-2xl font-black font-sans text-xs transition-all border cursor-pointer select-none ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-600/15'
                                : isDarkMode
                                  ? 'bg-[#182033] border-indigo-950/80 text-white hover:bg-[#1f2942]'
                                  : 'bg-slate-50 border-slate-200 text-slate-650 hover:bg-slate-100'
                            }`}
                          >
                            📚 {sub.name} ({sub.questions.length})
                          </button>
                          
                          {/* Option to delete category */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSubject(sub.id);
                            }}
                            title="លុបមុខវិជ្ជា"
                            className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center font-black text-[9px] shadow cursor-pointer transition-all border-none z-10 active:scale-90"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Questions sheet lists */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-wilder">
                    បញ្ជីសំណួរ & ជម្រើសចម្លើយ មេរៀនប្រឡង
                  </h3>
                  <div className="text-[10px] font-sans font-black text-indigo-600 dark:text-indigo-400">
                    សរុប {activeSubject?.questions.length || 0} សំណួរ • ពិន្ទុសរុប { (activeSubject?.questions.length || 0) * 2 } ពិន្ទុ
                  </div>
                </div>

                <div className="space-y-3.5">
                  {(!activeSubject || activeSubject.questions.length === 0) ? (
                    <div className="py-10 px-6 text-center rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800/80 space-y-3">
                      <HelpCircle className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700" />
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {activeSubject ? 'មិនទាន់មានសំណួរនៅក្នុងមុខវិជ្ជានេះនៅឡើយទេ' : 'មិនទាន់មានមុខវិជ្ជា ឬសំណួរនៅឡើយទេ — ចុចប៊ូតុងខាងក្រោមដើម្បីបង្កើតភ្លាមៗ'}
                      </p>
                      <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                        <button
                          type="button"
                          onClick={openQuestionsEditor}
                          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow transition-all cursor-pointer border-none flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>បន្ថែមសំណួរដោយដៃ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsExpertAiModalOpen(true)}
                          className="px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow transition-all cursor-pointer border-none flex items-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>បង្កើតដោយ AI</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    activeSubject.questions.map((q, idx) => (
                    <div
                      key={q.id ? `q-list-${q.id}-${idx}` : `q-list-idx-${idx}`}
                      className={`p-4 rounded-3xl border transition-all duration-300 text-left space-y-3 ${
                        isDarkMode ? 'bg-[#131b2e]/40 border-indigo-950/40 text-slate-200' : 'bg-slate-50/50 border-slate-150 text-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h4 className="font-extrabold text-xs sm:text-sm leading-relaxed">
                            {q.text}
                          </h4>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                          +{q.points || 2} ពិន្ទុ
                        </span>
                      </div>

                      {/* Dynamic Options or visual representation based on Category */}
                      {(!q.category || q.category === 'choice') ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-8">
                          {q.options.map((opt, oIdx) => {
                            const isCorrect = oIdx === q.correctIndex;
                            return (
                              <div 
                                key={q.id ? `opt-${q.id}-${oIdx}` : `opt-idx-${idx}-${oIdx}`} 
                                className={`p-2.5 rounded-xl border text-[11px] font-bold transition-all flex items-center gap-2 ${
                                  isCorrect 
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 font-extrabold'
                                    : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-500'
                                }`}
                              >
                                <span className={`w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${
                                  isCorrect ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                }`}>
                                  {String.fromCharCode(97 + oIdx).toUpperCase()}
                                </span>
                                <span className="truncate">{opt}</span>
                                {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 ml-auto" />}
                              </div>
                            );
                          })}
                        </div>
                      ) : q.category === 'matching' ? (
                        <div className="pl-8 space-y-2">
                          <span className="text-[10px] font-black uppercase text-indigo-500 tracking-wider">របៀបផ្គូផ្គង៖</span>
                          <div className="grid grid-cols-2 gap-3 max-w-md">
                            <div className="p-3 rounded-2xl bg-indigo-500/5 border border-indigo-500/10 space-y-1.5">
                              <span className="text-[9px] font-bold text-slate-400">ផ្នែកខាងឆ្វេង (Column A)</span>
                              <div className="text-[11px] font-bold space-y-1 dark:text-slate-200">
                                <div>១. {q.options[0] || '---'}</div>
                                <div>២. {q.options[1] || '---'}</div>
                              </div>
                            </div>
                            <div className="p-3 rounded-2xl bg-indigo-500/5 border border-indigo-500/10 space-y-1.5">
                              <span className="text-[9px] font-bold text-slate-400">ផ្នែកខាងស្តាំ (Column B)</span>
                              <div className="text-[11px] font-bold space-y-1 dark:text-slate-200">
                                <div>ក. {q.options[2] || '---'}</div>
                                <div>ខ. {q.options[3] || '---'}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : q.category === 'fill_blank' ? (
                        <div className="pl-8">
                          <div className="p-2.5 rounded-xl border border-dashed border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400 text-xs font-bold inline-flex items-center gap-1.5">
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>សិស្សបំពេញចម្លើយត្រង់ចុចៗ "............."</span>
                          </div>
                        </div>
                      ) : q.category === 'theory' ? (
                        <div className="pl-8 space-y-1 w-full max-w-md opacity-75">
                          <span className="text-[9px] font-bold text-slate-400 uppercase">បន្ទាត់សរសេរចម្លើយសិស្ស (៥ បន្ទាត់សន្លឹកកិច្ចការ)៖</span>
                          {[1, 2, 3, 4, 5].map((line) => (
                            <div key={`theory-line-${idx}-${line}`} className="border-b border-dashed border-slate-350 dark:border-slate-800 h-4.5 w-full"></div>
                          ))}
                        </div>
                      ) : (
                        <div className="pl-8 space-y-1 w-full max-w-md opacity-75">
                          <span className="text-[9px] font-bold text-slate-400 uppercase">បន្ទាត់សរសេរគណនា ឬតែងសេចក្ដី (៨ បន្ទាត់សន្លឹកកិច្ចការ)៖</span>
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((line) => (
                            <div key={`calc-line-${idx}-${line}`} className="border-b border-dashed border-slate-350 dark:border-slate-800 h-4.5 w-full"></div>
                          ))}
                        </div>
                      )}

                      {q.explanation && (
                        <p className="text-[10px] font-semibold text-slate-400 pl-8 bg-slate-100/40 dark:bg-slate-900/40 p-2 rounded-xl border border-dashed dark:border-slate-800/60">
                          💡 គន្លឹះយល់ដឹង៖ {q.explanation}
                        </p>
                      )}
                    </div>
                  )))}
                </div>
              </div>

              {/* Printable container & Preview panel */}
              {isPrintPreviewOpen && (
                <div className={`p-6 rounded-3xl border-2 border-dashed space-y-6 ${
                  isDarkMode ? 'bg-[#0f172a] border-slate-800 text-white' : 'bg-indigo-50/20 border-slate-350 text-slate-900'
                }`}>
                  <div className="flex items-center justify-between border-b pb-3 border-dashed">
                    <div className="text-left">
                      <h3 className="font-extrabold text-sm text-indigo-600 dark:text-indigo-400">
                        ក្រដាសសំណួរវិញ្ញាសាពិត (Exam Paper Worksheet Preview)
                      </h3>
                      <p className="text-[10px] text-slate-400">គំរូទម្រង់ស្អាត ងាយស្រួលព្រីនចេញ ឬទាញយកទុកប្រើប្រាស់ផ្លូវការ</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setIsExportModalOpen(true)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 dark:bg-indigo-700 text-white text-[10px] font-black rounded-lg cursor-pointer hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-all border-none shadow-sm"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>កំណត់ទម្រង់ & នាំចេញ (Configure & Export)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-black rounded-lg cursor-pointer hover:bg-emerald-700 transition-all border-none shadow-sm"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>ព្រីនវិញ្ញាសា ឬរក្សាទុក PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPrintPreviewOpen(false)}
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-650 rounded-lg border-none"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Standard Cambodian Official Exam Layout Paper Sheets (Dynamic Preview) */}
                  <div 
                    style={{
                      paddingTop: `${marginTop}${marginUnit}`,
                      paddingBottom: `${marginBottom}${marginUnit}`,
                      paddingLeft: `${marginLeft}${marginUnit}`,
                      paddingRight: `${marginRight}${marginUnit}`,
                    }}
                    className="p-8 bg-white text-black rounded-2xl border border-slate-200 shadow-md text-[11px] sm:text-[12px] leading-relaxed select-text font-serif min-h-[500px]"
                  >
                    {/* Live preview header columns identical to actual layout */}
                    <div className="grid grid-cols-12 gap-1 pb-4 text-black border-none">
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
                          ) : imageFailed ? (
                            <SovannaphumiLogoSVG />
                          ) : (
                            <img
                              src={imgSrc}
                              alt="Sovannphomi Logo"
                              className="w-12 h-12 object-contain pointer-events-none mx-auto"
                              onError={() => {
                                if (imgSrc === '/Sovannphomi.png') {
                                  setImgSrc('/sovannaphumi.png');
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
                      {(() => {
                        const questions = activeSubject?.questions || [];
                        const grouped = {
                          choice: [] as ExamQuestion[],
                          matching: [] as ExamQuestion[],
                          fill_blank: [] as ExamQuestion[],
                          theory: [] as ExamQuestion[],
                          exercise: [] as ExamQuestion[],
                        };

                        questions.forEach(q => {
                          const cat = q.category || 'choice';
                          if (grouped[cat]) {
                            grouped[cat].push(q);
                          } else {
                            grouped['choice'].push(q);
                          }
                        });

                        const showSections = 
                          grouped.matching.length > 0 || 
                          grouped.fill_blank.length > 0 || 
                          grouped.theory.length > 0 || 
                          grouped.exercise.length > 0;

                        let globalIdx = 0;

                        return (
                          <div className="space-y-6 text-slate-900">
                            {/* 1. Choice Section */}
                            {grouped.choice.length > 0 && (
                              <div className="space-y-2">
                                {showSections && (
                                  <div className="font-extrabold text-[12px] uppercase border-b-2 border-slate-950 pb-1 mt-4 text-slate-950 font-sans tracking-wide">
                                    ផ្នែកទី ១៖ ជ្រើសរើសចម្លើយត្រឹមត្រូវ (Multiple Choice Questions)
                                  </div>
                                )}
                                <div className="space-y-4">
                                  {grouped.choice.map((q) => {
                                    globalIdx++;
                                    return (
                                      <div key={q.id || globalIdx} className="space-y-1.5 avoid-break text-left">
                                        <div className="font-extrabold text-left text-slate-950 leading-relaxed">
                                          <span>សំណួរទី {globalIdx}៖ {q.text}</span>
                                          <span className="text-[9px] text-slate-500 font-normal ml-1.5 font-sans">({q.points || 2} ពិន្ទុ)</span>
                                        </div>
                                        <div className={`mt-2 pl-4 grid gap-x-4 gap-y-1 text-left ${optionsLayout === 'inline' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                                          {q.options.map((opt, oIdx) => {
                                            const isCorrectIdx = oIdx === q.correctIndex;
                                            return (
                                              <div 
                                                key={oIdx} 
                                                className={`flex items-start gap-1.5 py-0.5 px-1.5 rounded-md ${
                                                  highlightKey && isCorrectIdx 
                                                    ? 'bg-emerald-50 text-emerald-850 font-bold border border-emerald-250/30' 
                                                    : 'text-slate-800'
                                                }`}
                                              >
                                                <span className="font-black shrink-0">{getOptionPrefix(oIdx)}.</span>
                                                <span>{opt}</span>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* 2. Matching Section */}
                            {grouped.matching.length > 0 && (
                              <div className="space-y-2 text-left">
                                {showSections && (
                                  <div className="font-extrabold text-[12px] uppercase border-b-2 border-slate-950 pb-1 mt-4 text-slate-950 font-sans tracking-wide">
                                    ផ្នែកទី២៖ សំណួរផ្គូផ្គង ({toKhmerNum(grouped.matching.reduce((acc, cur) => acc + (cur.points || 4), 0))} ពិន្ទុ)
                                  </div>
                                )}
                                <div className="space-y-4">
                                  {grouped.matching.map((q) => {
                                    globalIdx++;
                                    return (
                                      <div key={q.id || globalIdx} className={`space-y-1.5 avoid-break`}>
                                        <div className="font-bold text-left text-slate-900 leading-relaxed font-sans text-xs">
                                          <span>{q.text || 'ចូរផ្គូផ្គងល្បារ ឬនិមិត្តសញ្ញានៅជួរ (A) ទៅនឹងនិយមន័យ ឬការពិពណ៌នាដែលត្រូវគ្នានៅជួរ (B) ឱ្យបានត្រឹមត្រូវ៖'}</span>
                                        </div>
                                        
                                        {/* Classic table matching layout */}
                                        <div className="my-3 max-w-2xl mx-auto overflow-x-auto avoid-break text-slate-900">
                                          <table className="w-full border-collapse border-2 border-slate-950 text-xs text-slate-900 font-sans">
                                            <thead>
                                              <tr className="bg-slate-100/80 border-b-2 border-slate-950">
                                                <th className="border-r border-slate-950 font-black text-center py-2 px-3 w-[40%] text-slate-950">
                                                  ជួរ (A)
                                                </th>
                                                <th className="border-r border-slate-950 font-black text-center py-2 px-3 w-[42%] text-slate-950">
                                                  ជួរ (B)
                                                </th>
                                                <th className="font-black text-center py-2 px-3 w-[18%] text-slate-950">
                                                  ចម្លើយផ្គូផ្គង
                                                </th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {(() => {
                                                const lhs = [q.options[0], q.options[1]].filter(Boolean);
                                                const rhs = q.options.slice(2).filter(Boolean);
                                                const maxRows = Math.max(lhs.length, rhs.length);
                                                const rows = [];
                                                for (let i = 0; i < maxRows; i++) {
                                                  rows.push({
                                                    left: lhs[i] || '',
                                                    right: rhs[i] || '',
                                                    ansNum: i < lhs.length ? i + 1 : null
                                                  });
                                                }
                                                return rows.map((row, rIdx) => {
                                                  const leftLetter = rIdx === 0 ? '១' : rIdx === 1 ? '២' : rIdx === 2 ? '៣' : String(rIdx + 1);
                                                  const rightLetter = rIdx === 0 ? 'ក' : rIdx === 1 ? 'ខ' : rIdx === 2 ? 'គ' : rIdx === 3 ? 'ឃ' : String.fromCharCode(97 + rIdx);
                                                  
                                                  return (
                                                    <tr key={rIdx} className="border-b border-slate-950 last:border-b-0 min-h-[38px]">
                                                      {/* Column A */}
                                                      <td className="border-r border-slate-950 py-2 px-3 text-left font-bold align-middle">
                                                        {row.left ? (
                                                          <div className="flex items-start gap-1">
                                                            <span className="font-black shrink-0">{leftLetter}.</span>
                                                            <span>{stripPrefix(row.left)}</span>
                                                          </div>
                                                        ) : null}
                                                      </td>
                                                      {/* Column B */}
                                                      <td className="border-r border-slate-950 py-2 px-3 text-left font-bold align-middle">
                                                        {row.right ? (
                                                          <div className="flex items-start gap-1">
                                                            <span className="font-black shrink-0">{rightLetter}.</span>
                                                            <span>{stripPrefix(row.right)}</span>
                                                          </div>
                                                        ) : null}
                                                      </td>
                                                      {/* Answer Space */}
                                                      <td className="py-2 px-3 text-center font-bold align-middle">
                                                        {row.ansNum !== null ? (
                                                          <div className="flex items-center justify-center gap-1.5 font-bold">
                                                            <span>{leftLetter} ➔</span>
                                                            {highlightKey ? (
                                                              <span className="text-emerald-600 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded border border-emerald-250 dark:border-emerald-800/60 font-sans text-xs">
                                                                {getMatchingAnswerForIndex(q, row.ansNum)}
                                                              </span>
                                                            ) : (
                                                              <span className="text-slate-400 font-light text-[9px] tracking-widest leading-none translate-y-[-2px]">.........</span>
                                                            )}
                                                          </div>
                                                        ) : null}
                                                      </td>
                                                    </tr>
                                                  );
                                                });
                                              })()}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* 3. Fill Blank Section */}
                            {grouped.fill_blank.length > 0 && (() => {
                              const totalPoints = grouped.fill_blank.reduce((acc, cur) => acc + (cur.points || 2), 0);
                              const allOptions = Array.from(new Set(
                                grouped.fill_blank.flatMap(q => q.options || [])
                              )).filter(Boolean);
                              if (allOptions.length === 0) {
                                grouped.fill_blank.forEach(q => {
                                  const ans = (q.options && q.options[q.correctIndex]) ? q.options[q.correctIndex] : '';
                                  if (ans) allOptions.push(ans);
                                });
                              }

                              return (
                                <div className="space-y-2 text-left font-sans">
                                  {showSections && (
                                    <div className="font-extrabold text-[12px] uppercase border-b-2 border-slate-950 pb-1 mt-4 text-slate-950 font-sans tracking-wide">
                                      ផ្នែកទី៣៖ សំណួរបំពេញចន្លោះ ({toKhmerNum(totalPoints)} ពិន្ទុ)
                                    </div>
                                  )}
                                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-relaxed mt-2 font-sans">
                                    ចូរជ្រើសរើសពាក្យក្នុងប្រអប់ខាងក្រោម ទៅបំពេញក្នុងចន្លោះនៃល្បារនីមួយៗខាងក្រោមឱ្យបានត្រឹមត្រូវ៖
                                  </div>
                                  {allOptions.length > 0 && (
                                    <div className="my-3 p-3 px-5 border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30 rounded-xl text-center font-bold text-slate-800 dark:text-slate-200 tracking-wide text-xs font-sans max-w-2xl mx-auto">
                                      ( {allOptions.join(', ')} )
                                    </div>
                                  )}
                                  <div className="space-y-4">
                                    {grouped.fill_blank.map((q, qIdx) => {
                                      globalIdx++;
                                      return (
                                        <div key={q.id || globalIdx} className="space-y-1.5 avoid-break">
                                          <div className="font-extrabold text-left text-slate-950 leading-relaxed font-sans text-xs">
                                            <span>
                                              {toKhmerNum(qIdx + 1)}.{' '}
                                              {(() => {
                                                const ans = (q.options && q.options[q.correctIndex]) ? q.options[q.correctIndex] : '';
                                                if (!ans || !highlightKey) {
                                                  return q.text;
                                                }
                                                const blankRegex = /_{3,}|\.{3,}|-{3,}/g;
                                                if (blankRegex.test(q.text)) {
                                                  const parts = q.text.split(blankRegex);
                                                  return (
                                                    <span>
                                                      {parts.map((part: string, idx: number) => (
                                                        <span key={idx}>
                                                          {part}
                                                          {idx < parts.length - 1 && (
                                                            <span className="text-emerald-600 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/20 px-1.5 py-0.5 mx-1 rounded border border-emerald-250 dark:border-emerald-800/60 inline-block font-sans">
                                                              {ans}
                                                            </span>
                                                          )}
                                                        </span>
                                                      ))}
                                                    </span>
                                                  );
                                                } else {
                                                  return (
                                                    <span>
                                                      {q.text} ➔{' '}
                                                      <span className="text-emerald-600 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/20 px-1.5 py-0.5 ml-1.5 rounded border border-emerald-250 dark:border-emerald-800/60 inline-block font-sans">
                                                        {ans}
                                                      </span>
                                                    </span>
                                                  );
                                                }
                                              })()}
                                            </span>
                                            <span className="text-[9px] text-slate-500 font-normal ml-1.5 font-sans">({q.points || 2} ពិន្ទុ)</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* 4. Theory Section */}
                            {grouped.theory.length > 0 && (
                              <div className="space-y-4 text-left">
                                {showSections && (
                                  <div className="font-extrabold text-[12px] uppercase border-b-2 border-slate-950 pb-1 mt-4 text-slate-950 font-sans tracking-wide">
                                    ផ្នែកទី៤៖ សំណួរទូទៅ ទ្រឹស្ដី និងការរស់នៅ ({toKhmerNum(grouped.theory.reduce((acc, cur) => acc + (cur.points || 3), 0))} ពិន្ទុ)
                                  </div>
                                )}
                                <div className="space-y-5">
                                  {grouped.theory.map((q, qIdx) => {
                                    globalIdx++;
                                    return (
                                      <div key={q.id || globalIdx} className="space-y-1.5 avoid-break">
                                        <div className="font-extrabold text-left text-slate-950 leading-relaxed">
                                          <span>{toKhmerNum(qIdx + 1)}. <FormulaRenderer text={q.text} /></span>
                                          <span className="text-[9px] text-slate-500 font-normal ml-1.5 font-sans">({q.points || 2} ពិន្ទុ)</span>
                                        </div>
                                        {highlightKey ? (
                                          <div className="mt-2 p-3 bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-200 dark:border-emerald-800/60 rounded-xl space-y-2 text-left font-sans max-w-2xl">
                                            <div className="text-[10px] font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                              ចម្លើយគំរូ (Model Answer)
                                            </div>
                                            <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed pl-3.5 whitespace-pre-wrap font-sans">
                                              <FormulaRenderer text={q.options && q.options[q.correctIndex] ? q.options[q.correctIndex] : q.explanation || "មិនទាន់មានចម្លើយគំរូ"} />
                                            </div>
                                            {q.explanation && q.options && q.options[q.correctIndex] && q.explanation !== q.options[q.correctIndex] && (
                                              <div className="text-[10px] text-slate-500 pl-3.5 italic border-t border-dashed border-emerald-100 dark:border-emerald-900/40 pt-1.5">
                                                💡 ការពន្យល់បន្ថែម៖ <FormulaRenderer text={q.explanation} />
                                              </div>
                                            )}
                                          </div>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* 5. Exercise Section */}
                            {grouped.exercise.length > 0 && (
                              <div className="space-y-4 text-left">
                                {showSections && (
                                  <div className="font-extrabold text-[12px] uppercase border-b-2 border-slate-950 pb-1 mt-4 text-slate-950 font-sans tracking-wide">
                                    ផ្នែកទី៥៖ លំហាត់ ({toKhmerNum(grouped.exercise.reduce((acc, cur) => acc + (cur.points || 5), 0))} ពិន្ទុ)
                                  </div>
                                )}
                                <div className="space-y-6">
                                  {grouped.exercise.map((q, qIdx) => {
                                    globalIdx++;
                                    return (
                                      <div key={q.id || globalIdx} className="space-y-1.5 avoid-break">
                                        <div className="font-extrabold text-left text-slate-950 leading-relaxed">
                                          <span>លំហាត់ទី{toKhmerNum(qIdx + 1)}៖ <FormulaRenderer text={q.text} /></span>
                                          <span className="text-[9px] text-slate-500 font-normal ml-1.5 font-sans">({q.points || 2} ពិន្ទុ)</span>
                                        </div>
                                        {highlightKey ? (
                                          <div className="mt-2 p-3 bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-200 dark:border-emerald-800/60 rounded-xl space-y-2 text-left font-sans max-w-2xl">
                                            <div className="text-[10px] font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                              ដំណោះស្រាយគំរូ (Model Solution)
                                            </div>
                                            <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed pl-3.5 whitespace-pre-wrap font-sans">
                                              <FormulaRenderer text={q.options && q.options[q.correctIndex] ? q.options[q.correctIndex] : q.explanation || "មិនទាន់មានដំណោះស្រាយគំរូ"} />
                                            </div>
                                            {q.explanation && q.options && q.options[q.correctIndex] && q.explanation !== q.options[q.correctIndex] && (
                                              <div className="text-[10px] text-slate-500 pl-3.5 italic border-t border-dashed border-emerald-100 dark:border-emerald-900/40 pt-1.5">
                                                💡 គន្លឹះដោះស្រាយ៖ <FormulaRenderer text={q.explanation} />
                                              </div>
                                            )}
                                          </div>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <table className="w-full mt-10 border-none text-[11px] leading-relaxed text-black font-sans">
                      <tbody>
                        <tr className="border-none">
                          <td className="w-1/2 text-center border-none">
                            <p className="italic text-slate-500 text-[10px]">បានឃើញ និងឯកភាព</p>
                            <p className="font-bold text-slate-800 mt-5">នាយកវិទ្យាល័យ</p>
                          </td>
                          <td className="w-1/2 text-center border-none">
                            <p className="italic text-slate-500 text-[10px]">រៀបចំដោយគ្រូឧទ្ទេស</p>
                            <p className="font-bold text-slate-800 mt-5">ហត្ថលេខា និងឈ្មោះ</p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            </div>
          ) : (
            <div className={`p-12 sm:p-16 text-center border rounded-3xl space-y-4 ${
              isDarkMode ? 'bg-[#111827] border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}>
              <FileText className="w-12 h-12 mx-auto text-indigo-500/40 mb-2" />
              <div className="space-y-1">
                <p className="text-base font-black text-slate-700 dark:text-slate-200">មិនទាន់មានវិញ្ញាសាប្រឡងនៅឡើយទេ</p>
                <p className="text-xs text-slate-400">សូមចុចប៊ូតុងខាងក្រោមដើម្បីបង្កើតវិញ្ញាសាថ្មី ឬបង្កើតសំណួរប្រឡងដោយស្វ័យប្រវត្តិជាមួយ AI Expert</p>
              </div>
              <div className="flex items-center justify-center gap-3 flex-wrap pt-2">
                <button
                  type="button"
                  onClick={() => setIsExpertAiModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl font-black text-xs shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition-all border-none"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>បង្កើតវិញ្ញាសាដោយ AI Expert</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black text-xs shadow-lg shadow-indigo-600/20 cursor-pointer active:scale-95 transition-all border-none"
                >
                  <Plus className="w-4 h-4" />
                  <span>បង្កើតវិញ្ញាសាថ្មី</span>
                </button>
                <button
                  type="button"
                  onClick={openQuestionsEditor}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-black text-xs shadow-lg shadow-purple-600/20 cursor-pointer active:scale-95 transition-all border-none"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>បង្កើតសំណួរដោយដៃ</span>
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
      ) : activeMainTab === 'lessons' ? (
        <LessonsPanel
          key={`lessons-${activeClassId || 'general'}`}
          activeClassId={activeClassId}
          activeClassName={activeClassName}
          isDarkMode={isDarkMode}
          teacher={teacher}
        />
      ) : (
        <ExternalDocumentsPanel
          key={`extdocs-${activeClassId || 'general'}`}
          activeClassId={activeClassId}
          activeClassName={activeClassName}
          isDarkMode={isDarkMode}
          teacher={teacher}
        />
      )}

      {/* MODAL 0: Copy Exam From Another Class */}
      <AnimatePresence>
        {isCopyModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-55 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`w-full max-w-lg rounded-3xl shadow-xl overflow-hidden text-left p-6 ${
                isDarkMode ? 'bg-[#121829] border border-indigo-950/80 text-white' : 'bg-white border text-slate-850'
              }`}
            >
              <div className="flex items-center justify-between border-b pb-3 mb-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Copy className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black font-sans text-sm">ចម្លងវិញ្ញាសាពីថ្នាក់ផ្សេង</h3>
                    <p className="text-[10px] text-slate-400">ចម្លងវិញ្ញាសាដែលមានស្រាប់ពីថ្នាក់មួយ ចូលមកកាន់ថ្នាក់ «{activeClassName}»</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCopyModalOpen(false)}
                  className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 border-none cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase mb-1.5">
                    ជ្រើសរើសថ្នាក់ប្រភព (Source Class)
                  </label>
                  <select
                    value={copySourceClassId}
                    onChange={(e) => setCopySourceClassId(e.target.value)}
                    className="w-full px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                  >
                    <option value="">-- សូមជ្រើសរើសថ្នាក់ដែលចង់ចម្លង --</option>
                    {classes
                      .filter((c) => c.id !== activeClassId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>

                {copySourceClassId && (
                  <div>
                    <label className="block text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase mb-1.5">
                      ជ្រើសរើសវិញ្ញាសាដែលចង់ចម្លង ({sourceExams.length} វិញ្ញាសាមានស្រាប់)
                    </label>
                    {sourceExams.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-center text-xs text-slate-400">
                        ថ្នាក់នេះមិនទាន់មានវិញ្ញាសាដែលបានរក្សាទុកនៅឡើយទេ។
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {sourceExams.map((ex) => {
                          const isSelected = selectedExamToCopyId === ex.id;
                          return (
                            <div
                              key={ex.id}
                              onClick={() => setSelectedExamToCopyId(ex.id)}
                              className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer transition-all ${
                                isSelected
                                  ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <FileText className="w-4 h-4 text-indigo-500" />
                                <div>
                                  <p className="font-sans">{ex.title}</p>
                                  <p className="text-[10px] text-slate-400">
                                    {ex.type === 'monthly' ? 'វិញ្ញាសាប្រចាំខែ' : 'វិញ្ញាសាឆមាស'} • {ex.subjects.length} មុខវិជ្ជា
                                  </p>
                                </div>
                              </div>
                              {isSelected && <Check className="w-4 h-4 text-indigo-600" />}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-3 border-t dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsCopyModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-white border-none cursor-pointer"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="button"
                    disabled={!selectedExamToCopyId || sourceExams.length === 0}
                    onClick={handleCopyExamFromClass}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-2xl text-xs font-extrabold cursor-pointer active:scale-95 transition-all outline-none border-none flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>ចម្លងចូលថ្នាក់ «{activeClassName}»</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 1: Create Exam Paper Modal */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-55 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`w-full max-w-md rounded-3xl shadow-xl overflow-hidden text-left p-6 ${
                isDarkMode ? 'bg-[#121829] border border-indigo-950/80 text-white' : 'bg-white border text-slate-850'
              }`}
            >
              <div className="flex items-center justify-between border-b pb-3 mb-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-indigo-500 animate-pulse" />
                  <h3 className="font-black font-sans text-base">រៀបចំវិញ្ញាសារប្រឡងថ្មី</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 border-none cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateExam} className="space-y-4">
                <div>
                  <label className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">ឈ្មោះខែ ឬកម្មវិធីប្រឡង</label>
                  <input
                    type="text"
                    required
                    placeholder="ឧ. វិញ្ញាសាខែវិច្ឆិកា, វិញ្ញាសាខែធ្នូ, ឆមាសទី២-រូបវិទ្យា"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">ប្រភេទវិញ្ញាសា</label>
                  <select
                    value={newType}
                    onChange={(e: any) => setNewType(e.target.value)}
                    className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                  >
                    <option value="monthly">វិញ្ញាសាប្រចាំខែ (Monthly Exam)</option>
                    <option value="semester">វិញ្ញាសាប្រឡងឆមាស (Semester Exam)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">ឈ្មោះគ្រឹះស្ថាន/សាលារៀន</label>
                  <input
                    type="text"
                    required
                    value={newSchool}
                    onChange={(e) => setNewSchool(e.target.value)}
                    className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">រយៈពេលប្រឡង</label>
                    <input
                      type="text"
                      required
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                      className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase">កាលបរិច្ឆេទ</label>
                    <input
                      type="date"
                      required
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex gap-2 justify-end pt-3 border-t dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-white border-none cursor-pointer"
                  >
                    បិទ
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-extrabold cursor-pointer active:scale-95 transition-all outline-none border-none"
                  >
                    បង្កើតវិញ្ញាសារ
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 2: Create / Edit Questions Modal */}
      <AnimatePresence>
        {isEditQuestionsOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-55 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              className={`w-full max-w-4xl h-[90vh] rounded-3xl shadow-xl overflow-hidden text-left flex flex-col ${
                isDarkMode ? 'bg-[#121829] border border-indigo-950/80 text-white' : 'bg-white border text-slate-850'
              }`}
            >
              <div className="p-5 border-b flex items-center justify-between dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Edit3 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black font-sans text-xs sm:text-sm">កែសម្រួលសំណួរ & ចម្លើយមេរៀន</h3>
                    <p className="text-[10px] text-slate-400">កែប្រែសំណួរ ជម្រើសចម្លើយ ពិន្ទុ និងជ្រើសរើសចម្លើយដែលត្រូវចុងក្រោយ</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditQuestionsOpen(false)}
                  className="p-1 px-3 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all font-bold text-xs flex items-center gap-1 cursor-pointer border-none"
                >
                  <X className="w-4 h-4" />
                  <span>បិទ</span>
                </button>
              </div>

              {/* Dynamic split body structure of Questions Editor */}
              <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-0">
                
                {/* Left side panel index selection list */}
                <div className="md:col-span-4 border-r dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/20 flex flex-col h-full min-h-0">
                  <div className="p-3 border-b dark:border-slate-800 flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleAddLocalQuestion}
                        className="py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs cursor-pointer active:scale-95 transition-all outline-none border-none flex items-center justify-center gap-1"
                      >
                        <Plus className="w-4 h-4" />
                        <span>បន្ថែមថ្មី</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteAllLocalQuestions}
                        disabled={localQuestions.length === 0}
                        className="py-2.5 bg-red-650 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs cursor-pointer active:scale-95 transition-all outline-none border-none flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>លុបទាំងអស់</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {localQuestions.map((q, idx) => {
                      const isSelected = idx === selectedQIndex;
                      // Local category labels
                      const getCatLabel = (cat?: string) => {
                        switch (cat) {
                          case 'choice': return 'ជ្រើសរើសចម្លើយ';
                          case 'matching': return 'ភ្ជាប់ផ្គូផ្គង';
                          case 'fill_blank': return 'បំពេញចន្លោះ';
                          case 'theory': return 'សំណួរទ្រឹស្ដី';
                          case 'exercise': return 'លំហាត់/តែងសេចក្ដី';
                          default: return 'ជ្រើសរើសចម្លើយ';
                        }
                      };
                      return (
                        <div
                          key={q.id ? `modal-q-${q.id}-${idx}` : `modal-q-idx-${idx}`}
                          onClick={() => setSelectedQIndex(idx)}
                          className={`p-3 rounded-2xl border cursor-pointer transition-all flex items-start gap-3 justify-between ${
                            isSelected
                              ? 'bg-indigo-600/10 border-indigo-600 text-indigo-900 dark:text-indigo-200 font-bold shadow-sm'
                              : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-850 hover:border-slate-350 text-slate-600'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex items-start gap-2.5">
                            <span className={`w-5.5 h-5.5 rounded-lg text-[10px] font-black flex items-center justify-center shrink-0 ${
                              isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}>
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold line-clamp-2 leading-normal">
                                {q.text || '(គ្មានអត្ថបទ)'}
                              </p>
                              <span className="text-[9px] font-mono text-slate-400">
                                {getCatLabel(q.category)} • {q.points || 2} ពិន្ទុ
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteLocalQuestion(idx);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-red-500 hover:bg-red-500/10 opacity-60 hover:opacity-100 shrink-0 border-none transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right side editor pane workspace */}
                <div className="md:col-span-8 p-5 sm:p-6 overflow-y-auto h-full space-y-4">
                  {localQuestions[selectedQIndex] ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b pb-2 dark:border-slate-800">
                        <span className="text-xs font-black text-indigo-500 uppercase tracking-wilder">
                          ការរៀបចំសំណួរទី {selectedQIndex + 1}
                        </span>
                        
                        <div className="flex items-center gap-2">
                          <label className="text-[10px] font-black text-slate-400">ពិន្ទុ៖</label>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            value={localQuestions[selectedQIndex].points || 2}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 2;
                              setLocalQuestions(prev => prev.map((q, idx) => 
                                idx === selectedQIndex ? { ...q, points: val } : q
                              ));
                            }}
                            className="w-12 px-2 py-0.5 border text-center dark:bg-slate-900 border-slate-305 dark:border-slate-800 rounded text-xs font-bold"
                          />
                        </div>
                      </div>

                      {/* Question Category Dropdown */}
                      <div>
                        <label className="text-[11px] font-black text-slate-400 dark:text-gray-400">ផ្នែកនៃវិញ្ញាសាប្រឡង (Exam Section Category)</label>
                        <select
                          value={localQuestions[selectedQIndex].category || 'choice'}
                          onChange={(e) => {
                            const val = e.target.value as any;
                            setLocalQuestions(prev => prev.map((q, idx) => 
                              idx === selectedQIndex ? { ...q, category: val } : q
                            ));
                          }}
                          className="w-full mt-1 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                        >
                          <option value="choice">ផ្នែកទី១៖ ជ្រើសរើសចម្លើយត្រឹមត្រូវ (Multiple Choice)</option>
                          <option value="matching">ផ្នែកទី២៖ ភ្ជាប់ផ្គូផ្គង (Matching A & B)</option>
                          <option value="fill_blank">ផ្នែកទី៣៖ បំពេញចន្លោះ (Fill in Blanks)</option>
                          <option value="theory">ផ្នែកទី៤៖ សំណួរទ្រឹស្ដី ឬសំណួរចម្លើយខ្លី (Theory Question)</option>
                          <option value="exercise">ផ្នែកទី៥៖ លំហាត់គណនា ឬប្រធានតែងសេចក្ដី/សរសេរតាមអាន (Exercise / Essay)</option>
                        </select>
                      </div>

                      {/* Question Textarea */}
                      <div>
                        <label className="text-[10px] font-black text-slate-400">អត្តបទសំណួរ</label>
                        <textarea
                          rows={3}
                          value={localQuestions[selectedQIndex].text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLocalQuestions(prev => prev.map((q, idx) => 
                              idx === selectedQIndex ? { ...q, text: val } : q
                            ));
                          }}
                          placeholder="បញ្ចូលសំណួររបស់អ្នកនៅទីនេះ..."
                          className="w-full mt-1 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                        />
                      </div>

                      {/* Choose correct choice options */}
                      {(!localQuestions[selectedQIndex].category || localQuestions[selectedQIndex].category === 'choice' || localQuestions[selectedQIndex].category === 'matching') ? (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black text-slate-400">
                              {localQuestions[selectedQIndex].category === 'matching' 
                                ? 'ធាតុផ្គូផ្គង (២ ដំបូងផ្នែកខាងឆ្វេង ២ ចុងក្រោយផ្នែកខាងស្តាំ)' 
                                : 'ជម្រើសចម្លើយ និងធីកចម្លើយត្រឹមត្រូវ'}
                            </label>
                            {localQuestions[selectedQIndex].category === 'matching' && (
                              <span className="text-[9px] text-indigo-500 font-bold">ក និង ខ = កូនផ្នែក A, គ និង ឃ = កូនផ្នែក B</span>
                            )}
                          </div>
                          
                          <div className="space-y-2.5">
                            {localQuestions[selectedQIndex].options.map((option, oIdx) => {
                              const isCorrect = oIdx === localQuestions[selectedQIndex].correctIndex;
                              return (
                                <div key={oIdx} className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLocalQuestions(prev => prev.map((q, idx) => 
                                        idx === selectedQIndex ? { ...q, correctIndex: oIdx } : q
                                      ));
                                    }}
                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all border cursor-pointer ${
                                      isCorrect
                                        ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm'
                                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-400 hover:border-slate-400'
                                    }`}
                                  >
                                    {isCorrect ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : String.fromCharCode(97 + oIdx).toUpperCase()}
                                  </button>

                                  <input
                                    type="text"
                                    value={option}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setLocalQuestions(prev => prev.map((q, idx) => {
                                        if (idx === selectedQIndex) {
                                          const nextOptions = [...q.options];
                                          nextOptions[oIdx] = val;
                                          return { ...q, options: nextOptions };
                                        }
                                        return q;
                                      }));
                                    }}
                                    placeholder={
                                      localQuestions[selectedQIndex].category === 'matching'
                                        ? (oIdx < 2 ? `ជម្រើសផ្នែកឆ្វេង ទី ${oIdx + 1}` : `ជម្រើសផ្នែកស្តាំ ទី ${oIdx - 1}`)
                                        : `បញ្ចូលចម្លើយទី ${oIdx + 1}`
                                    }
                                    className="flex-1 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-850 dark:text-white"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : localQuestions[selectedQIndex].category === 'fill_blank' ? (
                        <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-300 rounded-xl text-[11px] leading-relaxed font-bold">
                          💡 របៀបសរសេរ៖ សូមបញ្ចូលល្បះដែលមានចន្លោះជាចុចត្រង់ៗ "............." នៅខាងក្នុងផ្នែក "អត្តបទសំណួរ"។ សិស្សអាចសរសេរបំពេញចម្លើយនេះនៅលើសំណួរដែលព្រីនបានយ៉ាងស្អាត។
                        </div>
                      ) : localQuestions[selectedQIndex].category === 'theory' ? (
                        <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 text-indigo-900 dark:text-indigo-300 rounded-xl text-[11px] leading-relaxed font-bold">
                          📝 សំណួរទ្រឹស្ដី៖ ប្រភេទសំណួរចំហនេះនឹងបង្កើតការគូសបន្ទាត់សរសេរចម្លើយ ៥ បន្ទាត់នៅខាងក្រោមសំណួរនីមួយៗនៅលើក្រដាសសន្លឹកកិច្ចការប្រឡង (Worksheet) សម្រាប់ឱ្យសិស្សសរសេរផ្ទាល់ដៃ។
                        </div>
                      ) : (
                        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-900 dark:text-emerald-300 rounded-xl text-[11px] leading-relaxed font-bold">
                          ⚙️ លំហាត់ ឬតែងសេចក្ដី៖ សំណួរនេះនឹងបង្កើតការគូសបន្ទាត់សរសេរដោះស្រាយ ឬសរសេរតែងសេចក្តីចំនួន ៨ បន្ទាត់នៅចន្លោះខាងក្រោមសំណួរនៅលើក្រដាសសន្លឹកកិច្ចការប្រឡង សម្រាប់សិស្សគណនា ឬរៀបរាប់។
                        </div>
                      )}

                      {/* Prompt / Tips Input */}
                      <div>
                        <label className="text-[10px] font-black text-slate-400">ការបញ្ជាក់បន្ថែម ឬគន្លឹះយល់ដឹង (គំនិត/Explanation)</label>
                        <input
                          type="text"
                          value={localQuestions[selectedQIndex].explanation || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLocalQuestions(prev => prev.map((q, idx) => 
                              idx === selectedQIndex ? { ...q, explanation: val } : q
                            ));
                          }}
                          placeholder="ឧ. យោងតាមច្បាប់អូម U = R x I"
                          className="w-full mt-1.5 px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-300 dark:border-slate-800 dark:text-white"
                        />
                      </div>

                      {/* AI Assistance helper */}
                      <div className="pt-3 border-t dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setShowAiConfig(!showAiConfig)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-indigo-505 dark:border-indigo-500 text-indigo-600 dark:text-indigo-400 text-[10px] font-black hover:bg-indigo-500/5 cursor-pointer bg-transparent"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>ប្រើប្រាស់កម្លាំងជំនួយ AI បន្ថែម</span>
                        </button>

                        {showAiConfig && (
                          <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-900/40 rounded-xl space-y-3 border dark:border-slate-800">
                            <div>
                              <label className="text-[9px] font-bold text-slate-400">ប្រធានបទដែលចង់ឱ្យ AI បង្កើត</label>
                              <textarea
                                value={aiPrompt}
                                rows={2}
                                onChange={(e) => setAiPrompt(e.target.value)}
                                className="w-full mt-1 px-2.5 py-1.5 border rounded-lg text-xs dark:bg-slate-950 dark:border-slate-800 text-slate-700 dark:text-white"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={handleAiGenerate}
                              disabled={isAiGenerating}
                              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition-all disabled:opacity-50"
                            >
                              {isAiGenerating ? 'កំពុងបង្កើតសំណួរ...' : '✨ ចាប់ផ្តើមបង្កើតសំណួរដោយឥតគិតថ្លៃ'}
                            </button>
                          </div>
                        )}
                      </div>

                    </div>
                  ) : (
                    <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                      សូមជ្រើសរើស ឬបន្ថែមសំណួរដើម្បីចាប់ផ្ដើមកែប្រែ!
                    </div>
                  )}
                </div>

              </div>

              {/* Bottom footer button panel */}
              <div className="p-4 border-t dark:border-slate-800 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditQuestionsOpen(false)}
                  className="px-4.5 py-2.5 text-xs font-extrabold text-slate-400 hover:text-slate-600 dark:hover:text-white border-none cursor-pointer bg-transparent"
                >
                  បោះបង់
                </button>
                <button
                  type="button"
                  onClick={saveQuestionsEdits}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all outline-none border-none shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>រក្សាទុកការកែប្រែទាំងអស់</span>
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 3: Expert AI Questions Builder Modal (MoEYS AI Curriculum Assessment Expert) */}
      <AnimatePresence>
        {isExpertAiModalOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 z-55 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.93, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.93, opacity: 0, y: 15 }}
              transition={{ type: "spring", stiffness: 350, damping: 30 }}
              className={`w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden text-left flex flex-col max-h-[92vh] border ${
                isDarkMode 
                  ? 'bg-slate-900/95 border-indigo-500/30 text-white shadow-indigo-500/10' 
                  : 'bg-white/95 border-indigo-100 text-slate-800 shadow-2xl'
              }`}
            >
              {/* Header with Sparkling 3D Glass Badge */}
              <div className="px-5 py-4 border-b dark:border-slate-800/80 flex items-center justify-between shrink-0 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-pink-500/10 backdrop-blur-sm">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/30 ring-4 ring-indigo-500/10">
                    <Sparkles className="w-6 h-6 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-black font-sans text-sm sm:text-base bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 dark:from-indigo-400 dark:via-purple-300 dark:to-pink-400 bg-clip-text text-transparent">
                        {t('expert_ai_title')}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        Smart Model V3
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      {t('expert_ai_subtitle')}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsExpertAiModalOpen(false)}
                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white transition-all border-none cursor-pointer bg-transparent"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Main Tab Navigation */}
              <div className="px-5 pt-3 pb-2 border-b dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto shrink-0 bg-slate-50/50 dark:bg-slate-900/50">
                <button
                  type="button"
                  onClick={() => setExpertAiTab('curriculum')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                    expertAiTab === 'curriculum'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-750 hover:bg-slate-100 dark:hover:bg-slate-750'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{language === 'km' ? '១. កម្មវិធីសិក្សាជាតិ (MoEYS)' : '1. Curriculum (MoEYS)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExpertAiTab('sections')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                    expertAiTab === 'sections'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-600/20'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-750 hover:bg-slate-100 dark:hover:bg-slate-750'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span>{language === 'km' ? '២. ផ្នែកវិញ្ញាសា & ចំនួនសំណួរ' : '2. Sections & Questions'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExpertAiTab('bloom')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                    expertAiTab === 'bloom'
                      ? 'bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-600/20'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-750 hover:bg-slate-100 dark:hover:bg-slate-750'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                  <span>{language === 'km' ? '៣. កម្រិតវិភាគ & លក្ខខណ្ឌ' : '3. Bloom Levels & Specs'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExpertAiTab('files')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                    expertAiTab === 'files'
                      ? 'bg-pink-600 text-white border-pink-600 shadow-md shadow-pink-600/20'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-750 hover:bg-slate-100 dark:hover:bg-slate-750'
                  }`}
                >
                  <Paperclip className="w-4 h-4" />
                  <span>{language === 'km' ? '៤. ឯកសារ & រូបភាពជំនួយ' : '4. Reference Files & Notes'}</span>
                  {(expertAiUploadedImages.length > 0 || expertAiUploadedPdfs.length > 0 || expertAiUploadedOfficeFiles.length > 0) && (
                    <span className="w-2 h-2 rounded-full bg-pink-400 animate-ping"></span>
                  )}
                </button>
              </div>

              {/* Scrollable Content Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">

                {/* TAB 1: CURRICULUM & QUESTION TYPES */}
                {expertAiTab === 'curriculum' && (
                  <div className="space-y-5">
                    {/* Grade & Subject Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                      
                      {/* Grade Selector (3 cols) */}
                      <div className="md:col-span-4 space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                          <GraduationCap className="w-3.5 h-3.5 text-indigo-500" />
                          <span>{language === 'km' ? 'កម្រិតថ្នាក់ (Grade Level)' : 'Grade Level'}</span>
                        </label>
                        <select
                          value={expertAiGrade}
                          onChange={(e) => setExpertAiGrade(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs font-black dark:text-white focus:ring-2 focus:ring-indigo-500 shadow-xs"
                        >
                          {MOEYS_GRADES.map((g, idx) => (
                            <option key={g} value={g}>
                              {language === 'km' ? g : `Grade ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Subject Selector (8 cols) */}
                      <div className="md:col-span-8 space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-purple-500" />
                          <span>{language === 'km' ? 'មុខវិជ្ជាក្រសួងអប់រំ (MoEYS Subject)' : 'MoEYS Subject'}</span>
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800">
                          {MOEYS_SUBJECTS.map((sub) => {
                            const isSelected = expertAiSubject === sub.name;
                            const displayName = t('subj_' + sub.id) || sub.name;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => setExpertAiSubject(sub.name)}
                                className={`px-2.5 py-2 rounded-xl text-left flex items-center gap-2 text-xs font-bold transition-all border cursor-pointer ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs scale-[1.02]'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-300'
                                }`}
                              >
                                <span className="text-sm">{sub.icon}</span>
                                <span className="truncate">{displayName}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Prebuilt Lesson Selector */}
                    <div className="md:col-span-3">
                      <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase block mb-1">
                        {language === 'km' ? 'ជ្រើសរើសមេរៀនគំរូ (Select Prebuilt Lesson)' : 'Select Prebuilt Lesson'}
                      </label>
                      <select
                        className="w-full px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-white"
                        onChange={(e) => {
                          const lesson = PREBUILT_LESSONS.find(l => l.id === e.target.value);
                          if (lesson) {
                            setExpertAiChapter(lesson.title);
                            setExpertAiLesson(lesson.description);
                          }
                        }}
                      >
                        <option value="">{language === 'km' ? '-- ជ្រើសរើស --' : '-- Select --'}</option>
                        {PREBUILT_LESSONS.map(l => (
                          <option key={l.id} value={l.id}>{l.title}</option>
                        ))}
                      </select>
                    </div>

                    {/* Chapter & Lesson Row */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 bg-slate-50/80 dark:bg-slate-950/40 rounded-2xl border border-slate-200 dark:border-slate-800/80 md:col-span-3">
                      <div>
                        <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase block mb-1">
                          {language === 'km' ? 'ជំពូក (Chapter / Unit)' : 'Chapter / Unit'}
                        </label>
                        <input
                          type="text"
                          value={expertAiChapter}
                          onChange={(e) => setExpertAiChapter(e.target.value)}
                          placeholder={language === 'km' ? 'ឧ. ជំពូកទី ១ ឬ ចលនាត្រង់' : 'e.g. Chapter 1 or Linear Motion'}
                          className="w-full px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase block mb-1">
                          {language === 'km' ? 'មេរៀន (Lesson / Topic)' : 'Lesson / Topic'}
                        </label>
                        <input
                          type="text"
                          value={expertAiLesson}
                          onChange={(e) => setExpertAiLesson(e.target.value)}
                          placeholder={language === 'km' ? 'ឧ. មេរៀនទី ២ ឬ ច្បាប់ញូតុន' : "e.g. Lesson 2 or Newton's Laws"}
                          className="w-full px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase block mb-1">
                          {language === 'km' ? 'ចំណងជើងរង ឬប្រធានបទគន្លឹះ (Specific Focus)' : 'Subtopic or Key Focus'}
                        </label>
                        <input
                          type="text"
                          value={expertAiTopic}
                          onChange={(e) => setExpertAiTopic(e.target.value)}
                          placeholder={language === 'km' ? 'ឧ. កម្លាំងកកិត និងច្បាប់រក្សាថាមពល' : 'e.g. Friction forces & Conservation of Energy'}
                          className="w-full px-3 py-2 border rounded-xl text-xs font-bold dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-white"
                        />
                      </div>
                    </div>

                    {/* Question Assessment Types (Image 1 Full Grid) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{language === 'km' ? 'ប្រភេទសំណួរ (Question Assessment Types)' : 'Question Assessment Types'}</span>
                        </label>
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {t('qt_' + expertAiQuestionType + '_name') || (language === 'km' ? 'សំណួរចម្រុះ' : 'Mixed Types')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {QUESTION_TYPES.map((type) => {
                          const isSelected = expertAiQuestionType === type.id;
                          const qName = t('qt_' + type.id + '_name') || type.name;
                          const qDesc = t('qt_' + type.id + '_desc') || type.desc;
                          return (
                            <button
                              key={type.id}
                              type="button"
                              onClick={() => setExpertAiQuestionType(type.id)}
                              className={`p-3 rounded-2xl text-left flex items-start gap-3 transition-all border cursor-pointer relative overflow-hidden ${
                                isSelected
                                  ? 'bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-pink-500/10 border-indigo-500 dark:border-indigo-400 shadow-sm ring-2 ring-indigo-500/20'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-base ${
                                isSelected 
                                  ? 'bg-indigo-600 text-white shadow-xs' 
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}>
                                {type.icon}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-black truncate text-slate-800 dark:text-slate-100 flex items-center justify-between">
                                  <span>{qName}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                                </div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 line-clamp-2 mt-0.5 leading-relaxed font-medium">
                                  {qDesc}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 1.5: SECTIONS & COUNTS */}
                {expertAiTab === 'sections' && (
                  <div className="space-y-5">
                    {/* Section Mode Choice: Toggle between By Section and Total */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 gap-3">
                      <div>
                        <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase flex items-center gap-1.5">
                          <Settings className="w-3.5 h-3.5 text-indigo-500" />
                          <span>{t('exam_config_mode')}</span>
                        </h4>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 font-medium">
                          {language === 'km' ? 'កំណត់រចនាសម្ព័ន្ធវិញ្ញាសាជាផ្នែកៗ ឬកំណត់ចំនួនសំណួរសរុបតែម្តង' : 'Configure exam by section or set total questions count at once'}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800 rounded-xl w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setExpertAiSectionMode('by_section')}
                          className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
                            expertAiSectionMode === 'by_section'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {t('by_section')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpertAiSectionMode('total')}
                          className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
                            expertAiSectionMode === 'total'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {t('total_count_only')}
                        </button>
                      </div>
                    </div>

                    {/* Chapter, Lesson, and Lesson Detail Editor Card (Requested by User) */}
                    <div className="p-3.5 bg-gradient-to-r from-indigo-50/70 via-purple-50/50 to-pink-50/50 dark:from-slate-900/80 dark:via-indigo-950/30 dark:to-slate-900/80 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/50 shadow-xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-black text-indigo-700 dark:text-indigo-400 uppercase flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>{language === 'km' ? 'ខ្លឹមសារមេរៀន និងជំពូក (Lesson & Chapter Details)' : 'Lesson & Chapter Details'}</span>
                        </label>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                          {expertAiGrade} • {expertAiSubject}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <div>
                          <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 block mb-1">
                            {language === 'km' ? 'ជំពូក (Chapter / Unit)' : 'Chapter / Unit'}
                          </label>
                          <input
                            type="text"
                            value={expertAiChapter}
                            onChange={(e) => setExpertAiChapter(e.target.value)}
                            placeholder={language === 'km' ? 'ឧ. ជំពូកទី ១ ឬ ចលនាត្រង់' : 'e.g. Chapter 1'}
                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 block mb-1">
                            {language === 'km' ? 'មេរៀន (Lesson / Topic)' : 'Lesson / Topic'}
                          </label>
                          <input
                            type="text"
                            value={expertAiLesson}
                            onChange={(e) => setExpertAiLesson(e.target.value)}
                            placeholder={language === 'km' ? 'ឧ. មេរៀនទី ២ ឬ ច្បាប់ញូតុន' : 'e.g. Lesson 2'}
                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-black text-slate-600 dark:text-slate-400 block mb-1">
                            {language === 'km' ? 'ខ្លឹមសារលម្អិត / ប្រធានបទគន្លឹះ (Detail of Lesson)' : 'Detail of Lesson / Key Focus'}
                          </label>
                          <input
                            type="text"
                            value={expertAiTopic}
                            onChange={(e) => setExpertAiTopic(e.target.value)}
                            placeholder={language === 'km' ? 'ឧ. រូបមន្តគណនា និងការអនុវត្ត' : 'e.g. Key formulas and practice'}
                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {expertAiSectionMode === 'by_section' ? (
                      <div className="space-y-5">
                        {/* Section Presets Selection (Quick Click) */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            <span>{t('quick_section_presets')}</span>
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                            {SECTION_PRESETS.map((preset) => {
                              const isSelected = 
                                expertAiSectionCounts.choice === preset.counts.choice &&
                                expertAiSectionCounts.matching === preset.counts.matching &&
                                expertAiSectionCounts.fill_blank === preset.counts.fill_blank &&
                                expertAiSectionCounts.theory === preset.counts.theory &&
                                expertAiSectionCounts.exercise === preset.counts.exercise;
                                
                              const presetName = t(preset.id) !== preset.id ? t(preset.id) : (language === 'km' ? preset.name : preset.name);
                              const presetDesc = t(preset.id + '_desc') !== (preset.id + '_desc') ? t(preset.id + '_desc') : (language === 'km' ? preset.desc : preset.desc);

                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => {
                                    setExpertAiSectionCounts({ ...preset.counts });
                                    if (preset.points) {
                                      setExpertAiSectionPoints({ ...preset.points });
                                    }
                                  }}
                                  className={`p-3 rounded-2xl text-left border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between h-full ${
                                    isSelected
                                      ? 'bg-amber-500/5 dark:bg-amber-500/10 border-amber-500 dark:border-amber-400 ring-2 ring-amber-500/20'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-750'
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5">
                                    <span className="text-xl shrink-0">{preset.icon}</span>
                                    <div>
                                      <div className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-1">
                                        <span>{presetName}</span>
                                        {isSelected && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                                      </div>
                                      <div className="text-[10px] text-slate-400 dark:text-slate-500 line-clamp-2 mt-0.5 leading-relaxed font-medium">
                                        {presetDesc}
                                      </div>
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Individual Section Config Cards */}
                        <div className="space-y-3">
                          <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-indigo-500" />
                            <span>{t('customize_sections')}</span>
                          </label>

                          <div className="space-y-3">
                            {/* Card 1: Multiple Choice */}
                            <div className="p-4 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 font-bold text-base">
                                  🔘
                                </div>
                                <div>
                                  <h5 className="text-xs font-black text-slate-800 dark:text-white">
                                    {t('section_1_qcm')}
                                  </h5>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                    {t('section_1_desc')}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('questions_count')}</span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={expertAiSectionCounts.choice}
                                      onChange={(e) => {
                                        const val = Math.max(0, parseInt(e.target.value) || 0);
                                        setExpertAiSectionCounts(prev => ({ ...prev, choice: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('questions')}</span>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('points_per_question')}</span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={expertAiSectionPoints.choice}
                                      onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 1);
                                        setExpertAiSectionPoints(prev => ({ ...prev, choice: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('points')}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Card 2: Matching */}
                            <div className="p-4 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 font-bold text-base">
                                  🔗
                                </div>
                                <div>
                                  <h5 className="text-xs font-black text-slate-800 dark:text-white">
                                    {t('section_2_matching')}
                                  </h5>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                    {t('section_2_desc')}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('questions_count')}</span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={expertAiSectionCounts.matching}
                                      onChange={(e) => {
                                        const val = Math.max(0, parseInt(e.target.value) || 0);
                                        setExpertAiSectionCounts(prev => ({ ...prev, matching: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('questions')}</span>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('points_per_question')}</span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={expertAiSectionPoints.matching}
                                      onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 1);
                                        setExpertAiSectionPoints(prev => ({ ...prev, matching: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('points')}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Card 3: Fill Blank */}
                            <div className="p-4 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-pink-50 dark:bg-pink-950/40 text-pink-600 dark:text-pink-400 flex items-center justify-center shrink-0 font-bold text-base">
                                  📝
                                </div>
                                <div>
                                  <h5 className="text-xs font-black text-slate-800 dark:text-white">
                                    {language === 'km' ? 'ផ្នែកទី ៣៖ សំណួរបំពេញចន្លោះ' : 'Section 3: Fill in the Blanks'}
                                  </h5>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                    {language === 'km' ? 'បំពេញចន្លោះនូវពាក្យគន្លឹះ ច្បាប់ ឬទិន្នន័យជាក់លាក់' : 'Fill in the blanks with keywords, rules, or specific data'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('questions_count')}</span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={expertAiSectionCounts.fill_blank}
                                      onChange={(e) => {
                                        const val = Math.max(0, parseInt(e.target.value) || 0);
                                        setExpertAiSectionCounts(prev => ({ ...prev, fill_blank: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('questions')}</span>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('points_per_question')}</span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={expertAiSectionPoints.fill_blank}
                                      onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 1);
                                        setExpertAiSectionPoints(prev => ({ ...prev, fill_blank: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('points')}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Card 4: Theory */}
                            <div className="p-4 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 font-bold text-base">
                                  💡
                                </div>
                                <div>
                                  <h5 className="text-xs font-black text-slate-800 dark:text-white">
                                    {language === 'km' ? 'ផ្នែកទី ៤៖ សំណួរទ្រឹស្ដី & ការយល់ដឹង' : 'Section 4: Theory & Concepts'}
                                  </h5>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                    {language === 'km' ? 'សំណួរយល់ដឹង ទ្រឹស្ដី អនុវត្តន៍ជាក់ស្ដែង និងអត្ថបទវិភាគ' : 'Concept understanding, theories, practical applications, and essays'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('questions_count')}</span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={expertAiSectionCounts.theory}
                                      onChange={(e) => {
                                        const val = Math.max(0, parseInt(e.target.value) || 0);
                                        setExpertAiSectionCounts(prev => ({ ...prev, theory: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('questions')}</span>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('points_per_question')}</span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={expertAiSectionPoints.theory}
                                      onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 1);
                                        setExpertAiSectionPoints(prev => ({ ...prev, theory: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('points')}</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Card 5: Exercise */}
                            <div className="p-4 bg-white dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 font-bold text-base">
                                  🧮
                                </div>
                                <div>
                                  <h5 className="text-xs font-black text-slate-800 dark:text-white">
                                    {language === 'km' ? 'ផ្នែកទី ៥៖ លំហាត់ & ដោះស្រាយបញ្ហា' : 'Section 5: Exercises & Problem Solving'}
                                  </h5>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                    {language === 'km' ? 'លំហាត់គណនា ដោះស្រាយ រូបមន្ត គីមីវិទ្យា រូបវិទ្យា គណិតវិទ្យា...' : 'Calculation exercises, problem solving, physics, chemistry, math...'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('questions_count')}</span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={expertAiSectionCounts.exercise}
                                      onChange={(e) => {
                                        const val = Math.max(0, parseInt(e.target.value) || 0);
                                        setExpertAiSectionCounts(prev => ({ ...prev, exercise: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('questions')}</span>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <span className="text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase block">{t('points_per_question')}</span>
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={expertAiSectionPoints.exercise}
                                      onChange={(e) => {
                                        const val = Math.max(1, parseInt(e.target.value) || 1);
                                        setExpertAiSectionPoints(prev => ({ ...prev, exercise: val }));
                                      }}
                                      className="w-16 text-center text-xs font-black text-slate-800 dark:text-white font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-750 rounded-lg p-1.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none font-medium shadow-sm hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    />
                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{t('points')}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Breakdown Summary Section */}
                        <div className="p-4 bg-emerald-500/5 dark:bg-emerald-500/10 rounded-2xl border border-emerald-500/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                          <div>
                            <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
                              <Award className="w-3.5 h-3.5 text-emerald-500 animate-bounce" />
                              <span>{language === 'km' ? 'សង្ខេបការកំណត់ផ្នែកវិញ្ញាសា (Sections Summary)' : 'Sections Configuration Summary'}</span>
                            </h4>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed font-medium">
                              {language === 'km' ? 'ផ្នែកដែលបានកំណត់នឹងមានលក្ខណៈដូចខាងលើ ដោយគណនាពិន្ទុរួមស្វ័យប្រវត្តិ។' : 'The configured sections will be generated accordingly with automatic score calculation.'}
                            </p>
                          </div>

                          <div className="flex items-center gap-4 text-xs font-black text-slate-800 dark:text-white">
                            <div className="text-right">
                              <span className="text-slate-400 font-bold block text-[9px] uppercase">{language === 'km' ? 'សំណួរសរុប' : 'Total Questions'}</span>
                              <span className="font-mono text-base text-indigo-600 dark:text-indigo-400">
                                {expertAiSectionCounts.choice + expertAiSectionCounts.matching + expertAiSectionCounts.fill_blank + expertAiSectionCounts.theory + expertAiSectionCounts.exercise} {language === 'km' ? 'សំណួរ' : 'questions'}
                              </span>
                            </div>
                            <div className="h-8 w-[1px] bg-slate-200 dark:bg-slate-800"></div>
                            <div className="text-right">
                              <span className="text-slate-400 font-bold block text-[9px] uppercase">{language === 'km' ? 'ពិន្ទុសរុប' : 'Total Points'}</span>
                              <span className="font-mono text-base text-emerald-600 dark:text-emerald-400">
                                {expertAiSectionPoints.choice * expertAiSectionCounts.choice + expertAiSectionPoints.matching * expertAiSectionCounts.matching + expertAiSectionPoints.fill_blank * expertAiSectionCounts.fill_blank + expertAiSectionPoints.theory * expertAiSectionCounts.theory + expertAiSectionPoints.exercise * expertAiSectionCounts.exercise} {language === 'km' ? 'ពិន្ទុ' : 'pts'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Mode: Total Questions Only */
                      <div className="space-y-4 p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase">
                            {language === 'km' ? 'ចំនួនសំណួរដែលត្រូវបង្កើត (Total Questions)' : 'Total Questions to Generate'}
                          </label>
                          <div className="flex items-center gap-1.5">
                            {[5, 10, 15, 20, 25, 30].map((count) => (
                              <button
                                key={count}
                                type="button"
                                onClick={() => setExpertAiCount(count)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                                  expertAiCount === count
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {count}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-3 border-t dark:border-slate-800">
                          <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase">
                            {language === 'km' ? 'ពិន្ទុក្នុង ១ សំណួរ (Points per Question)' : 'Points per Question'}
                          </label>
                          <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 5, 10].map((pt) => (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => setExpertAiPointsPerQuestion(pt)}
                                className={`px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                                  expertAiPointsPerQuestion === pt
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {pt} {language === 'km' ? 'ពិន្ទុ' : 'pts'}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: BLOOM'S TAXONOMY & EXAM SPECIFICATIONS */}
                {expertAiTab === 'bloom' && (
                  <div className="space-y-5">
                    
                    {/* Bloom's Taxonomy Level */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                        <Brain className="w-3.5 h-3.5 text-purple-500" />
                        <span>{t('bloom_taxonomy')}</span>
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                        {BLOOM_LEVELS.map((bloom) => {
                          const isSelected = expertAiBloomLevel === bloom.id;
                          const bloomName = t(bloom.id) || (language === 'km' ? bloom.name : bloom.id);
                          return (
                            <button
                              key={bloom.id}
                              type="button"
                              onClick={() => setExpertAiBloomLevel(bloom.id)}
                              className={`p-2.5 rounded-2xl text-center flex flex-col items-center gap-1 transition-all border cursor-pointer ${
                                isSelected
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-sm ring-2 ring-purple-500/20'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-purple-300'
                              }`}
                            >
                              <span className="text-base">{bloom.icon}</span>
                              <span className="text-[11px] font-black">{bloomName}</span>
                              <span className="text-[8px] opacity-75 font-mono">
                                {bloom.id === 'all' ? 'L1-L6' : `${language === 'km' ? 'កម្រិត ' : 'Level '}${bloom.id === 'remember' ? '1' : bloom.id === 'understand' ? '2' : bloom.id === 'apply' ? '3' : bloom.id === 'analyze' ? '4' : bloom.id === 'evaluate' ? '5' : '6'}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Difficulty & Exam Type */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Difficulty */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                          <Flame className="w-3.5 h-3.5 text-amber-500" />
                          <span>{t('difficulty')}</span>
                        </label>
                        <div className="grid grid-cols-4 gap-1.5">
                          {DIFFICULTY_LEVELS.map((dif) => {
                            const isSelected = expertAiDifficulty === dif.id;
                            const diffName = t(dif.id) || (language === 'km' ? dif.name : (dif.id === 'all' ? 'Mixed' : dif.id.charAt(0).toUpperCase() + dif.id.slice(1)));
                            return (
                              <button
                                key={dif.id}
                                type="button"
                                onClick={() => setExpertAiDifficulty(dif.id)}
                                className={`py-2 px-1.5 rounded-xl text-center text-xs font-bold transition-all border cursor-pointer ${
                                  isSelected
                                    ? `${dif.color} text-white border-transparent shadow-xs`
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {diffName}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Exam Type */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-indigo-500" />
                          <span>{t('exam_context')}</span>
                        </label>
                        <select
                          value={expertAiExamType}
                          onChange={(e) => setExpertAiExamType(e.target.value)}
                          className="w-full px-3 py-2.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs font-black dark:text-white"
                        >
                          <option value="monthly">{language === 'km' ? 'វិញ្ញាសាប្រចាំខែ (Monthly Assessment)' : 'Monthly Exam Assessment'}</option>
                          <option value="semester">{language === 'km' ? 'វិញ្ញាសាប្រឡងឆមាស' : 'Semester Exam Assessment'}</option>
                          <option value="national">{language === 'km' ? 'វិញ្ញាសាសាកល្បងឌីប្លូម / បាក់ឌុប' : 'Mock National Exam Assessment'}</option>
                          <option value="olympiad">{language === 'km' ? 'វិញ្ញាសាសិស្សពូកែ' : 'Outstanding Student / Olympiad Assessment'}</option>
                        </select>
                      </div>
                    </div>

                    {/* Question Count & Points Per Question */}
                    <div className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase">
                          {language === 'km' ? 'ចំនួនសំណួរដែលត្រូវបង្កើត (Total Questions)' : 'Total Questions to Generate'}
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[5, 10, 15, 20, 25, 30].map((count) => (
                            <button
                              key={count}
                              type="button"
                              onClick={() => setExpertAiCount(count)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                                expertAiCount === count
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t dark:border-slate-800">
                        <label className="text-[11px] font-black text-slate-600 dark:text-slate-300 uppercase">
                          {language === 'km' ? 'ពិន្ទុក្នុង ១ សំណួរ (Points per Question)' : 'Points per Question'}
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 5, 10].map((pt) => (
                            <button
                              key={pt}
                              type="button"
                              onClick={() => setExpertAiPointsPerQuestion(pt)}
                              className={`px-3 py-1 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                                expertAiPointsPerQuestion === pt
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {pt} {language === 'km' ? 'ពិន្ទុ' : 'pts'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: FILES, IMAGES & EXTRA NOTES */}
                {expertAiTab === 'files' && (
                  <div className="space-y-4">
                    
                    {/* File Upload Area */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-pink-500" />
                        <span>{language === 'km' ? 'ឯកសារយោង និងរូបភាពសៀវភៅពុម្ព (Reference Files & Images)' : 'Reference Files & Textbook Images'}</span>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Image Upload Box */}
                        <div className="p-4 rounded-2xl border-2 border-dashed border-indigo-200 dark:border-slate-800 bg-indigo-50/20 dark:bg-slate-950/40 text-center flex flex-col items-center justify-center relative hover:border-indigo-400 transition-all cursor-pointer">
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleExpertImageUpload}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                          <ImageIcon className="w-6 h-6 text-indigo-500 mb-1.5" />
                          <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                            {language === 'km' ? 'បញ្ចូលរូបភាព (Images / Photos)' : 'Upload Images / Photos'}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            {language === 'km' ? 'រូបទំព័រសៀវភៅពុម្ព, លំហាត់ ឬក្រាហ្វិក' : 'Textbook pages, exercises, diagrams'}
                          </span>
                        </div>

                        {/* Document Upload Box */}
                        <div className="p-4 rounded-2xl border-2 border-dashed border-purple-200 dark:border-slate-800 bg-purple-50/20 dark:bg-slate-950/40 text-center flex flex-col items-center justify-center relative hover:border-purple-400 transition-all cursor-pointer">
                          <input
                            type="file"
                            accept=".pdf,.docx,.doc,.pptx,.txt"
                            multiple
                            onChange={handleExpertDocUpload}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                          <FileText className="w-6 h-6 text-purple-500 mb-1.5" />
                          <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                            {language === 'km' ? 'បញ្ចូលឯកសារ PDF / Word / PPTX' : 'Upload PDF / Word / PPTX'}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            {language === 'km' ? 'កម្រងវិញ្ញាសាចាស់ៗ, កិច្ចតែងការ, ឯកសារក្រសួង' : 'Past exams, lesson plans, curriculum docs'}
                          </span>
                        </div>
                      </div>

                      {/* Display Uploaded Files */}
                      {(expertAiUploadedImages.length > 0 || expertAiUploadedPdfs.length > 0 || expertAiUploadedOfficeFiles.length > 0) && (
                        <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-2xl border dark:border-slate-800 space-y-2">
                          <span className="text-[10px] font-black text-slate-400 uppercase">{language === 'km' ? 'ឯកសារដែលបានបញ្ចូល៖' : 'Uploaded Files:'}</span>
                          <div className="flex flex-wrap gap-1.5">
                            {expertAiUploadedImages.map((img, i) => (
                              <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 rounded-xl text-xs font-bold">
                                <ImageIcon className="w-3 h-3" />
                                <span className="max-w-[120px] truncate">{img.name || `${language === 'km' ? 'រូបភាព' : 'Image'} ${i+1}`}</span>
                                <button type="button" onClick={() => removeExpertImage(i)} className="text-slate-400 hover:text-red-500">
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                            {expertAiUploadedPdfs.map((pdf, i) => (
                              <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 rounded-xl text-xs font-bold">
                                <FileText className="w-3 h-3" />
                                <span className="max-w-[120px] truncate">{pdf.name || `PDF ${i+1}`}</span>
                                <button type="button" onClick={() => removeExpertPdf(i)} className="text-slate-400 hover:text-red-500">
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                            {expertAiUploadedOfficeFiles.map((doc, i) => (
                              <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20 rounded-xl text-xs font-bold">
                                <FileText className="w-3 h-3" />
                                <span className="max-w-[120px] truncate">{doc.name || `${language === 'km' ? 'ឯកសារ' : 'Doc'} ${i+1}`}</span>
                                <button type="button" onClick={() => removeExpertOfficeFile(i)} className="text-slate-400 hover:text-red-500">
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Teacher Extra Instructions */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        <span>{language === 'km' ? 'សេចក្ដីណែនាំគន្លឹះបន្ថែមរបស់លោកគ្រូ អ្នកគ្រូ (Custom Prompt)' : 'Additional Teacher Instructions (Custom Prompt)'}</span>
                      </label>
                      <textarea
                        rows={3}
                        placeholder={language === 'km' ? 'ឧ. សូមសង្កត់ធ្ងន់លើលំហាត់គណនាសមីការគីមី និងទ្រឹស្ដីដែលមានក្នុងសៀវភៅពុម្ពទំព័រ ២៥-៣០...' : 'e.g. Focus on chemical equation calculations and key concepts from textbook pages 25-30...'}
                        value={expertAiInstructions}
                        onChange={(e) => setExpertAiInstructions(e.target.value)}
                        className="w-full px-3.5 py-2.5 border rounded-2xl text-xs font-medium dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

              </div>

              {/* Bottom Summary Bar & Action Footer */}
              <div className="p-4 border-t dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/80 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  {expertAiSectionMode === 'by_section' ? (
                    <span>
                      {expertAiGrade} • {expertAiSubject}
                      {expertAiChapter ? ` • ${expertAiChapter}` : ''}
                      {expertAiLesson ? ` • ${expertAiLesson}` : ''}
                      {expertAiTopic ? ` (${expertAiTopic})` : ''} • {language === 'km' ? 'សរុប' : 'Total'} {expertAiSectionCounts.choice + expertAiSectionCounts.matching + expertAiSectionCounts.fill_blank + expertAiSectionCounts.theory + expertAiSectionCounts.exercise} {language === 'km' ? 'សំណួរ' : 'questions'} ({expertAiSectionPoints.choice * expertAiSectionCounts.choice + expertAiSectionPoints.matching * expertAiSectionCounts.matching + expertAiSectionPoints.fill_blank * expertAiSectionCounts.fill_blank + expertAiSectionPoints.theory * expertAiSectionCounts.theory + expertAiSectionPoints.exercise * expertAiSectionCounts.exercise} {language === 'km' ? 'ពិន្ទុសរុប' : 'total pts'})
                    </span>
                  ) : (
                    <span>
                      {expertAiGrade} • {expertAiSubject}
                      {expertAiChapter ? ` • ${expertAiChapter}` : ''}
                      {expertAiLesson ? ` • ${expertAiLesson}` : ''}
                      {expertAiTopic ? ` (${expertAiTopic})` : ''} • {expertAiCount} {language === 'km' ? 'សំណួរ' : 'questions'} ({expertAiPointsPerQuestion} {language === 'km' ? 'ពិន្ទុ/សំណួរ' : 'pts/question'})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      if (isExpertGenerating) handleStopExpertGenerate();
                      setIsExpertAiModalOpen(false);
                    }}
                    className="px-4 py-2.5 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-white border-none cursor-pointer bg-transparent"
                  >
                    {t('cancel') || (language === 'km' ? 'បោះបង់' : 'Cancel')}
                  </button>

                  {isExpertGenerating ? (
                    <>
                      <div className="flex-1 sm:flex-none px-5 py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white rounded-2xl text-xs font-extrabold shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 opacity-90 select-none">
                        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin shrink-0"></span>
                        <span className="inline-flex items-center">
                          <span>{language === 'km' ? 'កំពុងវិភាគ & បង្កើតសំណួរវិញ្ញាសារ' : 'Analyzing & Generating Exam Questions'}</span>
                          <span className="inline-flex items-center ml-0.5 tracking-widest">
                            <motion.span animate={{ opacity: [0.15, 1, 0.15] }} transition={{ duration: 1.8, repeat: Infinity, delay: 0 }}>.</motion.span>
                            <motion.span animate={{ opacity: [0.15, 1, 0.15] }} transition={{ duration: 1.8, repeat: Infinity, delay: 0.45 }}>.</motion.span>
                            <motion.span animate={{ opacity: [0.15, 1, 0.15] }} transition={{ duration: 1.8, repeat: Infinity, delay: 0.9 }}>.</motion.span>
                          </span>
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleStopExpertGenerate}
                        className="px-5 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white rounded-2xl text-xs font-extrabold shadow-lg shadow-rose-500/25 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all outline-none border-none shrink-0"
                        title={language === 'km' ? 'ឈប់បង្កើតសំណួរ (Stop Generate)' : 'Stop Generate'}
                      >
                        <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>{language === 'km' ? 'ឈប់បង្កើត (Stop)' : 'Stop Generate'}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleExpertAiGenerate}
                      className="flex-1 sm:flex-none px-6 py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:from-indigo-700 hover:via-purple-700 hover:to-pink-700 text-white rounded-2xl text-xs font-extrabold shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all outline-none border-none"
                    >
                      <Sparkles className="w-4 h-4 text-white animate-pulse" />
                      <span>{language === 'km' ? '✨ ចាប់ផ្ដើមបង្កើតវិញ្ញាសារ (AI Expert)' : '✨ Generate Exam Assessment (AI Expert)'}</span>
                    </button>
                  )}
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
                    <Printer className="w-5 h-5 text-white" />
                  </div>
                  <div className="text-left">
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

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 bg-slate-50/50 dark:bg-slate-950/20">
                
                {/* Left config column */}
                <div className="lg:col-span-5 flex flex-col gap-5">
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Settings className="w-4 h-4 text-indigo-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">ព័ត៌មានក្បាលសន្លឹក (Header Settings)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3.5 pt-1">
                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">ផ្នែកខាងឆ្វេង</span>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">មណ្ឌលប្រឡង</label>
                          <input
                            type="text"
                            value={examCenter}
                            onChange={(e) => setExamCenter(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">លេខបន្ទប់</label>
                          <input
                            type="text"
                            value={roomNumber}
                            onChange={(e) => setRoomNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">វិញ្ញាសា</label>
                          <input
                            type="text"
                            value={subjectName}
                            onChange={(e) => setSubjectName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">លេខតុ</label>
                          <input
                            type="text"
                            value={deskNumber}
                            onChange={(e) => setDeskNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="space-y-3">
                        <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">ផ្នែកខាងស្ដាំ</span>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ប្រឡង</label>
                          <input
                            type="text"
                            value={examName}
                            onChange={(e) => setExamName(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ថ្នាក់ទី</label>
                          <input
                            type="text"
                            value={gradeNumber}
                            onChange={(e) => setGradeNumber(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">សម័យប្រឡង</label>
                          <input
                            type="text"
                            value={examSession}
                            onChange={(e) => setExamSession(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">រយៈពេល & ពិន្ទុ</label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={durationTime}
                              onChange={(e) => setDurationTime(e.target.value)}
                              placeholder="រយៈពេល"
                              className="w-1/2 px-2 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none text-slate-800 dark:text-white"
                            />
                            <input
                              type="text"
                              value={totalScore}
                              onChange={(e) => setTotalScore(e.target.value)}
                              placeholder="ពិន្ទុ"
                              className="w-1/2 px-2 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none text-slate-800 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
                      <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">ព័ត៌មានសាលារៀន & ឡូហ្គោ (School Info)</span>
                      <div className="grid grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ឈ្មោះសាលា</label>
                          <input
                            type="text"
                            value={logoText1}
                            onChange={(e) => setLogoText1(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">សាខា/អក្សរផ្ទៃក្រោម</label>
                          <input
                            type="text"
                            value={logoText2}
                            onChange={(e) => setLogoText2(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                          />
                        </div>
                      </div>

                      {/* Logo File Selector and Google Drive link block */}
                      <div className="bg-slate-50 dark:bg-slate-950/40 p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="block text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-wider">រូបសញ្ញាសាលារៀន (School Logo)</label>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomLogo('/sovannaphumi.png');
                              localStorage.setItem('teacher_custom_logo', '/sovannaphumi.png');
                            }}
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
                            title="កំណត់យក Logo សាលារៀនសុវណ្ណភូមិពី Google Drive ស្វ័យប្រវត្តិ"
                          >
                            <Sparkles className="w-3 h-3 text-amber-500" />
                            <span>ប្រើ Logo សុវណ្ណភូមិ (Google Drive)</span>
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
                                      safeSetItem('teacher_custom_logo', transparentPng);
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
                                    safeSetItem('teacher_custom_logo', transparentPng);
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
                                id="exams-custom-logo-uploader"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    const reader = new FileReader();
                                    reader.onload = async (event) => {
                                      const base64 = event.target?.result as string;
                                      const transparentPng = await removeWhiteBackgroundFromDataUrl(base64);
                                      setCustomLogo(transparentPng);
                                      safeSetItem('teacher_custom_logo', transparentPng);
                                    };
                                    reader.readAsDataURL(file);
                                  }
                                }}
                              />
                              <label
                                htmlFor="exams-custom-logo-uploader"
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

                  {/* Print Layout Options */}
                  <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                    <div className="flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <Layers className="w-4 h-4 text-emerald-500" />
                      <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">ជម្រើសទម្រង់គំរូសន្លឹក (Page Settings)</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ពុម្ពអក្សរក្បាល</label>
                        <select
                          value={headerFont}
                          onChange={(e) => setHeaderFont(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          {AVAILABLE_FONTS.map(f => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ពុម្ពអក្សរមាតិកា</label>
                        <select
                          value={bodyFont}
                          onChange={(e) => setBodyFont(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          {AVAILABLE_FONTS.map(f => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ទំហំអក្សរក្បាល</label>
                        <select
                          value={headerFontSize}
                          onChange={(e) => setHeaderFontSize(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          {FONT_SIZES.map(s => (
                            <option key={s} value={s}>{s} pt</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ទំហំអក្សរមាតិកា</label>
                        <select
                          value={bodyFontSize}
                          onChange={(e) => setBodyFontSize(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          {FONT_SIZES.map(s => (
                            <option key={s} value={s}>{s} pt</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ការរៀបចំជម្រើសចម្លើយ</label>
                        <select
                          value={optionsLayout}
                          onChange={(e: any) => setOptionsLayout(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          <option value="inline">ជួរដេក ២ ជម្រើសក្នុង ១ ជួរ (Grid)</option>
                          <option value="stacked">ជួរឈរ ១ ជម្រើសក្នុង ១ ជួរ (List)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 leading-none">ម៉ាកុសចម្លើយត្រូវ</label>
                        <select
                          value={highlightKey ? 'show' : 'hide'}
                          onChange={(e: any) => setHighlightKey(e.target.value === 'show')}
                          className="w-full px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-white"
                        >
                          <option value="hide">លាក់ចម្លើយត្រូវ (Student View)</option>
                          <option value="show">បង្ហាញចម្លើយជោគជ័យ (Teacher Key)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right print preview sheet column */}
                <div className="lg:col-span-7 flex flex-col gap-3 h-full">
                  <div className="flex-1 bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-inner p-4 overflow-y-auto max-h-[60vh] lg:max-h-[70vh]">
                    <div className="text-center font-bold text-xs text-slate-500 mb-3 font-mono uppercase tracking-wider">{t('exam_standard_preview')}</div>
                    <div 
                      style={{
                        paddingTop: `${marginTop}${marginUnit}`,
                        paddingBottom: `${marginBottom}${marginUnit}`,
                        paddingLeft: `${marginLeft}${marginUnit}`,
                        paddingRight: `${marginRight}${marginUnit}`,
                      }}
                      className="bg-white text-black rounded-lg border border-slate-300 shadow-md p-6 max-w-3xl mx-auto min-h-[500px]"
                    >
                      <ExamPaperView
                        exam={activeExam || undefined}
                        subject={activeSubject || undefined}
                        optionsLayout={optionsLayout}
                        optionStyle={optionStyle}
                        highlightKey={highlightKey}
                        examCenter={examCenter}
                        roomNumber={roomNumber}
                        deskNumber={deskNumber}
                        gradeNumber={gradeNumber}
                        examName={examName}
                        examSession={examSession}
                        durationTime={durationTime}
                        totalScore={totalScore}
                        logoText1={logoText1}
                        logoText2={logoText2}
                        customLogo={customLogo}
                        imgSrc={imgSrc}
                        imageFailed={imageFailed}
                        onImageError={() => {
                          if (imgSrc === '/Sovannphomi.png') {
                            setImgSrc('/sovannaphumi.png');
                          } else {
                            setImageFailed(true);
                          }
                        }}
                        headerFont={headerFont}
                        bodyFont={bodyFont}
                        headerFontSize={headerFontSize}
                        bodyFontSize={bodyFontSize}
                        headerLayout={headerLayout}
                        customLeftSpan={customLeftSpan}
                        customCenterSpan={customCenterSpan}
                        customRightSpan={customRightSpan}
                        isPrintMode={false}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row items-center justify-between gap-4 shrink-0">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 rounded-xl border border-indigo-100 dark:border-indigo-900/30 pr-3 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>សំណួរសរុប៖ {activeSubject?.questions.length || 0} សំណួរ</span>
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
                    onClick={() => setIsExpertAiModalOpen(true)}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs shadow-md shadow-amber-500/10 cursor-pointer active:scale-95 transition-all outline-none border-none"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>បង្កើតសំណួរវិញ្ញាសារ (AI Expert)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsExportModalOpen(false);
                      openQuestionsEditor();
                    }}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-purple-650 hover:bg-purple-755 hover:bg-purple-700 text-white rounded-xl font-bold text-xs shadow-md shadow-purple-500/10 cursor-pointer active:scale-95 transition-all text-white bg-purple-600"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>បង្កើតសំណួរវិញ្ញាសារ</span>
                  </button>

                  <button
                    type="button"
                    onClick={exportToWord}
                    disabled={!activeSubject || activeSubject.questions.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-md shadow-blue-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយកជា Word (.docx)</span>
                  </button>

                  <button
                    type="button"
                    onClick={exportToHtmlDoc}
                    disabled={!activeSubject || activeSubject.questions.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-md shadow-indigo-500/10 cursor-pointer active:scale-95 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយកជា Word (HTML .doc)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    disabled={!activeSubject || activeSubject.questions.length === 0}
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
      <div className="hidden print:block printable-sheet bg-white text-black p-0 font-sans w-full max-w-4xl mx-auto min-h-screen select-text">
        <ExamPaperView
          exam={activeExam || undefined}
          subject={activeSubject || undefined}
          optionsLayout={optionsLayout}
          optionStyle={optionStyle}
          highlightKey={highlightKey}
          examCenter={examCenter}
          roomNumber={roomNumber}
          deskNumber={deskNumber}
          gradeNumber={gradeNumber}
          examName={examName}
          examSession={examSession}
          durationTime={durationTime}
          totalScore={totalScore}
          logoText1={logoText1}
          logoText2={logoText2}
          customLogo={customLogo}
          imgSrc={imgSrc}
          imageFailed={imageFailed}
          onImageError={() => {
            if (imgSrc === '/Sovannphomi.png') {
              setImgSrc('/sovannaphumi.png');
            } else {
              setImageFailed(true);
            }
          }}
          headerFont={headerFont}
          bodyFont={bodyFont}
          headerFontSize={headerFontSize}
          bodyFontSize={bodyFontSize}
          headerLayout={headerLayout}
          customLeftSpan={customLeftSpan}
          customCenterSpan={customCenterSpan}
          customRightSpan={customRightSpan}
          isPrintMode={true}
        />
      </div>

    </div>
  );
}
