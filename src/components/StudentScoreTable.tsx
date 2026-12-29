import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { 
  Download, Printer, RotateCcw, Plus, Search, Star, 
  Award, Trophy, Table, LayoutGrid, Sparkles, ArrowUpDown, 
  ArrowUpAZ, Hash, ArrowDownUp, RefreshCw, BookOpen, Pin, FileSpreadsheet, ExternalLink
} from 'lucide-react';
import { Student, ClassInfo, MonthlyDetailedScore, WeeklyScoreBreakdown, QuizSubject } from '../types';
import { getStudentMonthlyScoresForSubject, getStudentTotalScoreForSubject } from '../lib/scoreUtils';
import SovannaphumiLogo from './SovannaphumiLogo';
import { GenderBadgePicker } from './GenderBadgePicker';
import { StudentProfileModal } from './StudentProfileModal';
import ListPaginationBar from './ListPaginationBar';
import { useConfirm } from '../context/ConfirmContext';
import { 
  getGoogleSheetsAccessToken,
  requestGoogleSheetsAccess,
  getConnectedGoogleEmail,
  triggerDebouncedSheetsAutoSync
} from '../lib/googleSheetsService';

export type SortMode = 'default' | 'id' | 'name' | 'score-desc' | 'score-asc' | 'rank-asc' | 'avg-desc' | 'avg-asc';

interface StudentScoreTableProps {
  students: Student[];
  classes: ClassInfo[];
  activeClassId: string;
  isDarkMode?: boolean;
  onUpdateStudentDetail?: (id: string, fields: Partial<Student>) => void;
  currentSortMode?: SortMode;
  onSortModeChange?: (mode: SortMode) => void;
  activeSubjectId?: string | null;
  activeSubjectName?: string;
  subjects?: QuizSubject[];
  onSelectSubject?: (subjectId: string) => void;
  schoolName?: string;
}

const KHMER_MONTHS = [
  'មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា',
  'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'
];

export function StudentScoreTable({
  students,
  classes,
  activeClassId,
  isDarkMode = false,
  onUpdateStudentDetail,
  currentSortMode,
  onSortModeChange,
  activeSubjectId,
  activeSubjectName,
  subjects,
  onSelectSubject,
  schoolName
}: StudentScoreTableProps) {
  const { confirmAction } = useConfirm();
  const readStoredSchoolName = () => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = localStorage.getItem('logged_in_teacher');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.schoolName && typeof parsed.schoolName === 'string') {
          return parsed.schoolName.trim();
        }
      }
    } catch {}
    return '';
  };
  const [liveSchoolName, setLiveSchoolName] = useState<string>(() => schoolName?.trim() || readStoredSchoolName());

  useEffect(() => {
    const syncSchoolName = () => {
      setLiveSchoolName(readStoredSchoolName() || schoolName?.trim() || '');
    };
    setLiveSchoolName(schoolName?.trim() || readStoredSchoolName());
    window.addEventListener('teacher-logo-updated', syncSchoolName);
    window.addEventListener('storage', syncSchoolName);
    return () => {
      window.removeEventListener('teacher-logo-updated', syncSchoolName);
      window.removeEventListener('storage', syncSchoolName);
    };
  }, [schoolName]);

  const resolvedSchoolName = liveSchoolName || 'ក្រសួងអប់រំ យុវជន និងកីឡា';

  // Current active month
  const currentMonthIndex = new Date().getMonth();
  const defaultMonth = KHMER_MONTHS[currentMonthIndex] || 'កញ្ញា';
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [activeViewMode, setActiveViewMode] = useState<'table' | 'cards'>('table');
  const [scoreSearchQuery, setScoreSearchQuery] = useState('');
  const [selectedProfileStudent, setSelectedProfileStudent] = useState<Student | null>(null);
  const [tablePage, setTablePage] = useState(1);
  const [showAllRows, setShowAllRows] = useState(false);
  const SCORE_PAGE_SIZE = 40;

  useEffect(() => {
    setTablePage(1);
  }, [scoreSearchQuery, activeClassId, selectedMonth, activeViewMode]);
  
  // Persistent sort mode (shared with Attendance and saved to localStorage)
  const [internalSortMode, setInternalSortMode] = useState<SortMode>(() => {
    const saved = localStorage.getItem('edu_spin_student_sort_mode');
    return (saved as SortMode) || 'id';
  });

  const sortMode = currentSortMode !== undefined ? currentSortMode : internalSortMode;

  const handleSortChange = (newMode: SortMode) => {
    localStorage.setItem('edu_spin_student_sort_mode', newMode);
    setInternalSortMode(newMode);
    if (onSortModeChange) {
      onSortModeChange(newMode);
    }
  };

  // Average divisor state (e.g. ÷2, ÷10, ÷1)
  const [averageDivisor, setAverageDivisor] = useState<number>(() => {
    const saved = localStorage.getItem(`avg_divisor_${activeClassId}_${activeSubjectId || 'general'}`) || localStorage.getItem(`avg_divisor_${activeClassId}`);
    return saved ? parseFloat(saved) || 2 : 2;
  });

  useEffect(() => {
    const saved = localStorage.getItem(`avg_divisor_${activeClassId}_${activeSubjectId || 'general'}`);
    if (saved) {
      setAverageDivisor(parseFloat(saved) || 2);
    } else {
      const fallback = localStorage.getItem(`avg_divisor_${activeClassId}`);
      setAverageDivisor(fallback ? parseFloat(fallback) || 2 : 2);
    }
  }, [activeClassId, activeSubjectId]);

  const handleDivisorChange = (newDiv: number) => {
    setAverageDivisor(newDiv);
    localStorage.setItem(`avg_divisor_${activeClassId}_${activeSubjectId || 'general'}`, newDiv.toString());
    localStorage.setItem(`avg_divisor_${activeClassId}`, newDiv.toString());
  };

  // Pinned / Freeze columns mode:
  // Default across all devices (Laptop, PC, iPad, Phone): 'basic' (ខ្ទាស់តែឈ្មោះ)
  const [pinnedMode, setPinnedMode] = useState<'all' | 'with-rank' | 'basic'>(() => {
    const saved = localStorage.getItem('edu_spin_pinned_columns_mode_v2');
    if (saved === 'all' || saved === 'with-rank' || saved === 'basic') {
      return saved;
    }
    return 'basic';
  });

  const handlePinnedModeChange = (mode: 'all' | 'with-rank' | 'basic') => {
    setPinnedMode(mode);
    localStorage.setItem('edu_spin_pinned_columns_mode_v2', mode);
  };

  // Real-Time Google Sheets Auto-Sync state & debounced trigger
  const [autoSyncState, setAutoSyncState] = useState<{
    status: 'idle' | 'syncing' | 'synced' | 'error' | 'needs_auth';
    time?: string;
    url?: string;
  }>(() => {
    const lastTime = localStorage.getItem(`sheets_last_sync_time_${activeClassId}`);
    const lastUrl = localStorage.getItem(`sheets_last_sync_url_${activeClassId}`) || '';
    const hasToken = !!getGoogleSheetsAccessToken();
    return {
      status: hasToken ? (lastTime ? 'synced' : 'idle') : 'needs_auth',
      time: lastTime || undefined,
      url: lastUrl || undefined
    };
  });

  useEffect(() => {
    const handleStatusEvt = (e: any) => {
      if (e.detail) {
        setAutoSyncState(prev => ({
          ...prev,
          status: e.detail.status,
          time: e.detail.time || prev.time,
          url: e.detail.spreadsheetUrl || prev.url
        }));
      }
    };
    window.addEventListener('sheets-auto-sync-status', handleStatusEvt);
    return () => window.removeEventListener('sheets-auto-sync-status', handleStatusEvt);
  }, []);

  const triggerScoreAutoSync = (updatedStudents: Student[] = students) => {
    const currentClassName = classes.find(c => c.id === activeClassId)?.name || 'ថ្នាក់រៀន';
    triggerDebouncedSheetsAutoSync({
      className: currentClassName,
      classId: activeClassId,
      students: updatedStudents,
      selectedMonth: selectedMonth,
      activeSubjectName: activeSubjectName || 'ទូទៅ',
      activeSubjectId: activeSubjectId || undefined,
      syncScores: true,
      syncAttendance: false,
      syncStatus: false
    });
  };

  // Re-sync when page is focused, refreshed, or user enters the tab
  useEffect(() => {
    const handleVisOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const token = getGoogleSheetsAccessToken();
        if (token && activeClassId && students.length > 0) {
          triggerScoreAutoSync(students);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisOrFocus);
    window.addEventListener('focus', handleVisOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisOrFocus);
      window.removeEventListener('focus', handleVisOrFocus);
    };
  }, [students, activeClassId, selectedMonth, activeSubjectName, activeSubjectId]);

  const handleConnectOrOpenGoogleSheets = async () => {
    try {
      const token = getGoogleSheetsAccessToken();
      if (!token) {
        await requestGoogleSheetsAccess(getConnectedGoogleEmail());
      }
      triggerScoreAutoSync(students);
    } catch (e) {
      console.error(e);
    }
  };

  // Helper to calculate subtotal WITHOUT monthly exam
  const calculateSubTotalNoExam = (student: Student, month: string): number => {
    const monthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const monthData = monthScores?.[month];
    if (monthData?.manualSubTotalNoExam !== undefined && monthData?.manualSubTotalNoExam !== null) {
      return Number(monthData.manualSubTotalNoExam) || 0;
    }
    if (!monthData) return 0;

    const w1 = (Number(monthData.week1?.activity) || 0) + (Number(monthData.week1?.homework) || 0) + (Number(monthData.week1?.quiz) || 0);
    const w2 = (Number(monthData.week2?.activity) || 0) + (Number(monthData.week2?.homework) || 0) + (Number(monthData.week2?.quiz) || 0);
    const w3 = (Number(monthData.week3?.activity) || 0) + (Number(monthData.week3?.homework) || 0) + (Number(monthData.week3?.quiz) || 0);
    const w4 = (Number(monthData.week4?.activity) || 0) + (Number(monthData.week4?.homework) || 0) + (Number(monthData.week4?.quiz) || 0);
    const groupWork = Number(monthData.groupWork) || 0;
    const quiz = Number(monthData.quiz) || 0;
    const notebook = Number(monthData.notebook) || 0;

    return w1 + w2 + w3 + w4 + groupWork + quiz + notebook;
  };

  // Helper to calculate grand total for the month (monthly exam + subtotal)
  const calculateStudentMonthTotal = (student: Student, month: string): number => {
    const monthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const monthData = monthScores?.[month];
    if (monthData?.manualTotal !== undefined && monthData?.manualTotal !== null) {
      return Number(monthData.manualTotal) || 0;
    }
    const mExam = Number(monthData?.monthlyExam) || 0;
    const subTotal = calculateSubTotalNoExam(student, month);
    return mExam + subTotal;
  };

  // Helper to calculate average for the month
  const calculateStudentMonthAverage = (student: Student, month: string): number => {
    const monthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const monthData = monthScores?.[month];
    if (monthData?.manualAverage !== undefined && monthData?.manualAverage !== null) {
      return Number(monthData.manualAverage) || 0;
    }
    const grandTotal = calculateStudentMonthTotal(student, month);
    if (grandTotal === 0) return 0;
    const div = averageDivisor > 0 ? averageDivisor : 1;
    const avg = grandTotal / div;
    return parseFloat(avg.toFixed(2));
  };

  // Calculate automatic competition ranking based on Grand Total
  const studentRanks = useMemo(() => {
    const list = students.map(s => ({
      id: s.id,
      total: calculateStudentMonthTotal(s, selectedMonth)
    }));

    // Sort descending by total score
    list.sort((a, b) => b.total - a.total);

    const ranks: Record<string, number> = {};
    for (let i = 0; i < list.length; i++) {
      if (i > 0 && list[i].total === list[i - 1].total) {
        ranks[list[i].id] = ranks[list[i - 1].id];
      } else {
        ranks[list[i].id] = i + 1;
      }
    }
    return ranks;
  }, [students, selectedMonth, activeSubjectId]);

  // Helper to update specific score sub-field (resets manual total overrides so formula stays sync)
  const handleScoreFieldChange = (
    student: Student,
    fieldPath: string,
    rawVal: string
  ) => {
    if (!onUpdateStudentDetail) return;
    const val = rawVal === '' ? undefined : Math.max(0, parseFloat(rawVal) || 0);

    const currentMonthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const existingMonthData: MonthlyDetailedScore = currentMonthScores[selectedMonth] || {};

    const updatedMonthData: MonthlyDetailedScore = JSON.parse(JSON.stringify(existingMonthData));

    // Clear any manual overrides when modifying underlying sub-fields
    delete updatedMonthData.manualTotal;
    delete updatedMonthData.manualSubTotalNoExam;

    if (fieldPath === 'monthlyExam') {
      updatedMonthData.monthlyExam = val;
    } else if (fieldPath === 'groupWork') {
      updatedMonthData.groupWork = val;
    } else if (fieldPath === 'quiz') {
      updatedMonthData.quiz = val;
    } else if (fieldPath === 'notebook') {
      updatedMonthData.notebook = val;
    } else if (fieldPath.startsWith('week1.')) {
      const sub = fieldPath.split('.')[1] as keyof WeeklyScoreBreakdown;
      updatedMonthData.week1 = { ...updatedMonthData.week1, [sub]: val };
    } else if (fieldPath.startsWith('week2.')) {
      const sub = fieldPath.split('.')[1] as keyof WeeklyScoreBreakdown;
      updatedMonthData.week2 = { ...updatedMonthData.week2, [sub]: val };
    } else if (fieldPath.startsWith('week3.')) {
      const sub = fieldPath.split('.')[1] as keyof WeeklyScoreBreakdown;
      updatedMonthData.week3 = { ...updatedMonthData.week3, [sub]: val };
    } else if (fieldPath.startsWith('week4.')) {
      const sub = fieldPath.split('.')[1] as keyof WeeklyScoreBreakdown;
      updatedMonthData.week4 = { ...updatedMonthData.week4, [sub]: val };
    }

    // Recalculate auto total
    const mExam = Number(updatedMonthData.monthlyExam) || 0;
    const w1 = (Number(updatedMonthData.week1?.activity) || 0) + (Number(updatedMonthData.week1?.homework) || 0) + (Number(updatedMonthData.week1?.quiz) || 0);
    const w2 = (Number(updatedMonthData.week2?.activity) || 0) + (Number(updatedMonthData.week2?.homework) || 0) + (Number(updatedMonthData.week2?.quiz) || 0);
    const w3 = (Number(updatedMonthData.week3?.activity) || 0) + (Number(updatedMonthData.week3?.homework) || 0) + (Number(updatedMonthData.week3?.quiz) || 0);
    const w4 = (Number(updatedMonthData.week4?.activity) || 0) + (Number(updatedMonthData.week4?.homework) || 0) + (Number(updatedMonthData.week4?.quiz) || 0);
    const groupWork = Number(updatedMonthData.groupWork) || 0;
    const quiz = Number(updatedMonthData.quiz) || 0;
    const notebook = Number(updatedMonthData.notebook) || 0;

    const newTotal = mExam + w1 + w2 + w3 + w4 + groupWork + quiz + notebook;
    const updatedMonthlyMap = {
      ...currentMonthScores,
      [selectedMonth]: updatedMonthData
    };

    const updatedSubjectScores = { ...(student.subjectScores || {}) };
    if (activeSubjectId) {
      updatedSubjectScores[activeSubjectId] = {
        ...(updatedSubjectScores[activeSubjectId] || {}),
        score: newTotal,
        monthlyScores: updatedMonthlyMap,
        status: updatedSubjectScores[activeSubjectId]?.status || student.status || 'សកម្ម'
      };
      onUpdateStudentDetail(student.id, {
        subjectScores: updatedSubjectScores
      });
    } else {
      onUpdateStudentDetail(student.id, {
        monthlyScores: updatedMonthlyMap,
        score: newTotal
      });
    }
    triggerScoreAutoSync();
  };

  // Manual direct override for SubTotal without Exam
  const handleManualSubTotalChange = (student: Student, rawVal: string) => {
    if (!onUpdateStudentDetail) return;
    const currentMonthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const existingMonthData: MonthlyDetailedScore = currentMonthScores[selectedMonth] || {};
    const updatedMonthData: MonthlyDetailedScore = { ...existingMonthData };

    if (rawVal === '') {
      delete updatedMonthData.manualSubTotalNoExam;
      delete updatedMonthData.manualTotal;
    } else {
      const parsed = Math.max(0, parseFloat(rawVal) || 0);
      updatedMonthData.manualSubTotalNoExam = parsed;
      const mExam = Number(updatedMonthData.monthlyExam) || 0;
      updatedMonthData.manualTotal = mExam + parsed;
    }

    const mExam = Number(updatedMonthData.monthlyExam) || 0;
    const calculatedTotal = mExam + (updatedMonthData.manualSubTotalNoExam || 0);
    const updatedMonthlyMap = {
      ...currentMonthScores,
      [selectedMonth]: updatedMonthData
    };

    const updatedSubjectScores = { ...(student.subjectScores || {}) };
    if (activeSubjectId) {
      updatedSubjectScores[activeSubjectId] = {
        ...(updatedSubjectScores[activeSubjectId] || {}),
        score: calculatedTotal,
        monthlyScores: updatedMonthlyMap,
        status: updatedSubjectScores[activeSubjectId]?.status || student.status || 'សកម្ម'
      };
      onUpdateStudentDetail(student.id, {
        subjectScores: updatedSubjectScores
      });
    } else {
      onUpdateStudentDetail(student.id, {
        monthlyScores: updatedMonthlyMap,
        score: calculatedTotal
      });
    }
    triggerScoreAutoSync();
  };

  // Manual direct override for Grand Total
  const handleManualGrandTotalChange = (student: Student, rawVal: string) => {
    if (!onUpdateStudentDetail) return;
    const currentMonthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const existingMonthData: MonthlyDetailedScore = currentMonthScores[selectedMonth] || {};
    const updatedMonthData: MonthlyDetailedScore = { ...existingMonthData };

    if (rawVal === '') {
      delete updatedMonthData.manualTotal;
    } else {
      const parsed = Math.max(0, parseFloat(rawVal) || 0);
      updatedMonthData.manualTotal = parsed;
    }

    const calculatedTotal = updatedMonthData.manualTotal !== undefined ? updatedMonthData.manualTotal : calculateSubTotalNoExam(student, selectedMonth);
    const updatedMonthlyMap = {
      ...currentMonthScores,
      [selectedMonth]: updatedMonthData
    };

    const updatedSubjectScores = { ...(student.subjectScores || {}) };
    if (activeSubjectId) {
      updatedSubjectScores[activeSubjectId] = {
        ...(updatedSubjectScores[activeSubjectId] || {}),
        score: calculatedTotal,
        monthlyScores: updatedMonthlyMap,
        status: updatedSubjectScores[activeSubjectId]?.status || student.status || 'សកម្ម'
      };
      onUpdateStudentDetail(student.id, {
        subjectScores: updatedSubjectScores
      });
    } else {
      onUpdateStudentDetail(student.id, {
        monthlyScores: updatedMonthlyMap,
        score: calculatedTotal
      });
    }
    triggerScoreAutoSync();
  };

  // Manual direct override for Average
  const handleManualAverageChange = (student: Student, rawVal: string) => {
    if (!onUpdateStudentDetail) return;
    const currentMonthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
    const existingMonthData: MonthlyDetailedScore = currentMonthScores[selectedMonth] || {};
    const updatedMonthData: MonthlyDetailedScore = { ...existingMonthData };

    if (rawVal === '') {
      delete updatedMonthData.manualAverage;
    } else {
      const parsed = Math.max(0, parseFloat(rawVal) || 0);
      updatedMonthData.manualAverage = parsed;
    }

    const updatedMonthlyMap = {
      ...currentMonthScores,
      [selectedMonth]: updatedMonthData
    };

    const updatedSubjectScores = { ...(student.subjectScores || {}) };
    if (activeSubjectId) {
      updatedSubjectScores[activeSubjectId] = {
        ...(updatedSubjectScores[activeSubjectId] || {}),
        monthlyScores: updatedMonthlyMap,
        status: updatedSubjectScores[activeSubjectId]?.status || student.status || 'សកម្ម'
      };
      onUpdateStudentDetail(student.id, {
        subjectScores: updatedSubjectScores
      });
    } else {
      onUpdateStudentDetail(student.id, {
        monthlyScores: updatedMonthlyMap
      });
    }
    triggerScoreAutoSync();
  };

  // Update Student ID
  const handleStudentIdChange = (student: Student, newStudentId: string) => {
    if (!onUpdateStudentDetail) return;
    onUpdateStudentDetail(student.id, {
      studentId: newStudentId
    });
    triggerScoreAutoSync();
  };

  // Filter & Sort Students
  const processedStudents = useMemo(() => {
    let list = students.filter(s => {
      const q = scoreSearchQuery.toLowerCase().trim();
      if (!q) return true;
      const nameMatch = s.name.toLowerCase().includes(q);
      const idMatch = (s.studentId || '').toLowerCase().includes(q);
      return nameMatch || idMatch;
    });

    if (sortMode === 'id') {
      list = [...list].sort((a, b) => {
        const idA = a.studentId || a.id;
        const idB = b.studentId || b.id;
        return idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
      });
    } else if (sortMode === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'km'));
    } else if (sortMode === 'score-desc') {
      list = [...list].sort((a, b) => calculateStudentMonthTotal(b, selectedMonth) - calculateStudentMonthTotal(a, selectedMonth));
    } else if (sortMode === 'score-asc') {
      list = [...list].sort((a, b) => calculateStudentMonthTotal(a, selectedMonth) - calculateStudentMonthTotal(b, selectedMonth));
    } else if (sortMode === 'rank-asc') {
      list = [...list].sort((a, b) => (studentRanks[a.id] || 999) - (studentRanks[b.id] || 999));
    } else if (sortMode === 'avg-desc') {
      list = [...list].sort((a, b) => calculateStudentMonthAverage(b, selectedMonth) - calculateStudentMonthAverage(a, selectedMonth));
    } else if (sortMode === 'avg-asc') {
      list = [...list].sort((a, b) => calculateStudentMonthAverage(a, selectedMonth) - calculateStudentMonthAverage(b, selectedMonth));
    }

    return list;
  }, [students, scoreSearchQuery, sortMode, selectedMonth, studentRanks, averageDivisor, activeSubjectId]);

  // Statistics
  const currentClassName = classes.find(c => c.id === activeClassId)?.name || 'ថ្នាក់រៀន';
  const totalScoresSum = processedStudents.reduce((acc, s) => acc + calculateStudentMonthTotal(s, selectedMonth), 0);
  const averageScore = processedStudents.length > 0 ? (totalScoresSum / processedStudents.length).toFixed(1) : '0';
  const highestScore = processedStudents.reduce((max, s) => Math.max(max, calculateStudentMonthTotal(s, selectedMonth)), 0);
  const topStudent = processedStudents.find(s => calculateStudentMonthTotal(s, selectedMonth) === highestScore && highestScore > 0);

  // Export Official Excel matching the revised format with ID, 2 Total columns, Average, and Ranking
  const handleExportOfficialExcel = async () => {
    if (students.length === 0) return;
    const XLSX = await import('xlsx');

    // Header rows matching the official Khmer layout
    const wsData: any[][] = [
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', 'ព្រះរាជាណាចក្រកម្ពុជា', '', '', '', '', '', '', ''],
      ['', resolvedSchoolName, '', '', '', '', '', '', '', '', '', '', '', '', 'ជាតិ សាសនា ព្រះមហាក្សត្រ', '', '', '', '', '', '', ''],
      ['', '', '', '', `តារាងពិន្ទុសិស្សក្នុងខែ ${selectedMonth} - មុខវិជ្ជា៖ ${activeSubjectName || 'ទូទៅ'} (${currentClassName})`, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      ['ល.រ', 'ID', 'ឈ្មោះសិស្ស', 'ភេទ', 'សរុប (ដក Exam)', 'សរុប 1 ខែ', 'មធ្យមភាគ', 'ចំណាត់ថ្នាក់', `ពិន្ទុប្រចាំខែ ${selectedMonth}`, '', '', '', '', '', '', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', '', '', 'Monthly Exam', 'Week1', '', '', 'Week2', '', '', 'Week3', '', '', 'Week4', '', '', 'ការងារក្រុម', 'Quiz', 'ពិនិត្យសៀវភៅ'],
      ['', '', '', '', '', '', '', '', '', 'សកម្មភាព', 'កិច្ចការផ្ទះ', 'Quiz', 'សកម្មភាព', 'កិច្ចការផ្ទះ', 'Quiz', 'សកម្មភាព', 'កិច្ចការផ្ទះ', 'Quiz', 'សកម្មភាព', 'កិច្ចការផ្ទះ', 'Quiz', '', '', '']
    ];

    // Data rows
    processedStudents.forEach((s, idx) => {
      const monthScores = getStudentMonthlyScoresForSubject(s, activeSubjectId || undefined);
      const monthData = monthScores?.[selectedMonth] || {};
      const subTotalNoExam = calculateSubTotalNoExam(s, selectedMonth);
      const grandTotal = calculateStudentMonthTotal(s, selectedMonth);
      const avg = calculateStudentMonthAverage(s, selectedMonth);
      const rank = studentRanks[s.id] || (idx + 1);
      const genderShort = s.gender === 'ស្រី' ? 'ស' : 'ប';

      wsData.push([
        idx + 1,
        s.studentId || `STU-${(idx + 1).toString().padStart(3, '0')}`,
        s.name,
        genderShort,
        subTotalNoExam,
        grandTotal,
        avg,
        grandTotal > 0 ? rank : '',
        monthData.monthlyExam ?? '',
        monthData.week1?.activity ?? '',
        monthData.week1?.homework ?? '',
        monthData.week1?.quiz ?? '',
        monthData.week2?.activity ?? '',
        monthData.week2?.homework ?? '',
        monthData.week2?.quiz ?? '',
        monthData.week3?.activity ?? '',
        monthData.week3?.homework ?? '',
        monthData.week3?.quiz ?? '',
        monthData.week4?.activity ?? '',
        monthData.week4?.homework ?? '',
        monthData.week4?.quiz ?? '',
        monthData.groupWork ?? '',
        monthData.quiz ?? '',
        monthData.notebook ?? ''
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Set merged ranges
    ws['!merges'] = [
      { s: { r: 0, c: 14 }, e: { r: 0, c: 21 } }, // ព្រះរាជាណាចក្រកម្ពុជា
      { s: { r: 1, c: 14 }, e: { r: 1, c: 21 } }, // ជាតិ សាសនា ព្រះមហាក្សត្រ
      { s: { r: 2, c: 4 }, e: { r: 2, c: 19 } },  // Title
      { s: { r: 3, c: 0 }, e: { r: 5, c: 0 } },   // ល.រ
      { s: { r: 3, c: 1 }, e: { r: 5, c: 1 } },   // ID
      { s: { r: 3, c: 2 }, e: { r: 5, c: 2 } },   // ឈ្មោះសិស្ស
      { s: { r: 3, c: 3 }, e: { r: 5, c: 3 } },   // ភេទ
      { s: { r: 3, c: 4 }, e: { r: 5, c: 4 } },   // សរុប (ដក Exam)
      { s: { r: 3, c: 5 }, e: { r: 5, c: 5 } },   // សរុប 1 ខែ
      { s: { r: 3, c: 6 }, e: { r: 5, c: 6 } },   // មធ្យមភាគ
      { s: { r: 3, c: 7 }, e: { r: 5, c: 7 } },   // ចំណាត់ថ្នាក់
      { s: { r: 3, c: 8 }, e: { r: 3, c: 23 } },  // ពិន្ទុប្រចាំខែ
      { s: { r: 4, c: 8 }, e: { r: 5, c: 8 } },   // Monthly Exam
      { s: { r: 4, c: 9 }, e: { r: 4, c: 11 } },  // Week 1
      { s: { r: 4, c: 12 }, e: { r: 4, c: 14 } }, // Week 2
      { s: { r: 4, c: 15 }, e: { r: 4, c: 17 } }, // Week 3
      { s: { r: 4, c: 18 }, e: { r: 4, c: 20 } }, // Week 4
      { s: { r: 4, c: 21 }, e: { r: 5, c: 21 } }, // ការងារក្រុម
      { s: { r: 4, c: 22 }, e: { r: 5, c: 22 } }, // Quiz
      { s: { r: 4, c: 23 }, e: { r: 5, c: 23 } }  // ពិនិត្យសៀវភៅ
    ];

    ws['!cols'] = [
      { wch: 6 },  // ល.រ
      { wch: 10 }, // ID
      { wch: 22 }, // ឈ្មោះ
      { wch: 8 },  // ភេទ
      { wch: 14 }, // សរុប (ដក Exam)
      { wch: 12 }, // សរុប ១ខែ
      { wch: 12 }, // មធ្យមភាគ
      { wch: 12 }, // ចំណាត់ថ្នាក់
      { wch: 14 }, // Monthly Exam
      { wch: 10 }, // W1 Act
      { wch: 12 }, // W1 HW
      { wch: 10 }, // W1 Quiz
      { wch: 10 }, // W2 Act
      { wch: 12 }, // W2 HW
      { wch: 10 }, // W2 Quiz
      { wch: 10 }, // W3 Act
      { wch: 12 }, // W3 HW
      { wch: 10 }, // W3 Quiz
      { wch: 10 }, // W4 Act
      { wch: 12 }, // W4 HW
      { wch: 10 }, // W4 Quiz
      { wch: 14 }, // ការងារក្រុម
      { wch: 10 }, // Quiz
      { wch: 14 }  // ពិនិត្យសៀវភៅ
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `ពិន្ទុ_${selectedMonth}`);
    const safeSubName = (activeSubjectName || 'ទូទៅ').replace(/[/\\?%*:|"<>]/g, '_');
    const safeClsName = (currentClassName || 'class').replace(/[/\\?%*:|"<>]/g, '_');
    XLSX.writeFile(wb, `តារាងពិន្ទុសិស្ស_មុខវិជ្ជា_${safeSubName}_ខែ${selectedMonth}_${safeClsName}.xlsx`);
  };

  // Reset scores for active month
  const handleResetMonthScores = () => {
    if (!onUpdateStudentDetail || students.length === 0) return;
    const subLabel = activeSubjectName ? `សម្រាប់មុខវិជ្ជា «${activeSubjectName}» ` : '';
    confirmAction({
      title: 'កំណត់ពិន្ទុប្រចាំខែឡើងវិញ',
      message: `តើអ្នកពិតជាចង់កំណត់ពិន្ទុខែ «${selectedMonth}» ${subLabel}ទាំងអស់ឡើងវិញទៅ 0 មែនទេ?`,
      confirmText: 'កំណត់ឡើងវិញ',
      variant: 'danger',
      onConfirm: () => {
        students.forEach(s => {
          const currentMonthScores = getStudentMonthlyScoresForSubject(s, activeSubjectId || undefined);
          const updated = { ...currentMonthScores };
          delete updated[selectedMonth];

          // Recalculate remaining total across remaining months rather than wiping all months' sum
          const remainingTotal = Object.values(updated).reduce((sum, m: any) => {
            if (!m) return sum;
            const wSum = (w: any) => (w?.activity || 0) + (w?.homework || 0) + (w?.quiz || 0);
            return sum + (m.monthlyExam || 0) + wSum(m.week1) + wSum(m.week2) + wSum(m.week3) + wSum(m.week4) + (m.groupWork || 0) + (m.quiz || 0) + (m.notebook || 0);
          }, 0);

          const updatedSubjectScores = { ...(s.subjectScores || {}) };
          if (activeSubjectId) {
            updatedSubjectScores[activeSubjectId] = {
              ...(updatedSubjectScores[activeSubjectId] || {}),
              score: remainingTotal,
              monthlyScores: updated
            };
          }
          onUpdateStudentDetail(s.id, {
            monthlyScores: updated,
            subjectScores: updatedSubjectScores,
            score: remainingTotal
          });
        });
      }
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Month Switcher, Sort, Search, View Switcher & Action Tools */}
      <div className={`p-4 rounded-3xl border shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 ${
        isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200/80'
      }`}>
        
        {/* Left: Subject Switcher/Badge, Month Selector & Sort Dropdown */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Active Subject Selector / Badge */}
          {subjects && subjects.length > 0 && onSelectSubject ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-slate-500 dark:text-slate-400 whitespace-nowrap">
                មុខវិជ្ជា៖
              </span>
              <div className={`flex items-center gap-1.5 px-3 py-1 rounded-2xl border ${
                isDarkMode 
                  ? 'bg-indigo-950/60 border-indigo-800/80 text-indigo-300' 
                  : 'bg-indigo-50/90 border-indigo-200 text-indigo-800 shadow-xs'
              }`}>
                <BookOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <select
                  value={activeSubjectId || (subjects[0]?.id || '')}
                  onChange={(e) => onSelectSubject(e.target.value)}
                  className="bg-transparent border-none text-xs font-black text-indigo-700 dark:text-indigo-300 cursor-pointer focus:outline-none pr-1"
                  title="ជ្រើសរើសមុខវិជ្ជាដើម្បីបញ្ចូល និងមើលពិន្ទុ"
                >
                  {subjects.map(sub => (
                    <option key={sub.id} value={sub.id} className={isDarkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-800'}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : activeSubjectName ? (
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border ${
              isDarkMode 
                ? 'bg-indigo-950/60 border-indigo-800/80 text-white shadow-[inset_0_1px_2px_rgba(255,255,255,0.1)]' 
                : 'bg-indigo-50/90 border-indigo-200 text-indigo-800 shadow-xs'
            }`}>
              <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="text-xs font-black">មុខវិជ្ជា៖ {activeSubjectName}</span>
            </div>
          ) : null}

          {/* Month Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400 whitespace-nowrap">
              ខែពិន្ទុ៖
            </span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3.5 py-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 text-xs font-black cursor-pointer shadow-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {KHMER_MONTHS.map(m => (
                <option key={m} value={m}>ខែ {m}</option>
              ))}
            </select>
          </div>

          {/* Sort Switcher (តាម ID / តាម A-Z / ពិន្ទុ / ចំណាត់ថ្នាក់ / មធ្យមភាគ) */}
          <div className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border ${
              isDarkMode ? 'bg-slate-950/80 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}>
              <ArrowDownUp className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="text-xs font-bold text-slate-400">តម្រៀប៖</span>
              <select
                value={sortMode}
                onChange={(e) => handleSortChange(e.target.value as SortMode)}
                className="bg-transparent border-none text-xs font-black text-indigo-600 dark:text-indigo-400 cursor-pointer focus:outline-none pr-1"
              >
                <option value="id" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  រៀបតាម ID (0-9 / A-Z)
                </option>
                <option value="name" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  រៀបតាមឈ្មោះ (ក-អ / A-Z)
                </option>
                <option value="default" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  លំនាំដើម (ល.រ)
                </option>
                <option value="rank-asc" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  ចំណាត់ថ្នាក់ (លេខ ១ → N)
                </option>
                <option value="avg-desc" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  មធ្យមភាគ (ខ្ពស់ → ទាប)
                </option>
                <option value="score-desc" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  ពិន្ទុច្រើន → តិច
                </option>
                <option value="score-asc" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                  ពិន្ទុតិច → ច្រើន
                </option>
              </select>
            </div>
          </div>

          {/* Average Divisor Switcher */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border bg-blue-50/70 dark:bg-blue-950/40 border-blue-200/70 dark:border-blue-800/60 shadow-xs">
            <span className="text-xs font-black text-blue-700 dark:text-blue-300">មធ្យមភាគ៖</span>
            <select
              value={averageDivisor}
              onChange={(e) => handleDivisorChange(parseFloat(e.target.value) || 2)}
              className="bg-transparent border-none text-xs font-black text-blue-700 dark:text-blue-300 cursor-pointer focus:outline-none"
              title="ជ្រើសរើសរូបមន្តចែកមធ្យមភាគ (÷1, ÷2, ÷4, ÷5, ÷10)"
            >
              <option value="1" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">÷ 1 (ពិន្ទុដើម)</option>
              <option value="2" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">÷ 2 (លើ ៥០)</option>
              <option value="4" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">÷ 4 (លើ ២៥)</option>
              <option value="5" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">÷ 5 (លើ ២០)</option>
              <option value="10" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">÷ 10 (លើ ១០)</option>
            </select>
          </div>

          {/* Freeze / Pin Columns Switcher (ខ្ទាស់ជួរឈរ មិនលិបបាត់ពេលអូស) */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-200/70 dark:border-indigo-800/60 shadow-xs">
            <Pin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-xs font-black text-indigo-700 dark:text-indigo-300">ខ្ទាស់ (Pin)៖</span>
            <select
              value={pinnedMode}
              onChange={(e) => handlePinnedModeChange(e.target.value as 'all' | 'with-rank' | 'basic')}
              className="bg-transparent border-none text-xs font-black text-indigo-700 dark:text-indigo-300 cursor-pointer focus:outline-none"
              title="ខ្ទាស់ជួរឈរដើម្បីកុំឲ្យលិបបាត់ពេលអូសឆ្វេងស្ដាំ"
            >
              <option value="basic" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                📌 ខ្ទាស់តែឈ្មោះ
              </option>
              <option value="all" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                📌 ខ្ទាស់ពេញលេញ
              </option>
              <option value="with-rank" className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900">
                📌 រួមទាំង ចំណាត់ថ្នាក់ (Rank)
              </option>
            </select>
          </div>

          {/* View Mode Toggle: Table Sheet vs Quick Cards (Water Droplet / Liquid Glass) */}
          <div className="p-1 rounded-2xl bg-slate-200/50 dark:bg-slate-900/60 border border-white/80 dark:border-white/10 shadow-[0_4px_16px_rgba(0,0,0,0.04)] backdrop-blur-2xl inline-flex items-center select-none relative gap-1">
            {/* Mode 1: Table Sheet */}
            <button
              type="button"
              onClick={() => setActiveViewMode('table')}
              className="relative px-3.5 py-1.5 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer focus:outline-none"
            >
              {activeViewMode === 'table' && (
                <motion.div
                  layoutId="activeScoreViewModeIndicator"
                  transition={{
                    type: "spring",
                    stiffness: 350,
                    damping: 22,
                    mass: 0.65
                  }}
                  className={`absolute inset-0 rounded-xl border backdrop-blur-2xl overflow-hidden pointer-events-none ${
                    isDarkMode
                      ? 'bg-white/[0.08] border-white/35 shadow-[0_4px_24px_rgba(0,0,0,0.5),inset_0_2px_4px_rgba(255,255,255,0.4),inset_0_-2px_4px_rgba(255,255,255,0.1)]'
                      : 'bg-white/80 border-white/95 shadow-[0_8px_24px_rgba(0,0,0,0.08),0_2px_6px_rgba(0,0,0,0.03),inset_0_2.5px_4px_rgba(255,255,255,1),inset_0_-2px_4px_rgba(255,255,255,0.5)]'
                  }`}
                >
                  {/* Top Specular Glare Dome Reflection (ចំណាំងពន្លឺកោងមូលតំណក់ទឹកថ្លា) */}
                  <div className={`absolute top-0 inset-x-1 h-[48%] bg-gradient-to-b rounded-t-xl pointer-events-none ${
                    isDarkMode 
                      ? 'from-white/50 via-white/12 to-transparent' 
                      : 'from-white/95 via-white/40 to-transparent'
                  }`} />

                  {/* Central Radial Light Core (ស្នូលពន្លឺរលោងខាងក្នុង) */}
                  <div className={`absolute top-0.5 left-1/2 -translate-x-1/2 w-3/4 h-2 pointer-events-none ${
                    isDarkMode
                      ? 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.3)_0%,_transparent_75%)]'
                      : 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.95)_0%,_transparent_75%)]'
                  }`} />

                  {/* Bottom Droplet Meniscus Light Rim (គែមពន្លឺបាតតំណក់ទឹកថ្លា) */}
                  <div className={`absolute bottom-0 inset-x-2 h-[1px] bg-gradient-to-r from-transparent to-transparent pointer-events-none ${
                    isDarkMode ? 'via-white/50' : 'via-white/90'
                  }`} />
                </motion.div>
              )}

              <motion.span
                animate={{ 
                  scale: activeViewMode === 'table' ? 1.04 : 1,
                  y: activeViewMode === 'table' ? -0.5 : 0
                }}
                transition={{ type: "spring", stiffness: 450, damping: 22 }}
                className="relative z-10 flex items-center gap-1.5"
              >
                <Table className={`w-3.5 h-3.5 transition-all duration-300 ${
                  activeViewMode === 'table'
                    ? isDarkMode ? 'text-blue-400 scale-110 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' : 'text-blue-600 scale-110 drop-shadow-xs'
                    : isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`} />
                <span className={
                  activeViewMode === 'table' 
                    ? isDarkMode 
                      ? 'text-blue-400 font-extrabold tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' 
                      : 'text-blue-600 font-extrabold tracking-wide' 
                    : 'font-bold text-slate-600 dark:text-slate-400'
                }>
                  តារាង Sheet
                </span>
              </motion.span>
            </button>

            {/* Mode 2: Cards & Ranking */}
            <button
              type="button"
              onClick={() => setActiveViewMode('cards')}
              className="relative px-3.5 py-1.5 rounded-xl text-xs transition-all flex items-center gap-1.5 cursor-pointer focus:outline-none"
            >
              {activeViewMode === 'cards' && (
                <motion.div
                  layoutId="activeScoreViewModeIndicator"
                  transition={{
                    type: "spring",
                    stiffness: 350,
                    damping: 22,
                    mass: 0.65
                  }}
                  className={`absolute inset-0 rounded-xl border backdrop-blur-2xl overflow-hidden pointer-events-none ${
                    isDarkMode
                      ? 'bg-white/[0.08] border-white/35 shadow-[0_4px_24px_rgba(0,0,0,0.5),inset_0_2px_4px_rgba(255,255,255,0.4),inset_0_-2px_4px_rgba(255,255,255,0.1)]'
                      : 'bg-white/80 border-white/95 shadow-[0_8px_24px_rgba(0,0,0,0.08),0_2px_6px_rgba(0,0,0,0.03),inset_0_2.5px_4px_rgba(255,255,255,1),inset_0_-2px_4px_rgba(255,255,255,0.5)]'
                  }`}
                >
                  {/* Top Specular Glare Dome Reflection (ចំណាំងពន្លឺកោងមូលតំណក់ទឹកថ្លា) */}
                  <div className={`absolute top-0 inset-x-1 h-[48%] bg-gradient-to-b rounded-t-xl pointer-events-none ${
                    isDarkMode 
                      ? 'from-white/50 via-white/12 to-transparent' 
                      : 'from-white/95 via-white/40 to-transparent'
                  }`} />

                  {/* Central Radial Light Core (ស្នូលពន្លឺរលោងខាងក្នុង) */}
                  <div className={`absolute top-0.5 left-1/2 -translate-x-1/2 w-3/4 h-2 pointer-events-none ${
                    isDarkMode
                      ? 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.3)_0%,_transparent_75%)]'
                    : 'bg-[radial-gradient(ellipse_at_center,_rgba(255,255,255,0.95)_0%,_transparent_75%)]'
                  }`} />

                  {/* Bottom Droplet Meniscus Light Rim (គែមពន្លឺបាតតំណក់ទឹកថ្លា) */}
                  <div className={`absolute bottom-0 inset-x-2 h-[1px] bg-gradient-to-r from-transparent to-transparent pointer-events-none ${
                    isDarkMode ? 'via-white/50' : 'via-white/90'
                  }`} />
                </motion.div>
              )}

              <motion.span
                animate={{ 
                  scale: activeViewMode === 'cards' ? 1.04 : 1,
                  y: activeViewMode === 'cards' ? -0.5 : 0
                }}
                transition={{ type: "spring", stiffness: 450, damping: 22 }}
                className="relative z-10 flex items-center gap-1.5"
              >
                <LayoutGrid className={`w-3.5 h-3.5 transition-all duration-300 ${
                  activeViewMode === 'cards'
                    ? isDarkMode ? 'text-blue-400 scale-110 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' : 'text-blue-600 scale-110 drop-shadow-xs'
                    : isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`} />
                <span className={
                  activeViewMode === 'cards' 
                    ? isDarkMode 
                      ? 'text-blue-400 font-extrabold tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]' 
                      : 'text-blue-600 font-extrabold tracking-wide' 
                    : 'font-bold text-slate-600 dark:text-slate-400'
                }>
                  កាត & ចំណាត់ថ្នាក់
                </span>
              </motion.span>
            </button>
          </div>
        </div>

        {/* Right: Search & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 justify-end">
          <div className="relative w-full sm:w-44">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="ស្វែងរក ID ឬឈ្មោះ..."
              value={scoreSearchQuery}
              onChange={(e) => setScoreSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <button
            type="button"
            onClick={handleExportOfficialExcel}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
            title="ទាញយកជា Excel តាមគំរូផ្លូវការ"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel ផ្លូវការ</span>
          </button>

          {/* Live Real-Time Auto-Sync Status Badge */}
          {autoSyncState.status === 'syncing' ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-black shadow-xs animate-pulse">
              <RotateCcw className="w-3.5 h-3.5 animate-spin text-amber-600" />
              <span>កំពុង Auto-Sync ទៅ Sheets...</span>
            </div>
          ) : autoSyncState.status === 'synced' && autoSyncState.url ? (
            <a
              href={autoSyncState.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-black shadow-xs transition-all cursor-pointer"
              title="ទិន្នន័យបានធ្វើសមកាលកម្មស្វ័យប្រវត្តិតាម Realtime — ចុចដើម្បីបើកមើលលើ Google Sheets"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Auto-Synced {autoSyncState.time ? `(${autoSyncState.time})` : ''}</span>
              <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            </a>
          ) : (
            <button
              type="button"
              onClick={handleConnectOrOpenGoogleSheets}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300 text-xs font-black shadow-xs cursor-pointer transition-all active:scale-95"
              title="ចុចដើម្បីភ្ជាប់ Google Sheets សម្រាប់ Auto-Sync គ្រប់ឧបករណ៍ (Laptop, Phone, iPad)"
            >
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              <span>ភ្ជាប់ Auto-Sync</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-google-sheets-sync', {
                detail: {
                  classId: activeClassId,
                  className: classes.find(c => c.id === activeClassId)?.name || 'ថ្នាក់រៀន',
                  subjectId: activeSubjectId || undefined,
                  subjectName: activeSubjectName || 'រូបវិទ្យា',
                  selectedMonth: selectedMonth,
                  students: students,
                  syncScores: true,
                  syncAttendance: false,
                  syncStatus: false
                }
              }));
            }}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-600/25 transition-all active:scale-95 cursor-pointer border border-emerald-400/30"
            title="រក្សាទុកពិន្ទុទៅក្នុង Google Sheet តាមគណនី Gmail"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Google Sheet</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
              isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="បោះពុម្ពតារាងពិន្ទុ"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>បោះពុម្ព</span>
          </button>

          <button
            type="button"
            onClick={handleResetMonthScores}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
              isDarkMode ? 'bg-amber-950/30 border-amber-900/40 text-amber-300 hover:bg-amber-900/40' : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
            }`}
            title="កំណត់ពិន្ទុខែនេះឡើងវិញ"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* ===================== VIEW 1: OFFICIAL TABLE SHEET VIEW WITH SCROLL ===================== */}
      {activeViewMode === 'table' && (
        <div className={`border rounded-3xl overflow-hidden shadow-lg flex flex-col ${
          isDarkMode ? 'bg-[#272525] border-slate-800/80' : 'bg-white border-slate-200/90'
        }`}>
          
          {/* Official MoEYS / School Header Banner */}
          <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 text-center space-y-1 bg-gradient-to-b from-indigo-50/60 to-transparent dark:from-indigo-950/30 dark:to-transparent shrink-0">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <SovannaphumiLogo className="w-12 h-12 shrink-0 select-none" />
                <div className="text-left">
                  <h4 className="text-sm font-black text-indigo-700 dark:text-indigo-400 tracking-wide">{resolvedSchoolName}</h4>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {activeSubjectName ? `មុខវិជ្ជា៖ ${activeSubjectName}` : 'ក្រសួងអប់រំ យុវជន និងកីឡា'}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <h2 className="text-sm font-black text-slate-800 dark:text-slate-100 tracking-wide">ព្រះរាជាណាចក្រកម្ពុជា</h2>
                <h3 className="text-xs font-extrabold text-slate-600 dark:text-slate-300">ជាតិ សាសនា ព្រះមហាក្សត្រ</h3>
              </div>

              <div className="text-right hidden sm:block">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-black">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{currentClassName}</span>
                </span>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-center gap-3">
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white underline decoration-indigo-500 underline-offset-8">
                តារាងពិន្ទុសិស្សក្នុងខែ {selectedMonth}
              </h1>
            </div>
            <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 pt-1">
              * ពិន្ទុសរុបត្រូវបានគណនាស្វ័យប្រវត្តិ ហើយលោកគ្រូអ្នកគ្រូអាចចុចកែប្រែដោយផ្ទាល់បានតាមតម្រូវការ
            </p>
          </div>

          {/* Vertically & Horizontally Scrollable Sheet View Container */}
          <div className="overflow-x-auto overflow-y-auto max-h-[640px] scrollbar-thin relative border border-slate-200/80 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-950">
            <table className="w-full text-xs text-center border-separate border-spacing-0">
              {/* Sticky Headers for comfortable scrolling (រូបទី២ មិនលិបបាត់ពេលអូសចុះក្រោម) */}
              <thead className="sticky top-0 z-30 shadow-md select-none">
                {/* Header Row 1 */}
                <tr className={`${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'} font-black`}>
                  {/* ល.រ (Pinned Left) */}
                  <th rowSpan={3} className={`p-2.5 border-r border-b border-slate-200 dark:border-slate-800 w-[45px] min-w-[45px] max-w-[45px] sticky top-0 left-0 z-40 ${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'} shadow-2xs`}>
                    ល.រ
                  </th>
                  
                  {/* ឈ្មោះសិស្ស (Pinned Left at 45px right after ល.រ: ខ្ទាស់តែឈ្មោះ) */}
                  <th 
                    rowSpan={3} 
                    onClick={() => handleSortChange(sortMode === 'name' ? 'id' : 'name')}
                    className={`p-2.5 border-r border-b border-slate-200 dark:border-slate-800 w-[160px] min-w-[160px] max-w-[160px] text-left pl-3 sticky top-0 left-[45px] z-40 ${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'} ${pinnedMode === 'basic' ? 'border-r-2 border-slate-300 dark:border-slate-700 shadow-[4px_0_10px_-2px_rgba(0,0,0,0.15)] dark:shadow-[4px_0_10px_-2px_rgba(0,0,0,0.45)]' : ''} cursor-pointer hover:bg-indigo-500/10 transition-colors select-none group`}
                    title="ចុចដើម្បីតម្រៀបតាមឈ្មោះ (ក-អ / A-Z)"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>ឈ្មោះសិស្ស</span>
                      <ArrowUpAZ className={`w-3.5 h-3.5 ${sortMode === 'name' ? 'text-indigo-500 font-bold' : 'text-slate-400 group-hover:text-indigo-400'}`} />
                    </div>
                  </th>

                  {/* ID Column (NOT Pinned Horizontally: "សូមកុំpin ID" អូសបានដោយសេរី) */}
                  <th 
                    rowSpan={3} 
                    onClick={() => handleSortChange(sortMode === 'id' ? 'name' : 'id')}
                    className={`p-2.5 border-r border-b border-slate-200 dark:border-slate-800 w-[58px] min-w-[58px] max-w-[58px] sticky top-0 z-30 ${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'} cursor-pointer hover:bg-indigo-500/10 transition-colors select-none group`}
                    title="ចុចដើម្បីតម្រៀបតាម ID (0-9 / A-Z)"
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>ID</span>
                      <ArrowUpDown className={`w-3 h-3 ${sortMode === 'id' ? 'text-indigo-500 font-bold' : 'text-slate-400 group-hover:text-indigo-400'}`} />
                    </div>
                  </th>

                  {/* ភេទ (រូបទី១ Pinned Left) */}
                  <th 
                    rowSpan={3} 
                    className={`p-2.5 border-r border-b border-slate-200 dark:border-slate-800 w-[58px] min-w-[58px] max-w-[58px] ${isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'} ${pinnedMode !== 'basic' ? 'sticky top-0 left-[205px] z-40' : ''}`}
                  >
                    ភេទ
                  </th>

                  {/* Column 1: សរុប (ដក Exam) (រូបទី១ Pinned Left) */}
                  <th 
                    rowSpan={3} 
                    className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 w-[78px] min-w-[78px] max-w-[78px] ${isDarkMode ? 'bg-[#064e3b] text-emerald-200' : 'bg-[#d1fae5] text-emerald-800'} font-black text-center ${pinnedMode !== 'basic' ? 'sticky top-0 left-[263px] z-40' : ''}`}
                    title="ពិន្ទុសរុបនៃសកម្មភាព Weeks, Quiz, និងសៀវភៅ (មិនរាប់បញ្ចូល Monthly Exam)"
                  >
                    <div className="flex flex-col items-center justify-center leading-tight">
                      <span>សរុប</span>
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-300">(ដក Exam)</span>
                    </div>
                  </th>

                  {/* Column 2: សរុប ១ខែ (រូបទី១ Pinned Left) */}
                  <th 
                    rowSpan={3} 
                    onClick={() => handleSortChange(sortMode === 'score-desc' ? 'score-asc' : 'score-desc')}
                    className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 w-[82px] min-w-[82px] max-w-[82px] ${isDarkMode ? 'bg-[#451a03] text-amber-200' : 'bg-[#fef3c7] text-amber-800'} font-black text-center cursor-pointer hover:opacity-90 transition-colors select-none group ${pinnedMode !== 'basic' ? 'sticky top-0 left-[341px] z-40' : ''}`}
                    title="ពិន្ទុសរុបប្រចាំខែពេញលេញ (ចុចដើម្បីតម្រៀបពិន្ទុ)"
                  >
                    <div className="flex flex-col items-center justify-center leading-tight">
                      <div className="flex items-center gap-1">
                        <span>សរុប ១ខែ</span>
                        <ArrowUpDown className={`w-3 h-3 ${sortMode.startsWith('score') ? 'text-amber-600' : 'text-slate-400'}`} />
                      </div>
                      <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400">(Grand Total)</span>
                    </div>
                  </th>

                  {/* Column 3: មធ្យមភាគ (Average) (រូបទី១ Pinned Left) */}
                  <th 
                    rowSpan={3} 
                    onClick={() => handleSortChange(sortMode === 'avg-desc' ? 'avg-asc' : 'avg-desc')}
                    className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 w-[78px] min-w-[78px] max-w-[78px] ${isDarkMode ? 'bg-[#172554] text-blue-200' : 'bg-[#dbeafe] text-blue-800'} font-black text-center cursor-pointer hover:opacity-90 transition-colors select-none group ${pinnedMode !== 'basic' ? 'sticky top-0 left-[423px] z-40' : ''} ${pinnedMode === 'all' ? 'border-r-2 border-indigo-400/60 dark:border-indigo-500/60 shadow-[5px_0_12px_-2px_rgba(0,0,0,0.18)] dark:shadow-[5px_0_12px_-2px_rgba(0,0,0,0.55)]' : ''}`}
                    title="មធ្យមភាគប្រចាំខែ (ចុចដើម្បីតម្រៀប)"
                  >
                    <div className="flex flex-col items-center justify-center leading-tight">
                      <div className="flex items-center gap-1">
                        <span>មធ្យមភាគ</span>
                        <ArrowUpDown className={`w-3 h-3 ${sortMode.startsWith('avg') ? 'text-blue-600' : 'text-slate-400'}`} />
                      </div>
                      <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400">(÷{averageDivisor})</span>
                    </div>
                  </th>

                  {/* Column 4: ចំណាត់ថ្នាក់ (Rank) */}
                  <th 
                    rowSpan={3} 
                    onClick={() => handleSortChange(sortMode === 'rank-asc' ? 'default' : 'rank-asc')}
                    className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 w-[72px] min-w-[72px] max-w-[72px] ${isDarkMode ? 'bg-[#2e1065] text-purple-200' : 'bg-[#ede9fe] text-purple-800'} font-black text-center cursor-pointer hover:opacity-90 transition-colors select-none group ${pinnedMode === 'with-rank' ? 'sticky top-0 left-[501px] z-40 border-r-2 border-indigo-400/60 dark:border-indigo-500/60 shadow-[5px_0_12px_-2px_rgba(0,0,0,0.18)] dark:shadow-[5px_0_12px_-2px_rgba(0,0,0,0.55)]' : ''}`}
                    title="ចំណាត់ថ្នាក់ស្វ័យប្រវត្តិតាមពិន្ទុសរុប (ចុចដើម្បីតម្រៀប)"
                  >
                    <div className="flex flex-col items-center justify-center leading-tight">
                      <div className="flex items-center gap-1">
                        <span>ចំណាត់ថ្នាក់</span>
                        <Trophy className={`w-3 h-3 ${sortMode === 'rank-asc' ? 'text-purple-600' : 'text-slate-400'}`} />
                      </div>
                      <span className="text-[9px] font-bold text-purple-600 dark:text-purple-400">(Rank)</span>
                    </div>
                  </th>

                  {/* Header Span for Monthly Details (រូបទី២ Header Row 1) */}
                  <th colSpan={16} className={`p-2.5 ${isDarkMode ? 'bg-[#1e1b4b] text-indigo-200' : 'bg-[#e0e7ff] text-indigo-800'} border-b border-slate-200 dark:border-slate-800 font-black tracking-wide`}>
                    ពិន្ទុប្រចាំខែ {selectedMonth}
                  </th>
                </tr>

                {/* Header Row 2 (រូបទី២ Header Row 2) */}
                <tr className={`${isDarkMode ? 'bg-slate-900 text-slate-200' : 'bg-slate-50 text-slate-700'} font-extrabold text-[11px]`}>
                  <th rowSpan={2} className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 min-w-[75px] ${isDarkMode ? 'bg-sky-950 text-sky-200' : 'bg-sky-100 text-sky-800'} font-bold`}>
                    Monthly Exam
                  </th>
                  <th colSpan={3} className={`p-1.5 border-r border-b border-slate-200 dark:border-slate-800 ${isDarkMode ? 'bg-[#064e3b] text-emerald-200' : 'bg-[#d1fae5] text-emerald-800'} font-bold`}>
                    Week 1
                  </th>
                  <th colSpan={3} className={`p-1.5 border-r border-b border-slate-200 dark:border-slate-800 ${isDarkMode ? 'bg-[#2e1065] text-purple-200' : 'bg-[#ede9fe] text-purple-800'} font-bold`}>
                    Week 2
                  </th>
                  <th colSpan={3} className={`p-1.5 border-r border-b border-slate-200 dark:border-slate-800 ${isDarkMode ? 'bg-[#451a03] text-amber-200' : 'bg-[#fef3c7] text-amber-800'} font-bold`}>
                    Week 3
                  </th>
                  <th colSpan={3} className={`p-1.5 border-r border-b border-slate-200 dark:border-slate-800 ${isDarkMode ? 'bg-[#4c0519] text-rose-200' : 'bg-[#ffe4e6] text-rose-800'} font-bold`}>
                    Week 4
                  </th>
                  <th rowSpan={2} className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 min-w-[75px] ${isDarkMode ? 'bg-[#042f2e] text-teal-200' : 'bg-[#ccfbf1] text-teal-800'} font-bold`}>
                    ការងារក្រុម
                  </th>
                  <th rowSpan={2} className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 min-w-[60px] ${isDarkMode ? 'bg-[#083344] text-cyan-200' : 'bg-[#cffafe] text-cyan-800'} font-bold`}>
                    Quiz
                  </th>
                  <th rowSpan={2} className={`p-2 min-w-[85px] border-b border-slate-200 dark:border-slate-800 ${isDarkMode ? 'bg-[#1e1b4b] text-indigo-200' : 'bg-[#e0e7ff] text-indigo-800'} font-bold`}>
                    ពិនិត្យសៀវភៅ
                  </th>
                </tr>

                {/* Header Row 3: Sub-columns for Weeks 1 to 4 (រូបទី២ Header Row 3) */}
                <tr className={`${isDarkMode ? 'bg-slate-900 text-slate-300' : 'bg-slate-100 text-slate-700'} text-[10px] font-bold`}>
                  {/* Week 1 */}
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">សកម្មភាព</th>
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">កិច្ចការផ្ទះ</th>
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[50px]">Quiz</th>

                  {/* Week 2 */}
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">សកម្មភាព</th>
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">កិច្ចការផ្ទះ</th>
                  <th className="p-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[50px]">Quiz</th>

                  {/* Week 3 */}
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">សកម្មភាព</th>
                  <th className="p-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[55px]">កិច្ចការផ្ទះ</th>
                  <th className="p-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[50px]">Quiz</th>

                  {/* Week 4 */}
                  <th className="p-1.5 border-r border-b border-slate-200 dark:border-slate-800 min-w-[55px]">សកម្មភាព</th>
                  <th className="p-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[55px]">កិច្ចការផ្ទះ</th>
                  <th className="p-1.5 border-r border-slate-200 dark:border-slate-800 min-w-[50px]">Quiz</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {processedStudents.length > 0 ? (
                  (() => {
                    const totalScorePages = Math.max(1, Math.ceil(processedStudents.length / SCORE_PAGE_SIZE));
                    const safeScorePage = Math.min(tablePage, totalScorePages);
                    const scoreOffset = showAllRows ? 0 : (safeScorePage - 1) * SCORE_PAGE_SIZE;
                    const visibleScoreStudents = showAllRows
                      ? processedStudents
                      : processedStudents.slice(scoreOffset, scoreOffset + SCORE_PAGE_SIZE);
                    return visibleScoreStudents.map((student, localIdx) => {
                    const idx = scoreOffset + localIdx;
                    const monthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
                    const monthData = monthScores?.[selectedMonth] || {};
                    const subTotalNoExam = calculateSubTotalNoExam(student, selectedMonth);
                    const grandTotal = calculateStudentMonthTotal(student, selectedMonth);
                    const average = calculateStudentMonthAverage(student, selectedMonth);
                    const rank = studentRanks[student.id] || (idx + 1);
                    const genderShort = student.gender === 'ស្រី' ? 'ស' : 'ប';
                    const hasManualSub = monthData.manualSubTotalNoExam !== undefined;
                    const hasManualGrand = monthData.manualTotal !== undefined;
                    const hasManualAvg = monthData.manualAverage !== undefined;

                    const rowBg = idx % 2 === 1 
                      ? (isDarkMode ? 'bg-slate-900' : 'bg-slate-50') 
                      : (isDarkMode ? 'bg-slate-950' : 'bg-white');

                    const emeraldBg = idx % 2 === 1 
                      ? (isDarkMode ? 'bg-[#05382b]' : 'bg-[#dcfce7]') 
                      : (isDarkMode ? 'bg-[#062d22]' : 'bg-[#ecfdf5]');

                    const amberBg = idx % 2 === 1 
                      ? (isDarkMode ? 'bg-[#331802]' : 'bg-[#fef3c7]') 
                      : (isDarkMode ? 'bg-[#281302]' : 'bg-[#fffbeb]');

                    const blueBg = idx % 2 === 1 
                      ? (isDarkMode ? 'bg-[#0e2140]' : 'bg-[#dbeafe]') 
                      : (isDarkMode ? 'bg-[#0a1830]' : 'bg-[#eff6ff]');

                    const purpleBg = idx % 2 === 1 
                      ? (isDarkMode ? 'bg-[#240e44]' : 'bg-[#ede9fe]') 
                      : (isDarkMode ? 'bg-[#1c0b36]' : 'bg-[#f5f3ff]');

                    return (
                      <tr 
                        key={student.id}
                        className={`group/row transition-colors ${
                          idx % 2 === 1 
                            ? isDarkMode ? 'bg-slate-900/90' : 'bg-slate-50' 
                            : isDarkMode ? 'bg-slate-950' : 'bg-white'
                        } hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40`}
                      >
                        {/* Index (No.) - Pinned Left */}
                        <td className={`p-2 border-r border-b border-slate-200 dark:border-slate-800 font-extrabold text-slate-500 sticky left-0 z-20 w-[45px] min-w-[45px] max-w-[45px] ${rowBg} group-hover/row:bg-indigo-50/90 dark:group-hover/row:bg-slate-900 transition-colors shadow-2xs`}>
                          {idx + 1}
                        </td>

                        {/* Name - Pinned Left at 45px right after ល.រ with Profile Avatar */}
                        <td className={`p-1.5 border-r border-b border-slate-200 dark:border-slate-800 text-left pl-2.5 font-black text-slate-800 dark:text-slate-100 whitespace-nowrap sticky left-[45px] z-20 w-[160px] min-w-[160px] max-w-[160px] ${rowBg} ${pinnedMode === 'basic' ? 'border-r-2 border-slate-300 dark:border-slate-700 shadow-[4px_0_10px_-2px_rgba(0,0,0,0.15)] dark:shadow-[4px_0_10px_-2px_rgba(0,0,0,0.45)]' : ''} group-hover/row:bg-indigo-50/90 dark:group-hover/row:bg-slate-900 transition-colors`}>
                          <div className="flex items-center gap-2 min-w-0">
                            {/* Student Profile Avatar */}
                            <div 
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedProfileStudent(student);
                              }}
                              className="relative group/avatar cursor-pointer shrink-0"
                              title={`ចុចដើម្បីមើល / ផ្លាស់ប្តូររូបថត Profile៖ ${student.name}`}
                            >
                              {student.avatarUrl ? (
                                <img
                                  src={student.avatarUrl}
                                  alt={student.name}
                                  className="w-7 h-7 rounded-full object-cover border border-indigo-300 dark:border-indigo-600 shadow-2xs select-none"
                                />
                              ) : student.emoji ? (
                                <div className="w-7 h-7 rounded-full bg-indigo-50 dark:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-xs shadow-2xs select-none">
                                  <span>{student.emoji}</span>
                                </div>
                              ) : (
                                <div className={`w-7 h-7 rounded-full ${student.gender === 'ស្រី' ? 'bg-pink-500' : 'bg-blue-600'} text-white flex items-center justify-center text-[10px] font-black shadow-2xs select-none`}>
                                  {student.name.trim().charAt(0)}
                                </div>
                              )}
                            </div>
                            
                            {/* Student Name */}
                            <span 
                              onClick={() => setSelectedProfileStudent(student)}
                              className="truncate cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-black text-xs" 
                              title={`ចុចដើម្បីមើល Profile៖ ${student.name}`}
                            >
                              {student.name}
                            </span>
                          </div>
                        </td>

                        {/* ID Column (NOT Pinned Horizontally: "សូមកុំpin ID") */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 w-[58px] min-w-[58px] max-w-[58px] ${rowBg} group-hover/row:bg-indigo-50/90 dark:group-hover/row:bg-slate-900 transition-colors`}>
                          <input
                            type="text"
                            value={student.studentId || ''}
                            placeholder={`${(idx + 1).toString().padStart(3, '0')}`}
                            onChange={(e) => handleStudentIdChange(student, e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-700 dark:text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            title="ចុចដើម្បីកែប្រែ ID សិស្ស"
                          />
                        </td>

                        {/* Gender (រូបទី១ Pinned Left) */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 font-bold text-center w-[58px] min-w-[58px] max-w-[58px] ${pinnedMode !== 'basic' ? `sticky left-[205px] z-20 ${rowBg}` : ''}`}>
                          <GenderBadgePicker
                            gender={student.gender || 'ប្រុស'}
                            compact={true}
                            onChange={(newGender) => {
                              if (onUpdateStudentDetail) {
                                onUpdateStudentDetail(student.id, { gender: newGender });
                              }
                            }}
                            isDarkMode={isDarkMode}
                          />
                        </td>

                        {/* Column 1: សរុប (ដក Exam) (រូបទី១ Pinned Left) */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 w-[78px] min-w-[78px] max-w-[78px] ${emeraldBg} ${pinnedMode !== 'basic' ? 'sticky left-[263px] z-20' : ''}`}>
                          <div className="relative group">
                            <input
                              type="number"
                              min="0"
                              value={subTotalNoExam}
                              onChange={(e) => handleManualSubTotalChange(student, e.target.value)}
                              className={`w-full text-center py-1 rounded font-black text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                hasManualSub 
                                   ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 font-black' 
                                  : 'bg-transparent hover:bg-white/80 dark:hover:bg-slate-800 text-emerald-700 dark:text-emerald-300'
                              }`}
                              title="ពិន្ទុសរុបដក Monthly Exam (អាចកែប្រែដោយផ្ទាល់)"
                            />
                            {hasManualSub && (
                              <span className="absolute top-0 right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" title="កែប្រែដោយផ្ទាល់ (Manual)" />
                            )}
                          </div>
                        </td>

                        {/* Column 2: សរុប ១ខែ (រូបទី១ Pinned Left) */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 w-[82px] min-w-[82px] max-w-[82px] ${amberBg} ${pinnedMode !== 'basic' ? 'sticky left-[341px] z-20' : ''}`}>
                          <div className="relative group">
                            <input
                              type="number"
                              min="0"
                              value={grandTotal}
                              onChange={(e) => handleManualGrandTotalChange(student, e.target.value)}
                              className={`w-full text-center py-1 rounded font-black text-sm focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                                hasManualGrand 
                                  ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100' 
                                  : 'bg-transparent hover:bg-white/80 dark:hover:bg-slate-800 text-amber-700 dark:text-amber-300'
                              }`}
                              title="ពិន្ទុសរុប ១ខែពេញលេញ (អាចកែប្រែដោយផ្ទាល់)"
                            />
                            {hasManualGrand && (
                              <span className="absolute top-0 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500" title="កែប្រែដោយផ្ទាល់ (Manual)" />
                            )}
                          </div>
                        </td>

                        {/* Column 3: មធ្យមភាគ (Average) (រូបទី១ Pinned Left) */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 w-[78px] min-w-[78px] max-w-[78px] ${blueBg} ${pinnedMode !== 'basic' ? 'sticky left-[423px] z-20' : ''} ${pinnedMode === 'all' ? 'border-r-2 border-indigo-400/60 dark:border-indigo-500/60 shadow-[5px_0_12px_-2px_rgba(0,0,0,0.18)] dark:shadow-[5px_0_12px_-2px_rgba(0,0,0,0.55)]' : ''}`}>
                          <div className="relative group">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={average || ''}
                              placeholder="0"
                              onChange={(e) => handleManualAverageChange(student, e.target.value)}
                              className={`w-full text-center py-1 rounded font-black text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                                hasManualAvg 
                                  ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-900 dark:text-blue-100 font-black' 
                                  : 'bg-transparent hover:bg-white/80 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-300'
                              }`}
                              title="មធ្យមភាគ (គណនាស្វ័យប្រវត្តិ ឬចុចកែប្រែដោយផ្ទាល់)"
                            />
                            {hasManualAvg && (
                              <span className="absolute top-0 right-0.5 w-1.5 h-1.5 rounded-full bg-blue-500" title="កែប្រែដោយផ្ទាល់ (Manual)" />
                            )}
                          </div>
                        </td>

                        {/* Column 4: ចំណាត់ថ្នាក់ (Rank) */}
                        <td className={`p-1 border-r border-b border-slate-200 dark:border-slate-800 w-[72px] min-w-[72px] max-w-[72px] text-center font-black ${pinnedMode === 'with-rank' ? `sticky left-[501px] z-20 ${purpleBg} border-r-2 border-indigo-400/60 dark:border-indigo-500/60 shadow-[5px_0_12px_-2px_rgba(0,0,0,0.18)] dark:shadow-[5px_0_12px_-2px_rgba(0,0,0,0.55)]` : 'bg-purple-500/10 dark:bg-purple-950/30'}`}>
                          {grandTotal > 0 ? (
                            <div className="flex items-center justify-center">
                              {rank === 1 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[11px] font-black shadow-xs">
                                  🥇 1
                                </span>
                              ) : rank === 2 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-slate-200 to-slate-300 text-slate-900 text-[11px] font-black shadow-xs">
                                  🥈 2
                                </span>
                              ) : rank === 3 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-600 to-amber-700 text-white text-[11px] font-black shadow-xs">
                                  🥉 3
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs font-black">
                                  {rank}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-xs font-bold">-</span>
                          )}
                        </td>

                        {/* Monthly Exam */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.monthlyExam ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'monthlyExam', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-extrabold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 1: Activity */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week1?.activity ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week1.activity', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 1: Homework */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week1?.homework ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week1.homework', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 1: Quiz */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week1?.quiz ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week1.quiz', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 2: Activity */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week2?.activity ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week2.activity', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 2: Homework */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week2?.homework ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week2.homework', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 2: Quiz */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week2?.quiz ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week2.quiz', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 3: Activity */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week3?.activity ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week3.activity', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 3: Homework */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week3?.homework ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week3.homework', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 3: Quiz */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week3?.quiz ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week3.quiz', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 4: Activity */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week4?.activity ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week4.activity', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 4: Homework */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week4?.homework ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week4.homework', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Week 4: Quiz */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.week4?.quiz ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'week4.quiz', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* ការងារក្រុម (Group Work) */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800 bg-teal-50/40 dark:bg-teal-950/20">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.groupWork ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'groupWork', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-black text-teal-700 dark:text-teal-300 focus:outline-none focus:ring-1 focus:ring-teal-500"
                            title="ពិន្ទុការងារក្រុម (Group Work)"
                          />
                        </td>

                        {/* Quiz Overall */}
                        <td className="p-1 border-r border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.quiz ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'quiz', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Notebook Check */}
                        <td className="p-1 border-b border-slate-200 dark:border-slate-800">
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={monthData.notebook ?? ''}
                            onChange={(e) => handleScoreFieldChange(student, 'notebook', e.target.value)}
                            className="w-full text-center py-1 bg-transparent hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                        </td>
                      </tr>
                    );
                  });
                  })()
                ) : (
                  <tr>
                    <td colSpan={24} className="p-8 text-center text-slate-400">
                      មិនមានសិស្សក្នុងថ្នាក់ ឬលក្ខខណ្ឌស្វែងរកនេះឡើយ។
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="px-3 pb-3">
            <ListPaginationBar
              totalItems={processedStudents.length}
              page={Math.min(tablePage, Math.max(1, Math.ceil(processedStudents.length / SCORE_PAGE_SIZE)))}
              pageSize={SCORE_PAGE_SIZE}
              showAll={showAllRows}
              onPageChange={setTablePage}
              onToggleShowAll={() => setShowAllRows((prev) => !prev)}
              isDarkMode={isDarkMode}
            />
          </div>
        </div>
      )}

      {/* ===================== VIEW 2: CARDS & RANKING VIEW ===================== */}
      {activeViewMode === 'cards' && (
        <div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(() => {
            const rankedList = [...processedStudents].sort(
              (a, b) => calculateStudentMonthTotal(b, selectedMonth) - calculateStudentMonthTotal(a, selectedMonth)
            );
            const totalCardPages = Math.max(1, Math.ceil(rankedList.length / SCORE_PAGE_SIZE));
            const safeCardPage = Math.min(tablePage, totalCardPages);
            const cardOffset = showAllRows ? 0 : (safeCardPage - 1) * SCORE_PAGE_SIZE;
            const visibleCards = showAllRows
              ? rankedList
              : rankedList.slice(cardOffset, cardOffset + SCORE_PAGE_SIZE);
            return visibleCards.map((student, localIdx) => {
              const idx = cardOffset + localIdx;
              const currentScore = calculateStudentMonthTotal(student, selectedMonth);
              const subTotalNoExam = calculateSubTotalNoExam(student, selectedMonth);
              const averageScore = calculateStudentMonthAverage(student, selectedMonth);
              const rankNumber = studentRanks[student.id] || (idx + 1);
              const monthScores = getStudentMonthlyScoresForSubject(student, activeSubjectId || undefined);
              const monthData = monthScores?.[selectedMonth] || {};

              let rankBadge = (
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                  isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-600'
                }`}>
                  #{rankNumber}
                </span>
              );

              if (rankNumber === 1 && currentScore > 0) {
                rankBadge = (
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 font-black flex items-center justify-center text-xs shadow-sm shadow-amber-500/20 shrink-0">
                    🥇
                  </span>
                );
              } else if (rankNumber === 2 && currentScore > 0) {
                rankBadge = (
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-slate-300 to-slate-400 text-slate-900 font-black flex items-center justify-center text-xs shadow-xs shrink-0">
                    🥈
                  </span>
                );
              } else if (rankNumber === 3 && currentScore > 0) {
                rankBadge = (
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-600 to-amber-700 text-white font-black flex items-center justify-center text-xs shadow-xs shrink-0">
                    🥉
                  </span>
                );
              }

              const colors = ['bg-orange-500', 'bg-emerald-500', 'bg-[#474a4f]', 'bg-pink-500', 'bg-purple-500', 'bg-cyan-500', 'bg-rose-500', 'bg-[#474a4f]'];
              const badgeBg = colors[student.name.charCodeAt(0) % colors.length];

              return (
                <div
                  key={student.id}
                  className={`border rounded-2xl p-4.5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-3 ${
                    isDarkMode 
                      ? 'bg-[#272525] border-slate-800/80 hover:border-slate-700' 
                      : 'bg-white border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {rankBadge}
                      {student.avatarUrl ? (
                        <div className="w-9 h-9 rounded-xl overflow-hidden shrink-0 shadow-xs border border-slate-200 dark:border-slate-700">
                          <img
                            src={student.avatarUrl}
                            alt={student.name}
                            className="w-full h-full object-cover select-none"
                          />
                        </div>
                      ) : (
                        <div className={`w-9 h-9 rounded-xl ${badgeBg} flex items-center justify-center text-white text-xs font-black select-none shrink-0 shadow-xs`}>
                          {student.name.trim().charAt(0)}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className={`font-black text-sm leading-tight ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                            {student.name}
                          </h3>
                          {student.studentId && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                              ID: {student.studentId}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <GenderBadgePicker
                            gender={student.gender || 'ប្រុស'}
                            compact={true}
                            onChange={(newGender) => {
                              if (onUpdateStudentDetail) {
                                onUpdateStudentDetail(student.id, { gender: newGender });
                              }
                            }}
                            isDarkMode={isDarkMode}
                          />
                          <span className="text-[10px] text-slate-400 font-semibold">• ខែ {selectedMonth}</span>
                        </div>
                      </div>
                    </div>

                    <div className={`px-3 py-1 rounded-xl text-center border ${
                      currentScore > 0 
                        ? isDarkMode ? 'bg-amber-950/30 border-amber-800/40 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                        : isDarkMode ? 'bg-slate-900 border-slate-800 text-slate-500' : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}>
                      <div className="flex items-center gap-1 justify-center">
                        <Star className={`w-3.5 h-3.5 ${currentScore > 0 ? 'text-amber-500 fill-amber-500' : 'text-slate-400'}`} />
                        <span className="text-base font-black tracking-tight">{currentScore}</span>
                      </div>
                      <span className="text-[9px] font-bold uppercase tracking-wider block -mt-0.5">សរុប 1 ខែ</span>
                    </div>
                  </div>

                  {/* Summary Breakdown Mini Pills */}
                  <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[10px] font-bold text-center">
                    <div className="p-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                      <span className="text-slate-400 block text-[8.5px]">Monthly Exam</span>
                      <span className="text-sky-600 dark:text-sky-400 font-black">{monthData.monthlyExam || 0}</span>
                    </div>
                    <div className="p-1 rounded bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                      <span className="text-slate-400 block text-[8.5px]">ដក Exam</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-black">
                        {subTotalNoExam}
                      </span>
                    </div>
                    <div className="p-1 rounded bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/40">
                      <span className="text-blue-500 dark:text-blue-400 block text-[8.5px]">មធ្យមភាគ</span>
                      <span className="text-blue-700 dark:text-blue-300 font-black">
                        {averageScore}
                      </span>
                    </div>
                    <div className="p-1 rounded bg-purple-50/60 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-900/40">
                      <span className="text-purple-500 dark:text-purple-400 block text-[8.5px]">ចំណាត់ថ្នាក់</span>
                      <span className="text-purple-700 dark:text-purple-300 font-black">
                        #{rankNumber}
                      </span>
                    </div>
                  </div>

                  {/* Stepper Buttons for Quick Point Adjustments */}
                  <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        if (!onUpdateStudentDetail) return;
                        const newTotal = Math.max(0, currentScore - 1);
                        handleManualGrandTotalChange(student, newTotal.toString());
                      }}
                      disabled={currentScore <= 0}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none text-xs font-bold transition-all active:scale-90 cursor-pointer"
                      title="ដក 1 ពិន្ទុ (-1)"
                    >
                      -1
                    </button>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        value={currentScore}
                        onChange={(e) => handleManualGrandTotalChange(student, e.target.value)}
                        className="w-14 py-1 text-center font-black text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        title="វាយបញ្ចូលពិន្ទុផ្ទាល់"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!onUpdateStudentDetail) return;
                        const newTotal = currentScore + 1;
                        handleManualGrandTotalChange(student, newTotal.toString());
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-all active:scale-90 cursor-pointer flex items-center gap-0.5"
                      title="បន្ថែម 1 ពិន្ទុ (+1)"
                    >
                      <Plus className="w-3 h-3" />
                      <span>1</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!onUpdateStudentDetail) return;
                        const newTotal = currentScore + 5;
                        handleManualGrandTotalChange(student, newTotal.toString());
                      }}
                      className={`px-3 py-1.5 rounded-lg border font-bold text-xs shadow-xs transition-all active:scale-90 cursor-pointer flex items-center gap-0.5 ${
                        isDarkMode 
                          ? 'bg-amber-950/40 border-amber-800/40 text-amber-300 hover:bg-amber-900/50' 
                          : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                      }`}
                      title="បន្ថែម 5 ពិន្ទុ (+5)"
                    >
                      <Plus className="w-3 h-3" />
                      <span>5</span>
                    </button>
                  </div>
                </div>
              );
            });
          })()}
        </div>
        <ListPaginationBar
          totalItems={processedStudents.length}
          page={Math.min(tablePage, Math.max(1, Math.ceil(processedStudents.length / SCORE_PAGE_SIZE)))}
          pageSize={SCORE_PAGE_SIZE}
          showAll={showAllRows}
          onPageChange={setTablePage}
          onToggleShowAll={() => setShowAllRows((prev) => !prev)}
          isDarkMode={isDarkMode}
        />
        </div>
      )}

      {/* Bottom Score Statistics Summary Bar */}
      <div className={`grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t ${
        isDarkMode ? 'border-slate-800' : 'border-slate-200'
      }`}>
        <div className={`border p-4 rounded-2xl shadow-xs flex items-center justify-between ${
          isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200/80'
        }`}>
          <div>
            <p className={`text-[10px] font-bold uppercase ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>ពិន្ទុសរុប (ខែ {selectedMonth})</p>
            <h4 className={`text-2xl font-black mt-1 ${isDarkMode ? 'text-amber-400' : 'text-amber-600'}`}>{totalScoresSum}</h4>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            isDarkMode ? 'bg-amber-950/35 text-amber-400' : 'bg-amber-50 text-amber-500'
          }`}>
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
          </div>
        </div>

        <div className={`border p-4 rounded-2xl shadow-xs flex items-center justify-between ${
          isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200/80'
        }`}>
          <div>
            <p className={`text-[10px] font-bold uppercase ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>ពិន្ទុមធ្យម</p>
            <h4 className={`text-2xl font-black mt-1 ${isDarkMode ? 'text-sky-400' : 'text-sky-600'}`}>{averageScore}</h4>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            isDarkMode ? 'bg-sky-950/35 text-sky-400' : 'bg-sky-50 text-sky-500'
          }`}>
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        <div className={`border p-4 rounded-2xl shadow-xs flex items-center justify-between ${
          isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200/80'
        }`}>
          <div>
            <p className={`text-[10px] font-bold uppercase ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>ពិន្ទុខ្ពស់បំផុត</p>
            <h4 className={`text-2xl font-black mt-1 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`}>{highestScore}</h4>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            isDarkMode ? 'bg-emerald-950/35 text-emerald-400' : 'bg-emerald-50 text-emerald-500'
          }`}>
            <Trophy className="w-5 h-5" />
          </div>
        </div>

        <div className={`border p-4 rounded-2xl shadow-xs flex items-center justify-between ${
          isDarkMode ? 'bg-[#1e293b] border-slate-800' : 'bg-white border-slate-200/80'
        }`}>
          <div className="truncate pr-2">
            <p className={`text-[10px] font-bold uppercase ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>សិស្សពិន្ទុឆ្នើម</p>
            <h4 className={`text-sm font-black mt-1 truncate ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
              {topStudent ? topStudent.name : 'មិនទាន់មាន'}
            </h4>
          </div>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            isDarkMode ? 'bg-yellow-950/35 text-yellow-400' : 'bg-yellow-50 text-yellow-500'
          }`}>
            <Award className="w-5 h-5 text-amber-500" />
          </div>
        </div>
      </div>

      {/* Student Profile & Avatar Edit Modal */}
      {selectedProfileStudent && (
        <StudentProfileModal
          isOpen={!!selectedProfileStudent}
          onClose={() => setSelectedProfileStudent(null)}
          student={selectedProfileStudent}
          classes={classes}
          activeClassId={activeClassId}
          isDarkMode={isDarkMode}
          onSaveStudent={async (id, fields) => {
            if (onUpdateStudentDetail) {
              await onUpdateStudentDetail(id, fields);
            }
            setSelectedProfileStudent(prev => prev && prev.id === id ? { ...prev, ...fields } : prev);
          }}
        />
      )}
    </div>
  );
}
