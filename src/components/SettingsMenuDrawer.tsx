import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Settings, 
  Database, 
  Download, 
  Upload, 
  CheckCircle2, 
  AlertCircle, 
  FileJson, 
  RefreshCw, 
  ShieldCheck, 
  Moon, 
  Sun, 
  Volume2, 
  VolumeX, 
  Maximize, 
  Minimize, 
  Keyboard, 
  RotateCcw, 
  Sparkles, 
  User, 
  LogOut, 
  Layers,
  Globe,
  Type,
  ChevronDown,
  Check
} from 'lucide-react';
import { ClassInfo, Student, QuizSubject, QuizCard, QuizChapter, TeacherAccount } from '../types';
import { GlassLiquidOverlay } from './GlassLiquidCapsule';
import { AppLanguage, getSavedLanguage, saveLanguage, t } from '../lib/translations';
import { calculateSystemStats } from '../lib/systemStats';
import {
  APP_FONT_CHANGED_EVENT,
  APP_FONT_OPTIONS,
  APP_FONT_STORAGE_KEY,
  AppFontId,
  getAppFontOption,
  getSavedAppFontId,
  isValidAppFontId,
  saveAppFont
} from '../lib/appFont';

interface SettingsMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenShortcuts: () => void;
  onOpenLessonModal: () => void;
  onResetAll: () => void;
  teacher: TeacherAccount | null;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onLogout: () => void;
  onOpenProfile: () => void;
  language?: AppLanguage;
  onLanguageChange?: (lang: AppLanguage) => void;
  // Full Data context for 100% Backup & Restore
  classes: ClassInfo[];
  students: Student[];
  subjects: QuizSubject[];
  cards: QuizCard[];
  chapters: QuizChapter[];
  activeClassId: string;
  onRestoreFullData: (backupData: any) => Promise<void> | void;
  onShowToast: (msg: string) => void;
}

export const SettingsMenuDrawer: React.FC<SettingsMenuDrawerProps> = ({
  isOpen,
  onClose,
  isDarkMode,
  onToggleDarkMode,
  soundOn,
  onToggleSound,
  isFullscreen,
  onToggleFullscreen,
  onOpenShortcuts,
  onOpenLessonModal,
  onResetAll,
  teacher,
  onOpenAuth,
  onLogout,
  onOpenProfile,
  language,
  onLanguageChange,
  classes,
  students,
  subjects,
  cards,
  chapters,
  activeClassId,
  onRestoreFullData,
  onShowToast
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<any | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'settings' | 'backup'>('settings');

  const systemStats = React.useMemo(() => {
    return calculateSystemStats({
      classes,
      activeClassId,
      activeStudents: students,
      activeSubjects: subjects,
      activeCards: cards,
      activeChapters: chapters,
      teacher
    });
  }, [classes, activeClassId, students, subjects, cards, chapters, teacher]);

  const [internalLang, setInternalLang] = useState<AppLanguage>(() => language || getSavedLanguage());
  const currentLang = language || internalLang;
  const [selectedFontId, setSelectedFontId] = useState<AppFontId>(() => getSavedAppFontId());
  const [isFontPickerOpen, setIsFontPickerOpen] = useState(false);

  const activeFontOption = React.useMemo(() => getAppFontOption(selectedFontId), [selectedFontId]);

  React.useEffect(() => {
    if (language) {
      setInternalLang(language);
    }
  }, [language]);

  React.useEffect(() => {
    const handleFontSync = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (isValidAppFontId(detail)) {
        setSelectedFontId(detail);
      }
    };
    window.addEventListener(APP_FONT_CHANGED_EVENT, handleFontSync);
    return () => window.removeEventListener(APP_FONT_CHANGED_EVENT, handleFontSync);
  }, []);

  const handleSelectLang = (newLang: AppLanguage) => {
    setInternalLang(newLang);
    saveLanguage(newLang);
    if (onLanguageChange) {
      onLanguageChange(newLang);
    }
    onShowToast(newLang === 'km' ? '🇰🇭 បានប្ដូរភាសាទៅជា ភាសាខ្មែរ' : '🇬🇧 Language switched to English');
  };

  const handleSelectAppFont = (fontId: AppFontId) => {
    const option = saveAppFont(fontId);
    setSelectedFontId(option.id);
    setIsFontPickerOpen(false);
    onShowToast(
      currentLang === 'km'
        ? `🔤 បានប្ដូរពុម្ពអក្សរទៅជា ${option.label} (រក្សាទុកស្វ័យប្រវត្តិ)`
        : `🔤 Font changed to ${option.label} (Saved automatically)`
    );
  };

  // Collect 100% of all data from state and localStorage
  const handleExportFullBackup = () => {
    try {
      // Gather all class-specific cached data from localStorage
      const localStorageDump: Record<string, any> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (
          key.startsWith('students_class_') ||
          key.startsWith('quiz_cards_class_') ||
          key.startsWith('subjects_class_') ||
          key.startsWith('chapters_class_') ||
          key.startsWith('picked_students_class_') ||
          key.startsWith('manual_called_students_class_') ||
          key.startsWith('active_subject_id_') ||
          key.startsWith('active_room_id_') ||
          key.startsWith('khmer_teacher_classes') ||
          key.startsWith('smart_notes_') ||
          key.startsWith('groupsData_') ||
          key === APP_FONT_STORAGE_KEY
        )) {
          try {
            const val = localStorage.getItem(key);
            if (val) {
              localStorageDump[key] = JSON.parse(val);
            }
          } catch {
            localStorageDump[key] = localStorage.getItem(key);
          }
        }
      }

      const fullBackupPayload = {
        app: 'EduSpin Pro',
        system: 'iOS Backup Engine 100%',
        version: '3.0',
        exportedAt: new Date().toISOString(),
        teacher: teacher ? {
          id: teacher.id,
          name: teacher.name,
          username: teacher.username,
          schoolName: teacher.schoolName,
          email: teacher.email
        } : null,
        activeClassId,
        classes: systemStats.realClasses,
        students: students,
        allStudents: systemStats.allStudents,
        subjects: systemStats.allSubjects,
        cards: systemStats.allCards,
        chapters: systemStats.allChapters,
        storageDump: localStorageDump,
        metadata: {
          totalClasses: systemStats.totalClassesCount,
          totalStudents: systemStats.totalStudentsCount,
          totalSubjects: systemStats.totalSubjectsCount,
          totalCards: systemStats.totalQuestionsCount,
          totalChapters: systemStats.totalChaptersCount,
          classBreakdowns: systemStats.classBreakdowns
        }
      };

      const jsonStr = JSON.stringify(fullBackupPayload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      const teacherNameStr = teacher?.name ? teacher.name.replace(/\s+/g, '_') : 'Classroom';
      
      link.href = url;
      link.download = `EduSpin_FULL_BACKUP_${teacherNameStr}_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onShowToast('✅ បានទាញយកទិន្នន័យបម្រុងទុក (Full Backup 100%) ដោយជោគជ័យ!');
    } catch (err) {
      console.error('Export backup failed:', err);
      setErrorMessage('មានបញ្ហាក្នុងការទាញយកទិន្នន័យបម្រុងទុក!');
    }
  };

  // Handle file select for restore
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setIsSuccess(false);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('ឯកសារមិនត្រឹមត្រូវ');
        }
        setImportPreview(parsed);
      } catch (err) {
        setErrorMessage('ឯកសារ JSON មិនត្រឹមត្រូវ ឬខូច! សូមជ្រើសរើសឯកសារត្រឹមត្រូវ។');
        setImportPreview(null);
      }
    };
    reader.readAsText(file);
  };

  // Execute 100% full restore
  const handleConfirmRestore = async () => {
    if (!importPreview) return;
    setIsRestoring(true);
    setErrorMessage(null);
    try {
      await onRestoreFullData(importPreview);
      setIsSuccess(true);
      onShowToast('🎉 បានស្ដារ និងរក្សាទុកទិន្នន័យក្នុង Cloud ជោគជ័យ!');
      setTimeout(() => {
        setIsSuccess(false);
        setImportPreview(null);
        setIsRestoring(false);
        onClose();
      }, 600);
    } catch (err: any) {
      console.error('Restore failed:', err);
      setErrorMessage('បរាជ័យក្នុងការស្ដារទិន្នន័យ! ' + (err?.message || ''));
      setIsRestoring(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
          {/* Backdrop Blur Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
            className={`absolute inset-0 cursor-pointer ${
              isDarkMode ? 'bg-black/65 backdrop-blur-sm' : 'bg-black/25 backdrop-blur-xs'
            }`}
          />

          {/* Liquid Glass Sliding Drawer: Pure White in Light mode, Soft Gray in Dark mode */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className={`relative z-10 w-full max-w-md h-full flex flex-col backdrop-blur-3xl select-none overflow-hidden transition-colors ${
              isDarkMode 
                ? 'bg-neutral-900/90 text-neutral-100 border-l border-neutral-800 shadow-[-20px_0_60px_rgba(0,0,0,0.6)]' 
                : 'bg-white/90 text-neutral-900 border-l border-neutral-200/80 shadow-[-20px_0_60px_rgba(0,0,0,0.12)]'
            }`}
          >
            {/* Liquid Light Stream Top Arc */}
            <div className={`absolute top-0 inset-x-0 h-1 pointer-events-none ${
              isDarkMode ? 'bg-gradient-to-r from-transparent via-neutral-400/40 to-transparent' : 'bg-gradient-to-r from-transparent via-neutral-900/10 to-transparent'
            }`} />

            {/* iOS Liquid Glass Header */}
            <div className={`p-5 border-b flex items-center justify-between backdrop-blur-2xl shrink-0 relative z-10 ${
              isDarkMode ? 'border-neutral-800 bg-neutral-900/80' : 'border-neutral-200/80 bg-white/90'
            }`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-gradient-to-tr from-blue-500 via-indigo-500 to-purple-600 text-white shadow-md shadow-blue-500/25 border border-white/30">
                  <Settings className="w-5 h-5 animate-[spin_10s_linear_infinite]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className={`text-base font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                      {t('settingsAndMenu', currentLang)}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30 uppercase tracking-wide">
                      iOS Style
                    </span>
                  </div>
                  <p className={`text-[11px] font-semibold mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                    {t('controlCenterSubtitle', currentLang)}
                  </p>
                </div>
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer border backdrop-blur-xl ${
                  isDarkMode 
                    ? 'bg-neutral-800/80 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700/60 shadow-xs' 
                    : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600 hover:text-neutral-900 border-neutral-200 shadow-xs'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub Tabs: Liquid Glass Segmented Bar (Controls on Left, Backup on Right) */}
            <div className="px-5 pt-4 pb-2 shrink-0 relative z-10">
              <div className={`p-1.5 rounded-2xl border backdrop-blur-2xl flex items-center gap-1.5 shadow-xs ${
                isDarkMode ? 'bg-neutral-950/80 border-neutral-800' : 'bg-neutral-100/90 border-neutral-200/90'
              }`}>
                {/* Tab 1 (Left): Controls (Clean 3D Liquid Glass Capsule) */}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('settings')}
                  className={`relative flex-1 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer overflow-hidden isolate ${
                    activeSubTab === 'settings'
                      ? (isDarkMode ? 'text-white shadow-[0_6px_20px_rgba(0,0,0,0.4)]' : 'text-neutral-900 shadow-[0_4px_16px_rgba(0,0,0,0.08)]')
                      : (isDarkMode ? 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-white/80')
                  }`}
                >
                  {activeSubTab === 'settings' && (
                    <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                  )}
                  <Layers className={`w-3.5 h-3.5 relative z-10 ${activeSubTab === 'settings' ? (isDarkMode ? 'text-indigo-400' : 'text-indigo-600') : 'text-neutral-400'}`} />
                  <span className="relative z-10">{t('systemControls', currentLang)}</span>
                </button>

                {/* Tab 2 (Right): Backup & Restore (Clean 3D Liquid Glass Capsule) */}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('backup')}
                  className={`relative flex-1 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer overflow-hidden isolate ${
                    activeSubTab === 'backup'
                      ? (isDarkMode ? 'text-white shadow-[0_6px_20px_rgba(0,0,0,0.4)]' : 'text-neutral-900 shadow-[0_4px_16px_rgba(0,0,0,0.08)]')
                      : (isDarkMode ? 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-white/80')
                  }`}
                >
                  {activeSubTab === 'backup' && (
                    <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                  )}
                  <Database className={`w-3.5 h-3.5 relative z-10 ${activeSubTab === 'backup' ? (isDarkMode ? 'text-blue-400' : 'text-blue-600') : 'text-neutral-400'}`} />
                  <span className="relative z-10">{t('backupAndRestore', currentLang)}</span>
                </button>
              </div>
            </div>

            {/* Main Scrollable Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4 relative z-10">
              {activeSubTab === 'settings' ? (
                <>
                  {/* Control Center Tiles */}
                  <div className="space-y-3.5">
                    {/* Account Section Card (Soft, Elegant, Beautiful Colors) */}
                    <div className={`p-4 rounded-3xl border backdrop-blur-2xl transition-all shadow-xs ${
                      isDarkMode 
                        ? 'bg-gradient-to-br from-neutral-800/90 via-neutral-800/70 to-neutral-800/90 border-neutral-700/80 shadow-[0_4px_20px_rgba(0,0,0,0.3)]' 
                        : 'bg-gradient-to-br from-sky-50/70 via-indigo-50/40 to-blue-50/60 border-indigo-100/90 shadow-[0_4px_20px_rgba(99,102,241,0.06)]'
                    }`}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black shadow-xs shrink-0 transition-all ${
                            teacher?.avatarUrl
                              ? 'overflow-hidden border-2 border-emerald-500/40 bg-emerald-500'
                              : isDarkMode
                                ? 'bg-gradient-to-tr from-indigo-400/25 via-sky-400/25 to-blue-400/25 text-sky-300 border border-indigo-500/30'
                                : 'bg-gradient-to-tr from-indigo-500/15 via-sky-500/15 to-blue-500/20 text-indigo-600 border border-indigo-200/80'
                          }`}>
                            {teacher?.avatarUrl ? (
                              <img src={teacher.avatarUrl} alt={teacher.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            ) : (
                              <User className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <h4 className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              {teacher ? teacher.name : t('notLoggedIn', currentLang)}
                            </h4>
                            <p className={`text-[10.5px] font-semibold flex items-center gap-1.5 mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block shrink-0" />
                              <span>{teacher ? (teacher.schoolName || (currentLang === 'km' ? 'គ្រូបង្រៀន' : 'Teacher')) : t('runningOnLocal', currentLang)}</span>
                            </p>
                          </div>
                        </div>

                        {teacher ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={onOpenProfile}
                              className={`px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer shadow-2xs ${
                                isDarkMode 
                                  ? 'bg-indigo-950/40 hover:bg-indigo-900/60 text-indigo-300 border-indigo-800/60' 
                                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {t('profile', currentLang)}
                            </button>
                            <button
                              type="button"
                              onClick={onLogout}
                              className={`p-1.5 rounded-xl border transition-all cursor-pointer ${
                                isDarkMode 
                                  ? 'bg-red-950/30 hover:bg-red-950/60 text-red-400 border-red-900/50' 
                                  : 'bg-red-50 hover:bg-red-100 text-red-600 border-red-200'
                              }`}
                              title={t('logout', currentLang)}
                            >
                              <LogOut className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => { onClose(); onOpenAuth('login'); }}
                              className={`relative px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer overflow-hidden isolate border active:scale-95 shadow-xs ${
                                isDarkMode 
                                  ? 'text-sky-300 bg-neutral-800/90 hover:bg-neutral-700/90 border-neutral-700 hover:border-sky-500/40' 
                                  : 'text-indigo-600 bg-white hover:bg-indigo-50/60 border-indigo-200/90 hover:border-indigo-300 shadow-[0_2px_8px_rgba(99,102,241,0.12)]'
                              }`}
                            >
                              <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                              <span className="relative z-10">{t('signIn', currentLang)}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Language Option Selector Card: 🇰🇭 ភាសាខ្មែរ / 🇬🇧 English */}
                    <div className={`p-4 rounded-3xl border backdrop-blur-2xl transition-all shadow-xs ${
                      isDarkMode 
                        ? 'bg-neutral-800/60 border-neutral-700/80 shadow-[0_4px_20px_rgba(0,0,0,0.3)]' 
                        : 'bg-white border-neutral-200/90 shadow-sm'
                    }`}>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-blue-500/15 flex items-center justify-center text-blue-500 border border-blue-500/30 shadow-2xs">
                            <Globe className="w-4.5 h-4.5" />
                          </div>
                          <div>
                            <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                              {t('language', currentLang)}
                            </div>
                            <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                              {currentLang === 'km' ? 'ភាសាខ្មែរ (Khmer)' : 'English (អង់គ្លេស)'}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                          {currentLang === 'km' ? '🇰🇭 KM' : '🇬🇧 EN'}
                        </span>
                      </div>

                      <div className={`p-1 rounded-2xl border flex items-center gap-1.5 ${
                        isDarkMode ? 'bg-neutral-950/80 border-neutral-800' : 'bg-neutral-100/90 border-neutral-200/90'
                      }`}>
                        {/* Option 1: 🇰🇭 ភាសាខ្មែរ */}
                        <button
                          type="button"
                          onClick={() => handleSelectLang('km')}
                          className={`relative flex-1 py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer overflow-hidden isolate ${
                            currentLang === 'km'
                              ? (isDarkMode ? 'text-white shadow-[0_4px_16px_rgba(0,0,0,0.4)]' : 'text-neutral-900 shadow-[0_2px_12px_rgba(0,0,0,0.08)]')
                              : (isDarkMode ? 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-white/60')
                          }`}
                        >
                          {currentLang === 'km' && (
                            <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                          )}
                          <span className="text-base relative z-10">🇰🇭</span>
                          <span className="relative z-10 font-bold">ភាសាខ្មែរ</span>
                          {currentLang === 'km' && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 relative z-10 ml-auto shrink-0" />
                          )}
                        </button>

                        {/* Option 2: 🇬🇧 English */}
                        <button
                          type="button"
                          onClick={() => handleSelectLang('en')}
                          className={`relative flex-1 py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer overflow-hidden isolate ${
                            currentLang === 'en'
                              ? (isDarkMode ? 'text-white shadow-[0_4px_16px_rgba(0,0,0,0.4)]' : 'text-neutral-900 shadow-[0_2px_12px_rgba(0,0,0,0.08)]')
                              : (isDarkMode ? 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-white/60')
                          }`}
                        >
                          {currentLang === 'en' && (
                            <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                          )}
                          <span className="text-base relative z-10">🇬🇧</span>
                          <span className="relative z-10 font-bold">English</span>
                          {currentLang === 'en' && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 relative z-10 ml-auto shrink-0" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* App Font Selector Card: Battambang (Default), Kantumruy Pro (Regular/Medium/Bold), Khmer OS Siemreap, Khmer OS, Khmer OS Content */}
                    <div className={`p-4 rounded-3xl border backdrop-blur-2xl transition-all shadow-xs ${
                      isDarkMode
                        ? 'bg-neutral-800/60 border-neutral-700/80 shadow-[0_4px_20px_rgba(0,0,0,0.3)]'
                        : 'bg-white border-neutral-200/90 shadow-sm'
                    }`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-violet-500/15 flex items-center justify-center text-violet-600 dark:text-violet-400 border border-violet-500/30 shadow-2xs shrink-0">
                            <Type className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                              {t('fontSetting', currentLang)}
                            </div>
                            <div className={`text-[10px] font-semibold truncate ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                              {activeFontOption.shortLabel}
                              {activeFontOption.id === 'battambang' ? (currentLang === 'km' ? ' (លំនាំដើម)' : ' (Default)') : ''}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setIsFontPickerOpen((prev) => !prev)}
                          aria-expanded={isFontPickerOpen}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1.5 border transition-all cursor-pointer active:scale-95 shrink-0 ${
                            isFontPickerOpen
                              ? (isDarkMode
                                  ? 'bg-violet-500/20 text-violet-300 border-violet-500/50'
                                  : 'bg-violet-600 text-white border-violet-600 shadow-xs')
                              : (isDarkMode
                                  ? 'bg-neutral-900/80 hover:bg-neutral-700/80 text-violet-300 border-neutral-700'
                                  : 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200')
                          }`}
                        >
                          <span>{t('changeFont', currentLang)}</span>
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isFontPickerOpen ? 'rotate-180' : ''}`} />
                        </button>
                      </div>

                      <AnimatePresence initial={false}>
                        {isFontPickerOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden"
                          >
                            <div className={`mt-3 pt-3 border-t space-y-2 ${isDarkMode ? 'border-neutral-700/70' : 'border-neutral-200/80'}`}>
                              {/* Battambang (Default) */}
                              {APP_FONT_OPTIONS.filter((f) => f.id === 'battambang').map((opt) => {
                                const isActive = selectedFontId === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleSelectAppFont(opt.id)}
                                    className={`w-full px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                                      isActive
                                        ? (isDarkMode
                                            ? 'bg-violet-500/20 border-violet-400/60 text-white shadow-xs'
                                            : 'bg-violet-50 border-violet-400 text-violet-950 shadow-2xs')
                                        : (isDarkMode
                                            ? 'bg-neutral-900/60 hover:bg-neutral-800 border-neutral-700/70 text-neutral-200'
                                            : 'bg-neutral-50/80 hover:bg-neutral-100 border-neutral-200/80 text-neutral-800')
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span
                                          data-font-preview="true"
                                          style={{ fontFamily: opt.fontFamily, fontWeight: 700 }}
                                          className="text-xs"
                                        >
                                          {opt.label}
                                        </span>
                                        <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-md ${
                                          isDarkMode
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                            : 'bg-emerald-100 text-emerald-700'
                                        }`}>
                                          Default
                                        </span>
                                      </div>
                                      <div
                                        data-font-preview="true"
                                        style={{ fontFamily: opt.fontFamily, fontWeight: 400 }}
                                        className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}
                                      >
                                        ភាសាខ្មែរ • English 123 • x² + y² = r²
                                      </div>
                                    </div>
                                    {isActive && <Check className="w-4 h-4 text-violet-500 shrink-0" />}
                                  </button>
                                );
                              })}

                              {/* Kantumruy Pro Group: Regular, Medium, Bold */}
                              <div className={`p-2.5 rounded-2xl border ${
                                isDarkMode
                                  ? 'bg-neutral-900/60 border-neutral-700/70'
                                  : 'bg-neutral-50/80 border-neutral-200/80'
                              }`}>
                                <div className="flex items-center justify-between px-0.5 mb-2">
                                  <span
                                    data-font-preview="true"
                                    style={{ fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif", fontWeight: 600, fontVariationSettings: '"wght" 600' }}
                                    className={`text-xs ${isDarkMode ? 'text-neutral-200' : 'text-neutral-800'}`}
                                  >
                                    Kantumruy Pro
                                  </span>
                                  <span className={`text-[9.5px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                                    Regular / Medium / Bold
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {APP_FONT_OPTIONS.filter((f) => f.group === 'Kantumruy Pro').map((opt) => {
                                    const isActive = selectedFontId === opt.id;
                                    const wght = opt.kantumruyWeight || 400;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => handleSelectAppFont(opt.id)}
                                        className={`px-2 py-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                          isActive
                                            ? (isDarkMode
                                                ? 'bg-violet-500/25 border-violet-400 text-white shadow-xs'
                                                : 'bg-violet-600 border-violet-600 text-white shadow-xs')
                                            : (isDarkMode
                                                ? 'bg-neutral-800/80 hover:bg-neutral-700 border-neutral-700 text-neutral-200'
                                                : 'bg-white hover:bg-violet-50 border-neutral-200 text-neutral-800')
                                        }`}
                                      >
                                        <span
                                          data-font-preview="true"
                                          style={{
                                            fontFamily: opt.fontFamily,
                                            fontWeight: wght,
                                            fontVariationSettings: `"wght" ${wght}`,
                                            fontSynthesisWeight: 'none'
                                          }}
                                          className="text-xs leading-tight"
                                        >
                                          អក្សរខ្មែរ
                                        </span>
                                        <span className={`text-[10px] font-bold flex items-center gap-0.5 ${
                                          isActive ? 'text-white/95' : (isDarkMode ? 'text-neutral-400' : 'text-neutral-500')
                                        }`}>
                                          {opt.badge}
                                          {isActive && <Check className="w-3 h-3" />}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Khmer OS Siemreap, Khmer OS, Khmer OS Content */}
                              {APP_FONT_OPTIONS.filter((f) => f.id !== 'battambang' && f.group !== 'Kantumruy Pro').map((opt) => {
                                const isActive = selectedFontId === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleSelectAppFont(opt.id)}
                                    className={`w-full px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                                      isActive
                                        ? (isDarkMode
                                            ? 'bg-violet-500/20 border-violet-400/60 text-white shadow-xs'
                                            : 'bg-violet-50 border-violet-400 text-violet-950 shadow-2xs')
                                        : (isDarkMode
                                            ? 'bg-neutral-900/60 hover:bg-neutral-800 border-neutral-700/70 text-neutral-200'
                                            : 'bg-neutral-50/80 hover:bg-neutral-100 border-neutral-200/80 text-neutral-800')
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div
                                        data-font-preview="true"
                                        style={{ fontFamily: opt.fontFamily, fontWeight: 600 }}
                                        className="text-xs"
                                      >
                                        {opt.label}
                                      </div>
                                      <div
                                        data-font-preview="true"
                                        style={{ fontFamily: opt.fontFamily, fontWeight: 400 }}
                                        className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}
                                      >
                                        ភាសាខ្មែរ • English 123 • E = mc²
                                      </div>
                                    </div>
                                    {isActive && <Check className="w-4 h-4 text-violet-500 shrink-0" />}
                                  </button>
                                );
                              })}

                              {/* Live Mixed-Script Sample & Auto-Save Note */}
                              <div className={`px-3 py-2 rounded-xl text-[10.5px] leading-relaxed border ${
                                isDarkMode
                                  ? 'bg-neutral-950/70 border-neutral-800 text-neutral-400'
                                  : 'bg-indigo-50/50 border-indigo-100 text-neutral-600'
                              }`}>
                                <div className={`font-semibold mb-0.5 ${isDarkMode ? 'text-neutral-200' : 'text-neutral-800'}`}>
                                  ឧទាហរណ៍៖ គណនា f(x) = x² + 2x + 1 (2026)
                                </div>
                                <div className="text-[10px] opacity-90">
                                  {t('fontAutoSavedNote', currentLang)}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Quick System Controls Grid: 2x2 Vibrant Tiles */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Theme Toggle Tile */}
                      <button
                        type="button"
                        onClick={onToggleDarkMode}
                        className={`p-4 rounded-3xl border backdrop-blur-2xl flex flex-col justify-between h-28 text-left transition-all cursor-pointer shadow-xs group ${
                          isDarkMode 
                            ? 'bg-neutral-800/50 hover:bg-neutral-800/80 border-neutral-700/60 hover:border-neutral-500' 
                            : 'bg-white hover:bg-neutral-50 border-neutral-200/90 hover:border-neutral-300 shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-500 border border-amber-500/30 shadow-2xs">
                            {isDarkMode ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
                          </div>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            {isDarkMode ? t('darkOn', currentLang) : t('lightOn', currentLang)}
                          </span>
                        </div>
                        <div>
                          <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>{t('lightDarkTheme', currentLang)}</div>
                          <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('switchTheme', currentLang)}</div>
                        </div>
                      </button>

                      {/* Sound Toggle Tile */}
                      <button
                        type="button"
                        onClick={onToggleSound}
                        className={`p-4 rounded-3xl border backdrop-blur-2xl flex flex-col justify-between h-28 text-left transition-all cursor-pointer shadow-xs group ${
                          isDarkMode 
                            ? 'bg-neutral-800/50 hover:bg-neutral-800/80 border-neutral-700/60 hover:border-neutral-500' 
                            : 'bg-white hover:bg-neutral-50 border-neutral-200/90 hover:border-neutral-300 shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-500 border border-emerald-500/30 shadow-2xs">
                            {soundOn ? <Volume2 className="w-4.5 h-4.5" /> : <VolumeX className="w-4.5 h-4.5 text-neutral-400" />}
                          </div>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            {soundOn ? t('soundOn', currentLang) : t('soundOff', currentLang)}
                          </span>
                        </div>
                        <div>
                          <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>{t('gameSound', currentLang)}</div>
                          <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('sfxChimes', currentLang)}</div>
                        </div>
                      </button>

                      {/* Fullscreen Tile */}
                      <button
                        type="button"
                        onClick={onToggleFullscreen}
                        className={`p-4 rounded-3xl border backdrop-blur-2xl flex flex-col justify-between h-28 text-left transition-all cursor-pointer shadow-xs group ${
                          isDarkMode 
                            ? 'bg-neutral-800/50 hover:bg-neutral-800/80 border-neutral-700/60 hover:border-neutral-500' 
                            : 'bg-white hover:bg-neutral-50 border-neutral-200/90 hover:border-neutral-300 shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className="w-8 h-8 rounded-xl bg-blue-500/15 flex items-center justify-center text-blue-500 border border-blue-500/30 shadow-2xs">
                            {isFullscreen ? <Minimize className="w-4.5 h-4.5" /> : <Maximize className="w-4.5 h-4.5" />}
                          </div>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                            {isFullscreen ? t('full', currentLang) : t('window', currentLang)}
                          </span>
                        </div>
                        <div>
                          <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>{t('fullscreen', currentLang)}</div>
                          <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('forTvProjector', currentLang)}</div>
                        </div>
                      </button>

                      {/* Shortcuts Guide Tile */}
                      <button
                        type="button"
                        onClick={() => { onClose(); onOpenShortcuts(); }}
                        className={`p-4 rounded-3xl border backdrop-blur-2xl flex flex-col justify-between h-28 text-left transition-all cursor-pointer shadow-xs group ${
                          isDarkMode 
                            ? 'bg-neutral-800/50 hover:bg-neutral-800/80 border-neutral-700/60 hover:border-neutral-500' 
                            : 'bg-white hover:bg-neutral-50 border-neutral-200/90 hover:border-neutral-300 shadow-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className="w-8 h-8 rounded-xl bg-purple-500/15 flex items-center justify-center text-purple-500 border border-purple-500/30 shadow-2xs">
                            <Keyboard className="w-4.5 h-4.5" />
                          </div>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
                            {t('pressQuestion', currentLang)}
                          </span>
                        </div>
                        <div>
                          <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>{t('shortcuts', currentLang)}</div>
                          <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('shortcutsList', currentLang)}</div>
                        </div>
                      </button>
                    </div>

                    {/* AI Question Creator */}
                    <button
                      type="button"
                      onClick={() => { onClose(); onOpenLessonModal(); }}
                      className={`w-full p-4 rounded-3xl border backdrop-blur-2xl flex items-center justify-between shadow-xs transition-all cursor-pointer group ${
                        isDarkMode 
                          ? 'bg-neutral-800/50 hover:bg-neutral-800/80 border-neutral-700/60 hover:border-neutral-500' 
                          : 'bg-white hover:bg-neutral-50 border-neutral-200/90 hover:border-neutral-300 shadow-sm'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                          <Sparkles className="w-5 h-5 group-hover:rotate-12 transition-transform" />
                        </div>
                        <div className="text-left">
                          <div className={`text-xs font-black ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                            {t('aiQuestions', currentLang)}
                          </div>
                          <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                            {t('aiQuestionsSubtitle', currentLang)}
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-black text-neutral-400 group-hover:translate-x-1 transition-transform">➔</span>
                    </button>

                    {/* Factory Reset App */}
                    <button
                      type="button"
                      onClick={() => { onClose(); onResetAll(); }}
                      className={`w-full p-3 rounded-2xl border flex items-center justify-center gap-2 text-xs font-black transition-all cursor-pointer backdrop-blur-xl ${
                        isDarkMode 
                          ? 'bg-red-950/20 hover:bg-red-950/50 border-red-900/40 hover:border-red-800 text-red-400' 
                          : 'bg-red-50/60 hover:bg-red-100/80 border-red-200 hover:border-red-300 text-red-600'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-red-500" />
                      <span>{t('resetAllData', currentLang)}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* 100% Full Data Snapshot Card */}
                  <div className={`p-4.5 rounded-3xl border backdrop-blur-2xl shadow-xs space-y-3 ${
                    isDarkMode 
                      ? 'bg-neutral-800/50 border-neutral-700/60' 
                      : 'bg-white border-neutral-200/90 shadow-sm'
                  }`}>
                    <div className="flex items-center justify-between">
                      <div className={`flex items-center gap-2 text-xs font-black ${isDarkMode ? 'text-neutral-200' : 'text-neutral-800'}`}>
                        <div className="w-6 h-6 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-500 border border-emerald-500/30">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <span>{t('systemData100', currentLang)}</span>
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                        {t('liveReady', currentLang)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className={`p-3 rounded-2xl border ${
                        isDarkMode ? 'bg-neutral-900/80 border-neutral-700/80' : 'bg-neutral-50 border-neutral-200/80'
                      }`}>
                        <div className="text-xl font-black text-blue-600 dark:text-blue-400">
                          {systemStats.totalClassesCount}
                        </div>
                        <div className={`text-[10px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'} mt-0.5`}>
                          {currentLang === 'km' ? 'ថ្នាក់រៀនជាក់ស្ដែង' : t('classrooms', currentLang)}
                        </div>
                      </div>
                      <div className={`p-3 rounded-2xl border ${
                        isDarkMode ? 'bg-neutral-900/80 border-neutral-700/80' : 'bg-neutral-50 border-neutral-200/80'
                      }`} title={currentLang === 'km' ? 'ចំនួនសិស្សសរុបបូកបញ្ចូលគ្រប់ថ្នាក់ទាំងអស់' : 'Total students summed across all classes'}>
                        <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                          {systemStats.totalStudentsCount}
                        </div>
                        <div className={`text-[10px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'} mt-0.5`}>
                          {currentLang === 'km' ? 'សិស្សសរុប (គ្រប់ថ្នាក់)' : t('totalStudents', currentLang)}
                        </div>
                      </div>
                      <div className={`p-3 rounded-2xl border ${
                        isDarkMode ? 'bg-neutral-900/80 border-neutral-700/80' : 'bg-neutral-50 border-neutral-200/80'
                      }`} title={currentLang === 'km' ? 'ចំនួនសំណួរបូកបញ្ចូលគ្រប់ថ្នាក់ និងគ្រប់មុខវិជ្ជាទាំងអស់' : 'Total questions across all classes and subjects'}>
                        <div className="text-xl font-black text-amber-600 dark:text-amber-400">
                          {systemStats.totalQuestionsCount}
                        </div>
                        <div className={`text-[10px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'} mt-0.5`}>
                          {currentLang === 'km' ? `សំណួរ (${systemStats.totalSubjectsCount} មុខវិជ្ជា)` : t('quizQuestions', currentLang)}
                        </div>
                      </div>
                    </div>

                    {/* Breakdown per real class */}
                    {systemStats.classBreakdowns.length > 0 && (
                      <div className={`mt-2.5 pt-2 border-t ${isDarkMode ? 'border-neutral-800' : 'border-neutral-200'} text-[10.5px] text-left space-y-1`}>
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                          <span>{currentLang === 'km' ? '📊 បញ្ជីថ្នាក់ និងទិន្នន័យជាក់ស្ដែង' : '📊 Real Class Breakdown'}</span>
                          <span className="text-emerald-500 font-black">100% Verified</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 max-h-24 overflow-y-auto scrollbar-thin">
                          {systemStats.classBreakdowns.map(cb => (
                            <div key={cb.classId} className={`px-2 py-1 rounded-lg border text-[10px] flex items-center justify-between ${isDarkMode ? 'bg-neutral-800/60 border-neutral-700/60 text-neutral-300' : 'bg-neutral-100/80 border-neutral-200 text-neutral-700'}`}>
                              <span className="font-bold truncate max-w-[90px]">{cb.className}</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{cb.studentsCount} សិស្ស • {cb.questionsCount} សំណួរ</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Section 1: Export Backup Card */}
                  <div className={`p-5 rounded-3xl border backdrop-blur-2xl shadow-xs space-y-3 ${
                    isDarkMode 
                      ? 'bg-neutral-800/50 border-neutral-700/60' 
                      : 'bg-white border-neutral-200/90 shadow-sm'
                  }`}>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-blue-500 text-white flex items-center justify-center font-black text-xs shadow-xs">
                        ១
                      </div>
                      <h3 className={`text-xs font-black uppercase tracking-wider ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                        {t('exportBackupTitle', currentLang)}
                      </h3>
                    </div>
                    
                    <p className={`text-[11.5px] leading-relaxed ${isDarkMode ? 'text-neutral-300' : 'text-neutral-600'}`}>
                      {t('exportBackupDesc', currentLang)}
                    </p>

                    <button
                      type="button"
                      onClick={handleExportFullBackup}
                      className={`relative w-full py-3.5 px-4 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 overflow-hidden isolate border ${
                        isDarkMode 
                          ? 'text-white border-white/20' 
                          : 'text-neutral-900 border-neutral-200 shadow-xs'
                      }`}
                    >
                      <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                      <Download className={`w-4 h-4 relative z-10 group-hover:-translate-y-0.5 transition-transform ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`} />
                      <span className="relative z-10">{t('downloadBackupBtn', currentLang)}</span>
                    </button>
                  </div>

                  {/* Section 2: Restore Backup Card */}
                  <div className={`p-5 rounded-3xl border backdrop-blur-2xl shadow-xs space-y-3 ${
                    isDarkMode 
                      ? 'bg-neutral-800/50 border-neutral-700/60' 
                      : 'bg-white border-neutral-200/90 shadow-sm'
                  }`}>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-emerald-500 text-white flex items-center justify-center font-black text-xs shadow-xs">
                        ២
                      </div>
                      <h3 className={`text-xs font-black uppercase tracking-wider ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
                        {t('restoreBackupTitle', currentLang)}
                      </h3>
                    </div>

                    <p className={`text-[11.5px] leading-relaxed ${isDarkMode ? 'text-neutral-300' : 'text-neutral-600'}`}>
                      {t('restoreBackupDesc', currentLang)}
                    </p>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept=".json"
                      onChange={handleFileChange}
                      className="hidden"
                    />

                    {!importPreview ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`w-full py-5 px-4 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-2 transition-all cursor-pointer group ${
                          isDarkMode 
                            ? 'border-neutral-700 hover:border-neutral-500 bg-neutral-800/30 hover:bg-neutral-800/60' 
                            : 'border-neutral-300 hover:border-neutral-400 bg-neutral-50/70 hover:bg-neutral-100/70'
                        }`}
                      >
                        <Upload className={`w-6 h-6 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'} group-hover:scale-110 transition-transform`} />
                        <span className={`text-xs font-black ${isDarkMode ? 'text-neutral-200' : 'text-neutral-700'}`}>
                          {t('chooseBackupFile', currentLang)}
                        </span>
                      </button>
                    ) : (
                      <div className={`p-4 rounded-2xl border backdrop-blur-2xl space-y-3 ${
                        isDarkMode ? 'bg-neutral-900/90 border-neutral-700' : 'bg-neutral-50 border-neutral-200 shadow-sm'
                      }`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-500 border border-emerald-500/30">
                              <FileJson className="w-4.5 h-4.5" />
                            </div>
                            <div>
                              <div className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>{t('fileReadyToRestore', currentLang)}</div>
                              <div className={`text-[10px] font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                                {importPreview.app || 'EduSpin'} • {importPreview.exportedAt ? new Date(importPreview.exportedAt).toLocaleDateString() : t('fileDate', currentLang)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setImportPreview(null)}
                            className={`p-1 rounded-lg ${isDarkMode ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white' : 'hover:bg-neutral-200 text-neutral-500 hover:text-neutral-900'}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                          <div className={`p-2 rounded-xl border ${isDarkMode ? 'bg-neutral-800/80 border-neutral-700' : 'bg-white border-neutral-200 shadow-2xs'}`}>
                            <div className="font-black text-blue-600 dark:text-blue-400">
                              {Array.isArray(importPreview.classes) ? importPreview.classes.length : 0}
                            </div>
                            <div className={`text-[9.5px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('classrooms', currentLang)}</div>
                          </div>
                          <div className={`p-2 rounded-xl border ${isDarkMode ? 'bg-neutral-800/80 border-neutral-700' : 'bg-white border-neutral-200 shadow-2xs'}`}>
                            <div className="font-black text-emerald-600 dark:text-emerald-400">
                              {Array.isArray(importPreview.students) ? importPreview.students.length : 0}
                            </div>
                            <div className={`text-[9.5px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('studentsUnit', currentLang)}</div>
                          </div>
                          <div className={`p-2 rounded-xl border ${isDarkMode ? 'bg-neutral-800/80 border-neutral-700' : 'bg-white border-neutral-200 shadow-2xs'}`}>
                            <div className="font-black text-purple-600 dark:text-purple-400">
                              {Array.isArray(importPreview.cards) ? importPreview.cards.length : (Array.isArray(importPreview.subjects) ? importPreview.subjects.length : 0)}
                            </div>
                            <div className={`text-[9.5px] font-bold ${isDarkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>{t('questionsUnit', currentLang)}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={handleConfirmRestore}
                          className={`relative w-full py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 overflow-hidden isolate border ${
                            isDarkMode 
                              ? 'text-white border-white/20' 
                              : 'text-neutral-900 border-neutral-200 shadow-xs'
                          }`}
                        >
                          <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                          {isRestoring ? (
                            <RefreshCw className={`w-4 h-4 animate-spin relative z-10 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                          ) : (
                            <RefreshCw className={`w-4 h-4 relative z-10 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                          )}
                          <span className="relative z-10">{isRestoring ? t('restoring', currentLang) : t('restoreNowBtn', currentLang)}</span>
                        </button>
                      </div>
                    )}

                    {errorMessage && (
                      <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-300 text-xs flex items-center gap-2 font-bold">
                        <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                        <span>{errorMessage}</span>
                      </div>
                    )}

                    {isSuccess && (
                      <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2 font-bold">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        <span>{t('restoreSuccess', currentLang)}</span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* iOS Liquid Glass Bottom Footer */}
            <div className={`p-4 border-t backdrop-blur-2xl flex items-center justify-between text-[11px] font-semibold shrink-0 relative z-10 ${
              isDarkMode 
                ? 'border-neutral-800 bg-neutral-900/90 text-neutral-400' 
                : 'border-neutral-200/80 bg-white/90 text-neutral-500'
            }`}>
              <span>EduSpin Pro • iOS System Menu</span>
              <button
                type="button"
                onClick={onClose}
                className={`relative px-5 py-2 rounded-xl font-black text-xs transition-all cursor-pointer overflow-hidden isolate border ${
                  isDarkMode ? 'text-white border-white/20' : 'text-neutral-900 border-neutral-300 shadow-xs'
                }`}
              >
                <GlassLiquidOverlay isDarkMode={isDarkMode} variant="liquid-glass" />
                <span className="relative z-10">{t('done', currentLang)}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
