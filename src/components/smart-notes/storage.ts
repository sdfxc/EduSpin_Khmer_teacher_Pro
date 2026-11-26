import { Notebook, NotebookPage } from './types';

const STORAGE_KEY = 'khmer_smart_notes_notebooks_v1';
const ACTIVE_NOTEBOOK_KEY = 'khmer_smart_notes_active_id_v1';

// Create a clean, blank notebook with no pre-populated sample content
export function createDefaultNotebook(): Notebook {
  const now = Date.now();
  const page1: NotebookPage = {
    id: `page-${now}-1`,
    title: 'ទំព័រទី ១',
    template: 'ruled',
    backgroundColor: '#ffffff',
    strokes: [],
    shapes: [],
    texts: [],
    images: [],
    equations: [],
    createdAt: now,
    updatedAt: now
  };

  return {
    id: `nb-${now}`,
    title: 'សៀវភៅកំណត់ត្រាថ្មី',
    subject: '',
    coverColor: '#4f46e5',
    coverIcon: '📓',
    pages: [page1],
    activePageIndex: 0,
    createdAt: now,
    updatedAt: now
  };
}

function isUntouchedLegacyDemoNotebook(nb: Notebook): boolean {
  if (!nb || nb.title !== 'វិញ្ញាសារូបវិទ្យាថ្នាក់ទី១២ (GoodNotes Mode)') {
    return false;
  }
  const pages = Array.isArray(nb.pages) ? nb.pages : [];
  if (pages.length === 0) return false;
  const hasAnyStrokes = pages.some(p => Array.isArray(p.strokes) && p.strokes.length > 0);
  const hasAnyImages = pages.some(p => Array.isArray(p.images) && p.images.length > 0);
  if (hasAnyStrokes || hasAnyImages) return false;
  const firstPage = pages[0];
  return (
    firstPage?.title === 'រូបវិទ្យាថ្នាក់ទី១២ - សៀគ្វីចរន្តឆ្លាស់ RLC' &&
    Array.isArray(firstPage.texts) &&
    firstPage.texts.some(t => t.id === 'txt-1')
  );
}

export function loadNotebooks(): Notebook[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const cleaned = parsed.filter((nb: Notebook) => !isUntouchedLegacyDemoNotebook(nb));
        if (cleaned.length > 0) {
          if (cleaned.length !== parsed.length) {
            saveNotebooks(cleaned);
          }
          return cleaned;
        }
      }
    }
  } catch (e) {
    console.error('Failed to load notebooks:', e);
  }

  // Return a fresh blank notebook when no user notebooks exist
  return [createDefaultNotebook()];
}

export function saveNotebooks(notebooks: Notebook[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notebooks));
  } catch (e) {
    console.error('Failed to save notebooks:', e);
  }
}

export function loadActiveNotebookId(): string {
  return localStorage.getItem(ACTIVE_NOTEBOOK_KEY) || '';
}

export function saveActiveNotebookId(id: string): void {
  localStorage.setItem(ACTIVE_NOTEBOOK_KEY, id);
}
