/**
 * Shared filename sanitization and Print-to-PDF auto-renaming helper.
 * Temporarily updates `document.title` right before `window.print()` so browsers
 * default the "Save as PDF" filename to match the exported Word (.docx) filename,
 * then reliably restores the original title after printing completes.
 */

export function sanitizeExportFilenameBase(raw: string, fallback = 'វិញ្ញាសា_ប្រឡង'): string {
  const cleaned = String(raw || '')
    .replace(/\.(docx|doc|pdf)$/i, '')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export function printWithFilename(filenameBase: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const originalTitle = document.title;
  const nextTitle = sanitizeExportFilenameBase(filenameBase, originalTitle || 'Teacher EduSpin');
  let restored = false;

  const restoreTitle = () => {
    if (restored) return;
    restored = true;
    document.title = originalTitle;
    window.removeEventListener('afterprint', restoreTitle);
    window.removeEventListener('focus', handleFocusRestore);
  };

  const handleFocusRestore = () => {
    setTimeout(restoreTitle, 300);
  };

  document.title = nextTitle;
  window.addEventListener('afterprint', restoreTitle, { once: true });
  window.addEventListener('focus', handleFocusRestore, { once: true });

  // Safe fallback timer in case the browser suppresses afterprint/focus events
  const fallbackTimer = setTimeout(restoreTitle, 5000);

  try {
    window.print();
  } finally {
    // Some browsers block synchronously on window.print(); once it returns, ensure prompt restore
    setTimeout(() => {
      clearTimeout(fallbackTimer);
      restoreTitle();
    }, 1500);
  }
}
