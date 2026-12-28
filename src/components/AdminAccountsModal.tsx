import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Users,
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Check,
  X,
  Search,
  RefreshCw,
  Crown,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import type { TeacherAccount } from '../types';
import {
  AdminStatusResponse,
  AdminUserSummary,
  cloudAdminCreateUser,
  cloudAdminDeleteUser,
  cloudAdminListUsers,
  cloudAdminResetUserPassword,
  cloudAdminUpdateUserRole,
  cloudClaimAdmin,
  cloudGetAdminStatus,
} from '../lib/cloudAccountClient';

interface AdminAccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacher: TeacherAccount;
  language: 'km' | 'en';
  isDarkMode: boolean;
  onAdminClaimed: (updatedTeacher: TeacherAccount) => void;
  onShowToast?: (msg: string) => void;
}

function generateStrongPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const bytes = new Uint32Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 0xffffffff);
  }
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

const AdminAccountsModal: React.FC<AdminAccountsModalProps> = ({
  isOpen,
  onClose,
  teacher,
  language,
  isDarkMode,
  onAdminClaimed,
  onShowToast,
}) => {
  const isKm = language === 'km';
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const [accounts, setAccounts] = useState<AdminUserSummary[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');

  // Create teacher form
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [schoolName, setSchoolName] = useState(teacher.schoolName || '');
  const [subjects, setSubjects] = useState('');
  const [title, setTitle] = useState<'លោកគ្រូ' | 'អ្នកគ្រូ'>('លោកគ្រូ');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [makeAdmin, setMakeAdmin] = useState(false);
  const [creating, setCreating] = useState(false);

  const [activeView, setActiveView] = useState<'create' | 'list'>('list');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // One-time credential card shown after creating/resetting a password (never persisted)
  const [issuedCredentials, setIssuedCredentials] = useState<{
    name: string;
    username: string;
    password: string;
    copied?: boolean;
  } | null>(null);

  // Inline password reset & delete confirmation
  const [resetTarget, setResetTarget] = useState<AdminUserSummary | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminUserSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoadingStatus(true);
    setFeedback(null);
    const status = await cloudGetAdminStatus();
    setAdminStatus(status);
    setLoadingStatus(false);

    if (status?.isAdmin) {
      setLoadingUsers(true);
      const res = await cloudAdminListUsers();
      setLoadingUsers(false);
      if ("error" in res) {
        setFeedback({ type: 'error', text: res.error });
      } else {
        setAccounts(res.accounts);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      // Clear any issued plaintext password from memory whenever modal closes
      setIssuedCredentials(null);
      setResetTarget(null);
      setDeleteTarget(null);
      setPassword('');
      setFeedback(null);
      return;
    }
    setSchoolName((prev) => prev || teacher.schoolName || '');
    loadAdminData();
  }, [isOpen, teacher.schoolName, loadAdminData]);

  const handleClaimAdmin = async () => {
    setClaiming(true);
    setFeedback(null);
    const res = await cloudClaimAdmin();
    setClaiming(false);
    if ("error" in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    onAdminClaimed(res.account);
    onShowToast?.(isKm ? 'អ្នកបានក្លាយជា Admin ដោយជោគជ័យ!' : 'You are now the Admin!');
    await loadAdminData();
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreating(true);
    const pwdToSend = password;
    const res = await cloudAdminCreateUser({
      name: fullName.trim(),
      username: username.trim(),
      password: pwdToSend,
      email: email.trim() || undefined,
      schoolName: schoolName.trim() || undefined,
      subjects: subjects.trim() || undefined,
      gender: title === 'អ្នកគ្រូ' ? 'ស្រី' : 'ប្រុស',
      title,
      makeAdmin,
    });
    setCreating(false);

    if ("error" in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    setAccounts((prev) => [res.account, ...prev]);
    setIssuedCredentials({
      name: res.account.name,
      username: res.account.username,
      password: pwdToSend,
    });
    setFullName('');
    setUsername('');
    setEmail('');
    setSubjects('');
    setPassword('');
    setMakeAdmin(false);
    setFeedback({
      type: 'success',
      text: isKm
        ? `បានបង្កើតគណនី «${res.account.username}» ជោគជ័យ!`
        : `Created account "${res.account.username}" successfully!`,
    });
    onShowToast?.(
      isKm
        ? `បានបង្កើតគណនីគ្រូ ${res.account.name} រួចរាល់!`
        : `Teacher account ${res.account.name} created!`
    );
  };

  const handleCopyCredentials = async () => {
    if (!issuedCredentials) return;
    const text = isKm
      ? `EduSpin Pro\nឈ្មោះគ្រូ៖ ${issuedCredentials.name}\nUsername៖ ${issuedCredentials.username}\nPassword៖ ${issuedCredentials.password}`
      : `EduSpin Pro\nTeacher: ${issuedCredentials.name}\nUsername: ${issuedCredentials.username}\nPassword: ${issuedCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setIssuedCredentials((prev) => (prev ? { ...prev, copied: true } : null));
      setTimeout(() => {
        setIssuedCredentials((prev) => (prev ? { ...prev, copied: false } : null));
      }, 2000);
    } catch {
      setFeedback({
        type: 'error',
        text: isKm ? 'មិនអាចចម្លងបានទេ សូមចម្លងដោយដៃ។' : 'Could not copy automatically — please copy manually.',
      });
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetBusy(true);
    setFeedback(null);
    const res = await cloudAdminResetUserPassword(resetTarget.id, '');
    setResetBusy(false);
    if ("error" in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setResetTarget(null);
    setFeedback({
      type: 'success',
      text: isKm
        ? `បានផ្ញើតំណភ្ជាប់ប្ដូរលេខសម្ងាត់ទៅកាន់អ៊ីមែលរបស់ «${res.account.name}» រួចរាល់!`
        : `Password reset email sent to "${res.account.name}"!`,
    });
  };

  const handleToggleRole = async (acc: AdminUserSummary) => {
    setRoleBusyId(acc.id);
    setFeedback(null);
    const res = await cloudAdminUpdateUserRole(acc.id, !acc.isAdmin);
    setRoleBusyId(null);
    if ("error" in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
    setFeedback({
      type: 'success',
      text: res.account.isAdmin
        ? isKm
          ? `បានផ្ដល់សិទ្ធិ Admin ដល់ ${res.account.name}`
          : `Granted Admin access to ${res.account.name}`
        : isKm
          ? `បានដកសិទ្ធិ Admin ពី ${res.account.name}`
          : `Removed Admin access from ${res.account.name}`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setFeedback(null);
    const res = await cloudAdminDeleteUser(deleteTarget.id);
    setDeleteBusy(false);
    if ("error" in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setAccounts((prev) => prev.filter((a) => a.id !== deleteTarget.id && a.id !== res.deletedId));
    const removedName = deleteTarget.name;
    setDeleteTarget(null);
    setFeedback({
      type: 'success',
      text: isKm
        ? `បានលុបគណនី «${removedName}» រួចរាល់។`
        : `Deleted account "${removedName}".`,
    });
  };

  if (!isOpen) return null;

  const adminCount = accounts.filter((a) => a.isAdmin).length;
  const userCount = accounts.length - adminCount;

  const filteredAccounts = accounts.filter((acc) => {
    if (roleFilter === 'admin' && !acc.isAdmin) return false;
    if (roleFilter === 'user' && acc.isAdmin) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      acc.name.toLowerCase().includes(q) ||
      acc.username.toLowerCase().includes(q) ||
      (acc.email || '').toLowerCase().includes(q) ||
      (acc.schoolName || '').toLowerCase().includes(q) ||
      (acc.subjects || '').toLowerCase().includes(q)
    );
  });

  const formatShortDate = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString(isKm ? 'km-KH' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '';
    }
  };

  const isSelf = (acc: AdminUserSummary) =>
    acc.id.toLowerCase() === teacher.id.toLowerCase() ||
    acc.username.toLowerCase() === (teacher.username || '').toLowerCase();

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]"
      />

      <div
        className={`relative z-10 w-full max-w-3xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDarkMode
            ? 'bg-[#1e2028] border-white/10 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #255484 0%, #1E6B7B 100%)',
          }}
          className="px-5 py-4 flex items-center justify-between gap-3 text-white shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black tracking-tight truncate">
                {isKm ? 'គ្រប់គ្រងគណនីគ្រូ (Admin Panel)' : 'Admin Teacher Accounts'}
              </h2>
              <p className="text-xs text-white/80 truncate">
                {isKm
                  ? 'បង្កើតគណនីថ្មី កំណត់លេខសម្ងាត់ និងគ្រប់គ្រងសិទ្ធិគ្រូបង្រៀនលើ Cloud'
                  : 'Create teacher accounts, reset passwords, and manage roles on the Cloud'}
              </p>
              {adminStatus && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border bg-emerald-500/25 text-emerald-100 border-emerald-300/40">
                    Firebase Cloud
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/15 text-white/85 hover:text-white transition-colors cursor-pointer shrink-0"
            aria-label="Close Admin Panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loadingStatus ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#255484]" />
              <span className="text-sm font-medium">
                {isKm ? 'កំពុងពិនិត្យសិទ្ធិ Admin...' : 'Checking admin access...'}
              </span>
            </div>
          ) : !adminStatus ? (
            <div className="py-10 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {isKm
                  ? 'សូមចូលគណនី Cloud ឡើងវិញដើម្បីប្រើមុខងារ Admin។'
                  : 'Please sign in again to access Admin account management.'}
              </p>
            </div>
          ) : !adminStatus.isAdmin ? (
            adminStatus.canClaimAdmin ? (
              <div className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-[#255484] text-white flex items-center justify-center mx-auto shadow-md">
                  <Crown className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {isKm ? 'កំណត់គណនី Admin ដំបូង' : 'Set Up First Admin Account'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isKm
                      ? `មិនទាន់មានគណនី Admin នៅឡើយទេ។ ចុចប៊ូតុងខាងក្រោមដើម្បីផ្ដល់សិទ្ធិ Admin ដល់គណនី «${teacher.name}» (${teacher.username}) ហើយសិទ្ធិនេះនឹងចាក់សោភ្លាមៗមិនឱ្យអ្នកផ្សេងទាមទារបានទៀតទេ។`
                      : `No admin has been assigned yet. Claim Admin role for "${teacher.name}" (${teacher.username}). Once claimed, this setup locks permanently.`}
                  </p>
                </div>
                {feedback && (
                  <div className="text-xs font-semibold text-red-600 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                    {feedback.text}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleClaimAdmin}
                  disabled={claiming}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#255484] hover:bg-[#1E6B7B] text-white font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {claiming ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>{isKm ? 'ក្លាយជា Admin ឥឡូវនេះ' : 'Claim Admin Role'}</span>
                </button>
              </div>
            ) : (
              <div className="py-10 text-center space-y-3">
                <ShieldCheck className="w-9 h-9 text-slate-400 mx-auto" />
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {isKm ? 'គ្មានសិទ្ធិ Admin' : 'Admin Access Required'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {isKm
                    ? 'មានតែគណនី Admin ប៉ុណ្ណោះដែលអាចបង្កើត ឬគ្រប់គ្រងគណនីគ្រូផ្សេងៗបាន។'
                    : 'Only an Admin account can create or manage other teacher accounts.'}
                </p>
              </div>
            )
          ) : (
            <>
              {/* Feedback Banner */}
              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border flex items-center justify-between gap-2 ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                  }`}
                >
                  <span>{feedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setFeedback(null)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* One-Time Issued Credentials Card */}
              {issuedCredentials && (
                <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/35 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                      {isKm
                        ? 'ព័ត៌មានចូលគណនី (បង្ហាញតែម្ដង — សូមចម្លងផ្ញើឱ្យគ្រូ)'
                        : 'Login Credentials (shown once — copy and share with teacher)'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIssuedCredentials(null)}
                      className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs font-mono bg-white/80 dark:bg-slate-900/60 rounded-xl p-3 border border-emerald-200/80 dark:border-emerald-800/60">
                    <div>
                      <span className="text-slate-500">Username: </span>
                      <span className="font-bold text-slate-900 dark:text-white select-all">{issuedCredentials.username}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Password: </span>
                      <span className="font-bold text-slate-900 dark:text-white select-all">{issuedCredentials.password}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    {issuedCredentials.copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>
                      {issuedCredentials.copied
                        ? isKm
                          ? 'បានចម្លង!'
                          : 'Copied!'
                        : isKm
                          ? 'ចម្លង Username & Password'
                          : 'Copy Username & Password'}
                    </span>
                  </button>
                </div>
              )}

              {/* Switcher Tabs */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setActiveView('list')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      activeView === 'list'
                        ? 'bg-white dark:bg-slate-900 text-[#255484] dark:text-sky-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{isKm ? `បញ្ជីគ្រូ (${accounts.length})` : `Teachers (${accounts.length})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('create')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      activeView === 'create'
                        ? 'bg-[#255484] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isKm ? 'បង្កើតគណនីថ្មី' : 'Create Teacher'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={loadAdminData}
                  disabled={loadingUsers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                  <span>{isKm ? 'ផ្ទុកឡើងវិញ' : 'Refresh'}</span>
                </button>
              </div>

              {/* View 1: Create Teacher Account Form */}
              {activeView === 'create' ? (
                <form onSubmit={handleCreateAccount} className="space-y-3.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 bg-slate-50/70 dark:bg-slate-900/40">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'ងារ (Title)' : 'Title'}
                      </label>
                      <select
                        value={title}
                        onChange={(e) => setTitle(e.target.value as 'លោកគ្រូ' | 'អ្នកគ្រូ')}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      >
                        <option value="លោកគ្រូ">លោកគ្រូ (Male)</option>
                        <option value="អ្នកគ្រូ">អ្នកគ្រូ (Female)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'ឈ្មោះគ្រូបង្រៀន *' : 'Teacher Full Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isKm ? 'ឧ. សុខ វិបុល' : 'e.g. Sok Vibol'}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'ឈ្មោះគណនី (Username) *' : 'Username *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. sok.vibol"
                        autoCapitalize="none"
                        autoCorrect="off"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'អ៊ីមែល (ជម្រើស)' : 'Email (optional)'}
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="teacher@school.edu"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'សាលារៀន' : 'School Name'}
                      </label>
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder={isKm ? 'ឈ្មោះសាលារៀន' : 'School name'}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        {isKm ? 'មុខវិជ្ជាបង្រៀន' : 'Subject(s)'}
                      </label>
                      <input
                        type="text"
                        value={subjects}
                        onChange={(e) => setSubjects(e.target.value)}
                        placeholder={isKm ? 'ឧ. គណិតវិទ្យា, រូបវិទ្យា' : 'e.g. Math, Physics'}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                        {isKm ? 'លេខសម្ងាត់ (យ៉ាងតិច ៦ តួអក្សរ) *' : 'Password (min 6 chars) *'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPassword(generateStrongPassword(10));
                          setShowPassword(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E6B7B] dark:text-sky-300 hover:underline cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{isKm ? 'បង្កើតស្វ័យប្រវត្តិ' : 'Generate'}</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={makeAdmin}
                      onChange={(e) => setMakeAdmin(e.target.checked)}
                      className="rounded border-slate-300 text-[#255484] focus:ring-[#1E6B7B]"
                    />
                    <span>
                      {isKm ? 'ផ្ដល់សិទ្ធិ Admin ដល់គណនីនេះផងដែរ' : 'Grant Admin privileges to this account'}
                    </span>
                  </label>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={creating}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#255484] hover:bg-[#1E6B7B] text-white font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                      <span>{isKm ? 'បង្កើតគណនីគ្រូ' : 'Create Account'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                /* View 2: Teacher Accounts List */
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={isKm ? 'ស្វែងរកតាមឈ្មោះ Username ឬសាលារៀន...' : 'Search by name, username, or school...'}
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E6B7B]"
                      />
                    </div>
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                      {([
                        { id: 'all', label: isKm ? `ទាំងអស់ (${accounts.length})` : `All (${accounts.length})` },
                        { id: 'admin', label: `Admin (${adminCount})` },
                        { id: 'user', label: isKm ? `គ្រូ (${userCount})` : `Users (${userCount})` },
                      ] as const).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRoleFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                            roleFilter === tab.id
                              ? 'bg-white dark:bg-slate-900 text-[#255484] dark:text-sky-300 shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {loadingUsers ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isKm ? 'កំពុងទាញបញ្ជីគណនី...' : 'Loading accounts...'}</span>
                    </div>
                  ) : filteredAccounts.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-500">
                      {isKm ? 'មិនមានគណនីត្រូវនឹងការស្វែងរកទេ។' : 'No matching accounts found.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
                      {filteredAccounts.map((acc) => {
                        const self = isSelf(acc);
                        const lastLoginText = formatShortDate(acc.lastLoginAt);
                        return (
                          <div
                            key={acc.id}
                            className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {acc.name}
                                </span>
                                {acc.isAdmin ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                    <Crown className="w-2.5 h-2.5" />
                                    Admin
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                    {isKm ? 'គ្រូ (User)' : 'User'}
                                  </span>
                                )}
                                {self && (
                                  <span className="text-[10px] font-bold text-sky-600 dark:text-sky-400">
                                    {isKm ? '(អ្នក)' : '(You)'}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                                <span className="font-mono">@{acc.username}</span>
                                {acc.email && <span>• {acc.email}</span>}
                                {acc.subjects && <span>• {acc.subjects}</span>}
                                {acc.schoolName && <span>• {acc.schoolName}</span>}
                                {lastLoginText && (
                                  <span className="text-slate-400 dark:text-slate-500">
                                    • {isKm ? `ចូលចុងក្រោយ៖ ${lastLoginText}` : `Last login: ${lastLoginText}`}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(acc);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title={isKm ? 'ប្ដូរលេខសម្ងាត់' : 'Reset password'}
                              >
                                <KeyRound className="w-3.5 h-3.5 text-[#255484] dark:text-sky-300" />
                                <span className="hidden sm:inline">{isKm ? 'ប្ដូរលេខសម្ងាត់' : 'Reset'}</span>
                              </button>

                              {!self && !acc.isEnvAdmin && (
                                <>
                                  <button
                                    type="button"
                                    disabled={roleBusyId === acc.id}
                                    onClick={() => handleToggleRole(acc)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                                    title={acc.isAdmin ? (isKm ? 'ដកសិទ្ធិ Admin' : 'Remove Admin') : (isKm ? 'ផ្ដល់សិទ្ធិ Admin' : 'Make Admin')}
                                  >
                                    {roleBusyId === acc.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Crown className="w-3.5 h-3.5" />
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(acc)}
                                    className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                    title={isKm ? 'លុបគណនី' : 'Delete account'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Inline Password Reset Dialog */}
              {resetTarget && (
                <form
                  onSubmit={handleConfirmResetPassword}
                  className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-black text-slate-900 dark:text-white">
                      {isKm
                        ? `ប្ដូរលេខសម្ងាត់សម្រាប់ «${resetTarget.name}» (@${resetTarget.username})`
                        : `Reset password for "${resetTarget.name}" (@${resetTarget.username})`}
                    </div>
                    <button
                      type="button"
                      onClick={() => setResetTarget(null)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {resetTarget.email ? (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {isKm
                        ? `ប្រព័ន្ធនឹងផ្ញើតំណភ្ជាប់កំណត់លេខសម្ងាត់ថ្មីទៅកាន់អ៊ីមែល ${resetTarget.email} ។`
                        : `A password reset link will be emailed to ${resetTarget.email}.`}
                    </p>
                  ) : (
                    <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                      {isKm
                        ? 'គណនីនេះប្រើតែ Username និងមិនមានអ៊ីមែលពិតប្រាកដទេ។ សូមផ្លាស់ប្តូរលេខសម្ងាត់ផ្ទាល់ក្នុង Firebase Console → Authentication → Users ។'
                        : 'This username-only account has no real email address. Please update its password directly in Firebase Console → Authentication → Users.'}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setResetTarget(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      {isKm ? 'បិទ' : 'Close'}
                    </button>
                    {resetTarget.email && (
                      <button
                        type="submit"
                        disabled={resetBusy}
                        className="px-4 py-1.5 rounded-lg bg-[#255484] hover:bg-[#1E6B7B] text-white text-xs font-bold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                      >
                        {resetBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isKm ? 'ផ្ញើតំណភ្ជាប់ Reset' : 'Send Reset Email'}</span>
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Inline Delete Confirmation */}
              {deleteTarget && (
                <div className="rounded-2xl border border-red-200 dark:border-red-800 bg-red-50/80 dark:bg-red-950/35 p-4 space-y-3">
                  <p className="text-xs font-bold text-red-800 dark:text-red-200">
                    {isKm
                      ? `តើអ្នកប្រាកដថាចង់លុបគណនី «${deleteTarget.name}» (@${deleteTarget.username}) និងទិន្នន័យទាំងអស់របស់គាត់មែនទេ?`
                      : `Delete "${deleteTarget.name}" (@${deleteTarget.username}) and all of their isolated Cloud data?`}
                  </p>
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                    >
                      {isKm ? 'បោះបង់' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={handleConfirmDelete}
                      className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isKm ? 'លុបគណនី' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminAccountsModal;
