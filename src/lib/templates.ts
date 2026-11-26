import { Question } from '../types';

export interface PrebuiltLesson {
  id: string;
  title: string;
  subject: 'math' | 'physics' | 'chemistry' | 'history';
  description: string;
  sourceText: string;
  questions: Question[];
}

export const PREBUILT_LESSONS: PrebuiltLesson[] = [];
