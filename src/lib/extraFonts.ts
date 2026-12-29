/**
 * Lazily loads optional decorative Khmer & Math Google Fonts on demand
 * when a teacher opens Exams Room, Quiz Board, or PowerPoint Viewer.
 * Keeps initial mobile page load fast while preserving 100% of selectable fonts.
 */
const EXTRA_FONTS_LINK_ID = 'eduspin-extra-khmer-fonts';
const EXTRA_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Angkor&family=Bokor&family=Chenla&family=Content:wght@400;700&family=Fasthand&family=Khmer&family=Koulen&family=Moulpali&family=Nokora:wght@400;700&family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Odor+Mean+Chey&family=Preahvihear&family=Suwannaphum:wght@400;700&family=Taprom&family=STIX+Two+Math&display=swap';

let loaded = false;

export function ensureExtraKhmerFontsLoaded(): void {
  if (loaded || typeof document === 'undefined') return;
  if (document.getElementById(EXTRA_FONTS_LINK_ID)) {
    loaded = true;
    return;
  }
  loaded = true;
  const link = document.createElement('link');
  link.id = EXTRA_FONTS_LINK_ID;
  link.rel = 'stylesheet';
  link.href = EXTRA_FONTS_HREF;
  link.media = 'print';
  link.onload = () => {
    link.media = 'all';
  };
  document.head.appendChild(link);
}
