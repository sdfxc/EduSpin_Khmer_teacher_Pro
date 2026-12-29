import React, { useState, useEffect } from 'react';
import { Users, Plus, Minus, Shuffle, Download, FileSpreadsheet, Award, Check, TrendingUp, Trophy, Loader2, Cloud, ClipboardList, Timer, Table, ChevronLeft, RotateCcw, Sparkles, GraduationCap } from 'lucide-react';
import { Student, TeacherAccount, ClassInfo } from '../types';
import { db, handleFirestoreError, OperationType, safeSetDoc, safeGetDoc, safeOnSnapshot } from '../lib/firebase';
import { doc } from 'firebase/firestore';
import { StudentQuickEditModal } from './StudentQuickEditModal';
import StopwatchPanel from './StopwatchPanel';
import { StudentScoreTable } from './StudentScoreTable';
import { SpinWheelGroupModal } from './SpinWheelGroupModal';
import { useLanguage } from '../context/LanguageContext';
import { appToast } from '../lib/toast';

interface GroupDividerProps {
  students: Student[];
  activeClassName: string;
  activeClassId: string;
  teacher: TeacherAccount | null;
  classes?: ClassInfo[];
  isDarkMode?: boolean;
  onBatchSyncStudents?: (names: string[], mode: 'replace' | 'append') => void | Promise<void>;
  onNavigateTab?: (tab: string) => void;
  onAwardGroupWorkPoints?: (studentIds: string[], points: number) => void;
  onUpdateStudentDetail?: (id: string, fields: Partial<Student>) => void;
}

interface GroupMember extends Student {
  assignedRole?: 'ប្រធាន' | 'អនុប្រធាន' | 'សមាជិក';
  groupScore?: number;
}

interface Group {
  id: number;
  name: string;
  members: GroupMember[];
}

export default function GroupDivider({ 
  students, 
  activeClassName,
  activeClassId,
  teacher,
  classes = [],
  isDarkMode = false,
  onBatchSyncStudents,
  onNavigateTab,
  onAwardGroupWorkPoints,
  onUpdateStudentDetail
}: GroupDividerProps) {
  const { language, t } = useLanguage();
  const [activeSubTab, setActiveSubTab] = useState<'groups' | 'scores' | 'stopwatch'>('groups');
  const [divisionMode, setDivisionMode] = useState<'by-groups' | 'by-members'>('by-groups');
  const [numGroups, setNumGroups] = useState(4);
  const [membersPerGroup, setMembersPerGroup] = useState(5);
  const [cachedAlternatives, setCachedAlternatives] = useState<Group[][]>([]);
  const [activeAlternativeIndex, setActiveAlternativeIndex] = useState(0);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupScoreInputs, setGroupScoreInputs] = useState<Record<number, string>>({});
  const [resetGroupTarget, setResetGroupTarget] = useState<Group | null>(null);
  const [isSpinWheelOpen, setIsSpinWheelOpen] = useState(false);
  const [isCloudLoading, setIsCloudLoading] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [showQuickEditModal, setShowQuickEditModal] = useState(false);
  const [shuffleStats, setShuffleStats] = useState<{
    combinationsTested: number;
    fairPermutationsCount: number;
    boysRange: string;
    girlsRange: string;
    outstandingRange: string;
    activeRange: string;
    developingRange: string;
    attentionRange: string;
    showNotification: boolean;
  } | null>(null);

  // Status helper normalizing the 4 core academic levels
  const normalizeStatus = (status?: string): 'ឆ្នើម' | 'សកម្ម' | 'កំពុងរីកចម្រើន' | 'គួរឱ្យបារម្ភ' => {
    if (!status) return 'កំពុងរីកចម្រើន';
    const s = status.trim();
    if (s === 'ឆ្នើម' || s.includes('ឆ្នើម')) return 'ឆ្នើម';
    if (s === 'សកម្ម' || s.includes('សកម្ម')) return 'សកម្ម';
    if (s === 'គួរឲ្យបារម្ភ' || s === 'គួរឱ្យបារម្ភ' || s.includes('បារម្ភ')) return 'គួរឱ្យបារម្ភ';
    return 'កំពុងរីកចម្រើន';
  };

  const getStatusWeight = (status?: string): number => {
    const norm = normalizeStatus(status);
    if (norm === 'ឆ្នើម') return 4;
    if (norm === 'សកម្ម') return 3;
    if (norm === 'កំពុងរីកចម្រើន') return 2;
    return 1;
  };

  const getEffectiveNumGroups = (mode = divisionMode, nGroups = numGroups, mPerGroup = membersPerGroup): number => {
    if (students.length === 0) return Math.max(2, nGroups);
    if (mode === 'by-groups') {
      return Math.max(2, Math.min(students.length, nGroups));
    } else {
      const calculated = Math.max(1, Math.round(students.length / Math.max(1, mPerGroup)));
      return Math.max(2, Math.min(students.length, calculated));
    }
  };

  // Load saved state from local storage and firestore when activeClassId changes
  useEffect(() => {
    // 1. Reset local state
    setGroups([]);
    setCachedAlternatives([]);
    setActiveAlternativeIndex(0);
    setCloudSynced(false);

    // 2. Load from localStorage immediately for high speed and instant display
    const localGroupsKey = `khmer_teacher_divided_groups_${activeClassId}`;
    const localNumGroupsKey = `khmer_teacher_divided_num_groups_${activeClassId}`;
    const localModeKey = `khmer_teacher_divided_mode_${activeClassId}`;
    const localMembersKey = `khmer_teacher_divided_members_${activeClassId}`;
    
    const savedLocalGroups = localStorage.getItem(localGroupsKey);
    const savedLocalNum = localStorage.getItem(localNumGroupsKey);
    const savedLocalMode = localStorage.getItem(localModeKey);
    const savedLocalMembers = localStorage.getItem(localMembersKey);

    if (savedLocalMode === 'by-groups' || savedLocalMode === 'by-members') {
      setDivisionMode(savedLocalMode);
    }
    if (savedLocalMembers) {
      const pMembers = parseInt(savedLocalMembers, 10);
      if (!isNaN(pMembers) && pMembers >= 2) {
        setMembersPerGroup(pMembers);
      }
    }

    if (savedLocalNum) {
      const parsedNum = parseInt(savedLocalNum, 10);
      if (!isNaN(parsedNum)) {
        setNumGroups(parsedNum);
      }
    } else {
      setNumGroups(4);
    }

    if (savedLocalGroups) {
      try {
        setGroups(JSON.parse(savedLocalGroups));
      } catch (err) {
        console.error('Error parsing groups from localstorage:', err);
      }
    }

    // 3. Real-Time Cloud Synchronization across devices
    if (!teacher || !activeClassId) return;
    setIsCloudLoading(true);

    const docRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'groupsData', 'current');
    const unsubscribe = safeOnSnapshot(docRef, (docSnap: any) => {
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data();
        if (data && data.groups) {
          setGroups(data.groups);
          localStorage.setItem(localGroupsKey, JSON.stringify(data.groups));
        }
        if (data && data.numGroups) {
          setNumGroups(data.numGroups);
          localStorage.setItem(localNumGroupsKey, String(data.numGroups));
        }
        setCloudSynced(true);
      }
      setIsCloudLoading(false);
    }, (err: any) => {
      console.warn('Notice: Operating with local groups data while offline:', err);
      setIsCloudLoading(false);
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [activeClassId, teacher]);

  // Helper to save groups to localStorage and Firebase Cloud sync
  const saveGroupsState = async (updatedGroups: Group[], numG = numGroups) => {
    // Save to local storage safely
    const localGroupsKey = `khmer_teacher_divided_groups_${activeClassId}`;
    const localNumGroupsKey = `khmer_teacher_divided_num_groups_${activeClassId}`;
    try {
      localStorage.setItem(localGroupsKey, JSON.stringify(updatedGroups));
      localStorage.setItem(localNumGroupsKey, String(numG));
      window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: localGroupsKey } }));
    } catch (err) {
      console.warn('Failed to write groups to localStorage:', err);
    }

    // Save to Firestore if teacher is logged in
    if (teacher && activeClassId) {
      try {
        const docRef = doc(db, 'teachers', teacher.id, 'classes', activeClassId, 'groupsData', 'current');
        await safeSetDoc(docRef, {
          groups: updatedGroups,
          numGroups: numG,
          updatedAt: new Date().toISOString()
        }, { merge: true });
        setCloudSynced(true);
      } catch (err) {
        console.error('Failed to save groups to Firestore:', err);
        setCloudSynced(false);
        handleFirestoreError(err, OperationType.WRITE, `teachers/${teacher.id}/classes/${activeClassId}/groupsData/current`);
      }
    }
  };

  const handleIncrement = () => {
    if (divisionMode === 'by-groups') {
      const nextNum = Math.min(numGroups + 1, students.length || 10);
      setNumGroups(nextNum);
      try {
        localStorage.setItem(`khmer_teacher_divided_num_groups_${activeClassId}`, String(nextNum));
        window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: `khmer_teacher_divided_num_groups_${activeClassId}` } }));
      } catch {}
      if (groups.length > 0) {
        saveGroupsState(groups, nextNum);
      }
    } else {
      const nextMembers = Math.min(membersPerGroup + 1, students.length || 15);
      setMembersPerGroup(nextMembers);
      try {
        localStorage.setItem(`khmer_teacher_divided_members_${activeClassId}`, String(nextMembers));
        window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: `khmer_teacher_divided_members_${activeClassId}` } }));
      } catch {}
    }
  };

  const handleDecrement = () => {
    if (divisionMode === 'by-groups') {
      const nextNum = Math.max(2, numGroups - 1);
      setNumGroups(nextNum);
      try {
        localStorage.setItem(`khmer_teacher_divided_num_groups_${activeClassId}`, String(nextNum));
        window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: `khmer_teacher_divided_num_groups_${activeClassId}` } }));
      } catch {}
      if (groups.length > 0) {
        saveGroupsState(groups, nextNum);
      }
    } else {
      const nextMembers = Math.max(2, membersPerGroup - 1);
      setMembersPerGroup(nextMembers);
      try {
        localStorage.setItem(`khmer_teacher_divided_members_${activeClassId}`, String(nextMembers));
        window.dispatchEvent(new CustomEvent('eduspin-local-data-changed', { detail: { key: `khmer_teacher_divided_members_${activeClassId}` } }));
      } catch {}
    }
  };

  // Helper to generate balanced groups using smart distribution algorithm
  // Guarantees balanced distribution across Genders (Boy/Girl) and all 4 Academic Statuses (ឆ្នើម, សកម្ម, កំពុងរីកចម្រើន, គួរឱ្យបារម្ភ)
  const generateBalancedGroupsAlgorithm = (studentsList: Student[], numG: number) => {
    const G = Math.max(1, Math.min(numG, studentsList.length));
    if (G <= 0 || studentsList.length === 0) return { groups: [], alternatives: [], stats: null };

    // 1. Partition students into 8 fine-grained pools: (Gender x 4 Academic Levels)
    const b_out = studentsList.filter(s => s.gender === 'ប្រុស' && normalizeStatus(s.status) === 'ឆ្នើម');
    const g_out = studentsList.filter(s => s.gender === 'ស្រី' && normalizeStatus(s.status) === 'ឆ្នើម');
    const b_act = studentsList.filter(s => s.gender === 'ប្រុស' && normalizeStatus(s.status) === 'សកម្ម');
    const g_act = studentsList.filter(s => s.gender === 'ស្រី' && normalizeStatus(s.status) === 'សកម្ម');
    const b_dev = studentsList.filter(s => s.gender === 'ប្រុស' && normalizeStatus(s.status) === 'កំពុងរីកចម្រើន');
    const g_dev = studentsList.filter(s => s.gender === 'ស្រី' && normalizeStatus(s.status) === 'កំពុងរីកចម្រើន');
    const b_att = studentsList.filter(s => s.gender === 'ប្រុស' && normalizeStatus(s.status) === 'គួរឱ្យបារម្ភ');
    const g_att = studentsList.filter(s => s.gender === 'ស្រី' && normalizeStatus(s.status) === 'គួរឱ្យបារម្ភ');
    const others = studentsList.filter(s => s.gender !== 'ប្រុស' && s.gender !== 'ស្រី');

    // Total counts
    const totalBoys = studentsList.filter(s => s.gender === 'ប្រុស').length;
    const totalGirls = studentsList.filter(s => s.gender === 'ស្រី').length;
    const totalOut = studentsList.filter(s => normalizeStatus(s.status) === 'ឆ្នើម').length;
    const totalAct = studentsList.filter(s => normalizeStatus(s.status) === 'សកម្ម').length;
    const totalDev = studentsList.filter(s => normalizeStatus(s.status) === 'កំពុងរីកចម្រើន').length;
    const totalAtt = studentsList.filter(s => normalizeStatus(s.status) === 'គួរឱ្យបារម្ភ').length;

    // Ideal bounds for sizes, genders, and each academic status per group
    const idealSizeMin = Math.floor(studentsList.length / G);
    const idealSizeMax = Math.ceil(studentsList.length / G);
    const idealBoysMin = Math.floor(totalBoys / G);
    const idealBoysMax = Math.ceil(totalBoys / G);
    const idealGirlsMin = Math.floor(totalGirls / G);
    const idealGirlsMax = Math.ceil(totalGirls / G);

    const idealOutMin = Math.floor(totalOut / G);
    const idealOutMax = Math.ceil(totalOut / G);
    const idealActMin = Math.floor(totalAct / G);
    const idealActMax = Math.ceil(totalAct / G);
    const idealDevMin = Math.floor(totalDev / G);
    const idealDevMax = Math.ceil(totalDev / G);
    const idealAttMin = Math.floor(totalAtt / G);
    const idealAttMax = Math.ceil(totalAtt / G);

    const totalAcademicWeight = studentsList.reduce((sum, s) => sum + getStatusWeight(s.status), 0);
    const targetAcademicPerGroup = totalAcademicWeight / G;

    // Shuffle helper (Fisher-Yates)
    const shuffleArray = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    const pools = [
      b_out, g_out,
      b_att, g_att,
      b_act, g_act,
      b_dev, g_dev,
      others
    ];

    // High sample count for optimal balance and maximum permutation variety
    const CANDIDATES_COUNT = 3500;
    const candidates: { groups: GroupMember[][]; penalty: number; signature: string }[] = [];

    for (let c = 0; c < CANDIDATES_COUNT; c++) {
      const candidateGroups: GroupMember[][] = Array.from({ length: G }, () => []);

      // Distribute each pool with a randomized group start offset
      pools.forEach(pool => {
        if (pool.length === 0) return;
        const shuf = shuffleArray(pool);
        let ptr = Math.floor(Math.random() * G);
        shuf.forEach(s => {
          candidateGroups[ptr % G].push({ ...s, groupScore: 0 });
          ptr++;
        });
      });

      // Calculate penalties
      let penalty = 0;

      // 1. Group Size Constraint (strictly enforces floor/ceil of N/G)
      candidateGroups.forEach(g => {
        const size = g.length;
        if (size < idealSizeMin || size > idealSizeMax) {
          penalty += 50000 * Math.abs(size - (studentsList.length / G));
        }
      });

      // 2. Gender Balance Constraint (boys and girls within +/- 0.5 of target)
      candidateGroups.forEach(g => {
        const b = g.filter(m => m.gender === 'ប្រុស').length;
        const gr = g.filter(m => m.gender === 'ស្រី').length;
        if (b < idealBoysMin || b > idealBoysMax) {
          penalty += 500 * Math.pow(Math.abs(b - (totalBoys / G)), 2);
        }
        if (gr < idealGirlsMin || gr > idealGirlsMax) {
          penalty += 500 * Math.pow(Math.abs(gr - (totalGirls / G)), 2);
        }
      });

      // 3. Academic Status Balance across all 4 categories: ឆ្នើម, សកម្ម, កំពុងរីកចម្រើន, គួរឱ្យបារម្ភ
      candidateGroups.forEach(g => {
        const out = g.filter(m => normalizeStatus(m.status) === 'ឆ្នើម').length;
        const act = g.filter(m => normalizeStatus(m.status) === 'សកម្ម').length;
        const dev = g.filter(m => normalizeStatus(m.status) === 'កំពុងរីកចម្រើន').length;
        const att = g.filter(m => normalizeStatus(m.status) === 'គួរឱ្យបារម្ភ').length;

        if (out < idealOutMin || out > idealOutMax) {
          penalty += 600 * Math.pow(Math.abs(out - (totalOut / G)), 2);
        }
        if (att < idealAttMin || att > idealAttMax) {
          penalty += 600 * Math.pow(Math.abs(att - (totalAtt / G)), 2);
        }
        if (act < idealActMin || act > idealActMax) {
          penalty += 400 * Math.pow(Math.abs(act - (totalAct / G)), 2);
        }
        if (dev < idealDevMin || dev > idealDevMax) {
          penalty += 300 * Math.pow(Math.abs(dev - (totalDev / G)), 2);
        }

        const gWeight = g.reduce((sum, m) => sum + getStatusWeight(m.status), 0);
        penalty += 15 * Math.pow(gWeight - targetAcademicPerGroup, 2);
      });

      // Signature to deduplicate permutations
      const sigGroups = candidateGroups.map(g => g.map(m => m.id).sort().join(',')).sort().join('|');
      candidates.push({ groups: candidateGroups, penalty, signature: sigGroups });
    }

    // Sort by penalty ascending
    candidates.sort((a, b) => a.penalty - b.penalty);
    const minPenalty = candidates[0].penalty;
    const threshold = minPenalty + 0.15;
    const bestCandidates = candidates.filter(c => c.penalty <= threshold);

    // Deduplicate top candidates to create distinct fair alternatives (up to 6)
    const seenSignatures = new Set<string>();
    const uniqueCandidates: { groups: GroupMember[][]; penalty: number }[] = [];

    for (const cand of candidates) {
      if (!seenSignatures.has(cand.signature)) {
        seenSignatures.add(cand.signature);
        uniqueCandidates.push(cand);
        if (uniqueCandidates.length >= 6) break;
      }
    }

    const formatToGroups = (memberMatrix: GroupMember[][]): Group[] => {
      const res: Group[] = Array.from({ length: G }, (_, idx) => ({
        id: idx + 1,
        name: `ក្រុមទី${idx + 1}`,
        members: [...memberMatrix[idx]]
      }));

      res.forEach(group => {
        // Sort inside group by academic status weight descending
        group.members.sort((a, b) => getStatusWeight(b.status) - getStatusWeight(a.status));

        // Assign roles:
        group.members.forEach((member, index) => {
          if (index === 0) member.assignedRole = 'ប្រធាន';
          else if (index === 1) member.assignedRole = 'អនុប្រធាន';
          else member.assignedRole = 'សមាជិក';
        });
      });

      return res;
    };

    const alternatives: Group[][] = uniqueCandidates.map(c => formatToGroups(c.groups));
    const primaryCandidate = bestCandidates[Math.floor(Math.random() * bestCandidates.length)] || candidates[0];
    const resultGroups = formatToGroups(primaryCandidate.groups);

    // Compute actual bounds inside the chosen grouping for statistics
    let maxB = 0, minB = Infinity;
    let maxG = 0, minG = Infinity;
    let maxOut = 0, minOut = Infinity;
    let maxAct = 0, minAct = Infinity;
    let maxDev = 0, minDev = Infinity;
    let maxAtt = 0, minAtt = Infinity;

    resultGroups.forEach(g => {
      const b = g.members.filter(m => m.gender === 'ប្រុស').length;
      const gr = g.members.filter(m => m.gender === 'ស្រី').length;
      const o = g.members.filter(m => normalizeStatus(m.status) === 'ឆ្នើម').length;
      const a = g.members.filter(m => normalizeStatus(m.status) === 'សកម្ម').length;
      const d = g.members.filter(m => normalizeStatus(m.status) === 'កំពុងរីកចម្រើន').length;
      const at = g.members.filter(m => normalizeStatus(m.status) === 'គួរឱ្យបារម្ភ').length;

      if (b > maxB) maxB = b;
      if (b < minB) minB = b;
      if (gr > maxG) maxG = gr;
      if (gr < minG) minG = gr;
      if (o > maxOut) maxOut = o;
      if (o < minOut) minOut = o;
      if (a > maxAct) maxAct = a;
      if (a < minAct) minAct = a;
      if (d > maxDev) maxDev = d;
      if (d < minDev) minDev = d;
      if (at > maxAtt) maxAtt = at;
      if (at < minAtt) minAtt = at;
    });

    const stats = {
      combinationsTested: CANDIDATES_COUNT,
      fairPermutationsCount: bestCandidates.length,
      boysRange: `${minB === Infinity ? 0 : minB} - ${maxB}`,
      girlsRange: `${minG === Infinity ? 0 : minG} - ${maxG}`,
      outstandingRange: `${minOut === Infinity ? 0 : minOut} - ${maxOut}`,
      activeRange: `${minAct === Infinity ? 0 : minAct} - ${maxAct}`,
      developingRange: `${minDev === Infinity ? 0 : minDev} - ${maxDev}`,
      attentionRange: `${minAtt === Infinity ? 0 : minAtt} - ${maxAtt}`,
      showNotification: true
    };

    return { groups: resultGroups, alternatives, stats };
  };

  const splitGroups = () => {
    if (students.length === 0) return;
    const effectiveG = getEffectiveNumGroups();
    const { groups: resultGroups, alternatives, stats } = generateBalancedGroupsAlgorithm(students, effectiveG);
    setShuffleStats(stats);
    setGroups(resultGroups);
    setCachedAlternatives(alternatives);
    setActiveAlternativeIndex(0);
    saveGroupsState(resultGroups, effectiveG);
  };

  const handleSelectAlternative = (index: number) => {
    if (cachedAlternatives[index]) {
      setActiveAlternativeIndex(index);
      setGroups(cachedAlternatives[index]);
      saveGroupsState(cachedAlternatives[index], cachedAlternatives[index].length);
    }
  };

  // Reset / Clear all members across groups (so no names appear in any group card)
  const handleClearAllGroups = () => {
    const currentCount = groups.length > 0 ? groups.length : numGroups;
    const clearedGroups: Group[] = Array.from({ length: currentCount }, (_, idx) => ({
      id: idx + 1,
      name: `ក្រុមទី${idx + 1}`,
      members: []
    }));
    setGroups(clearedGroups);
    saveGroupsState(clearedGroups, currentCount);
    setShuffleStats(null);
  };

  // Whether there are any assigned student members in the current groups
  const hasAssignedMembers = groups.length > 0 && groups.some(g => g.members && g.members.length > 0);

  // Add Points or Deduct Points for all members of a specific group
  const handleAddGroupScore = (groupId: number, customPoints?: number) => {
    const pointsStr = groupScoreInputs[groupId] || '';
    const pointsVal = customPoints !== undefined ? customPoints : parseInt(pointsStr, 10);

    if (isNaN(pointsVal)) {
      appToast('សូមបញ្ចូលពិន្ទុជាលេខត្រឹមត្រូវ!', 'warning');
      return;
    }

    const targetGroup = groups.find(g => g.id === groupId);
    if (targetGroup && onAwardGroupWorkPoints) {
      const memberIds = targetGroup.members.map(m => m.id);
      onAwardGroupWorkPoints(memberIds, pointsVal);
    }

    const updatedGroups = groups.map(g => {
      if (g.id === groupId) {
        return {
          ...g,
          members: g.members.map(m => {
            const currentGScore = m.groupScore || 0;
            return { ...m, groupScore: currentGScore + pointsVal };
          })
        };
      }
      return g;
    });

    setGroups(updatedGroups);
    saveGroupsState(updatedGroups);

    // Reset input for this group
    setGroupScoreInputs(prev => ({ ...prev, [groupId]: '' }));
  };

  // Reset points for all members of a specific group back to 0
  const handleConfirmResetGroupScore = (targetGroup: Group) => {
    // Deduct each member's current groupScore from monthly groupWork score
    if (onAwardGroupWorkPoints) {
      targetGroup.members.forEach(member => {
        const currentGScore = member.groupScore || 0;
        if (currentGScore !== 0) {
          onAwardGroupWorkPoints([member.id], -currentGScore);
        }
      });
    }

    const updatedGroups = groups.map(g => {
      if (g.id === targetGroup.id) {
        return {
          ...g,
          members: g.members.map(m => ({ ...m, groupScore: 0 }))
        };
      }
      return g;
    });

    setGroups(updatedGroups);
    saveGroupsState(updatedGroups);
    setResetGroupTarget(null);
  };

  // Update score of a single member inside a group (E.g. add representative points or deduct active warnings)
  const handleUpdateStudentScore = (groupId: number, studentId: string, delta: number) => {
    if (onAwardGroupWorkPoints) {
      onAwardGroupWorkPoints([studentId], delta);
    }

    const updatedGroups = groups.map(g => {
      if (g.id === groupId) {
        return {
          ...g,
          members: g.members.map(m => {
            if (m.id === studentId) {
              const currentGScore = m.groupScore || 0;
              return { ...m, groupScore: currentGScore + delta };
            }
            return m;
          })
        };
      }
      return g;
    });

    setGroups(updatedGroups);
    saveGroupsState(updatedGroups);
  };

  // Export current groups and their points to styled Excel sheets
  const exportGroupsToExcel = async () => {
    if (groups.length === 0) return;
    const XLSX = await import('xlsx');

    // Prepared group scores rows
    const rows: any[] = [];
    groups.forEach(g => {
      g.members.forEach(m => {
        const liveStudent = students.find(s => s.id === m.id);
        const groupScoreVal = m.groupScore || 0;
        const generalScoreVal = liveStudent ? liveStudent.score : (m.score || 0);
        rows.push({
          'ក្រុមរៀន': g.name,
          'ឈ្មោះសិស្ស': m.name,
          'ភេទ': m.gender || 'មិនស្គាល់',
          'តួនាទី': m.assignedRole || 'សមាជិក',
          'ពិន្ទុក្នុងក្រុម (ពិន្ទុក្រុម)': groupScoreVal,
          'ពិន្ទុក្នុងថ្នាក់រៀន (ក្ដារចុច/បង្វិល)': generalScoreVal
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(rows);

    // Set widths
    ws['!cols'] = [
      { wch: 15 }, // group
      { wch: 25 }, // name
      { wch: 10 }, // gender
      { wch: 15 }, // role
      { wch: 22 }, // group score
      { wch: 30 }  // general class score
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ពិន្ទុតាមក្រុម');

    // List of overall state
    const overallRecords = students.map(s => {
      // Find this student in existing groups to report their groupScore, or 0 if not assigned
      let groupAssigned = 'មិនទាន់បែងចែកក្រុម';
      let currentGroupScore = 0;
      for (const g of groups) {
        const member = g.members.find(m => m.id === s.id);
        if (member) {
          groupAssigned = g.name;
          currentGroupScore = member.groupScore || 0;
          break;
        }
      }

      return {
        'ឈ្មោះសិស្ស': s.name,
        'ភេទ': s.gender || 'មិនស្គាល់',
        'សាលា/ថ្នាក់': activeClassName,
        'ក្រុមដែលបានបែងចែក': groupAssigned,
        'ពិន្ទុក្នុងក្រុម (ពិន្ទុក្រុម)': currentGroupScore,
        'ពិន្ទុសរុបក្នុងថ្នាក់ (ក្ដារចុច/បង្វិល)': s.score
      };
    });

    const wsOverall = XLSX.utils.json_to_sheet(overallRecords);
    wsOverall['!cols'] = [
      { wch: 25 },
      { wch: 10 },
      { wch: 15 },
      { wch: 25 },
      { wch: 22 },
      { wch: 30 }
    ];
    XLSX.utils.book_append_sheet(wb, wsOverall, 'បញ្ជីរួមគ្រប់សិស្ស');

    const safeClassName = (activeClassName || 'class').replace(/[/\\?%*:|"<>]/g, '_');
    XLSX.writeFile(wb, `របាយការណ៍ពិន្ទុ_ថ្នាក់_${safeClassName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-6">
      {/* Sub-Tabs Switcher */}
      <div className={`p-1.5 rounded-2xl border flex items-center gap-2 max-w-full overflow-x-auto no-scrollbar shadow-xs ${
        isDarkMode ? 'bg-[#272525] border-slate-800/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]' : 'bg-slate-100/90 border-slate-200'
      }`}>
        <button
          type="button"
          onClick={() => setActiveSubTab('groups')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeSubTab === 'groups'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : isDarkMode ? 'text-slate-300 hover:text-white hover:bg-slate-800/60' : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{language === 'km' ? 'បែងចែកក្រុម (Groups)' : 'Divide Groups'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('scores')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeSubTab === 'scores'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/25'
              : isDarkMode ? 'text-slate-300 hover:text-white hover:bg-slate-800/60' : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
          }`}
        >
          <Table className="w-4 h-4 text-emerald-400" />
          <span>{language === 'km' ? 'បញ្ចូលពិន្ទុ & តារាងពិន្ទុ' : 'Score Sheet'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('stopwatch')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeSubTab === 'stopwatch'
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-indigo-600/25'
              : isDarkMode ? 'text-slate-300 hover:text-white hover:bg-slate-800/60' : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
          }`}
        >
          <Timer className="w-4 h-4 text-cyan-400 animate-pulse" />
          <span>Stopwatch & Timer</span>
        </button>
      </div>

      {activeSubTab === 'stopwatch' ? (
        <StopwatchPanel
          isDarkMode={isDarkMode}
          teacher={teacher}
          activeClassId={activeClassId}
          className={activeClassName}
          onNavigateTab={onNavigateTab}
          initialWidget="stopwatch"
        />
      ) : activeSubTab === 'scores' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setActiveSubTab('groups')}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                isDarkMode ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{language === 'km' ? 'ត្រឡប់ទៅបែងចែកក្រុមវិញ' : 'Back to Groups'}</span>
            </button>
          </div>
          <StudentScoreTable
            students={students}
            classes={classes && classes.length > 0 ? classes : [{ id: activeClassId, name: activeClassName }]}
            activeClassId={activeClassId}
            isDarkMode={isDarkMode}
            onUpdateStudentDetail={onUpdateStudentDetail}
          />
        </div>
      ) : (
        <>
          {/* Set Number of Teams Panel */}
          <div className={`p-6 rounded-3xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6 border transition-all duration-300 ${
            isDarkMode ? 'bg-[#272525] border-slate-800/80 shadow-md' : 'bg-white border-slate-200 shadow-sm'
          }`}>
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-305 duration-300 ${
                isDarkMode ? 'bg-indigo-950/40 text-indigo-400 border border-indigo-500/20' : 'bg-indigo-50 text-indigo-600'
              }`}>
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h2 className={`text-xl font-extrabold leading-tight transition-all duration-300 ${
                  isDarkMode ? 'text-white' : 'text-slate-800'
                }`}>
                  {language === 'km' ? 'កំណត់ការបែងចែកក្រុមស្មើគ្នា' : 'Balanced Group Divider'}
                </h2>
                <p className={`text-xs mt-1 font-semibold flex items-center gap-2 flex-wrap transition-all duration-300 ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}>
                  <span>{language === 'km' ? 'ថ្នាក់៖' : 'Class:'} <span className={`font-bold ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`}>{activeClassName}</span></span>
                  <span>•</span>
                  <span>{language === 'km' ? 'សិស្សសរុប៖' : 'Total Students:'} <span className={`font-bold ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`}>{students.length} {language === 'km' ? 'នាក់' : 'students'}</span></span>
                  <span>•</span>
                  <span className="text-emerald-500 dark:text-emerald-400 font-bold">
                    {divisionMode === 'by-groups' 
                      ? (language === 'km' ? `~${Math.round(students.length / Math.max(1, numGroups))} នាក់/ក្រុម` : `~${Math.round(students.length / Math.max(1, numGroups))} per group`)
                      : (language === 'km' ? `បែងចែកបាន ${getEffectiveNumGroups()} ក្រុម` : `${getEffectiveNumGroups()} groups`)}
                  </span>
                </p>
              </div>
            </div>

            {/* Adjusters & Buttons */}
            <div className="flex flex-wrap items-center gap-3 self-end lg:self-auto">
              {/* Division Mode Switcher: By Groups vs By Members */}
              <div className={`flex items-center p-1 rounded-2xl border transition-all ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}>
                <button
                  type="button"
                  onClick={() => {
                    setDivisionMode('by-groups');
                    localStorage.setItem(`khmer_teacher_divided_mode_${activeClassId}`, 'by-groups');
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    divisionMode === 'by-groups'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="បែងចែកដោយកំណត់ចំនួនក្រុម"
                >
                  {language === 'km' ? 'ចំនួនក្រុម' : 'By Groups'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDivisionMode('by-members');
                    localStorage.setItem(`khmer_teacher_divided_mode_${activeClassId}`, 'by-members');
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    divisionMode === 'by-members'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="បែងចែកដោយកំណត់ចំនួនសមាជិកក្នុងមួយក្រុម"
                >
                  {language === 'km' ? 'សមាជិក/ក្រុម' : 'Members/Group'}
                </button>
              </div>

              {/* Stepper for number of groups or members per group */}
              <div className={`flex items-center rounded-2xl p-1 shadow-inner select-none border transition-all duration-300 ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}>
                <button
                  onClick={handleDecrement}
                  disabled={divisionMode === 'by-groups' ? numGroups <= 2 : membersPerGroup <= 2}
                  className={`w-10 h-10 flex items-center justify-center rounded-xl disabled:opacity-40 transition-all cursor-pointer border ${
                    isDarkMode 
                      ? 'text-slate-400 bg-slate-900 border-slate-800 hover:bg-slate-800' 
                      : 'text-slate-600 bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                  title={divisionMode === 'by-groups' ? 'ថយចុះចំនួនក្រុម' : 'ថយចុះចំនួនសមាជិកក្នុងមួយក្រុម'}
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-2 text-center flex flex-col items-center min-w-[56px]">
                  <span className={`text-base font-black font-mono leading-none transition-all duration-300 ${
                    isDarkMode ? 'text-white' : 'text-slate-800'
                  }`}>
                    {divisionMode === 'by-groups' ? numGroups : membersPerGroup}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 leading-tight">
                    {divisionMode === 'by-groups' 
                      ? (language === 'km' ? 'ក្រុម' : 'groups') 
                      : (language === 'km' ? 'នាក់/ក្រុម' : 'mbrs')}
                  </span>
                </div>
                <button
                  onClick={handleIncrement}
                  disabled={divisionMode === 'by-groups' ? numGroups >= (students.length || 10) : membersPerGroup >= (students.length || 15)}
                  className={`w-10 h-10 flex items-center justify-center rounded-xl disabled:opacity-40 transition-all cursor-pointer border ${
                    isDarkMode 
                      ? 'text-slate-400 bg-slate-900 border-slate-800 hover:bg-slate-800' 
                      : 'text-slate-600 bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                  title={divisionMode === 'by-groups' ? 'បន្ថែមចំនួនក្រុម' : 'បន្ថែមចំនួនសមាជិកក្នុងមួយក្រុម'}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* Score Table / Enter Scores direct shortcut button */}
              <button
                type="button"
                onClick={() => setActiveSubTab('scores')}
                className={`p-2.5 rounded-2xl font-bold flex items-center justify-center border transition-all cursor-pointer shadow-sm active:scale-95 ${
                  isDarkMode 
                    ? 'bg-emerald-950/40 border-emerald-900/50 text-emerald-300 hover:bg-emerald-900/60' 
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                }`}
                title={language === 'km' ? 'បញ្ចូលពិន្ទុ' : 'Enter Scores'}
              >
                <Table className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </button>

              {/* Quick View, Copy, Paste, & Edit All Students */}
              <button
                type="button"
                onClick={() => setShowQuickEditModal(true)}
                className={`p-2.5 rounded-2xl font-bold flex items-center justify-center border transition-all cursor-pointer shadow-sm active:scale-95 ${
                  isDarkMode 
                    ? 'bg-purple-950/40 border-purple-900/50 text-purple-300 hover:bg-purple-900/60' 
                    : 'bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100'
                }`}
                title={language === 'km' ? 'បញ្ជី & កែឈ្មោះសិស្ស' : 'Edit Names'}
              >
                <ClipboardList className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </button>

              {/* Stopwatch direct shortcut button */}
              <button
                type="button"
                onClick={() => setActiveSubTab('stopwatch')}
                className={`p-2.5 rounded-2xl font-bold flex items-center justify-center border transition-all cursor-pointer shadow-sm active:scale-95 ${
                  isDarkMode 
                    ? 'bg-blue-950/40 border-blue-900/50 text-blue-300 hover:bg-blue-900/60' 
                    : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                }`}
                title={language === 'km' ? 'Stopwatch & នាឡិកាកំណត់ម៉ោង' : 'Stopwatch'}
              >
                <Timer className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-pulse" />
              </button>

              {groups.length > 0 && (
                <button
                  onClick={exportGroupsToExcel}
                  className="p-2.5 bg-green-500 hover:bg-green-600 text-white rounded-2xl font-bold flex items-center justify-center shadow-md shadow-green-500/10 cursor-pointer"
                  title={language === 'km' ? 'ទាញយករបាយការណ៍ពិន្ទុ (Excel)' : 'Export Excel'}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                </button>
              )}

              {/* Main Divide / Shuffle Button */}
              <button
                onClick={splitGroups}
                disabled={students.length === 0}
                className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 text-white rounded-2xl font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer active:scale-95 transition-all"
                title={language === 'km' ? 'បែងចែកក្រុមស្វ័យប្រវត្តិតាមតុល្យភាព' : 'Divide Groups Now'}
              >
                <Shuffle className="w-4 h-4" />
                <span>{language === 'km' ? 'បែងចែក / ឆ្លាស់ថ្មី' : 'Divide / Shuffle'}</span>
              </button>

              {/* Dynamic Delete / Redivide Button */}
              {hasAssignedMembers ? (
                <button
                  type="button"
                  onClick={handleClearAllGroups}
                  disabled={students.length === 0}
                  className={`p-2.5 rounded-2xl font-bold flex items-center justify-center border transition-all cursor-pointer shadow-sm active:scale-95 ${
                    isDarkMode 
                      ? 'bg-rose-950/40 border-rose-900/50 text-rose-300 hover:bg-rose-900/60 hover:text-white' 
                      : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 hover:text-rose-800'
                  }`}
                  title={language === 'km' ? 'លុប/បែងចែកឡើងវិញ' : 'Clear/Reset'}
                >
                  <RotateCcw className="w-4 h-4 text-rose-500" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsSpinWheelOpen(true)}
                  disabled={students.length === 0}
                  className="p-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 text-white rounded-2xl font-bold flex items-center justify-center shadow-lg shadow-purple-600/20 cursor-pointer active:scale-95 transition-all"
                  title={language === 'km' ? 'បង្វិលកង់បែងចែកក្រុម' : 'Re-divide Groups'}
                >
                  <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                </button>
              )}
            </div>
          </div>

      {/* Alternative Permutations Selector Chips */}
      {cachedAlternatives.length > 1 && (
        <div className={`p-3.5 rounded-2xl border flex items-center gap-2.5 overflow-x-auto scrollbar-none transition-all ${
          isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}>
          <div className="flex items-center gap-1.5 shrink-0 text-xs font-black text-slate-500 dark:text-slate-400">
            <Shuffle className="w-3.5 h-3.5 text-indigo-500" />
            <span>{language === 'km' ? 'ជម្រើសឆ្លាស់ស្មើភាព (' + cachedAlternatives.length + ')៖' : 'Fair Combinations:'}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {cachedAlternatives.map((alt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectAlternative(idx)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                  activeAlternativeIndex === idx
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/25 scale-105'
                    : isDarkMode 
                      ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white' 
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {language === 'km' ? `ជម្រើសទី ${idx + 1}` : `Option ${idx + 1}`}
              </button>
            ))}
            <button
              type="button"
              onClick={splitGroups}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center gap-1 shrink-0 cursor-pointer transition-all active:scale-95"
              title="ឆ្លាស់បង្កើតជម្រើសថ្មីបន្ថែមទៀត"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{language === 'km' ? 'ឆ្លាស់ថ្មីទៀត' : 'Re-shuffle'}</span>
            </button>
          </div>
        </div>
      )}

      {shuffleStats && (
        <div className={`p-4 rounded-3xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all duration-300 animate-in fade-in slide-in-from-top-4 duration-300 ${
          isDarkMode ? 'bg-indigo-950/20 border-indigo-500/20 text-slate-300' : 'bg-indigo-50/50 border-indigo-100 text-slate-700'
        }`}>
          <div className="flex items-center gap-3">
            <span className="text-xl shrink-0">✨</span>
            <div className="text-left">
              <p className="text-xs font-bold font-sans">
                {language === 'km' 
                  ? <>វិភាគចម្លាស់៖ <span className="font-extrabold text-indigo-600 dark:text-indigo-400">{shuffleStats.combinationsTested.toLocaleString()} របៀប</span> • រកឃើញចម្លាស់ស្មើភាពខ្ពស់៖ <span className="font-extrabold text-indigo-600 dark:text-indigo-300">{shuffleStats.fairPermutationsCount} ជម្រើស</span></>
                  : <>Tested: <span className="font-extrabold text-indigo-600 dark:text-indigo-400">{shuffleStats.combinationsTested.toLocaleString()}</span> • Balanced combinations found: <span className="font-extrabold text-indigo-600 dark:text-indigo-300">{shuffleStats.fairPermutationsCount}</span></>}
              </p>
              <p className="text-[11px] mt-0.5 opacity-80 leading-relaxed font-semibold">
                {language === 'km' 
                  ? 'តុល្យភាពយេនឌ័រ (ប្រុស/ស្រី) និងសមត្ថភាពសិស្សទាំង៤កម្រិត (ឆ្នើម, សកម្ម, កំពុងរីកចម្រើន, គួរឱ្យបារម្ភ) ត្រូវបានបែងចែកស្មើគ្នាគ្រប់គ្រុប!'
                  : 'Fairly distributes male/female ratio and all 4 student capability tiers (Outstanding, Active, Developing, Needs Attention) equally across all groups!'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20" title="ប្រុសក្នុងមួយក្រុម">
              ♂ {language === 'km' ? `ប្រុស៖ ${shuffleStats.boysRange}` : `Boys: ${shuffleStats.boysRange}`}
            </span>
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20" title="ស្រីក្នុងមួយក្រុម">
              ♀ {language === 'km' ? `ស្រី៖ ${shuffleStats.girlsRange}` : `Girls: ${shuffleStats.girlsRange}`}
            </span>
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20" title="សិស្សឆ្នើម">
              🌟 {language === 'km' ? `ឆ្នើម៖ ${shuffleStats.outstandingRange}` : `Out: ${shuffleStats.outstandingRange}`}
            </span>
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20" title="សិស្សសកម្ម">
              ⚡ {language === 'km' ? `សកម្ម៖ ${shuffleStats.activeRange}` : `Act: ${shuffleStats.activeRange}`}
            </span>
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20" title="សិស្សកំពុងរីកចម្រើន">
              📈 {language === 'km' ? `រីកចម្រើន៖ ${shuffleStats.developingRange}` : `Dev: ${shuffleStats.developingRange}`}
            </span>
            <span className="text-[10px] font-extrabold font-mono px-2 py-1 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20" title="សិស្សគួរឱ្យបារម្ភ">
              🛡️ {language === 'km' ? `បារម្ភ៖ ${shuffleStats.attentionRange}` : `Att: ${shuffleStats.attentionRange}`}
            </span>
          </div>
        </div>
      )}

      {/* Divided Groups Content Grid */}
      {groups.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {groups.map((group) => (
            <div
              key={group.id}
              className={`rounded-3xl p-5 shadow-sm hover:shadow-md transition-all duration-300 flex flex-col border ${
                isDarkMode ? 'bg-[#0e1524] border-slate-800/80' : 'bg-white border-slate-200'
              }`}
            >
              {/* Group Title and Info */}
              <div className={`flex items-center justify-between border-b pb-3 mb-2 transition-all duration-300 ${
                isDarkMode ? 'border-slate-800/80 border-indigo-950/30' : 'border-slate-100'
              }`}>
                <div className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold transition-all duration-300 ${
                    isDarkMode ? 'bg-indigo-500/20 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
                  }`}>
                    {group.id}
                  </div>
                  <h3 className={`font-extrabold font-sans text-base transition-all duration-300 ${
                    isDarkMode ? 'text-indigo-400' : 'text-indigo-600'
                  }`}>
                    {language === 'km' ? group.name : `Group ${group.id}`}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  {/* Reset Score button per group: ដាក់ពិន្ទុឡើងវិញ */}
                  <button
                    type="button"
                    onClick={() => setResetGroupTarget(group)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all cursor-pointer border active:scale-95 shadow-xs ${
                      isDarkMode 
                        ? 'bg-rose-950/40 border-rose-900/50 text-rose-300 hover:bg-rose-900/60 hover:text-white' 
                        : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100 hover:text-rose-800'
                    }`}
                    title={language === 'km' ? 'កំណត់ពិន្ទុឡើងវិញសម្រាប់ក្រុមនេះ' : 'Reset score for this group'}
                  >
                    <RotateCcw className="w-3 h-3 text-rose-500" />
                    <span>{language === 'km' ? 'ដាក់ពិន្ទុឡើងវិញ' : 'Reset Score'}</span>
                  </button>

                  <span className={`text-[11px] font-black px-2.5 py-1 rounded-xl uppercase transition-all duration-300 ${
                    isDarkMode ? 'bg-indigo-950/40 text-indigo-300' : 'bg-indigo-50 text-indigo-650'
                  }`}>
                    {group.members.length} {language === 'km' ? 'នាក់' : 'members'}
                  </span>
                </div>
              </div>

              {/* Group Metrics Bar (Gender Ratio & 4 Academic Status breakdown) */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3 text-[11px] font-extrabold">
                <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900/60 px-2.5 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800">
                  <span className="text-blue-500 flex items-center gap-0.5 font-mono">♂ {group.members.filter(m => m.gender === 'ប្រុស').length}</span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <span className="text-pink-500 flex items-center gap-0.5 font-mono">♀ {group.members.filter(m => m.gender === 'ស្រី').length}</span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold border border-amber-500/20" title="សិស្សឆ្នើម">
                    🌟 {group.members.filter(m => normalizeStatus(m.status) === 'ឆ្នើម').length}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold border border-indigo-500/20" title="សិស្សសកម្ម">
                    ⚡ {group.members.filter(m => normalizeStatus(m.status) === 'សកម្ម').length}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20" title="សិស្សកំពុងរីកចម្រើន">
                    📈 {group.members.filter(m => normalizeStatus(m.status) === 'កំពុងរីកចម្រើន').length}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold border border-rose-500/20" title="សិស្សគួរឱ្យបារម្ភ">
                    🛡️ {group.members.filter(m => normalizeStatus(m.status) === 'គួរឱ្យបារម្ភ').length}
                  </span>
                </div>
              </div>

              {/* Score Group Interface */}
              <div className={`p-3.5 rounded-2xl mb-4 space-y-2 border transition-all duration-300 ${
                isDarkMode ? 'bg-slate-950/50 border-slate-800/80' : 'bg-indigo-50/40 border-indigo-100/50'
              }`}>
                <span className={`block text-[11px] font-black uppercase tracking-wider transition-all duration-300 ${
                  isDarkMode ? 'text-indigo-400' : 'text-indigo-700'
                }`}>
                  🎯 {language === 'km' ? 'ដាក់ពិន្ទុឲ្យក្រុម' : 'Award Group Score'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleAddGroupScore(group.id, 1)}
                    className="flex-1 py-1 px-1 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold rounded-lg text-xs transition-colors active:scale-95 cursor-pointer"
                    title={language === 'km' ? 'បន្ថែម 1 ពិន្ទុគ្រប់គ្នា' : '+1 to all members'}
                  >
                    +1
                  </button>
                  <button
                    onClick={() => handleAddGroupScore(group.id, 5)}
                    className="flex-1 py-1 px-1 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-xs transition-colors active:scale-95 cursor-pointer"
                    title={language === 'km' ? 'បន្ថែម 5 ពិន្ទុគ្រប់គ្នា' : '+5 to all members'}
                  >
                    +5
                  </button>
                  <button
                    onClick={() => handleAddGroupScore(group.id, -1)}
                    className="flex-1 py-1 px-1 bg-rose-500 hover:bg-rose-600 text-white font-extrabold rounded-lg text-xs transition-colors active:scale-95 cursor-pointer"
                    title={language === 'km' ? 'ដក 1 ពិន្ទុគ្រប់គ្នា' : '-1 from all members'}
                  >
                    -1
                  </button>
                  <button
                    onClick={() => handleAddGroupScore(group.id, -5)}
                    className="flex-1 py-1 px-1 bg-rose-600 hover:bg-rose-700 text-white font-extrabold rounded-lg text-xs transition-colors active:scale-95 cursor-pointer"
                    title={language === 'km' ? 'ដក 5 ពិន្ទុគ្រប់គ្នា' : '-5 from all members'}
                  >
                    -5
                  </button>

                  <div className={`w-[1.2px] h-6 mx-0.5 transition-all duration-300 ${
                    isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
                  }`} />

                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      placeholder={language === 'km' ? 'ពិន្ទុ' : 'Pts'}
                      value={groupScoreInputs[group.id] || ''}
                      onChange={(e) => setGroupScoreInputs(prev => ({ ...prev, [group.id]: e.target.value }))}
                      className={`w-12 text-center text-xs font-black rounded-lg py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 border transition-all duration-300 ${
                        isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    />
                    <button
                      onClick={() => handleAddGroupScore(group.id)}
                      className="p-1 min-w-[28px] h-7 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg flex items-center justify-center transition-all cursor-pointer active:scale-95"
                      title={language === 'km' ? 'បញ្ចូលពិន្ទុពិសេស' : 'Apply Score'}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Members List */}
              <div className="flex-1 space-y-2">
                {group.members.length === 0 ? (
                  <div className={`py-8 px-4 rounded-2xl border border-dashed flex flex-col items-center justify-center text-center transition-all ${
                    isDarkMode ? 'border-slate-800/80 bg-slate-950/20 text-slate-500' : 'border-slate-200 bg-slate-50/50 text-slate-400'
                  }`}>
                    <Users className="w-6 h-6 mb-1.5 opacity-40" />
                    <p className="text-xs font-bold">គ្មានសមាជិកក្នុងក្រុម</p>
                    <p className="text-[10px] mt-0.5 opacity-70">ចុច «បែងចែក / ឆ្លាស់ថ្មី» ដើម្បីរៀបចំក្រុមស្មើភាព</p>
                  </div>
                ) : (
                  group.members.map((member) => {
                    const liveStudent = students.find(s => s.id === member.id);
                    const liveGroupScore = member.groupScore || 0;
                    const studentStatus = normalizeStatus(liveStudent?.status || member.status);

                    return (
                      <div
                        key={member.id}
                        className={`flex items-center justify-between p-2.5 rounded-2xl transition-all border ${
                          isDarkMode 
                            ? 'bg-slate-950/20 border-indigo-950/30 text-slate-300 hover:border-slate-800' 
                            : 'bg-slate-50 border-slate-100 text-slate-700 hover:border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {liveStudent?.avatarUrl || member.avatarUrl ? (
                            <img
                              src={liveStudent?.avatarUrl || member.avatarUrl}
                              alt={member.name}
                              className="w-6 h-6 rounded-lg object-cover shrink-0 select-none border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <span className="text-base shrink-0 select-none">
                              {liveStudent?.emoji || member.emoji || (member.gender === 'ស្រី' ? '👧' : '👦')}
                            </span>
                          )}
                          <div className="truncate text-left">
                            <div className="truncate text-sm font-bold flex items-center gap-1.5 flex-wrap">
                              <span className={`truncate transition-all duration-300 ${
                                isDarkMode ? 'text-slate-200' : 'text-slate-800'
                              }`}>{member.name}</span>
                              <span className={`text-[11px] font-extrabold shrink-0 transition-all duration-300 ${
                                isDarkMode ? 'text-indigo-300' : 'text-slate-500'
                              }`}>
                                ({member.assignedRole || 'សមាជិក'})
                              </span>
                              {member.gender && (
                                <span className={`text-[10px] font-black shrink-0 ${member.gender === 'ប្រុស' ? 'text-blue-500' : 'text-pink-500'}`} title={member.gender}>
                                  {member.gender === 'ប្រុស' ? '♂' : '♀'}
                                </span>
                              )}
                              {/* Status Badge */}
                              <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 flex items-center gap-0.5 ${
                                studentStatus === 'ឆ្នើម'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                                  : studentStatus === 'សកម្ម'
                                  ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30'
                                  : studentStatus === 'គួរឱ្យបារម្ភ'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              }`}>
                                {studentStatus === 'ឆ្នើម' ? '🌟 ឆ្នើម' :
                                 studentStatus === 'សកម្ម' ? '⚡ សកម្ម' :
                                 studentStatus === 'គួរឱ្យបារម្ភ' ? '🛡️ គួរឱ្យបារម្ភ' : '📈 រីកចម្រើន'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Score control actions for individual students */}
                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          {/* Current Group Score */}
                          <div className="flex flex-col items-center">
                            <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-black min-w-[42px] justify-center shadow-inner transition-all duration-300 ${
                              isDarkMode ? 'bg-emerald-950/20 text-emerald-400' : 'bg-emerald-50 text-emerald-600'
                            }`} title="ពិន្ទុក្នុងក្រុម">
                              <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                              <span>{liveGroupScore}</span>
                            </div>
                          </div>

                          {/* Increment Student Group Score */}
                          <button
                            onClick={() => handleUpdateStudentScore(group.id, member.id, 1)}
                            className={`w-6 h-6 flex items-center justify-center rounded-lg text-xs font-black transition-all shrink-0 cursor-pointer active:scale-90 ${
                              isDarkMode 
                                ? 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-white' 
                                : 'bg-emerald-500/10 hover:bg-emerald-500 text-emerald-600 hover:text-white'
                            }`}
                            title="បន្ថែម ១ ពិន្ទុក្រុម"
                          >
                            +
                          </button>

                          {/* Decrement Student Group Score */}
                          <button
                            onClick={() => handleUpdateStudentScore(group.id, member.id, -1)}
                            className={`w-6 h-6 flex items-center justify-center rounded-lg text-xs font-black transition-all shrink-0 cursor-pointer active:scale-90 ${
                              isDarkMode 
                                ? 'bg-rose-500/20 hover:bg-rose-500 text-rose-400 hover:text-white' 
                                : 'bg-rose-500/10 hover:bg-rose-500 text-rose-600 hover:text-white'
                            }`}
                            title="ដក ១ ពិន្ទុក្រុម"
                          >
                            -
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`text-center py-20 border border-dashed rounded-3xl transition-all duration-300 p-6 ${
          isDarkMode ? 'bg-slate-900/40 border-slate-800' : 'bg-white border-slate-200'
        }`}>
          <Users className={`w-12 h-12 mx-auto mb-2 opacity-50 transition-all duration-300 ${
            isDarkMode ? 'text-slate-700' : 'text-slate-300'
          }`} />
          {students.length === 0 ? (
            <div>
              <p className={`text-sm font-bold mb-3 transition-all duration-300 ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}>
                មិនទាន់មានឈ្មោះសិស្សនៅក្នុងថ្នាក់នេះនៅឡើយទេ សូមបញ្ចូលឈ្មោះសិស្សដើម្បីចាប់ផ្ដើមបែងចែកក្រុម!
              </p>
              <button
                type="button"
                onClick={() => setShowQuickEditModal(true)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-bold transition-all flex items-center gap-2 shadow-md cursor-pointer mx-auto active:scale-95"
              >
                <ClipboardList className="w-4 h-4" />
                <span>បញ្ចូល ឬ បិទភ្ជាប់ឈ្មោះសិស្សទាំងអស់</span>
              </button>
            </div>
          ) : (
            <div>
              <p className={`text-sm font-bold mb-3 transition-all duration-300 ${
                isDarkMode ? 'text-slate-500' : 'text-slate-400'
              }`}>
                សូមចុចប៊ូតុង «បែងចែកក្រុមឥឡូវនេះ» ដើម្បីកំណត់ក្រុមស្មើគ្នាដែលមានសិស្សចម្រុះគ្រប់ប្រភេទ!
              </p>
              <button
                type="button"
                onClick={() => setShowQuickEditModal(true)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>មើល/កែឈ្មោះសិស្ស ({students.length} នាក់)</span>
              </button>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Quick View, Edit, Copy & Paste Modal */}
      <StudentQuickEditModal
        isOpen={showQuickEditModal}
        onClose={() => setShowQuickEditModal(false)}
        students={students}
        className={activeClassName}
        isDarkMode={isDarkMode}
        onSave={async (names, mode) => {
          if (onBatchSyncStudents) {
            await onBatchSyncStudents(names, mode);
          }
        }}
      />

      {/* Confirmation Modal for Resetting Group Points: ដាក់ពិន្ទុឡើងវិញ */}
      {resetGroupTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className={`w-full max-w-md rounded-3xl p-6 shadow-2xl border transition-all duration-300 transform scale-100 animate-in zoom-in-95 duration-200 ${
              isDarkMode ? 'bg-[#121829] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Header / Icon */}
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black font-sans">
                  ដាក់ពិន្ទុឡើងវិញ
                </h3>
                <p className={`text-xs font-semibold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  {resetGroupTarget.name}
                </p>
              </div>
            </div>

            {/* Content */}
            <div className={`p-4 rounded-2xl mb-6 text-sm leading-relaxed border ${
              isDarkMode ? 'bg-slate-900/60 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-100 text-slate-700'
            }`}>
              <p className="font-bold mb-1.5">
                តើអ្នកពិតជាចង់ដាក់ពិន្ទុឡើងវិញសម្រាប់ «{resetGroupTarget.name}» មែនទេ?
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ពិន្ទុដែលបានផ្ដល់ដល់សមាជិកទាំងអស់ក្នុងក្រុមនេះនឹងត្រូវកំណត់ទៅ 0 ឡើងវិញ។
              </p>
            </div>

            {/* Action Buttons: ទេ and ដាក់ពិន្ទុឡើងវិញ */}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setResetGroupTarget(null)}
                className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all cursor-pointer border ${
                  isDarkMode 
                    ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-750 hover:text-white' 
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ទេ
              </button>
              <button
                type="button"
                onClick={() => handleConfirmResetGroupScore(resetGroupTarget)}
                className="px-5 py-2.5 rounded-2xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white shadow-lg shadow-rose-600/20 transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ដាក់ពិន្ទុឡើងវិញ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spin Wheel Group Division Modal */}
      <SpinWheelGroupModal
        isOpen={isSpinWheelOpen}
        onClose={() => setIsSpinWheelOpen(false)}
        students={students}
        numGroups={getEffectiveNumGroups()}
        isDarkMode={isDarkMode}
        generateBalancedGroups={(studentList, numG) => generateBalancedGroupsAlgorithm(studentList, numG)}
        onCompleteDivision={(dividedGroups, stats) => {
          setGroups(dividedGroups);
          if (stats) setShuffleStats(stats);
          saveGroupsState(dividedGroups, getEffectiveNumGroups());
        }}
        onStepProgress={(progressGroups) => {
          setGroups(progressGroups);
        }}
      />
    </div>
  );
}
