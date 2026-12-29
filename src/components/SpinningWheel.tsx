import React, { useState, useEffect, useRef } from 'react';
import { motion, useAnimation, AnimatePresence } from 'motion/react';
import { RotateCcw, Shuffle, Plus, Play, UserPlus, X, Sparkles, Users, UserCheck, Star, Check } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Student } from '../types';
import StudentListCallingModal from './StudentListCallingModal';
import { getCurrentDateScoreSlot, getStudentCurrentWeekActivityScore } from '../lib/scoreUtils';
import { playTickSound, playWinnerSound } from '../lib/soundUtils';
import { useLanguage } from '../context/LanguageContext';
import { cleanDisplayStudentName, parseBulkStudentText, truncateKhmerSafe } from '../lib/studentNameParser';
import {
  WheelGender,
  getVisibleWheelStudents,
  resolveStudentGender,
  selectNextWheelStudent,
} from '../lib/wheelSelectionUtils';

interface SpinningWheelProps {
  students: Student[];
  pickedIds: string[];
  manualCalledIds?: string[];
  scoredInRoundIds?: string[];
  secondChanceUsedIds?: string[];
  onMarkSecondChanceUsed?: (studentId: string) => void;
  lastCalledGender?: WheelGender;
  onSetLastCalledGender?: (gender: WheelGender) => void;
  removeCalledMode?: boolean;
  onToggleRemoveCalledMode?: (enabled: boolean) => void;
  onResetRound?: () => void;
  onShowToast?: (message: string) => void;
  onSetPickedIds: React.Dispatch<React.SetStateAction<string[]>>;
  onToggleManualCall?: (studentId: string) => void;
  onSelectStudent: (student: Student) => void;
  onWheelPickStudent?: (student: Student) => void;
  onAwardActivityPoints?: (studentId: string, points: number) => void;
  onSetExactActivityScore?: (studentId: string, exactScore: number) => void;
  selectedStudent: Student | null;
  onAddStudent: (name: string) => void;
  onBulkAddStudents?: (list: { name: string; gender: 'ប្រុស' | 'ស្រី'; status: 'ឆ្នើម' | 'សកម្ម' | 'កំពុងរីកចម្រើន' | 'គួរឲ្យបារម្ភ' }[]) => void;
  showBulkInput: boolean;
  setShowBulkInput: (val: boolean) => void;
  isDarkMode?: boolean;
  className?: string;
  displayMode?: 'profile' | 'emoji';
  onToggleDisplayMode?: (mode: 'profile' | 'emoji') => void;
  compact?: boolean;
}

const PALETTE = [
  '#0284c7', // Saturated Blue -> white text
  '#4f46e5', // Deep Indigo -> white text
  '#db2777', // Vivid Rose/Pink -> white text
  '#047857', // Deep Emerald Green -> white text
  '#fbbf24', // Bright Yellow/Gold -> dark charcoal text
  '#7c3aed', // Rich Purple -> white text
  '#fb923c', // Bright Light Orange -> dark charcoal text
  '#dc2626', // Vivid Red -> white text
];
const SLICE_TEXT_COLORS = [
  '#FFFFFF',
  '#FFFFFF',
  '#FFFFFF',
  '#FFFFFF',
  '#111827',
  '#FFFFFF',
  '#111827',
  '#FFFFFF',
];
const WHEEL_FONT_STACK = "'Kantumruy Pro', 'Battambang', 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif";
const WINNER_EMOJIS = ['🎉', '🥳', '🌟', '🏆', '👑', '😎', '🚀', '🤩', '🎯', '✨', '👏', '🔥', '🌈', '💯', '🎖️', '🦸‍♂️', '🦸‍♀️'];

export default function SpinningWheel({
  students,
  pickedIds,
  manualCalledIds = [],
  scoredInRoundIds: propScoredInRoundIds,
  secondChanceUsedIds: propSecondChanceUsedIds,
  onMarkSecondChanceUsed: propOnMarkSecondChanceUsed,
  lastCalledGender: propLastCalledGender,
  onSetLastCalledGender: propOnSetLastCalledGender,
  removeCalledMode: propRemoveCalledMode,
  onToggleRemoveCalledMode: propOnToggleRemoveCalledMode,
  onResetRound,
  onShowToast,
  onSetPickedIds,
  onToggleManualCall,
  onSelectStudent,
  onWheelPickStudent,
  onAwardActivityPoints,
  onSetExactActivityScore,
  selectedStudent,
  onAddStudent,
  onBulkAddStudents,
  showBulkInput,
  setShowBulkInput,
  isDarkMode = false,
  className = 'ថ្នាក់រៀន',
  displayMode: propDisplayMode,
  onToggleDisplayMode: propOnToggleDisplayMode,
  compact = false,
}: SpinningWheelProps) {
  const { language, t } = useLanguage();
  const [rotationDegrees, setRotationDegrees] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [needleColor, setNeedleColor] = useState('#ff4949');
  const [winnerStudent, setWinnerStudent] = useState<Student | null>(null);
  const [showWinnerModal, setShowWinnerModal] = useState(false);
  const [showStudentListModal, setShowStudentListModal] = useState(false);
  const [randomEmoji, setRandomEmoji] = useState('🎉');
  const [localToastMsg, setLocalToastMsg] = useState<string | null>(null);

  // Use prop if provided, otherwise local state
  const [localDisplayMode, setLocalDisplayMode] = useState<'profile' | 'emoji'>('profile');
  const displayMode = propDisplayMode ?? localDisplayMode;
  const setDisplayMode = propOnToggleDisplayMode ?? setLocalDisplayMode;

  const [localRemoveCalledMode, setLocalRemoveCalledMode] = useState<boolean>(false);
  const removeCalledMode = propRemoveCalledMode ?? localRemoveCalledMode;
  const setRemoveCalledMode = propOnToggleRemoveCalledMode ?? setLocalRemoveCalledMode;

  const [toggleToast, setToggleToast] = useState<{ text: string; isOn: boolean } | null>(null);
  const toggleToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toggleToastTimerRef.current !== null) {
        window.clearTimeout(toggleToastTimerRef.current);
      }
    };
  }, []);

  const handleToggleRemoveCalledMode = () => {
    const next = !removeCalledMode;
    setRemoveCalledMode(next);
    if (toggleToastTimerRef.current !== null) {
      window.clearTimeout(toggleToastTimerRef.current);
    }
    setToggleToast({
      text: next ? 'បានបើក៖ លាក់ឈ្មោះបានហៅ' : 'បានបិទ៖ បង្ហាញឈ្មោះទាំងអស់',
      isOn: next,
    });
    toggleToastTimerRef.current = window.setTimeout(() => {
      setToggleToast(null);
      toggleToastTimerRef.current = null;
    }, 3000);
  };

  const [localScoredInRoundIds, setLocalScoredInRoundIds] = useState<string[]>([]);
  const scoredInRoundIds = propScoredInRoundIds ?? localScoredInRoundIds;

  const [localSecondChanceUsedIds, setLocalSecondChanceUsedIds] = useState<string[]>([]);
  const secondChanceUsedIds = propSecondChanceUsedIds ?? localSecondChanceUsedIds;

  const [localLastCalledGender, setLocalLastCalledGender] = useState<WheelGender>(null);
  const lastCalledGender = propLastCalledGender !== undefined ? propLastCalledGender : localLastCalledGender;

  const setLastCalledGender = (gender: WheelGender) => {
    if (propOnSetLastCalledGender) {
      propOnSetLastCalledGender(gender);
    } else {
      setLocalLastCalledGender(gender);
    }
  };

  const markSecondChanceUsed = (studentId: string) => {
    if (propOnMarkSecondChanceUsed) {
      propOnMarkSecondChanceUsed(studentId);
    } else {
      setLocalSecondChanceUsedIds((prev) => (prev.includes(studentId) ? prev : [...prev, studentId]));
    }
  };

  const notifyRoundToast = (message: string) => {
    if (onShowToast) {
      onShowToast(message);
    } else {
      setLocalToastMsg(message);
      window.setTimeout(() => setLocalToastMsg((prev) => (prev === message ? null : prev)), 2600);
    }
  };

  const controls = useAnimation();
  const [bulkText, setBulkText] = useState('');
  const wheelContainerRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastSegment = useRef<number>(-1);

  // Visible wheel slices (Mode OFF: all students; Mode ON: hides called + scored students only)
  const wheelStudents = React.useMemo(
    () =>
      getVisibleWheelStudents(
        students,
        pickedIds,
        manualCalledIds,
        scoredInRoundIds,
        removeCalledMode
      ),
    [students, pickedIds, manualCalledIds, scoredInRoundIds, removeCalledMode]
  );

  // Auto-reset round if Mode ON hid the final remaining eligible student (after winner modal closes)
  useEffect(() => {
    if (
      removeCalledMode &&
      students.length > 0 &&
      wheelStudents.length === 0 &&
      !isSpinning &&
      !showWinnerModal
    ) {
      if (onResetRound) {
        onResetRound();
      } else {
        onSetPickedIds([]);
        setLocalScoredInRoundIds([]);
        setLocalSecondChanceUsedIds([]);
        setLocalLastCalledGender(null);
      }
      notifyRoundToast(language === 'km' ? 'ចាប់ផ្ដើមជុំថ្មី!' : 'Starting a new round!');
    }
  }, [removeCalledMode, students.length, wheelStudents.length, isSpinning, showWinnerModal]);

  // Listen to live rotation transformations:
  // 1. Changes needle color to match current active sector at the pointer (12 o'clock)
  // 2. Plays a crisp tick sound whenever transitioning over a slice segment kâm
  useEffect(() => {
    if (!isSpinning) return;

    let active = true;
    lastSegment.current = -1; // reset tracking

    const updateRotationEffects = () => {
      if (!active || !wheelRef.current) return;

      const el = wheelRef.current;
      const st = window.getComputedStyle(el, null);
      const tr = st.getPropertyValue("transform") || st.getPropertyValue("-webkit-transform");

      if (tr && tr !== "none") {
        const values = tr.split('(')[1].split(')')[0].split(',');
        const a = parseFloat(values[0]);
        const b = parseFloat(values[1]);
        let angle = Math.atan2(b, a) * (180 / Math.PI);
        if (angle < 0) angle += 360;

        const N = wheelStudents.length || students.length || 6;
        const sectorAngle = 360 / N;
        // Pointer is static at the very top (270 degrees in CSS angle/rotation coordinates)
        const localAngle = (270 - angle + 360) % 360;
        const currentIdx = Math.floor(localAngle / sectorAngle) % N;
        const currentColor = PALETTE[currentIdx % PALETTE.length];
        if (currentColor) {
          setNeedleColor(currentColor);
        }

        // Sector ticking audio trigger!
        if (currentIdx !== lastSegment.current) {
          playTickSound();
          lastSegment.current = currentIdx;
        }
      }

      requestAnimationFrame(updateRotationEffects);
    };

    updateRotationEffects();
    return () => {
      active = false;
    };
  }, [isSpinning, wheelStudents.length, students.length]);

  const triggerFireworks = () => {
    const duration = 2.5 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 35, spread: 360, ticks: 75, zIndex: 9999 };

    const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;

    const intervalId = setInterval(() => {
      const timeLeft = animationEnd - Date.now();
      if (timeLeft <= 0) {
        return clearInterval(intervalId);
      }
      const particleCount = 60 * (timeLeft / duration);
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.12, 0.35), y: Math.random() - 0.2 } });
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.65, 0.88), y: Math.random() - 0.2 } });
    }, 250);
  };

  const executeSpin = async (excludeId?: string) => {
    if (students.length === 0 || isSpinning) return;

    setShowWinnerModal(false);
    setIsSpinning(true);

    if (excludeId) {
      onSetPickedIds(prev => prev.filter(id => id !== excludeId));
    }

    const { chosenStudent, didResetRound, wasSecondChance, nextVisibleStudents } =
      selectNextWheelStudent({
        students,
        pickedIds,
        manualCalledIds,
        scoredInRoundIds,
        secondChanceUsedIds,
        removeCalledMode,
        lastCalledGender,
        excludeId,
      });

    if (!chosenStudent) {
      setIsSpinning(false);
      return;
    }

    if (didResetRound) {
      if (onResetRound) {
        onResetRound();
      } else {
        onSetPickedIds([]);
        setLocalScoredInRoundIds([]);
        setLocalSecondChanceUsedIds([]);
        setLocalLastCalledGender(null);
      }
      notifyRoundToast(language === 'km' ? 'ចាប់ផ្ដើមជុំថ្មី!' : 'Starting a new round!');
    }

    const spinSliceList = nextVisibleStudents.length > 0 ? nextVisibleStudents : students;
    const rawIdx = spinSliceList.findIndex((s) => s.id === chosenStudent.id);
    const chosenIndex = rawIdx >= 0 ? rawIdx : 0;

    const N = spinSliceList.length;
    const sectorSize = 360 / N;
    // Target angle of chosen index center:
    const sectorCenterAngle = (chosenIndex + 0.5) * sectorSize;

    // target landing rotation aligns chosen student centered at top (270 degrees)
    const targetAngle = ((360 - sectorCenterAngle + 270) % 360 + 360) % 360;
    const currentMod = ((rotationDegrees % 360) + 360) % 360;
    const forwardDelta = ((targetAngle - currentMod) % 360 + 360) % 360;
    const additionalSpins = 360 * 6; // 6 full aesthetic spins
    const finalRotation = rotationDegrees + additionalSpins + forwardDelta;

    setRotationDegrees(finalRotation);

    await controls.start({
      rotate: finalRotation,
      transition: { duration: 4.2, ease: [0.15, 0.85, 0.35, 1] } 
    });

    // Finished spinning
    setIsSpinning(false);
    onSelectStudent(chosenStudent);
    if (onWheelPickStudent) {
      onWheelPickStudent(chosenStudent);
    }

    const chosenGender = resolveStudentGender(chosenStudent);
    if (chosenGender) {
      setLastCalledGender(chosenGender);
    }

    if (wasSecondChance) {
      markSecondChanceUsed(chosenStudent.id);
    }

    onSetPickedIds(prev => {
      const base = didResetRound ? [] : prev;
      if (base.includes(chosenStudent.id)) return base;
      return [...base, chosenStudent.id];
    });

    // Keep final needle color completely synced to correct chosen student sector
    const winningColor = PALETTE[chosenIndex % PALETTE.length];
    setNeedleColor(winningColor);

    // Play real audio!
    playWinnerSound();

    // Fire continuous fireworks confetti
    triggerFireworks();

    // Set winner and show popup
    const pickedEmoji = chosenStudent.emoji || WINNER_EMOJIS[Math.floor(Math.random() * WINNER_EMOJIS.length)];
    setRandomEmoji(pickedEmoji);
    setWinnerStudent(chosenStudent);
    setShowWinnerModal(true);
  };

  const handleSpin = () => executeSpin();

  const handleResetPicked = () => {
    if (onResetRound) {
      onResetRound();
    } else {
      onSetPickedIds([]);
      setLocalScoredInRoundIds([]);
      setLocalSecondChanceUsedIds([]);
      setLocalLastCalledGender(null);
    }
    controls.set({ rotate: 0 });
    setRotationDegrees(0);
    setNeedleColor('#ff4949');
    setShowWinnerModal(false);
    setWinnerStudent(null);
  };

  const handleRepick = () => {
    const exclude = winnerStudent?.id;
    setShowWinnerModal(false);
    setTimeout(() => {
      executeSpin(exclude);
    }, 120);
  };

  const handleCallNext = () => {
    setShowWinnerModal(false);
    setTimeout(() => {
      executeSpin();
    }, 120);
  };

  const handleShuffle = () => {
    handleResetPicked();
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkText.trim()) {
      const parsed = parseBulkStudentText(bulkText);
      if (parsed.length > 0) {
        if (onBulkAddStudents) {
          onBulkAddStudents(
            parsed.map((item) => ({
              name: item.name,
              gender: item.gender,
              status: item.status,
            }))
          );
        } else {
          parsed.forEach((item) => onAddStudent(`${item.name}\t${item.gender}`));
        }
      }
      setBulkText('');
      setShowBulkInput(false);
    }
  };

  // Render razor-sharp Retina/HiDPI Canvas wheel with dynamic outer-arc Khmer typography
  useEffect(() => {
    const canvas = canvasRef.current;
    const wheelEl = wheelRef.current;
    const outerEl = wheelContainerRef.current;
    if (!canvas || !wheelEl) return;

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isSafariEngine = /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(ua);
    const isIPadOrIOS =
      /iPad|iPhone|iPod/i.test(ua) ||
      (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isWebKitSafari = isSafariEngine || isIPadOrIOS;

    const drawWheel = () => {
      // clientWidth/clientHeight are invariant to CSS rotate transforms and match the inner logical box
      const measured = Math.min(wheelEl.clientWidth, wheelEl.clientHeight);
      if (!measured || measured < 120) return;

      const cssSize = Math.round(measured);
      // Cap DPR at 2 for crisp iPad/Retina rendering and fast performance on older tablets/phones
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const targetW = Math.round(cssSize * dpr);
      const targetH = Math.round(cssSize * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      // Lock explicit CSS pixel dimensions so Safari never stretches or zooms the backing store
      if (canvas.style.width !== `${cssSize}px`) {
        canvas.style.width = `${cssSize}px`;
      }
      if (canvas.style.height !== `${cssSize}px`) {
        canvas.style.height = `${cssSize}px`;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const radius = cssSize / 2 - 2;
      const N = wheelStudents.length;

      // Empty state: 6 soft placeholder slices
      if (N === 0) {
        for (let idx = 0; idx < 6; idx++) {
          const startRad = (idx * 60 * Math.PI) / 180;
          const endRad = ((idx + 1) * 60 * Math.PI) / 180;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startRad, endRad);
          ctx.closePath();
          ctx.save();
          ctx.globalAlpha = 0.16;
          ctx.fillStyle = PALETTE[idx % PALETTE.length];
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      // Single-student state
      if (N === 1) {
        const cleanName = cleanDisplayStudentName(wheelStudents[0].name).name || wheelStudents[0].name;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE[0];
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();

        const singleFs = Math.max(18, Math.min(30, radius * 0.1));
        ctx.font = `700 ${singleFs}px ${WHEEL_FONT_STACK}`;
        ctx.fillStyle = SLICE_TEXT_COLORS[0];
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cleanName, cx, cy - radius * 0.34, radius * 1.4);
        ctx.restore();
        return;
      }

      const sectorRad = (Math.PI * 2) / N;
      const halfSectorRad = sectorRad / 2;
      const strokeWidth = N > 48 ? 0.75 : N > 30 ? 1.0 : N > 16 ? 1.5 : 2.2;
      const centerButtonRadius = cssSize >= 500 ? 25 : 22;

      // iPad / Safari uses deeper inset (0.80 * radius, maxWidth 0.56 * radius) + manual left-aligned
      // right-anchor math to completely bypass WebKit's CoreText Khmer textAlign='right' clipping bug.
      // Desktop Chrome/Edge/Firefox retains its existing crisp 0.88 * radius layout untouched.
      const textRadius = isWebKitSafari
        ? radius * 0.80
        : Math.min(radius * 0.88, radius - (radius >= 220 ? Math.min(35, Math.max(28, radius * 0.12)) : Math.max(18, radius * 0.12)));
      const rInner = Math.max(centerButtonRadius + 14, radius * 0.24);
      const maxTextWidth = isWebKitSafari
        ? Math.max(48, Math.min(radius * 0.56, textRadius - rInner))
        : Math.max(56, Math.min(radius * 0.62, textRadius - rInner));

      // Dynamic font size calculated from slice arc chord height at the safe outer text zone
      const rOuterArcRef = textRadius * 0.92;
      const outerArcHeight = 2 * rOuterArcRef * Math.sin(halfSectorRad);
      const maxFontCap = Math.min(isWebKitSafari ? 24 : 26, radius * 0.082);
      const minFontFloor = Math.max(7.5, Math.min(10.5, radius * 0.034));
      const baseFontSize = Math.max(minFontFloor, Math.min(maxFontCap, outerArcHeight * (isWebKitSafari ? 0.52 : 0.55)));

      const maxGraphemes = N <= 16 ? 22 : N <= 36 ? 24 : 26;

      for (let idx = 0; idx < N; idx++) {
        const student = wheelStudents[idx];
        const startRad = idx * sectorRad;
        const endRad = (idx + 1) * sectorRad;
        const midRad = startRad + halfSectorRad;

        const color = PALETTE[idx % PALETTE.length];
        const textFill = SLICE_TEXT_COLORS[idx % SLICE_TEXT_COLORS.length];
        const isPicked = pickedIds.includes(student.id) || manualCalledIds.includes(student.id);
        const cleanName = cleanDisplayStudentName(student.name).name || student.name;
        const displayName = truncateKhmerSafe(cleanName, maxGraphemes);

        // Draw slice wedge
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startRad, endRad);
        ctx.closePath();

        ctx.save();
        ctx.globalAlpha = isPicked ? 0.32 : 1;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = strokeWidth;
        ctx.stroke();

        if (isWebKitSafari) {
          // Safari / iPadOS path: measure using textAlign='left' and position manually inside [rInner, textRadius]
          // so WebKit's CoreText Khmer right-align + maxWidth bug can never push text past the rim.
          let labelFontSize = baseFontSize;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${labelFontSize}px ${WHEEL_FONT_STACK}`;

          const measureKhmerSafe = (fs: number) => {
            ctx.font = `700 ${fs}px ${WHEEL_FONT_STACK}`;
            const m = ctx.measureText(displayName);
            const bboxW =
              typeof m.actualBoundingBoxLeft === 'number' &&
              typeof m.actualBoundingBoxRight === 'number'
                ? Math.abs(m.actualBoundingBoxLeft) + Math.abs(m.actualBoundingBoxRight)
                : 0;
            const baseClusterCount = Array.from(displayName).filter(
              (ch) => !/[\u17B4-\u17D3\u17DD\u200B-\u200D]/.test(ch)
            ).length;
            const floorW = baseClusterCount * fs * 0.56;
            return Math.max(m.width || 0, bboxW, floorW);
          };

          let effectiveWidth = measureKhmerSafe(labelFontSize);

          if (effectiveWidth > maxTextWidth) {
            labelFontSize = Math.max(minFontFloor, labelFontSize * (maxTextWidth / effectiveWidth));
            effectiveWidth = measureKhmerSafe(labelFontSize);
          }

          // Keep inner end of text safely inside the narrowing wedge near the center button
          const innerTipRadius = Math.max(rInner, textRadius - Math.min(effectiveWidth, maxTextWidth));
          const innerChordHeight = 2 * innerTipRadius * Math.sin(halfSectorRad);
          const maxInnerSafeFont = innerChordHeight / 1.15;
          if (labelFontSize > maxInnerSafeFont && maxInnerSafeFont >= minFontFloor) {
            labelFontSize = Math.max(minFontFloor, labelFontSize * 0.35 + maxInnerSafeFont * 0.65);
            effectiveWidth = measureKhmerSafe(labelFontSize);
          }

          const clampedWidth = Math.min(effectiveWidth, maxTextWidth);
          const startX = Math.max(rInner, textRadius - clampedWidth);
          const horizScale = effectiveWidth > maxTextWidth ? maxTextWidth / effectiveWidth : 1;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(midRad);
          ctx.globalAlpha = isPicked ? 0.58 : 1;
          ctx.fillStyle = textFill;
          ctx.font = `700 ${labelFontSize}px ${WHEEL_FONT_STACK}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          if (horizScale < 0.995) {
            ctx.translate(startX, 0);
            ctx.scale(horizScale, 1);
            ctx.fillText(displayName, 0, 0);
          } else {
            ctx.fillText(displayName, startX, 0);
          }
          ctx.restore();
        } else {
          // Desktop Chrome / Edge / Firefox path (preserved cleanly)
          let labelFontSize = baseFontSize;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${labelFontSize}px ${WHEEL_FONT_STACK}`;
          let metrics = ctx.measureText(displayName);
          let measuredWidth = metrics.width;

          if (measuredWidth > maxTextWidth) {
            labelFontSize = Math.max(minFontFloor, labelFontSize * (maxTextWidth / measuredWidth));
            ctx.font = `700 ${labelFontSize}px ${WHEEL_FONT_STACK}`;
            metrics = ctx.measureText(displayName);
            measuredWidth = metrics.width;
          }

          const innerTipRadius = Math.max(rInner, textRadius - Math.min(measuredWidth, maxTextWidth) * 0.85);
          const innerChordHeight = 2 * innerTipRadius * Math.sin(halfSectorRad);
          const maxInnerSafeFont = innerChordHeight / 1.15;
          if (labelFontSize > maxInnerSafeFont && maxInnerSafeFont >= minFontFloor) {
            labelFontSize = Math.max(minFontFloor, labelFontSize * 0.35 + maxInnerSafeFont * 0.65);
            ctx.font = `700 ${labelFontSize}px ${WHEEL_FONT_STACK}`;
            metrics = ctx.measureText(displayName);
          }

          const rightOverhang =
            typeof metrics.actualBoundingBoxRight === 'number' && metrics.actualBoundingBoxRight > 0
              ? Math.min(metrics.actualBoundingBoxRight, 14)
              : 0;
          const safeTextX = Math.max(rInner + 20, textRadius - rightOverhang);

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(midRad);
          ctx.globalAlpha = isPicked ? 0.58 : 1;
          ctx.fillStyle = textFill;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayName, safeTextX, 0, maxTextWidth);
          ctx.restore();
        }
      }

      // Crisp outer rim ring
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = isDarkMode ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    };

    drawWheel();
    const rafId = window.requestAnimationFrame(() => drawWheel());

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        drawWheel();
      });
      ro.observe(wheelEl);
      if (outerEl && outerEl !== wheelEl) {
        ro.observe(outerEl);
      }
    }
    window.addEventListener('resize', drawWheel);
    window.addEventListener('orientationchange', drawWheel);

    let fontsActive = true;
    if (typeof document !== 'undefined' && (document as any).fonts) {
      const fontSet = (document as any).fonts;
      Promise.allSettled([
        fontSet.load ? fontSet.load('700 14px "Kantumruy Pro"') : Promise.resolve(),
        fontSet.ready || Promise.resolve(),
      ]).then(() => {
        if (fontsActive) drawWheel();
      });
    }

    return () => {
      fontsActive = false;
      window.cancelAnimationFrame(rafId);
      if (ro) {
        ro.disconnect();
      }
      window.removeEventListener('resize', drawWheel);
      window.removeEventListener('orientationchange', drawWheel);
    };
  }, [wheelStudents, pickedIds, manualCalledIds, isDarkMode]);

  // Allow pressing Escape to close the winner popup modal
  useEffect(() => {
    if (!showWinnerModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowWinnerModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showWinnerModal]);

  const wheelSizeClass = compact
    ? 'w-full min-w-0 max-w-[min(100%,calc(100vw-32px),calc(100dvh-220px),440px)] aspect-square'
    : 'w-full min-w-0 max-w-[min(100%,calc(100vw-32px),calc(100dvh-205px),660px)] xl:max-w-[min(100%,calc(100vw-32px),calc(100dvh-190px),740px)] aspect-square';

  return (
    <div className="relative flex flex-col items-center justify-center px-3 sm:px-5 pt-4 pb-3 my-auto w-full max-w-full min-w-0 overflow-hidden">
      {/* Floating 3-Second Toggle Mode Toast (Top-Center, Non-Blocking) */}
      <AnimatePresence>
        {toggleToast && (
          <motion.div
            key={toggleToast.text}
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold shadow-md backdrop-blur-md whitespace-nowrap border ${
              toggleToast.isOn
                ? 'bg-emerald-600/95 text-white border-emerald-400/40'
                : 'bg-slate-800/92 dark:bg-slate-700/95 text-white border-white/15'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                toggleToast.isOn ? 'bg-emerald-200' : 'bg-slate-300'
              }`}
            />
            <span>{toggleToast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Visual Canvas Wheel Area */}
      <div ref={wheelContainerRef} className={`relative ${wheelSizeClass} flex items-center justify-center mb-3 sm:mb-4 shrink-0`}>
        {/* Pointer (Static at 12 o'clock) with dynamic matched needle color */}
        <div className="absolute -top-2.5 scale-125 z-20 pointer-events-none transition-transform duration-75">
          <svg width="26" height="30" viewBox="0 0 24 28" fill="none">
            <path d="M12 28L24 4C24 4 18 0 12 0C6 0 0 4 0 4L12 28Z" fill={needleColor} stroke="#ffffff" strokeWidth="1.5" />
          </svg>
        </div>

        {/* The Animated Retina/HiDPI Canvas Wheel */}
        <motion.div
          ref={wheelRef}
          animate={controls}
          className="w-full h-full rounded-full shadow-xl bg-white dark:bg-[#0e1524] border-[4px] sm:border-[6px] border-white dark:border-slate-800 relative overflow-hidden"
          style={{ originX: '50%', originY: '50%', willChange: 'transform' }}
        >
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full block select-none"
            aria-label={language === 'km' ? 'កងបង្វិលឈ្មោះសិស្ស' : 'Student Spinning Wheel'}
          />
        </motion.div>

        {/* Sleek Center Controller Button (compact so student names have maximum radial room) */}
        <button
          onClick={handleSpin}
          disabled={isSpinning || students.length === 0}
          className="absolute w-11 h-11 sm:w-12 sm:h-12 bg-white dark:bg-slate-800 rounded-full border-[3px] border-indigo-600 dark:border-indigo-500 shadow-lg flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-extrabold hover:scale-105 active:scale-95 disabled:scale-100 disabled:opacity-40 transition-transform z-10 cursor-pointer"
          aria-label={language === 'km' ? 'បង្វិលកង' : 'Spin Wheel'}
        >
          <Play className="w-5 h-5 sm:w-6 sm:h-6 ml-0.5 fill-indigo-600 text-indigo-600 dark:fill-indigo-400 dark:text-indigo-400" />
        </button>
      </div>

      {/* Control Buttons */}
      <div className="flex items-center gap-2 sm:gap-3 w-full max-w-sm justify-center mb-3">
        {/* Reset */}
        <button
          onClick={handleResetPicked}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all cursor-pointer shadow-2xs active:scale-95"
          title="Reset"
        >
          <RotateCcw className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>Reset</span>
        </button>

        {/* Re-pick */}
        <button
          onClick={handleRepick}
          disabled={isSpinning || students.length === 0}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-700/80 transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
          title="Re-pick"
        >
          <Shuffle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span>Re-pick</span>
        </button>

        {/* Call Next */}
        <button
          onClick={handleCallNext}
          disabled={isSpinning || students.length === 0}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl font-semibold text-xs transition-all cursor-pointer shadow-sm shadow-indigo-500/20 disabled:opacity-50 whitespace-nowrap"
          title={t('callNext')}
        >
          <Play className="w-3.5 h-3.5 fill-white shrink-0" />
          <span>{t('callNext')}</span>
        </button>
      </div>

      {/* Subtle inline fallback toast if parent toast handler is not wired */}
      {localToastMsg && (
        <div className="mb-2.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold shadow-sm animate-in fade-in duration-200">
          {localToastMsg}
        </div>
      )}

      {/* Unified Horizontal Control Row: Left (+ Add ឈ្មោះ) | Center (Student List + Profile/Emoji) | Right (Standalone Toggle) */}
      <div
        className={`w-full max-w-full flex items-center justify-center gap-2.5 mb-3 ${
          compact ? 'flex-wrap xl:flex-nowrap' : 'flex-wrap sm:flex-nowrap'
        }`}
      >
        {/* Left: Shortened Bulk Add Button */}
        <button
          type="button"
          onClick={() => setShowBulkInput(!showBulkInput)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-95"
          title={t('bulkAddPrompt')}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Add ឈ្មោះ</span>
        </button>

        {/* Center: Student List & Manual Call Button */}
        <button
          type="button"
          onClick={() => setShowStudentListModal(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100/80 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 border border-indigo-200/80 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 rounded-full font-bold text-xs shadow-2xs transition-all cursor-pointer active:scale-95 group whitespace-nowrap shrink-0"
          title={t('studentListAndManual')}
        >
          <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 group-hover:scale-110 transition-transform shrink-0" />
          <span>{t('studentListAndManual')}</span>
          <span className="px-1.5 py-0.2 bg-indigo-200/70 dark:bg-indigo-800/80 text-indigo-800 dark:text-indigo-200 rounded-full text-[10px] font-black">
            {students.length}
          </span>
          {manualCalledIds.length > 0 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 bg-amber-200/80 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 rounded-full text-[10px] font-black">
              <UserCheck className="w-2.5 h-2.5" />
              {manualCalledIds.length}
            </span>
          )}
        </button>

        {/* Center: Profile / Emoji Toggle Pill */}
        <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold shadow-2xs whitespace-nowrap shrink-0">
          <button
            type="button"
            onClick={() => setDisplayMode('profile')}
            className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              displayMode === 'profile'
                ? 'text-rose-600 dark:text-rose-400 font-black bg-white dark:bg-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            Profile
          </button>
          <span className="text-slate-400 font-bold">/</span>
          <button
            type="button"
            onClick={() => setDisplayMode('emoji')}
            className={`px-2.5 py-1 rounded-full transition-all cursor-pointer ${
              displayMode === 'emoji'
                ? 'text-rose-600 dark:text-rose-400 font-black bg-white dark:bg-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
            }`}
          >
            Emoji
          </button>
        </div>

        {/* Right: Standalone iPhone-Style Toggle Switch (No Visible Text Labels) */}
        <button
          type="button"
          role="switch"
          aria-checked={removeCalledMode}
          aria-label={language === 'km' ? 'លាក់អ្នកបានហៅ' : 'Remove Called'}
          onClick={handleToggleRemoveCalledMode}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full shadow-xs transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
            removeCalledMode ? 'bg-[#34C759]' : 'bg-slate-300 dark:bg-slate-600'
          }`}
          title={
            removeCalledMode
              ? language === 'km'
                ? 'បានបើក៖ លាក់ឈ្មោះបានហៅ'
                : 'Remove Called (ON)'
              : language === 'km'
                ? 'បានបិទ៖ បង្ហាញឈ្មោះទាំងអស់'
                : 'Remove Called (OFF)'
          }
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-in-out ${
              removeCalledMode ? 'translate-x-[22px]' : 'translate-x-[2px]'
            }`}
          />
        </button>
      </div>

      {/* Expandable Bulk Add Form */}
      {showBulkInput && (
        <div className="text-center w-full max-w-sm">
          <form onSubmit={handleBulkSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm text-left animate-in fade-in slide-in-from-top-2 duration-300">
            <label className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase block mb-1">
              {t('bulkAddTitle')}
            </label>
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={language === 'km' ? 'សុខ រីបុល\nចាន់ថា ស្រីលីន\nកែវ មករា' : 'John Smith\nEmily Davis\nMichael Brown'}
              className="w-full text-xs p-2.5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 h-24 font-semibold resize-none mb-2"
              autoFocus
            />
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowBulkInput(false)}
                className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg font-bold cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                className="px-3 py-1 bg-indigo-600 text-white rounded-lg font-bold hover:bg-indigo-700 shrink-0 cursor-pointer"
              >
                {t('confirm')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Animated Winner Popup Modal (Mobile-safe scrollable + sticky close button + backdrop tap-to-close) */}
      <AnimatePresence>
        {showWinnerModal && winnerStudent && (
          <div
            onClick={() => setShowWinnerModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ scale: 0.88, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 16 }}
              transition={{ type: 'spring', damping: 24, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm sm:max-w-md max-h-[85dvh] bg-white dark:bg-slate-900 border border-indigo-500/30 dark:border-indigo-500/40 rounded-3xl shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Background ambient glows */}
              <div className="absolute -top-14 -left-14 w-36 h-36 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-14 -right-14 w-36 h-36 bg-pink-500/15 rounded-full blur-3xl pointer-events-none" />

              {/* Pinned Top Header with Always-Visible Close (X) Button */}
              <div className="sticky top-0 z-20 shrink-0 flex items-center justify-between gap-2 px-4 pt-3.5 pb-2 sm:px-6 sm:pt-4 bg-white/95 dark:bg-slate-900/95 border-b border-slate-100/80 dark:border-slate-800/80">
                <div className="w-9 shrink-0" aria-hidden="true" />
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[11px] sm:text-xs font-black uppercase tracking-wider border border-indigo-500/20">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                  <span className="truncate">{t('selectedStudent')}</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowWinnerModal(false)}
                  className="w-9 h-9 shrink-0 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-200 transition-colors cursor-pointer active:scale-95"
                  title="បិទ"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Smoothly Scrollable Modal Content Body */}
              <div
                className="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 flex flex-col items-center text-center relative z-10"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {/* Profile / Emoji Toggle Tap */}
                <div className="flex items-center justify-center gap-1.5 mb-2.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setDisplayMode('profile')}
                    className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                      displayMode === 'profile'
                        ? 'text-rose-600 dark:text-rose-400 font-black bg-white dark:bg-slate-900 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    Profile
                  </button>
                  <span className="text-slate-400 font-bold">/</span>
                  <button
                    type="button"
                    onClick={() => setDisplayMode('emoji')}
                    className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                      displayMode === 'emoji'
                        ? 'text-rose-600 dark:text-rose-400 font-black bg-white dark:bg-slate-900 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    Emoji
                  </button>
                </div>

                {/* Profile Photo OR Animated Emoji */}
                <div className="relative my-1.5">
                  {displayMode === 'profile' && winnerStudent.avatarUrl ? (
                    <div className="relative">
                      <img
                        src={winnerStudent.avatarUrl}
                        alt={winnerStudent.name}
                        className="w-20 h-20 sm:w-28 sm:h-28 rounded-3xl object-cover ring-4 ring-indigo-500 shadow-xl mx-auto"
                      />
                      <div className="absolute -bottom-1.5 -right-1.5 bg-amber-400 text-slate-950 p-1.5 rounded-xl shadow-md">
                        <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
                      </div>
                    </div>
                  ) : (
                    <motion.div
                      animate={{ scale: [1, 1.08, 1], rotate: [0, -5, 5, 0] }}
                      transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
                      className="w-20 h-20 sm:w-28 sm:h-28 rounded-3xl bg-linear-to-tr from-indigo-500/15 via-purple-500/20 to-pink-500/15 dark:from-indigo-500/25 dark:to-purple-500/25 ring-4 ring-indigo-500/30 flex items-center justify-center text-5xl sm:text-6xl shadow-xl select-none mx-auto"
                    >
                      {winnerStudent.emoji || randomEmoji}
                    </motion.div>
                  )}
                </div>

                {/* Student Name */}
                <h2 className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white mt-2.5 sm:mt-3.5 leading-snug">
                  {cleanDisplayStudentName(winnerStudent.name).name || winnerStudent.name}
                </h2>

                {/* Badges / Sub info */}
                <div className="flex items-center justify-center flex-wrap gap-2 mt-1.5">
                  {(cleanDisplayStudentName(winnerStudent.name).detectedGender || winnerStudent.gender) && (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      (cleanDisplayStudentName(winnerStudent.name).detectedGender || winnerStudent.gender) === 'ស្រី'
                        ? 'bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20'
                        : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                    }`}>
                      {(cleanDisplayStudentName(winnerStudent.name).detectedGender || winnerStudent.gender) === 'ស្រី' ? t('female') : t('male')}
                    </span>
                  )}
                  {winnerStudent.studentId && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      ID: {winnerStudent.studentId}
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-2">
                  🎉 {language === 'km' ? 'បានជ្រើសរើសជាសិស្សឡើងឆ្លើយសំណួរ' : 'Chosen to answer the question'} 🎉
                </p>

                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] sm:text-xs font-semibold mt-2 shadow-2xs leading-relaxed">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                  <span>{language === 'km' ? 'សិស្សនឹងទទួលបាន 5 ពិន្ទុសកម្មភាព នៅពេលឆ្លើយសំណួរត្រូវ' : 'Student will receive 5 activity points for answering correctly'}</span>
                </div>

                {/* Quick Score Adjustment Bar in Winner Card */}
                {(() => {
                  const dateSlot = getCurrentDateScoreSlot();
                  const latestStudent = students.find(s => s.id === winnerStudent.id) || winnerStudent;
                  const { activityScore } = getStudentCurrentWeekActivityScore(latestStudent);

                  return (
                    <div className="w-full mt-3 p-2.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col items-center gap-1.5">
                      <div className="flex items-center justify-between w-full text-xs font-bold text-slate-700 dark:text-slate-300 px-1">
                        <span className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0" />
                          <span>{language === 'km' ? `សកម្មភាព ${dateSlot.weekLabel} (ខែ${dateSlot.month})` : `Activity ${dateSlot.weekLabel} (M${dateSlot.month})`}</span>
                        </span>
                        <span className="text-xs font-black text-amber-900 dark:text-amber-200">
                          {activityScore} {t('points')}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 w-full justify-center flex-wrap">
                        <span className="text-[10px] font-bold text-slate-400">{language === 'km' ? 'កែពិន្ទុ៖' : 'Score:'}</span>
                        {[1, 2, 3, 5].map((pts) => (
                          <button
                            key={pts}
                            type="button"
                            onClick={() => {
                              if (onAwardActivityPoints) {
                                onAwardActivityPoints(winnerStudent.id, pts);
                              }
                            }}
                            className="min-w-[34px] min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-black bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 transition-all cursor-pointer active:scale-95 shadow-2xs"
                            title={`+${pts} ${t('points')}`}
                          >
                            +{pts}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            if (onAwardActivityPoints && activityScore > 0) {
                              onAwardActivityPoints(winnerStudent.id, -1);
                            }
                          }}
                          disabled={activityScore <= 0}
                          className="min-w-[34px] min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-black bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 disabled:opacity-40 transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={`-1 ${t('points')}`}
                        >
                          -1
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Pinned Bottom Action Control Bar (Always accessible on mobile) */}
              <div className="shrink-0 flex items-center gap-2 sm:gap-3 w-full px-4 py-3 sm:px-6 sm:py-3.5 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 relative z-10">
                {/* Reset */}
                <button
                  type="button"
                  onClick={handleResetPicked}
                  className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-2xl font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer active:scale-95"
                  title="Reset"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span>Reset</span>
                </button>

                {/* Re-pick */}
                <button
                  type="button"
                  onClick={handleRepick}
                  className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-2xl font-bold text-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition-all cursor-pointer shadow-2xs active:scale-95"
                  title="Re-pick"
                >
                  <Shuffle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Re-pick</span>
                </button>

                {/* Call Next */}
                <button
                  type="button"
                  onClick={handleCallNext}
                  className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold text-xs transition-all cursor-pointer shadow-md shadow-indigo-500/25 active:scale-95 whitespace-nowrap"
                  title={t('callNext')}
                >
                  <Play className="w-3.5 h-3.5 fill-white shrink-0" />
                  <span>{t('callNext')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* កូន tap ផ្ទាំង Modal បង្ហាញបញ្ជីឈ្មោះសិស្សទាំងអស់ ស្ថានភាព និងប៊ូតុងគ្រូហៅផ្ទាល់ */}
      <StudentListCallingModal
        isOpen={showStudentListModal}
        onClose={() => setShowStudentListModal(false)}
        students={students}
        pickedIds={pickedIds}
        manualCalledIds={manualCalledIds}
        onToggleManualCall={onToggleManualCall || (() => {})}
        onAwardActivityPoints={onAwardActivityPoints}
        onSetExactActivityScore={onSetExactActivityScore}
        onResetAllCalls={() => {
          onSetPickedIds([]);
        }}
        className={className}
      />
    </div>
  );
}
