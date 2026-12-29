import { Student } from '../types';
import { cleanDisplayStudentName } from './studentNameParser';

export type WheelGender = 'ប្រុស' | 'ស្រី' | null;

/**
 * Resolves a student's gender cleanly from either their stored gender field
 * or an inline gender tag detected in their name.
 */
export function resolveStudentGender(student: Student): WheelGender {
  const detected = cleanDisplayStudentName(student.name).detectedGender;
  const g = detected || student.gender;
  if (g === 'ប្រុស' || g === 'ស្រី') return g;
  return null;
}

/**
 * Smart Gender-Alternating picker (ឆ្លាស់ភេទ ប្រុស-ស្រី).
 * Alternates Male <-> Female whenever the opposite gender is available in `pool`.
 * Falls back cleanly to `pool` when only one gender (or unspecified gender) remains.
 */
export function pickStudentWithGenderAlternation(
  pool: Student[],
  lastCalledGender: WheelGender
): Student | null {
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  if (lastCalledGender === 'ប្រុស' || lastCalledGender === 'ស្រី') {
    const targetGender: 'ប្រុស' | 'ស្រី' = lastCalledGender === 'ប្រុស' ? 'ស្រី' : 'ប្រុស';
    const oppositePool = pool.filter((s) => resolveStudentGender(s) === targetGender);
    if (oppositePool.length > 0) {
      return oppositePool[Math.floor(Math.random() * oppositePool.length)];
    }
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Returns students currently visible on the spinning wheel.
 * - Mode OFF (`removeCalledMode === false`): all students remain visible.
 * - Mode ON (`removeCalledMode === true`): students who have been called AND received points
 *   in the current round are hidden from the wheel (never deleted from the student list/DB).
 *   Students who were called with 0 points stay visible for the second-chance tier.
 */
export function getVisibleWheelStudents(
  students: Student[],
  pickedIds: string[],
  manualCalledIds: string[],
  scoredInRoundIds: string[],
  removeCalledMode: boolean
): Student[] {
  if (!removeCalledMode) return students;
  return students.filter((s) => {
    const isCalled = pickedIds.includes(s.id) || manualCalledIds.includes(s.id);
    const hasScoredInRound = scoredInRoundIds.includes(s.id);
    return !(isCalled && hasScoredInRound);
  });
}

export interface WheelSelectionResult {
  chosenStudent: Student | null;
  didResetRound: boolean;
  wasSecondChance: boolean;
  nextVisibleStudents: Student[];
}

/**
 * Computes the next wheel winner obeying:
 * 1. Smart Gender-Alternating Selection (ប្រុស <-> ស្រី with single-gender fallback)
 * 2. Mode OFF: never lands on already called/scored students until everyone has had a turn, then resets round.
 * 3. Mode ON: hides called+scored students; keeps called-with-0-points students on the wheel as last-resort
 *    second-chance priority (only picked after all uncalled students are called); auto-resets round when done.
 */
export function selectNextWheelStudent(params: {
  students: Student[];
  pickedIds: string[];
  manualCalledIds: string[];
  scoredInRoundIds: string[];
  secondChanceUsedIds: string[];
  removeCalledMode: boolean;
  lastCalledGender: WheelGender;
  excludeId?: string;
}): WheelSelectionResult {
  const {
    students,
    pickedIds,
    manualCalledIds,
    scoredInRoundIds,
    secondChanceUsedIds,
    removeCalledMode,
    lastCalledGender,
    excludeId,
  } = params;

  if (students.length === 0) {
    return {
      chosenStudent: null,
      didResetRound: false,
      wasSecondChance: false,
      nextVisibleStudents: [],
    };
  }

  const effectivePicked = excludeId ? pickedIds.filter((id) => id !== excludeId) : pickedIds;
  const effectiveScored = excludeId ? scoredInRoundIds.filter((id) => id !== excludeId) : scoredInRoundIds;
  const effectiveSecondUsed = excludeId
    ? secondChanceUsedIds.filter((id) => id !== excludeId)
    : secondChanceUsedIds;

  const filterExclude = (list: Student[]) =>
    excludeId && list.length > 1 ? list.filter((s) => s.id !== excludeId) : list;

  // Tier 1: Uncalled & unscored students (primary priority in BOTH Mode OFF and Mode ON)
  const tier1Uncalled = filterExclude(
    students.filter(
      (s) =>
        !effectivePicked.includes(s.id) &&
        !manualCalledIds.includes(s.id) &&
        !effectiveScored.includes(s.id)
    )
  );

  if (tier1Uncalled.length > 0) {
    const chosen = pickStudentWithGenderAlternation(tier1Uncalled, lastCalledGender);
    const nextVisible = getVisibleWheelStudents(
      students,
      effectivePicked,
      manualCalledIds,
      effectiveScored,
      removeCalledMode
    );
    return {
      chosenStudent: chosen,
      didResetRound: false,
      wasSecondChance: false,
      nextVisibleStudents: nextVisible.length > 0 ? nextVisible : students,
    };
  }

  // Tier 2 (Mode ON only): Second-Chance Rule for students called with 0 points (last-resort priority)
  if (removeCalledMode) {
    const tier2SecondChance = filterExclude(
      students.filter(
        (s) =>
          effectivePicked.includes(s.id) &&
          !manualCalledIds.includes(s.id) &&
          !effectiveScored.includes(s.id) &&
          !effectiveSecondUsed.includes(s.id)
      )
    );

    if (tier2SecondChance.length > 0) {
      const chosen = pickStudentWithGenderAlternation(tier2SecondChance, lastCalledGender);
      const nextVisible = getVisibleWheelStudents(
        students,
        effectivePicked,
        manualCalledIds,
        effectiveScored,
        removeCalledMode
      );
      return {
        chosenStudent: chosen,
        didResetRound: false,
        wasSecondChance: true,
        nextVisibleStudents: nextVisible.length > 0 ? nextVisible : students,
      };
    }
  }

  // All eligible students in this round have been called -> Auto-Reset Round!
  const notManuallyCalled = students.filter((s) => !manualCalledIds.includes(s.id));
  const freshPool = filterExclude(notManuallyCalled.length > 0 ? notManuallyCalled : [...students]);
  const chosen = pickStudentWithGenderAlternation(freshPool, lastCalledGender);

  return {
    chosenStudent: chosen,
    didResetRound: true,
    wasSecondChance: false,
    nextVisibleStudents: students,
  };
}
