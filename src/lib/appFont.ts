export type AppFontId =
  | 'battambang'
  | 'kantumruy-regular'
  | 'kantumruy-medium'
  | 'kantumruy-bold'
  | 'khmer-os-siemreap'
  | 'khmer-os'
  | 'khmer-os-content';

export interface AppFontOption {
  id: AppFontId;
  label: string;
  shortLabel: string;
  group?: 'Kantumruy Pro';
  badge?: string;
  fontFamily: string;
  previewWeight: number;
  kantumruyWeight?: 400 | 500 | 700;
}

export const APP_FONT_STORAGE_KEY = 'edu_spin_app_font';
export const APP_FONT_CHANGED_EVENT = 'app-font-changed';

export const APP_FONT_OPTIONS: AppFontOption[] = [
  {
    id: 'battambang',
    label: 'Battambang',
    shortLabel: 'Battambang',
    badge: 'Default',
    fontFamily: "'Times New Roman', 'Tinos', 'Battambang', 'Khmer OS Battambang', 'Khmer Battambang', serif",
    previewWeight: 400
  },
  {
    id: 'kantumruy-regular',
    label: 'Kantumruy Pro (Regular)',
    shortLabel: 'Kantumruy Pro • Regular',
    group: 'Kantumruy Pro',
    badge: 'Regular',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    previewWeight: 400,
    kantumruyWeight: 400
  },
  {
    id: 'kantumruy-medium',
    label: 'Kantumruy Pro (Medium)',
    shortLabel: 'Kantumruy Pro • Medium',
    group: 'Kantumruy Pro',
    badge: 'Medium',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    previewWeight: 500,
    kantumruyWeight: 500
  },
  {
    id: 'kantumruy-bold',
    label: 'Kantumruy Pro (Bold)',
    shortLabel: 'Kantumruy Pro • Bold',
    group: 'Kantumruy Pro',
    badge: 'Bold',
    fontFamily: "'Times New Roman', 'Tinos', 'Kantumruy Pro', sans-serif",
    previewWeight: 700,
    kantumruyWeight: 700
  },
  {
    id: 'khmer-os-siemreap',
    label: 'Khmer OS Siemreap',
    shortLabel: 'Khmer OS Siemreap',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS Siemreap', 'Siemreap', sans-serif",
    previewWeight: 400
  },
  {
    id: 'khmer-os',
    label: 'Khmer OS',
    shortLabel: 'Khmer OS',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS', 'Khmer OS System', 'Khmer', 'Hanuman', serif",
    previewWeight: 400
  },
  {
    id: 'khmer-os-content',
    label: 'Khmer OS Content',
    shortLabel: 'Khmer OS Content',
    fontFamily: "'Times New Roman', 'Tinos', 'Khmer OS Content', 'Content', serif",
    previewWeight: 400
  }
];

export function isValidAppFontId(value: string | null | undefined): value is AppFontId {
  return !!value && APP_FONT_OPTIONS.some((opt) => opt.id === value);
}

export function getAppFontOption(id: string | null | undefined): AppFontOption {
  return APP_FONT_OPTIONS.find((opt) => opt.id === id) || APP_FONT_OPTIONS[0];
}

export function getSavedAppFontId(): AppFontId {
  if (typeof window === 'undefined') return 'battambang';
  try {
    const saved = localStorage.getItem(APP_FONT_STORAGE_KEY);
    if (isValidAppFontId(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'battambang';
}

export function applyAppFont(fontId: AppFontId): AppFontOption {
  const option = getAppFontOption(fontId);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--app-font-family', option.fontFamily);
    root.setAttribute('data-app-font', option.id);
    if (option.kantumruyWeight) {
      root.style.setProperty('--app-khmer-wght', String(option.kantumruyWeight));
    } else {
      root.style.removeProperty('--app-khmer-wght');
    }
  }
  return option;
}

export function saveAppFont(fontId: AppFontId): AppFontOption {
  const option = applyAppFont(fontId);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(APP_FONT_STORAGE_KEY, option.id);
      localStorage.setItem('khmer_quiz_display_font', option.id);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(APP_FONT_CHANGED_EVENT, { detail: option.id }));
  }
  return option;
}

export function initAppFont(): AppFontOption {
  return applyAppFont(getSavedAppFontId());
}
