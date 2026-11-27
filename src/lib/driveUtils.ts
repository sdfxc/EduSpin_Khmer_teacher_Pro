/**
 * Helper utility to convert any Google Drive sharing or view link 
 * into a direct embeddable image URL.
 * 
 * Supports:
 * - https://drive.google.com/file/d/FILE_ID/view?usp=sharing
 * - https://drive.google.com/open?id=FILE_ID
 * - https://drive.google.com/uc?id=FILE_ID
 * - https://lh3.googleusercontent.com/d/FILE_ID
 */
export function formatGoogleDriveImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();

  // If already a direct lh3 googleusercontent link
  if (trimmed.includes('lh3.googleusercontent.com/d/')) {
    return trimmed;
  }

  // Check for standard drive.google.com/file/d/<id>
  const fileIdMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileIdMatch && fileIdMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${fileIdMatch[1]}`;
  }

  // Check for ?id=<id> or &id=<id>
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch && idParamMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${idParamMatch[1]}`;
  }

  // Return original url if not a google drive link (e.g. standard http, local asset, or base64)
  return trimmed;
}

/**
 * Official MoEYS (Ministry of Education, Youth and Sport - Cambodia) default emblem
 */
export const DEFAULT_MOEYS_LOGO_URL = '/assets/aistudio/Emblem_of_the_Ministry_of_Education__Youth_and_Sport__Cambodia_.svg_45a5a780.webp';
export const DEFAULT_GOOGLE_DRIVE_LOGO_LINK = DEFAULT_MOEYS_LOGO_URL;
export const DEFAULT_DIRECT_LOGO_URL = DEFAULT_MOEYS_LOGO_URL;
export const NO_SCHOOL_LOGO = '__none__';

export function isLegacySchoolLogoUrl(url?: string | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('sovannaphumi') ||
    lower.includes('sovannphomi') ||
    lower.includes('1ahlise7sv5kwq9eozhll6zpujhvuz1km') ||
    lower.includes('1deg3modfhtomphs6gm-b3vjuoaivilwf')
  );
}

/**
 * Resolves the active school logo:
 * - Returns '' when explicitly deleted (NO_SCHOOL_LOGO)
 * - Returns custom school logo saved in teacher profile if present
 * - Otherwise falls back to the official MoEYS emblem.
 */
export function getActiveSchoolLogoUrl(overrideUrl?: string | null): string {
  if (overrideUrl === NO_SCHOOL_LOGO) {
    return '';
  }
  if (overrideUrl && !isLegacySchoolLogoUrl(overrideUrl)) {
    return formatGoogleDriveImageUrl(overrideUrl);
  }
  if (typeof window !== 'undefined') {
    try {
      const savedTeacherRaw = localStorage.getItem('logged_in_teacher');
      if (savedTeacherRaw) {
        const parsed = JSON.parse(savedTeacherRaw);
        if (parsed?.schoolLogoUrl === NO_SCHOOL_LOGO) {
          return '';
        }
        if (parsed?.schoolLogoUrl && !isLegacySchoolLogoUrl(parsed.schoolLogoUrl)) {
          return formatGoogleDriveImageUrl(parsed.schoolLogoUrl);
        }
      }
    } catch {}
  }
  return DEFAULT_MOEYS_LOGO_URL;
}
