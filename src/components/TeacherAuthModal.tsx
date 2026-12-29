import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  User, 
  Key, 
  School, 
  BookOpen, 
  UserPlus, 
  LogIn, 
  CheckCircle, 
  Loader2, 
  Mail, 
  ArrowLeft, 
  Send,
  HelpCircle,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  Sparkles,
  Eye,
  EyeOff,
  AlertCircle
} from 'lucide-react';
import { TeacherAccount } from '../types';
import { formatAppVersionWithBrand } from '../lib/appVersion';
import { getSavedLanguage } from '../lib/translations';
import { doc } from 'firebase/firestore';
import {
  db,
  auth,
  signInWithPopup,
  GoogleAuthProvider,
  FacebookAuthProvider,
  sendPasswordResetEmail,
  safeSetDoc,
  safeGetDoc,
} from '../lib/firebase';
import {
  CloudWorkspacePayload,
  cloudLoginAccount,
  cloudOAuthSyncAccount,
  cloudRegisterAccount,
  cloudSubmitPasswordResetRequest,
  mergeTeacherProfiles,
  stripSensitiveAccountFields,
} from '../lib/cloudAccountClient';
import SovannaphumiLogo from './SovannaphumiLogo';
import MinimalLoadingOverlay from './MinimalLoadingOverlay';

interface TeacherAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (account: TeacherAccount, initialWorkspace?: CloudWorkspacePayload | null) => void;
  initialMode?: 'login' | 'register';
  fullScreen?: boolean;
  language?: 'km' | 'en';
}

// Brand SVG Icons
const GoogleIcon = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
  </svg>
);

const FacebookIcon = () => (
  <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
  </svg>
);

const TelegramIcon = () => (
  <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24">
    <path d="M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm5.562 8.161c-.18 1.897-.962 6.502-1.359 8.627-.168.9-.5 1.201-.82 1.23-.697.064-1.226-.461-1.901-.903-1.056-.692-1.653-1.123-2.678-1.799-1.185-.781-.417-1.21.258-1.911.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.139-5.062 3.345-.479.329-.913.489-1.302.481-.428-.008-1.252-.241-1.865-.44-.752-.244-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.831-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635.099-.002.321.023.465.141.119.098.152.228.166.331.016.115.023.233.003.364z"/>
  </svg>
);

const LOCAL_ACCOUNTS_KEY = 'khmer_teacher_local_accounts';

export const KNOWN_SYSTEM_ACCOUNTS: TeacherAccount[] = [];

function getLocalAccounts(): TeacherAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((a) => a && (a.username || a.id));
      }
    }
  } catch {}
  return [];
}

function saveLocalAccount(account: TeacherAccount) {
  try {
    const safeAccount = stripSensitiveAccountFields(account);
    const accounts = getLocalAccounts();
    const cleanU = safeAccount.username?.trim().toLowerCase().replace(/^@/, '');
    const cleanId = safeAccount.id?.trim().toLowerCase().replace(/^@/, '');
    const existingIndex = accounts.findIndex(a => {
      const aU = a.username?.trim().toLowerCase().replace(/^@/, '');
      const aId = a.id?.trim().toLowerCase().replace(/^@/, '');
      return (cleanU && (aU === cleanU || aId === cleanU)) ||
             (cleanId && (aU === cleanId || aId === cleanId));
    });
    if (existingIndex >= 0) {
      accounts[existingIndex] = mergeTeacherProfiles(accounts[existingIndex], safeAccount);
    } else {
      accounts.push(safeAccount);
    }
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {}
}

export default function TeacherAuthModal({
  isOpen,
  onClose,
  onLoginSuccess,
  initialMode = 'login',
  fullScreen = false,
  language,
}: TeacherAuthModalProps) {
  const activeLang: 'km' | 'en' = language || getSavedLanguage();
  const [isLoginView, setIsLoginView] = useState(initialMode === 'login');
  const [isLoading, setIsLoading] = useState(false);
  const [activeSubModal, setActiveSubModal] = useState<'none' | 'email' | 'google' | 'facebook' | 'telegram' | 'forgot_password' | 'request_admin_reset'>('none');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Forgot Password fields (Email reset & Admin reset request)
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetReqFullName, setResetReqFullName] = useState('');
  const [resetReqIdentifier, setResetReqIdentifier] = useState('');
  const [resetReqMessage, setResetReqMessage] = useState('');
  const [resetReqSubmitted, setResetReqSubmitted] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsLoginView(initialMode === 'login');
      setActiveSubModal('none');
      setForgotEmail('');
      setResetReqFullName('');
      setResetReqIdentifier('');
      setResetReqMessage('');
      setResetReqSubmitted(false);
    }
  }, [initialMode, isOpen]);

  // Standard Login fields
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<TeacherAccount[]>([]);
  const [showUsernameSuggestions, setShowUsernameSuggestions] = useState(false);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});
  const usernameDropdownRef = useRef<HTMLDivElement>(null);

  // Load non-sensitive previously used accounts on this device (no unauthenticated remote listing)
  useEffect(() => {
    if (!isOpen) {
      setShowUsernameSuggestions(false);
      return;
    }
    const localAccs = getLocalAccounts().filter(a => a && (a.username || a.id));
    setSavedAccounts(localAccs);
    setBrokenAvatarIds({});
  }, [isOpen]);

  // Close username dropdown on outside click
  useEffect(() => {
    if (!showUsernameSuggestions) return;
    const handleOutside = (e: MouseEvent) => {
      if (usernameDropdownRef.current && !usernameDropdownRef.current.contains(e.target as Node)) {
        setShowUsernameSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showUsernameSuggestions]);

  const normalizedLoginInput = loginUsername.trim().toLowerCase().replace(/^@/, '');
  const matchedLoginAccount = savedAccounts.find(acc => {
    const u = (acc.username || acc.id || '').trim().toLowerCase().replace(/^@/, '');
    return normalizedLoginInput.length > 0 && u === normalizedLoginInput;
  });
  const matchedAccountAvatar =
    matchedLoginAccount?.avatarUrl?.trim() && !brokenAvatarIds[matchedLoginAccount.id]
      ? matchedLoginAccount.avatarUrl.trim()
      : '';

  const filteredSavedAccounts = savedAccounts.filter(acc => {
    const u = (acc.username || acc.id || '').trim();
    if (!u) return false;
    if (!normalizedLoginInput) return true;
    return (
      u.toLowerCase().includes(normalizedLoginInput) ||
      (acc.name || '').toLowerCase().includes(normalizedLoginInput)
    );
  });

  // Standard Register fields
  const [regName, setRegName] = useState('');
  const [regSchool, setRegSchool] = useState('');
  const [regSubject, setRegSubject] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Email SubModal fields
  const [emailAddress, setEmailAddress] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailTeacherName, setEmailTeacherName] = useState('');
  const [emailSchoolName, setEmailSchoolName] = useState('សាលារៀនសុវណ្ណភូមិ');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Reset states on change view
  useEffect(() => {
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(false);
    setShowLoginPassword(false);
    setShowRegPassword(false);
  }, [isLoginView, activeSubModal]);

  // ----------------------- GOOGLE AUTHENTICATION -----------------------
  const handleGoogleAuth = async () => {
    setIsLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      if (user) {
        const email = user.email || '';
        const teacherData: TeacherAccount = {
          id: user.uid,
          name: user.displayName || 'លោកគ្រូ/អ្នកគ្រូ Google',
          schoolName: 'សាលារៀនសុវណ្ណភូមិ',
          username: email ? email.split('@')[0] : `google_${user.uid.slice(0, 6)}`,
          email,
          avatarUrl: user.photoURL || undefined,
          authProvider: 'google',
        };

        const synced = await cloudOAuthSyncAccount(teacherData);
        if (!synced.ok || !synced.account) {
          setErrorMsg(synced.error || 'មិនអាចភ្ជាប់គណនី Google ទៅ Firebase Cloud បានទេ សូមព្យាយាមម្ដងទៀត!');
          setIsLoading(false);
          return;
        }
        const finalTeacher = stripSensitiveAccountFields(synced.account);
        saveLocalAccount(finalTeacher);
        localStorage.setItem('logged_in_teacher', JSON.stringify(finalTeacher));
        onLoginSuccess(finalTeacher, synced.workspace);
        setSuccessMsg(`ចូលប្រើប្រាស់ជាមួយ Google Account (${email || user.displayName}) ជោគជ័យ!`);
        setTimeout(() => {
          onClose();
          setIsLoading(false);
        }, 600);
        return;
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('បានបិទផ្ទាំងចូល Google។ សូមចុចម្ដងទៀតប្រសិនបើចង់បន្ត។');
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg('Domain នេះមិនទាន់ត្រូវបានអនុញ្ញាតក្នុង Firebase Console → Authentication → Authorized domains ទេ។');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('សូមបើក Google Sign-In ក្នុង Firebase Console → Authentication → Sign-in method ជាមុនសិន។');
      } else {
        setErrorMsg(err?.message || 'មិនអាចចូលប្រើជាមួយ Google បានទេ។ សូមព្យាយាមម្ដងទៀត!');
      }
      setIsLoading(false);
    }
  };

  // ----------------------- FACEBOOK AUTHENTICATION -----------------------
  const handleFacebookAuth = async () => {
    setIsLoading(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const provider = new FacebookAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      if (user) {
        const email = user.email || '';
        const teacherData: TeacherAccount = {
          id: user.uid,
          name: user.displayName || 'លោកគ្រូ/អ្នកគ្រូ Facebook',
          schoolName: '',
          username: email ? email.split('@')[0] : `fb_${user.uid.slice(0, 6)}`,
          email,
          avatarUrl: user.photoURL || undefined,
          authProvider: 'facebook',
        };

        const synced = await cloudOAuthSyncAccount(teacherData);
        if (!synced.ok || !synced.account) {
          setErrorMsg(synced.error || 'មិនអាចភ្ជាប់គណនី Facebook ទៅ Firebase Cloud បានទេ សូមព្យាយាមម្ដងទៀត!');
          setIsLoading(false);
          return;
        }
        const finalTeacher = stripSensitiveAccountFields(synced.account);
        saveLocalAccount(finalTeacher);
        localStorage.setItem('logged_in_teacher', JSON.stringify(finalTeacher));
        onLoginSuccess(finalTeacher, synced.workspace);
        setSuccessMsg(`ចូលប្រើប្រាស់ជាមួយ Facebook (${user.displayName || email}) ជោគជ័យ!`);
        setTimeout(() => {
          onClose();
          setIsLoading(false);
        }, 600);
        return;
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('បានបិទផ្ទាំងចូល Facebook។ សូមចុចម្ដងទៀតប្រសិនបើចង់បន្ត។');
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg('សូមបើក Facebook Sign-In ក្នុង Firebase Console → Authentication → Sign-in method ជាមុនសិន។');
      } else {
        setErrorMsg(err?.message || 'មិនអាចចូលប្រើជាមួយ Facebook បានទេ។ សូមប្រើ Google ឬ Email/Username ជំនួសវិញ។');
      }
      setIsLoading(false);
    }
  };

  // ----------------------- TELEGRAM AUTHENTICATION -----------------------
  const handleTelegramAuth = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setActiveSubModal('telegram');
  };

  // ----------------------- EMAIL AUTHENTICATION -----------------------
  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailAddress.trim() || !emailPassword.trim()) {
      setErrorMsg('សូមបំពេញ អ៊ីមែល និងលេខសម្ងាត់!');
      return;
    }
    setIsLoading(true);
    setErrorMsg('');

    const cleanEmail = emailAddress.trim().toLowerCase();

    try {
      let cloudRes = await cloudLoginAccount({
        identifier: cleanEmail,
        password: emailPassword,
      });

      if (!cloudRes.ok && !isLoginView) {
        cloudRes = await cloudRegisterAccount({
          name: emailTeacherName.trim() || `លោកគ្រូ/អ្នកគ្រូ (${cleanEmail.split('@')[0]})`,
          schoolName: emailSchoolName.trim() || '',
          username: cleanEmail.split('@')[0],
          email: cleanEmail,
          password: emailPassword,
          authProvider: 'email',
        });
      }

      if (cloudRes.ok && cloudRes.account) {
        const finalTeacher = stripSensitiveAccountFields(cloudRes.account);
        saveLocalAccount(finalTeacher);
        localStorage.setItem('logged_in_teacher', JSON.stringify(finalTeacher));
        onLoginSuccess(finalTeacher, cloudRes.workspace);
        setSuccessMsg(`ចូលប្រើប្រាស់ជាមួយ Email (${cleanEmail}) ជោគជ័យ! ទិន្នន័យត្រូវបានរក្សាទុកក្នុង Firebase Cloud`);
        setTimeout(() => {
          onClose();
          setIsLoading(false);
          setActiveSubModal('none');
        }, 600);
        return;
      }

      setErrorMsg(cloudRes.error || 'មិនអាចចូលប្រើប្រាស់តាម Email បានទេ។ សូមពិនិត្យអ៊ីមែល និងលេខសម្ងាត់!');
      setIsLoading(false);
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅ Firebase Auth បានទេ។ សូមព្យាយាមម្ដងទៀត!');
      setIsLoading(false);
    }
  };

  // ----------------------- FORGOT PASSWORD -> REQUEST FROM ADMIN -----------------------
  const handleSubmitAdminResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!resetReqFullName.trim()) {
      setErrorMsg('សូមបំពេញឈ្មោះពេញរបស់អ្នក!');
      return;
    }

    setIsLoading(true);
    const res = await cloudSubmitPasswordResetRequest({
      fullName: resetReqFullName.trim(),
      identifier: resetReqIdentifier.trim(),
      message: resetReqMessage.trim(),
    });
    setIsLoading(false);

    if (!res.ok || 'error' in res) {
      setErrorMsg('error' in res ? res.error : 'មិនអាចផ្ញើសំណើបានទេ។');
      return;
    }

    setResetReqSubmitted(true);
    setSuccessMsg('បានផ្ញើសំណើទៅកាន់ Admin រួចរាល់! សូមរង់ចាំការឆ្លើយតប។');
    setResetReqFullName('');
    setResetReqIdentifier('');
    setResetReqMessage('');
  };

  // ----------------------- FORGOT PASSWORD EMAIL HANDLER -----------------------
  const handleSendEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const targetEmail = forgotEmail.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setErrorMsg('សូមបំពេញអាសយដ្ឋាន Email ឱ្យបានត្រឹមត្រូវ!');
      return;
    }

    setIsLoading(true);
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      setSuccessMsg(`បានផ្ញើតំណភ្ជាប់កំណត់លេខសម្ងាត់ឡើងវិញទៅកាន់ "${targetEmail}" រួចរាល់ហើយ! សូមពិនិត្យមើល Inbox ឬ Spam Folder របស់អ្នក។`);
      setIsLoading(false);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        setErrorMsg('មិនមានគណនីដែលបានចុះឈ្មោះជាមួយ Email នេះក្នុងប្រព័ន្ធឡើយ។');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('ទម្រង់ Email មិនត្រឹមត្រូវឡើយ។ សូមពិនិត្យឡើងវិញ!');
      } else {
        setErrorMsg(err?.message || 'មិនអាចផ្ញើតំណភ្ជាប់ Reset Password បានទេ។ សូមព្យាយាមម្ដងទៀត!');
      }
      setIsLoading(false);
    }
  };

  // ----------------------- USERNAME / PASSWORD STANDARD LOGIN -----------------------
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    if (!loginUsername.trim() || !loginPassword.trim()) {
      setErrorMsg('សូមបំពេញឈ្មោះគណនី និងលេខសម្ងាត់ឱ្យបានត្រឹមត្រូវ។');
      setIsLoading(false);
      return;
    }

    const cleanIdentifier = loginUsername.trim().replace(/^@/, '');

    try {
      const cloudRes = await cloudLoginAccount({
        identifier: cleanIdentifier,
        password: loginPassword,
      });

      if (cloudRes.ok && cloudRes.account) {
        const safeAccount = stripSensitiveAccountFields(cloudRes.account);
        saveLocalAccount(safeAccount);
        localStorage.setItem('logged_in_teacher', JSON.stringify(safeAccount));
        onLoginSuccess(safeAccount, cloudRes.workspace);
        const clsCount = cloudRes.workspace?.dataCounts?.totalClassesCount || 0;
        const stdCount = cloudRes.workspace?.dataCounts?.totalStudentsCount || 0;
        setSuccessMsg(
          clsCount > 0 || stdCount > 0
            ? `ចូលគណនីជោគជ័យ! បានស្ដារ ${clsCount} ថ្នាក់ • ${stdCount} សិស្ស ពី Firebase Cloud`
            : 'ការចូលប្រើប្រាស់ជោគជ័យ!'
        );
        setTimeout(() => {
          onClose();
          setLoginUsername('');
          setLoginPassword('');
          setIsLoading(false);
        }, 650);
        return;
      }

      setErrorMsg(cloudRes.error || 'រកមិនឃើញគណនី ឬលេខសម្ងាត់មិនត្រឹមត្រូវឡើយ។ សូមពិនិត្យម្តងទៀត!');
      setIsLoading(false);
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅ Firebase Auth បានទេ។ សូមព្យាយាមម្ដងទៀត!');
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    if (!regName.trim() || !regSchool.trim() || !regUsername.trim() || !regPassword.trim()) {
      setErrorMsg('សូមបំពេញព័ត៌មានកាតព្វកិច្ច (*) ទាំងអស់ឱ្យបានត្រឹមត្រូវ។');
      setIsLoading(false);
      return;
    }

    if (regPassword.length < 6) {
      setErrorMsg('លេខសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ!');
      setIsLoading(false);
      return;
    }

    try {
      const cloudRes = await cloudRegisterAccount({
        name: regName.trim(),
        schoolName: regSchool.trim(),
        subjects: regSubject.trim(),
        username: regUsername.trim(),
        password: regPassword,
        authProvider: 'username',
      });

      if (cloudRes.ok && cloudRes.account) {
        const safeAccount = stripSensitiveAccountFields(cloudRes.account);
        saveLocalAccount(safeAccount);
        localStorage.setItem('logged_in_teacher', JSON.stringify(safeAccount));
        safeSetDoc(doc(db, 'teachers', safeAccount.id), safeAccount).catch(() => {});

        onLoginSuccess(safeAccount, cloudRes.workspace);
        const clsCount = cloudRes.workspace?.dataCounts?.totalClassesCount || 0;
        const stdCount = cloudRes.workspace?.dataCounts?.totalStudentsCount || 0;
        setSuccessMsg(
          clsCount > 0 || stdCount > 0
            ? `បង្កើតគណនីជោគជ័យ! បានរក្សាទុកទិន្នន័យដែលមានស្រាប់ (${clsCount} ថ្នាក់ • ${stdCount} សិស្ស)`
            : 'បង្កើតគណនីគ្រូបង្រៀន និងរក្សាទុកក្នុង Firebase Cloud ជោគជ័យ!'
        );
        setTimeout(() => {
          onClose();
          setRegName('');
          setRegSchool('');
          setRegSubject('');
          setRegUsername('');
          setRegPassword('');
          setIsLoading(false);
        }, 700);
        return;
      }

      setErrorMsg(cloudRes.error || 'មិនអាចបង្កើតគណនីបានទេ។ សូមព្យាយាមម្ដងទៀត!');
      setIsLoading(false);
    } catch {
      setErrorMsg('មិនអាចបង្កើតគណនីបានទេ។ សូមព្យាយាមម្ដងទៀត!');
      setIsLoading(false);
    }
  };

  const authBodyContent = (
    <>
      {errorMsg && (
        <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-semibold flex items-start gap-2.5">
          <AlertCircle className="shrink-0 text-red-600 w-4 h-4 mt-0.5" />
          <p className="leading-relaxed">{errorMsg}</p>
        </div>
      )}

      {successMsg && (
        <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-start gap-2.5">
          <CheckCircle className="shrink-0 text-emerald-600 w-4 h-4 mt-0.5" />
          <p className="leading-relaxed">{successMsg}</p>
        </div>
      )}

              {/* ----------------------- SUB-MODAL 1: WITH EMAIL ----------------------- */}
              {activeSubModal === 'email' && (
                <form onSubmit={handleEmailAuthSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      អាសយដ្ឋាន Email *
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                      <input
                        type="email"
                        value={emailAddress}
                        onChange={(e) => setEmailAddress(e.target.value)}
                        placeholder="ឧ. teacher@school.edu.kh"
                        className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      លេខសម្ងាត់ (Password) *
                    </label>
                    <div className="relative">
                      <Key className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                      <input
                        type="password"
                        value={emailPassword}
                        onChange={(e) => setEmailPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
                        required
                      />
                    </div>
                  </div>

                  {!isLoginView && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                          ឈ្មោះគ្រូបង្រៀន (មិនបាច់បំពេញក៏បាន)
                        </label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={emailTeacherName}
                            onChange={(e) => setEmailTeacherName(e.target.value)}
                            placeholder="ឧ. លោកគ្រូ ស្ទីវ ចប"
                            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                          ឈ្មោះសាលារៀន
                        </label>
                        <div className="relative">
                          <School className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={emailSchoolName}
                            onChange={(e) => setEmailSchoolName(e.target.value)}
                            placeholder="ឧ.សាលារៀន"
                            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex justify-end pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (emailAddress) setForgotEmail(emailAddress);
                        setActiveSubModal('forgot_password');
                      }}
                      className="text-xs text-indigo-600 hover:text-indigo-800 font-bold hover:underline flex items-center gap-1"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>ភ្លេចលេខសម្ងាត់ Email?</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 active:scale-95 mt-2 disabled:opacity-50"
                  >
                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                    <span>{isLoading ? 'កំពុងភ្ជាប់អ៊ីមែល...' : 'ចូលប្រើប្រាស់ជាមួយ Email'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSubModal('none')}
                    className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 font-bold text-center"
                  >
                    ← ត្រឡប់ទៅជម្រើសដើមវិញ
                  </button>
                </form>
              )}

              {/* ----------------------- SUB-MODAL 4: TELEGRAM INFO ----------------------- */}
              {activeSubModal === 'telegram' && (
                <div className="space-y-4">
                  <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl text-xs text-sky-900 leading-relaxed space-y-2">
                    <p className="font-bold flex items-center gap-2">
                      <span className="text-[#24A1DE]"><TelegramIcon /></span>
                      <span>ការចូលតាម Telegram មិនទាន់បានបើកដំណើរការទេ</span>
                    </p>
                    <p>
                      ដើម្បីសុវត្ថិភាពគណនី សូមចូលប្រើតាម <strong>ឈ្មោះគណនី (Username)</strong>, <strong>Email</strong> ឬ <strong>Google</strong> ។
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSubModal('none')}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    ← ត្រឡប់ទៅផ្ទាំងចូលគណនីវិញ
                  </button>
                </div>
              )}

              {/* ----------------------- SUB-MODAL 5A: REQUEST PASSWORD RESET FROM ADMIN ----------------------- */}
              {activeSubModal === 'request_admin_reset' && (
                <div className="space-y-4">
                  <div className="p-3.5 bg-sky-50 border border-sky-200/80 rounded-2xl text-xs text-sky-900 font-medium leading-relaxed flex items-start gap-2.5">
                    <ShieldCheck className="w-4.5 h-4.5 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-sky-950 mb-0.5">ស្នើសុំប្ដូរពាក្យសម្ងាត់ពី Admin</p>
                      <p>បំពេញព័ត៌មានខាងក្រោម ដើម្បីផ្ញើសំណើទៅកាន់ Admin ជួយកំណត់ពាក្យសម្ងាត់ថ្មីជូនអ្នក។</p>
                    </div>
                  </div>

                  {resetReqSubmitted ? (
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3">
                      <CheckCircle className="w-9 h-9 text-emerald-600 mx-auto" />
                      <p className="text-sm font-bold text-emerald-900 leading-relaxed">
                        បានផ្ញើសំណើទៅកាន់ Admin រួចរាល់! សូមរង់ចាំការឆ្លើយតប។
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setResetReqSubmitted(false);
                          setActiveSubModal('none');
                        }}
                        className="w-full min-h-[44px] py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
                      >
                        ← ត្រឡប់ទៅផ្ទាំងចូលគណនីវិញ
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitAdminResetRequest} className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          ឈ្មោះពេញ (Full Name) *
                        </label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={resetReqFullName}
                            onChange={(e) => setResetReqFullName(e.target.value)}
                            placeholder="ឧ. លោកគ្រូ សុខ វិបុល"
                            maxLength={160}
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          ឈ្មោះអ្នកប្រើប្រាស់ / អ៊ីមែល (ប្រសិនបើចាំ)
                        </label>
                        <div className="relative">
                          <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={resetReqIdentifier}
                            onChange={(e) => setResetReqIdentifier(e.target.value)}
                            placeholder="ឧ. sok.vibol ឬ teacher@school.edu.kh"
                            autoCapitalize="none"
                            autoCorrect="off"
                            maxLength={180}
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          មូលហេតុ ឬព័ត៌មានបន្ថែម (ជម្រើស)
                        </label>
                        <textarea
                          rows={2}
                          value={resetReqMessage}
                          onChange={(e) => setResetReqMessage(e.target.value)}
                          placeholder="ឧ. ភ្លេចពាក្យសម្ងាត់ ឬសាលារៀន/លេខទំនាក់ទំនង..."
                          maxLength={500}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600 resize-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full min-h-[46px] py-3 bg-sky-600 hover:bg-sky-700 text-white rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                      >
                        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        <span>{isLoading ? 'កំពុងផ្ញើសំណើ...' : 'ផ្ញើសំណើទៅកាន់ Admin'}</span>
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveSubModal('none')}
                          className="min-h-[38px] px-2 text-xs text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
                        >
                          ← ត្រឡប់ទៅផ្ទាំងចូលគណនី
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (resetReqIdentifier.includes('@')) setForgotEmail(resetReqIdentifier);
                            setActiveSubModal('forgot_password');
                          }}
                          className="min-h-[38px] px-2 text-xs text-indigo-600 hover:text-indigo-800 font-bold hover:underline cursor-pointer"
                        >
                          Reset តាម Email?
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* ----------------------- SUB-MODAL 5B: FORGOT PASSWORD EMAIL RECOVERY ----------------------- */}
              {activeSubModal === 'forgot_password' && (
                <div className="space-y-4">
                  <form onSubmit={handleSendEmailReset} className="space-y-3.5">
                    <div className="p-3 bg-blue-50 border border-blue-100 rounded-2xl text-xs text-blue-900 font-medium leading-relaxed">
                      បញ្ចូលអាសយដ្ឋាន Email ដែលលោកគ្រូបានចុះឈ្មោះ ប្រព័ន្ធនឹងផ្ញើតំណភ្ជាប់ Reset Password ទៅកាន់ Inbox របស់អ្នក។
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                        អាសយដ្ឋាន Email *
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="ឧ. teacher@school.edu.kh"
                          className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-sm"
                          required
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full min-h-[46px] py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      <span>{isLoading ? 'កំពុងផ្ញើ...' : 'ផ្ញើតំណភ្ជាប់សង្គ្រោះលេខសម្ងាត់'}</span>
                    </button>
                  </form>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveSubModal('none')}
                      className="min-h-[38px] px-2 text-xs text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
                    >
                      ← ត្រឡប់ទៅការចូលប្រើប្រាស់វិញ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetReqSubmitted(false);
                        setActiveSubModal('request_admin_reset');
                      }}
                      className="min-h-[38px] px-2 text-xs text-sky-700 hover:text-sky-900 font-bold hover:underline cursor-pointer"
                    >
                      ស្នើសុំពី Admin →
                    </button>
                  </div>
                </div>
              )}

              {/* ----------------------- DEFAULT MAIN SOCIAL & FORM VIEW ----------------------- */}
              {activeSubModal === 'none' && (
                <>
                  {isLoginView ? (
                    /* LOGIN FORM */
                    <form onSubmit={handleLogin} className="space-y-4">
                      <div ref={usernameDropdownRef}>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          ឈ្មោះគណនី ឬ អ៊ីមែល (Username / Email) *
                        </label>
                        <div className="relative">
                          {matchedAccountAvatar ? (
                            <img
                              src={matchedAccountAvatar}
                              alt={matchedLoginAccount?.name || loginUsername}
                              referrerPolicy="no-referrer"
                              onError={() => {
                                if (matchedLoginAccount?.id) {
                                  setBrokenAvatarIds(prev => ({ ...prev, [matchedLoginAccount.id]: true }));
                                }
                              }}
                              className="absolute left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full object-cover border border-slate-200 pointer-events-none"
                            />
                          ) : (
                            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          )}
                          <input
                            type="text"
                            name="teacher-account-username"
                            autoComplete="off"
                            value={loginUsername}
                            onFocus={() => setShowUsernameSuggestions(true)}
                            onChange={(e) => {
                              setLoginUsername(e.target.value);
                              setShowUsernameSuggestions(true);
                            }}
                            placeholder="ឧ. Steve.job"
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            required
                          />

                          {/* Custom Saved Accounts Dropdown */}
                          {showUsernameSuggestions && filteredSavedAccounts.length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden max-h-56 overflow-y-auto">
                              {filteredSavedAccounts.map((acc) => {
                                const accUsername = acc.username || acc.id;
                                const hasProfileAvatar = Boolean(acc.avatarUrl?.trim() && !brokenAvatarIds[acc.id]);
                                return (
                                  <button
                                    key={acc.id || accUsername}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      setLoginUsername(accUsername);
                                      setShowUsernameSuggestions(false);
                                      setTimeout(() => {
                                        document.getElementById('login-password-input')?.focus();
                                      }, 0);
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-center gap-2.5 cursor-pointer border-b border-slate-100 last:border-b-0"
                                  >
                                    {hasProfileAvatar && (
                                      <img
                                        src={acc.avatarUrl!.trim()}
                                        alt={acc.name || accUsername}
                                        referrerPolicy="no-referrer"
                                        onError={() => setBrokenAvatarIds(prev => ({ ...prev, [acc.id]: true }))}
                                        className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-sm font-semibold text-slate-900 truncate">
                                        {accUsername}
                                      </div>
                                      {acc.name && acc.name.trim().toLowerCase() !== accUsername.trim().toLowerCase() && (
                                        <div className="text-xs text-slate-500 truncate">
                                          {acc.name}
                                        </div>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          លេខសម្ងាត់ (Password) *
                        </label>
                        <div className="relative">
                          <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            id="login-password-input"
                            type={showLoginPassword ? "text" : "password"}
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="បញ្ចូលលេខសម្ងាត់របស់អ្នក"
                            className="w-full min-h-[44px] pl-10 pr-11 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword(!showLoginPassword)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
                            title={showLoginPassword ? "លាក់លេខសម្ងាត់" : "បង្ហាញលេខសម្ងាត់"}
                            aria-label={showLoginPassword ? "Hide password" : "Show password"}
                          >
                            {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setResetReqSubmitted(false);
                              if (loginUsername.trim()) setResetReqIdentifier(loginUsername.trim());
                              if (matchedLoginAccount?.name) setResetReqFullName(matchedLoginAccount.name);
                              setActiveSubModal('request_admin_reset');
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[34px] px-1 text-xs text-sky-700 hover:text-sky-900 font-bold hover:underline cursor-pointer transition-colors"
                          >
                            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>ភ្លេចពាក្យសម្ងាត់? ស្នើសុំពី Admin</span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="relative overflow-hidden w-full min-h-[46px] py-3 px-6 rounded-xl font-semibold text-sm text-white bg-gradient-to-b from-sky-400/80 via-cyan-500/85 to-sky-600/90 hover:from-sky-400/90 hover:via-cyan-500/95 hover:to-sky-700/95 backdrop-blur-md border border-white/60 ring-1 ring-sky-400/40 shadow-[0_8px_24px_-6px_rgba(14,165,233,0.5),inset_0_1.5px_1px_rgba(255,255,255,0.75),inset_0_-2px_6px_rgba(3,105,161,0.28)] before:content-[''] before:absolute before:inset-x-1 before:top-0.5 before:h-[46%] before:rounded-t-lg before:bg-gradient-to-b before:from-white/50 before:to-transparent before:pointer-events-none transition-all flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                      >
                        {isLoading ? <Loader2 className="relative z-10 w-4 h-4 animate-spin drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]" /> : <LogIn className="relative z-10 w-4 h-4 drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]" />}
                        <span className="relative z-10 drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]">{isLoading ? 'កំពុងភ្ជាប់ទៅប្រព័ន្ធ...' : 'ចូលប្រើប្រាស់គណនី (Sign In)'}</span>
                      </button>
                    </form>
                  ) : (
                    /* REGISTER FORM */
                    <form onSubmit={handleRegister} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          ឈ្មោះគ្រូបង្រៀន (Full Name) *
                        </label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            placeholder="ឧ. លោកគ្រូ ស្ទីវ ចប"
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          ឈ្មោះសាលារៀន (School Name) *
                        </label>
                        <div className="relative">
                          <School className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={regSchool}
                            onChange={(e) => setRegSchool(e.target.value)}
                            placeholder="ឧ.សាលារៀន"
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            មុខវិជ្ជា / ឯកទេស
                          </label>
                          <div className="relative">
                            <BookOpen className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                            <input
                              type="text"
                              value={regSubject}
                              onChange={(e) => setRegSubject(e.target.value)}
                              placeholder="ឧ. រូបវិទ្យា"
                              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            ឈ្មោះគណនី (Username) *
                          </label>
                          <div className="relative">
                            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                            <input
                              type="text"
                              value={regUsername}
                              onChange={(e) => setRegUsername(e.target.value)}
                              placeholder="ឧ. steve_123"
                              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                              required
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          លេខសម្ងាត់ (Password) *
                        </label>
                        <div className="relative">
                          <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                          <input
                            type={showRegPassword ? "text" : "password"}
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="យ៉ាងតិច ៦ តួអក្សរ"
                            className="w-full min-h-[44px] pl-10 pr-11 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-colors"
                            required
                            minLength={6}
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword(!showRegPassword)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
                            title={showRegPassword ? "លាក់លេខសម្ងាត់" : "បង្ហាញលេខសម្ងាត់"}
                            aria-label={showRegPassword ? "Hide password" : "Show password"}
                          >
                            {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="relative overflow-hidden w-full min-h-[46px] py-3 px-6 rounded-xl font-semibold text-sm text-white bg-gradient-to-b from-sky-400/80 via-cyan-500/85 to-sky-600/90 hover:from-sky-400/90 hover:via-cyan-500/95 hover:to-sky-700/95 backdrop-blur-md border border-white/60 ring-1 ring-sky-400/40 shadow-[0_8px_24px_-6px_rgba(14,165,233,0.5),inset_0_1.5px_1px_rgba(255,255,255,0.75),inset_0_-2px_6px_rgba(3,105,161,0.28)] before:content-[''] before:absolute before:inset-x-1 before:top-0.5 before:h-[46%] before:rounded-t-lg before:bg-gradient-to-b before:from-white/50 before:to-transparent before:pointer-events-none transition-all flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                      >
                        {isLoading ? <Loader2 className="relative z-10 w-4 h-4 animate-spin drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]" /> : <UserPlus className="relative z-10 w-4 h-4 drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]" />}
                        <span className="relative z-10 drop-shadow-[0_1px_1px_rgba(3,105,161,0.45)]">{isLoading ? 'កំពុងបង្កើតគណនី...' : 'បង្កើតគណនីគ្រូ និងចូលប្រើ (Sign Up)'}</span>
                      </button>
                    </form>
                  )}

                  {/* Hairline Divider & Quick Auth Providers */}
                  <div className="relative flex items-center justify-center my-6">
                    <div className="border-t border-slate-200 w-full" />
                    <span className="bg-white px-3 text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
                      ឬ បន្តជាមួយគណនីផ្សេងទៀត
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleGoogleAuth}
                      disabled={isLoading}
                      className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs transition-colors active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <GoogleIcon />
                      <span>Google</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSubModal('email')}
                      disabled={isLoading}
                      className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs transition-colors active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Mail className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>Email</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleFacebookAuth}
                      disabled={isLoading}
                      className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs transition-colors active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <span className="text-[#1877F2]"><FacebookIcon /></span>
                      <span>Facebook</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTelegramAuth}
                      disabled={isLoading}
                      className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl font-semibold text-xs transition-colors active:scale-[0.99] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <span className="text-[#24A1DE]"><TelegramIcon /></span>
                      <span>Telegram</span>
                    </button>
                  </div>
                </>
              )}
    </>
  );

  // =========================================================================
  // FULL-SCREEN PRO WEB APP GATE (SHOWN IMMEDIATELY ON LAUNCH UNTIL SIGNED IN)
  // =========================================================================
  if (fullScreen) {
    if (!isOpen) return null;

    return (
      <div
        className="min-h-screen min-h-[100dvh] w-full bg-white text-slate-900 grid grid-cols-1 lg:grid-cols-12"
        style={{ fontFamily: "'Times New Roman', 'Tinos', Times, 'Battambang', serif" }}
      >
        <MinimalLoadingOverlay variant="overlay" active={isLoading} />
        {/* Left Visual Showcase Panel (Desktop) */}
        <section className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-[#0B1220] text-white flex-col justify-between p-12 xl:p-16">
          {/* School Campus Background Photograph with Fallback Gradient */}
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B1220] via-[#111C31] to-[#090F1C]" />
          {!heroImgFailed && (
            <picture>
              <source srcSet="/assets/aistudio/campus_hero_opt.webp" type="image/webp" />
              <img
                src="/assets/aistudio/campus_hero_opt.jpg"
                alt="School campus courtyard"
                loading="lazy"
                decoding="async"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
              />
            </picture>
          )}
          {/* Balanced Contrast Scrim (preserves vibrant campus photo while keeping text legible) */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#080D18]/90 via-[#0B1220]/60 to-[#0B1220]/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#080D18]/55 via-[#0B1220]/20 to-transparent" />

          {/* Top Brand Lockup (Preserved original Plus Jakarta Sans + Kantumruy Pro font) */}
          <div
            className="relative z-10 flex items-center gap-3.5"
            style={{ fontFamily: "'Plus Jakarta Sans', 'Kantumruy Pro', 'Noto Sans Khmer', sans-serif" }}
          >
            <SovannaphumiLogo className="w-11 h-11 rounded-xl shrink-0" alt="EduSpin Pro" />
            <div>
              <div className="text-xl font-bold tracking-tight text-white leading-none">
                EduSpin Pro
              </div>
              <div className="text-xs text-slate-300 font-medium mt-1">
                ប្រព័ន្ធគ្រប់គ្រងថ្នាក់រៀនឌីជីថល
              </div>
            </div>
          </div>

          {/* Editorial Headline & Capability Index */}
          <div className="relative z-10 max-w-xl space-y-8 my-auto py-8">
            <div className="space-y-4">
              <h1
                className="text-3xl xl:text-[2.65rem] font-bold tracking-tight text-white leading-[1.35]"
                style={{ textWrap: 'balance' } as React.CSSProperties}
              >
                វេទិកាបង្រៀនឆ្លាតវៃ សម្រាប់គ្រូបង្រៀនសម័យថ្មី
              </h1>
              <p className="text-[15.5px] text-slate-200/90 leading-relaxed max-w-lg">
                គ្រប់គ្រងថ្នាក់រៀន បង្វិលឈ្មោះសិស្ស បង្កើតវិញ្ញាសា ហ្គេមសិក្សាផ្ទាល់តាម QR Code និងរក្សាទុកទិន្នន័យគ្រប់យ៉ាងដោយស្វ័យប្រវត្តិលើ Firebase Cloud ។
              </p>
            </div>

            <div className="space-y-4 pt-1">
              <div className="flex items-baseline gap-4">
                <span className="text-sm font-bold tabular-nums text-amber-300/90 shrink-0">01.</span>
                <h3 className="text-[15px] font-bold text-white">រក្សាទុកទិន្នន័យស្វ័យប្រវត្តិលើ Firebase Cloud</h3>
              </div>
              <div className="flex items-baseline gap-4">
                <span className="text-sm font-bold tabular-nums text-amber-300/90 shrink-0">02.</span>
                <h3 className="text-[15px] font-bold text-white">ហ្គេមសិក្សា Real-Time តាម QR Code</h3>
              </div>
              <div className="flex items-baseline gap-4">
                <span className="text-sm font-bold tabular-nums text-amber-300/90 shrink-0">03.</span>
                <h3 className="text-[15px] font-bold text-white">ឧបករណ៍បង្រៀនពេញលេញក្នុងកន្លែងតែមួយ</h3>
              </div>
            </div>
          </div>

          {/* Quiet Editorial Footer */}
          <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
            <span>
              <span style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>EduSpin Pro</span> · សម្រាប់គ្រូបង្រៀន និងសាលារៀន
            </span>
            <span>Firebase Cloud Sync</span>
          </div>
        </section>

        {/* Right Full-Height Auth Workspace */}
        <section className="auth-form-kantumruy-latin col-span-12 lg:col-span-6 xl:col-span-5 flex flex-col min-h-screen min-h-[100dvh] bg-white">
          {/* Compact Mobile / Tablet Brand Header (Preserved original Plus Jakarta Sans + Kantumruy Pro font) */}
          <div
            className="lg:hidden flex items-center justify-between px-5 sm:px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 border-b border-slate-200 bg-white"
            style={{ fontFamily: "'Plus Jakarta Sans', 'Kantumruy Pro', 'Noto Sans Khmer', sans-serif" }}
          >
            <div className="flex items-center gap-3">
              <SovannaphumiLogo className="w-9 h-9 rounded-xl shrink-0" alt="EduSpin Pro" />
              <div>
                <div className="text-base font-bold tracking-tight text-slate-900 leading-none">
                  EduSpin Pro
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  ប្រព័ន្ធគ្រប់គ្រងថ្នាក់រៀនឌីជីថល
                </div>
              </div>
            </div>
          </div>

          {/* Main Auth Form Container (uses my-auto so tabs never clip on shorter screens) */}
          <div className="flex-1 flex flex-col px-6 py-6 sm:px-10 lg:px-12 xl:px-16 overflow-y-auto">
            <div className="w-full max-w-[440px] mx-auto my-auto">
              {activeSubModal === 'none' ? (
                <>
                  {/* Interactive Segmented Mode Switcher */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-7">
                    <button
                      type="button"
                      onClick={() => {
                        setIsLoginView(true);
                        setErrorMsg('');
                        setSuccessMsg('');
                      }}
                      className={`min-h-[40px] py-2 px-3 rounded-lg text-xs sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        isLoginView
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ចូលគណនី (Sign In)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsLoginView(false);
                        setErrorMsg('');
                        setSuccessMsg('');
                      }}
                      className={`min-h-[40px] py-2 px-3 rounded-lg text-xs sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        !isLoginView
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      បង្កើតគណនី (Sign Up)
                    </button>
                  </div>

                  {/* Crisp Section Heading */}
                  <div className="mb-6">
                    <h2
                      className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 leading-snug"
                      style={{ textWrap: 'balance' } as React.CSSProperties}
                    >
                      {isLoginView ? 'សូមស្វាគមន៍ត្រឡប់មកវិញ' : 'បង្កើតគណនីគ្រូបង្រៀនថ្មី'}
                    </h2>
                    <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                      {isLoginView
                        ? 'ចូលគណនីគ្រូរបស់អ្នក ដើម្បីចូលទៅកាន់ផ្ទាំងគ្រប់គ្រងថ្នាក់រៀន។'
                        : 'ចុះឈ្មោះគណនីថ្មី ដើម្បីរក្សាទុកថ្នាក់រៀន សិស្ស និងវិញ្ញាសាលើ Cloud ។'}
                    </p>
                  </div>
                </>
              ) : (
                <div className="mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSubModal('none');
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-3 cursor-pointer transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>ត្រឡប់ទៅផ្ទាំងចូលគណនីវិញ</span>
                  </button>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                    {activeSubModal === 'email' && 'ចូល / ចុះឈ្មោះជាមួយ Email'}
                    {activeSubModal === 'google' && 'ចូលប្រើប្រាស់ជាមួយ Google'}
                    {activeSubModal === 'facebook' && 'ចូលប្រើប្រាស់ជាមួយ Facebook'}
                    {activeSubModal === 'telegram' && 'ចូលប្រើប្រាស់ជាមួយ Telegram'}
                    {activeSubModal === 'forgot_password' && 'សង្គ្រោះលេខសម្ងាត់គ្រូបង្រៀន'}
                  </h2>
                </div>
              )}

              {authBodyContent}
            </div>
          </div>

          {/* Quiet Footer */}
          <div className="px-6 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-100 text-center text-xs font-medium text-slate-400 tabular-nums">
            {formatAppVersionWithBrand(activeLang)}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // MODAL MODE FALLBACK (WHEN INVOKED AS AN OVERLAY)
  // =========================================================================
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <MinimalLoadingOverlay variant="overlay" active={isLoading} />
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 12 }}
            className="auth-form-kantumruy-latin relative bg-white text-slate-900 w-full max-w-md max-h-[92vh] rounded-2xl overflow-hidden shadow-2xl border border-slate-200 z-10 flex flex-col"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                {activeSubModal !== 'none' && (
                  <button
                    type="button"
                    onClick={() => setActiveSubModal('none')}
                    className="p-1 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <h2 className="text-base font-bold">
                  {activeSubModal === 'email' && 'ចូល / ចុះឈ្មោះជាមួយ Email'}
                  {activeSubModal === 'google' && 'ចូលប្រើប្រាស់ជាមួយ Google'}
                  {activeSubModal === 'facebook' && 'ចូលប្រើប្រាស់ជាមួយ Facebook'}
                  {activeSubModal === 'telegram' && 'ចូលប្រើប្រាស់ជាមួយ Telegram'}
                  {activeSubModal === 'forgot_password' && 'សង្គ្រោះលេខសម្ងាត់'}
                  {activeSubModal === 'none' && (isLoginView ? 'ចូលគណនីគ្រូ (Sign In)' : 'បង្កើតគណនីគ្រូ (Sign Up)')}
                </h2>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-white/10 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
                id="close-auth-modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {activeSubModal === 'none' && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
                  <button
                    type="button"
                    onClick={() => setIsLoginView(true)}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isLoginView ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    ចូលគណនី (Sign In)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsLoginView(false)}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      !isLoginView ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    បង្កើតគណនី (Sign Up)
                  </button>
                </div>
              )}
              {authBodyContent}
            </div>

            <div className="px-6 py-2.5 border-t border-slate-100 bg-slate-50/70 text-center text-[11px] font-medium text-slate-400 tabular-nums">
              {formatAppVersionWithBrand(activeLang)}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
