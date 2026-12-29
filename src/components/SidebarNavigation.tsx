import React, { useState, useRef, useEffect } from 'react';
import {
  Compass,
  Users as UsersIcon,
  UserCog,
  LayoutGrid,
  GraduationCap,
  Settings,
  ShieldCheck,
  Crown,
  LogOut,
  LogIn,
  User,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Plus,
  Sparkles,
  Dices,
  Flag,
  X,
  Check,
} from 'lucide-react';
import SovannaphumiLogo from './SovannaphumiLogo';
import type { ClassInfo, TeacherAccount } from '../types';
import { APP_VERSION, formatAppVersion } from '../lib/appVersion';

export type MainNavTab = 'wheel' | 'groups' | 'students' | 'quiz' | 'exams-room' | 'lessons' | 'smart-notes';
export type WheelSubTab = 'wheel' | 'games' | 'pickers' | 'races';

interface SidebarNavigationProps {
  isDarkMode: boolean;
  language: 'km' | 'en';
  teacher: TeacherAccount | null;
  activeTab: MainNavTab;
  onSelectTab: (tab: MainNavTab) => void;
  wheelSubTab: WheelSubTab;
  onSelectWheelSubTab: (subTab: WheelSubTab) => void;
  pendingStudentsCount: number;
  classes: ClassInfo[];
  activeClassId: string;
  onSwitchClass: (classId: string) => void;
  onTogglePinClass: (e: React.MouseEvent, classId: string) => void;
  onRenameClass: (e: React.MouseEvent, classId: string, name: string) => void;
  onRemoveClass: (e: React.MouseEvent, classId: string, name: string) => void;
  onAddClass: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenAdmin?: () => void;
  showAdminButton?: boolean;
  pendingResetRequestsCount?: number;
  onLogout: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

const SidebarNavigation: React.FC<SidebarNavigationProps> = ({
  isDarkMode,
  language,
  teacher,
  activeTab,
  onSelectTab,
  wheelSubTab,
  onSelectWheelSubTab,
  pendingStudentsCount,
  classes,
  activeClassId,
  onSwitchClass,
  onTogglePinClass,
  onRenameClass,
  onRemoveClass,
  onAddClass,
  onOpenProfile,
  onOpenSettings,
  onOpenAdmin,
  showAdminButton = false,
  pendingResetRequestsCount = 0,
  onLogout,
  onOpenAuth,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}) => {
  const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);
  const [isWheelMenuOpen, setIsWheelMenuOpen] = useState(activeTab === 'wheel');
  const desktopClassDropdownRef = useRef<HTMLDivElement>(null);
  const mobileClassDropdownRef = useRef<HTMLDivElement>(null);

  const activeClass = classes.find((c) => c.id === activeClassId) || null;

  useEffect(() => {
    if (activeTab === 'wheel') {
      setIsWheelMenuOpen(true);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!isClassDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopClassDropdownRef.current?.contains(target);
      const inMobile = mobileClassDropdownRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setIsClassDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsClassDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isClassDropdownOpen]);

  const wheelSubItems: Array<{
    id: WheelSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'wheel',
      label: language === 'km' ? 'កងបង្វិលឈ្មោះ' : 'Spinning Wheel',
      icon: Compass,
    },
    {
      id: 'games',
      label: language === 'km' ? 'មុខងារសប្បាយៗ' : 'Fun Games',
      icon: Sparkles,
      badge: pendingStudentsCount > 0 ? pendingStudentsCount : undefined,
    },
    {
      id: 'pickers',
      label: 'Random Name Pickers!',
      icon: Dices,
    },
    {
      id: 'races',
      label: language === 'km' ? 'ប្រណាំងសប្បាយៗ (Races!)' : 'Races!',
      icon: Flag,
    },
  ];

  const mainNavItems: Array<{
    id: MainNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'groups',
      label: language === 'km' ? 'បែងចែកក្រុម' : 'Groups',
      icon: UsersIcon,
    },
    {
      id: 'students',
      label: language === 'km' ? 'គ្រប់គ្រងសិស្ស' : 'Students',
      icon: UserCog,
    },
    {
      id: 'quiz',
      label: language === 'km' ? 'ក្ដារសំណួរ' : 'Quiz Board',
      icon: LayoutGrid,
    },
    {
      id: 'exams-room',
      label: language === 'km' ? 'បន្ទប់វិញ្ញាសា' : 'Exams Room',
      icon: GraduationCap,
    },
  ];

  const sidebarGradientStyle: React.CSSProperties = {
    background: isDarkMode
      ? 'linear-gradient(180deg, #1b3b5f 0%, #164e5e 58%, #103744 100%)'
      : 'linear-gradient(180deg, #255484 0%, #1E6B7B 58%, #165264 100%)',
  };

  const renderSidebarBody = (collapsedMode: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full text-white select-none relative">
      {/* 1. Brand Header */}
      <div
        className={`flex items-center justify-between border-b border-white/15 shrink-0 ${
          collapsedMode ? 'px-2.5 py-4 justify-center' : 'px-4 py-4'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectTab('wheel');
            onSelectWheelSubTab('wheel');
            if (isMobileDrawer) onCloseMobile();
          }}
          className={`flex items-center gap-3 text-left cursor-pointer hover:opacity-95 active:scale-[0.98] transition-all focus:outline-none min-w-0 ${
            collapsedMode ? 'justify-center' : 'flex-1'
          }`}
          title="EduSpin Pro — ត្រឡប់ទៅទំព័រដើម"
        >
          <div className="w-10 h-10 rounded-full overflow-hidden bg-white/95 p-1 shadow-md flex items-center justify-center shrink-0">
            <SovannaphumiLogo
              key={teacher?.schoolLogoUrl || teacher?.id || 'sidebar-logo'}
              className="w-full h-full rounded-full"
              src={teacher?.schoolLogoUrl}
              alt={teacher?.schoolName || 'EduSpin Pro'}
            />
          </div>
          {!collapsedMode && (
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-black tracking-tight leading-tight text-white truncate">
                EduSpin Pro
              </div>
              <div className="text-[11px] font-medium text-white/75 truncate mt-0.5 leading-tight">
                {language === 'km' ? 'ប្រព័ន្ធគ្រប់គ្រងថ្នាក់រៀនឌីជីថល' : 'Digital Classroom Suite'}
              </div>
            </div>
          )}
        </button>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Scrollable Inner Area */}
      <div
        className={`flex-1 overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col gap-3.5 ${
          collapsedMode ? 'px-2.5 py-3.5' : 'px-3.5 py-3.5'
        }`}
      >
        {/* 2. User Profile Card */}
        {teacher ? (
          <div
            className={`rounded-2xl bg-white/10 border border-white/15 transition-colors ${
              collapsedMode ? 'p-1.5 flex justify-center' : 'p-2.5 flex items-center gap-2.5'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onOpenProfile();
                if (isMobileDrawer) onCloseMobile();
              }}
              className="relative shrink-0 cursor-pointer rounded-full focus:outline-none focus:ring-2 focus:ring-white/60 group"
              title={language === 'km' ? 'ចុចដើម្បីប្ដូររូបភាព Profile' : 'Change profile photo'}
            >
              <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-white/40 bg-white/15 flex items-center justify-center text-white shadow-sm">
                {teacher.avatarUrl ? (
                  <img
                    key={teacher.id}
                    src={teacher.avatarUrl}
                    alt={teacher.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-5 h-5 text-white/90" />
                )}
              </div>
            </button>

            {!collapsedMode && (
              <button
                type="button"
                onClick={() => {
                  onOpenProfile();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="min-w-0 flex-1 text-left cursor-pointer hover:opacity-90 transition-opacity focus:outline-none"
                title={language === 'km' ? 'កែប្រែព័ត៌មាន Profile' : 'Edit profile details'}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[13px] font-bold text-white truncate leading-snug">
                    {teacher.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  {teacher.isAdmin ? (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-px rounded text-[9.5px] font-bold bg-amber-400/20 text-amber-200 border border-amber-300/35 shrink-0 leading-tight">
                      <Crown className="w-2.5 h-2.5 shrink-0" />
                      Admin
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-px rounded text-[9.5px] font-semibold bg-white/15 text-white/85 border border-white/20 shrink-0 leading-tight">
                      {language === 'km' ? 'គ្រូ (User)' : 'User'}
                    </span>
                  )}
                  <span className="text-[10.5px] font-medium text-white/70 truncate leading-tight">
                    {teacher.subjects || teacher.role || (language === 'km' ? 'គ្រូបង្រៀន' : 'Teacher')}
                  </span>
                </div>
              </button>
            )}
          </div>
        ) : (
          <div className={`${collapsedMode ? 'flex flex-col items-center gap-1.5' : 'space-y-2'}`}>
            <button
              type="button"
              onClick={() => {
                onOpenAuth('login');
                if (isMobileDrawer) onCloseMobile();
              }}
              className={`w-full rounded-xl bg-white text-[#1E5673] font-bold text-xs flex items-center justify-center gap-2 shadow-sm hover:bg-white/90 transition-colors cursor-pointer ${
                collapsedMode ? 'p-2.5' : 'px-3 py-2.5'
              }`}
              title={language === 'km' ? 'ចូលគណនី' : 'Sign In'}
            >
              <LogIn className="w-4 h-4 shrink-0" />
              {!collapsedMode && <span className="whitespace-nowrap">{language === 'km' ? 'ចូលគណនី' : 'Sign In'}</span>}
            </button>
            {!collapsedMode && (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth('register');
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="w-full rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs px-3 py-2 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">{language === 'km' ? 'ចុះឈ្មោះគ្រូ' : 'Register'}</span>
              </button>
            )}
          </div>
        )}

        {/* 3. Class Selector Dropdown */}
        <div
          ref={isMobileDrawer ? mobileClassDropdownRef : desktopClassDropdownRef}
          className="relative"
        >
          {!collapsedMode && (
            <div className="text-[11px] font-medium text-white/70 px-1 mb-1.5 flex items-center justify-between">
              <span>{language === 'km' ? 'ថ្នាក់រៀនកំពុងបង្រៀន' : 'Active Class'}</span>
              <span className="tabular-nums text-white/60">{classes.length}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsClassDropdownOpen((prev) => !prev)}
            className={`w-full rounded-xl bg-white text-slate-800 shadow-sm hover:bg-slate-50 transition-colors flex items-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-300 ${
              collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 justify-between gap-2'
            }`}
            title={activeClass?.name || (language === 'km' ? 'ជ្រើសរើសថ្នាក់រៀន' : 'Select class')}
          >
            <div className="flex items-center gap-2 min-w-0">
              {activeClass?.isPinned ? (
                <Pin className="w-4 h-4 text-amber-500 fill-amber-500 -rotate-45 shrink-0" />
              ) : (
                <GraduationCap className="w-4 h-4 text-[#255484] shrink-0" />
              )}
              {!collapsedMode && (
                <span className="text-[13px] font-bold truncate text-slate-900">
                  {activeClass
                    ? activeClass.name
                    : language === 'km'
                    ? 'ជ្រើសរើសថ្នាក់រៀន'
                    : 'Select Class'}
                </span>
              )}
            </div>
            {!collapsedMode && (
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                  isClassDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            )}
          </button>

          {/* Dropdown Menu */}
          {isClassDropdownOpen && (
            <div
              className={`z-50 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden ${
                collapsedMode
                  ? 'fixed left-[84px] top-[156px] w-64'
                  : 'mt-1.5 w-full relative'
              }`}
            >
              <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
                {classes.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400 text-center">
                    {language === 'km' ? 'មិនទាន់មានថ្នាក់រៀនទេ' : 'No classes yet'}
                  </div>
                ) : (
                  classes.map((cls, idx) => {
                    const isSelected = cls.id === activeClassId;
                    return (
                      <div
                        key={cls.id ? `sb-cls-${cls.id}` : `sb-cls-idx-${idx}`}
                        className={`flex items-center justify-between gap-1 px-2 py-1.5 transition-colors ${
                          isSelected
                            ? 'bg-sky-50 dark:bg-sky-900/30 text-[#1E5673] dark:text-sky-300'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchClass(cls.id);
                            setIsClassDropdownOpen(false);
                            if (isMobileDrawer) onCloseMobile();
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left py-1 px-1 cursor-pointer"
                        >
                          {cls.isPinned ? (
                            <Pin className="w-3.5 h-3.5 text-amber-500 fill-amber-500 -rotate-45 shrink-0" />
                          ) : isSelected ? (
                            <Check className="w-3.5 h-3.5 text-[#1E6B7B] dark:text-sky-400 shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className={`text-xs truncate ${isSelected ? 'font-bold' : 'font-medium'}`}>
                            {cls.name}
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePinClass(e, cls.id);
                            }}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              cls.isPinned
                                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/30'
                                : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={cls.isPinned ? (language === 'km' ? 'ដោះម្ជុល' : 'Unpin') : (language === 'km' ? 'ខ្ទាស់ម្ជុល' : 'Pin')}
                          >
                            {cls.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRenameClass(e, cls.id, cls.name);
                              setIsClassDropdownOpen(false);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#255484] dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title={language === 'km' ? 'កែឈ្មោះថ្នាក់' : 'Rename class'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveClass(e, cls.id, cls.name);
                              setIsClassDropdownOpen(false);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors cursor-pointer"
                            title={language === 'km' ? 'លុបថ្នាក់' : 'Delete class'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsClassDropdownOpen(false);
                  onAddClass();
                  if (isMobileDrawer) onCloseMobile();
                }}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800/80 hover:bg-sky-50 dark:hover:bg-sky-900/40 text-[#255484] dark:text-sky-300 border-t border-slate-100 dark:border-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{language === 'km' ? 'បន្ថែមថ្នាក់' : 'Add Class'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Hairline Divider */}
        <div className="h-px bg-white/15 shrink-0 my-0.5" />

        {/* 4. Main Navigation Menu */}
        <nav className="flex flex-col gap-1" aria-label="Main navigation">
          {/* Expandable Wheel Menu */}
          <div>
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'wheel') {
                  onSelectTab('wheel');
                  setIsWheelMenuOpen(true);
                } else {
                  setIsWheelMenuOpen((prev) => !prev);
                }
                if (isMobileDrawer && collapsedMode) onCloseMobile();
              }}
              className={`w-full rounded-xl flex items-center transition-colors duration-150 cursor-pointer border ${
                collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 min-h-[44px] justify-between gap-2.5'
              } ${
                activeTab === 'wheel'
                  ? 'bg-white/20 border-white/30 text-white shadow-sm font-bold'
                  : 'border-transparent text-white/85 hover:bg-white/10 hover:text-white font-medium'
              }`}
              title={language === 'km' ? 'បង្វិលឈ្មោះ' : 'Wheel Spin'}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Compass className="w-4.5 h-4.5 shrink-0" />
                {!collapsedMode && (
                  <span className="text-[13px] truncate whitespace-nowrap">
                    {language === 'km' ? 'បង្វិលឈ្មោះ' : 'Wheel Spin'}
                  </span>
                )}
              </span>

              {!collapsedMode && (
                <span className="flex items-center gap-1.5 shrink-0">
                  {pendingStudentsCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-400 text-slate-950 tabular-nums leading-none">
                      +{pendingStudentsCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-white/75 transition-transform duration-200 ${
                      isWheelMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              )}
            </button>

            {/* Nested Sub-menu Items */}
            {!collapsedMode && isWheelMenuOpen && (
              <div className="mt-1 ml-4 pl-3 border-l border-white/20 flex flex-col gap-0.5">
                {wheelSubItems.map((sub) => {
                  const SubIcon = sub.icon;
                  const isSubActive = activeTab === 'wheel' && wheelSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        onSelectTab('wheel');
                        onSelectWheelSubTab(sub.id);
                        if (isMobileDrawer) onCloseMobile();
                      }}
                      className={`w-full px-2.5 py-2 min-h-[40px] rounded-lg text-left flex items-center justify-between gap-2 text-[12px] transition-colors cursor-pointer border ${
                        isSubActive
                          ? 'bg-white/20 border-white/25 text-white font-bold'
                          : 'border-transparent text-white/80 hover:bg-white/10 hover:text-white font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate whitespace-nowrap">{sub.label}</span>
                      </span>
                      {sub.badge !== undefined && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-slate-950 tabular-nums leading-none shrink-0">
                          +{sub.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Remaining Primary Tabs */}
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  if (isMobileDrawer) onCloseMobile();
                }}
                className={`w-full rounded-xl flex items-center transition-colors duration-150 cursor-pointer border ${
                  collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 min-h-[44px] gap-3'
                } ${
                  isActive
                    ? 'bg-white/20 border-white/30 text-white shadow-sm font-bold'
                    : 'border-transparent text-white/85 hover:bg-white/10 hover:text-white font-medium'
                }`}
                title={item.label}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                {!collapsedMode && (
                  <span className="text-[13px] truncate whitespace-nowrap">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* 5. Bottom Utility Section */}
      <div
        className={`border-t border-white/15 shrink-0 flex flex-col gap-1 ${
          collapsedMode ? 'px-2.5 py-3' : 'px-3.5 py-3'
        } ${isMobileDrawer ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''}`}
      >
        {teacher && showAdminButton && teacher.isAdmin === true && onOpenAdmin && (
          <button
            type="button"
            onClick={() => {
              onOpenAdmin();
              if (isMobileDrawer) onCloseMobile();
            }}
            className={`relative w-full rounded-xl flex items-center text-amber-200 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer font-bold min-h-[44px] ${
              collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 gap-3 justify-between'
            }`}
            title={
              pendingResetRequestsCount > 0
                ? language === 'km'
                  ? `គ្រប់គ្រងគណនី (Admin) — មានសំណើប្ដូរពាក្យសម្ងាត់ ${pendingResetRequestsCount}`
                  : `Admin Accounts — ${pendingResetRequestsCount} pending password reset request(s)`
                : language === 'km'
                  ? 'គ្រប់គ្រងគណនី (Admin)'
                  : 'Admin Accounts'
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="relative shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 shrink-0" />
                {collapsedMode && pendingResetRequestsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center shadow-sm">
                    {pendingResetRequestsCount > 99 ? '99+' : pendingResetRequestsCount}
                  </span>
                )}
              </span>
              {!collapsedMode && (
                <span className="text-[13px] whitespace-nowrap truncate">
                  {language === 'km' ? 'គ្រប់គ្រងគណនី (Admin)' : 'Admin Accounts'}
                </span>
              )}
            </span>
            {!collapsedMode && pendingResetRequestsCount > 0 && (
              <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                {pendingResetRequestsCount > 99 ? '99+' : pendingResetRequestsCount}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            if (isMobileDrawer) onCloseMobile();
          }}
          className={`w-full rounded-xl flex items-center text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer font-medium ${
            collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 min-h-[44px] gap-3'
          }`}
          title={language === 'km' ? 'ការកំណត់' : 'Settings'}
        >
          <Settings className="w-4.5 h-4.5 shrink-0" />
          {!collapsedMode && (
            <span className="text-[13px] whitespace-nowrap">
              {language === 'km' ? 'ការកំណត់' : 'Settings'}
            </span>
          )}
        </button>

        {teacher && (
          <button
            type="button"
            onClick={() => {
              onLogout();
              if (isMobileDrawer) onCloseMobile();
            }}
            className={`w-full rounded-xl flex items-center text-white/85 hover:text-white hover:bg-red-500/25 transition-colors cursor-pointer font-medium ${
              collapsedMode ? 'p-2.5 justify-center' : 'px-3 py-2.5 min-h-[44px] gap-3'
            }`}
            title={language === 'km' ? 'ចាកចេញ' : 'Logout'}
          >
            <LogOut className="w-4.5 h-4.5 shrink-0" />
            {!collapsedMode && (
              <span className="text-[13px] whitespace-nowrap">
                {language === 'km' ? 'ចាកចេញ' : 'Logout'}
              </span>
            )}
          </button>
        )}

        <div
          className={`pt-1.5 select-none text-white/45 font-medium tracking-wide ${
            collapsedMode ? 'text-center text-[10px]' : 'px-3 text-[11px] flex items-center justify-between'
          }`}
          title={`EduSpin Pro • ${formatAppVersion(language)}`}
        >
          {collapsedMode ? (
            <span>v{APP_VERSION}</span>
          ) : (
            <>
              <span className="truncate">EduSpin Pro</span>
              <span className="shrink-0 tabular-nums">{formatAppVersion(language)}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Vertical Sidebar (collapsible icon-only mode) */}
      <aside
        style={sidebarGradientStyle}
        className={`hidden lg:flex flex-col shrink-0 h-full relative z-30 border-r border-white/10 shadow-lg transition-all duration-200 ease-out ${
          isCollapsed ? 'w-[76px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarBody(isCollapsed, false)}

        {/* Small Circular Collapse Toggle Button on Sidebar Border */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="absolute -right-3.5 top-7 w-7 h-7 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#255484] dark:text-sky-300 shadow-md flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer z-40"
          title={
            isCollapsed
              ? language === 'km'
                ? 'ពង្រីក Sidebar'
                : 'Expand Sidebar'
              : language === 'km'
              ? 'បង្រួម Sidebar'
              : 'Collapse Sidebar'
          }
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      <div
        className={`lg:hidden fixed inset-0 z-50 transition-opacity duration-200 ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isMobileOpen}
      >
        <div
          onClick={onCloseMobile}
          className="absolute inset-0 bg-slate-950/55"
        />
        <aside
          style={sidebarGradientStyle}
          className={`absolute inset-y-0 left-0 w-[276px] max-w-[85vw] h-full shadow-xl will-change-transform transition-transform duration-200 ease-out ${
            isMobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarBody(false, true)}
        </aside>
      </div>
    </>
  );
};

export default SidebarNavigation;
