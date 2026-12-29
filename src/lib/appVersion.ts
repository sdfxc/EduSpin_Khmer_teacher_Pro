export const APP_VERSION = '3.1.0';
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const LAST_UPDATED = '2026-12-28';

export interface AppChangelogEntry {
  version: string;
  date: string;
  titleKm: string;
  titleEn: string;
  changesKm: string[];
  changesEn: string[];
}

export const APP_CHANGELOG: AppChangelogEntry[] = [
  {
    version: '3.1.0',
    date: '2026-12-28',
    titleKm: 'ពង្រីកកងបង្វិលសម្រាប់ថ្នាក់ធំ បំបែកឈ្មោះ-ភេទស្វ័យប្រវត្តិ និងផ្ទាំងផ្ទុកស្រាល',
    titleEn: 'Larger Khmer-Safe Spinning Wheel, Auto Name/Gender Parser & Minimal Loader',
    changesKm: [
      'ពង្រីកទំហំកងបង្វិលឱ្យធំច្បាស់សម្រាប់សិស្ស ៥០-៦០+ នាក់ ដោយកែតម្រូវទំហំអក្សរស្វ័យប្រវត្តិ និងរក្សាជើងអក្សរខ្មែរមិនឱ្យដាច់ឬជាន់គ្នា',
      'បំបែក «ឈ្មោះ» និង «ភេទ (ប្រុស/ស្រី)» ស្វ័យប្រវត្តិពេលបិទភ្ជាប់ឬបន្ថែមច្រើន ហើយកងបង្វិលបង្ហាញតែឈ្មោះសិស្សស្អាតប៉ុណ្ណោះ',
      'កែសម្រួលឧទាហរណ៍ប្រអប់ឈ្មោះគណនីលើផ្ទាំងចូលគណនីទៅជា «ឧ. Steve.job»',
      'បន្ថែមផ្ទាំងផ្ទុក CSS ស្រាលបំផុត (ពណ៌ #FAF9F6 និងរង្វង់ពណ៌ #1B5E63 / #D4A34A) ដើម្បីដំណើរការរលូនលើទូរស័ព្ទចាស់ៗ',
    ],
    changesEn: [
      'Enlarged the spinning wheel for 50-60+ students with dynamic radial sizing and fixed Khmer SVG shaping',
      'Auto-split Name and Gender on bulk paste/add so gender fills cleanly and the wheel displays only clean student names',
      'Updated the Sign In username placeholder to "ឧ. Steve.job"',
      'Added an ultra-lightweight flat CSS-only loading indicator (#FAF9F6 background, teal/gold ring, two Khmer lines) for older phones',
    ],
  },
  {
    version: '3.0.2',
    date: '2026-12-28',
    titleKm: 'រក្សាចំណុចលេខ 01-03 ដោយដកតែបន្ទាត់ខណ្ឌផ្ដេកលើផ្ទាំងចូលគណនី',
    titleEn: 'Kept Numbered Features Without Divider Lines on Login Screen',
    changesKm: [
      'រក្សាចំណុចលេខ 01, 02, 03 លើផ្ទាំងចូលគណនី និងដកចេញតែបន្ទាត់ខណ្ឌផ្ដេក ដើម្បីឱ្យស្អាតលើផ្ទៃខាងក្រោយ',
      'បង្ហាញស្លាកកំណែកម្មវិធី «EduSpin Pro · កំណែថ្មី 3.0.2» ដោយស្វ័យប្រវត្តិ',
    ],
    changesEn: [
      'Kept the 3 numbered feature items on the login screen while removing only the horizontal divider lines',
      'Displayed the branded automatic version label (EduSpin Pro · New Version 3.0.2)',
    ],
  },
  {
    version: '3.0.1',
    date: '2026-12-28',
    titleKm: 'កែសម្រួលផ្ទាំងចូលគណនី និងបង្ហាញឈ្មោះកម្មវិធីភ្ជាប់កំណែថ្មី',
    titleEn: 'Cleaner Login Screen & Branded Version Footer',
    changesKm: [
      'ដកចេញនូវចំណុចលេខ 01-03 និងបន្ទាត់ខណ្ឌលើផ្ទាំងចូលគណនី ដើម្បីឱ្យផ្ទៃខាងក្រោយមើលទៅស្អាត និងមានតុល្យភាព',
      'បន្ថែមឈ្មោះ «EduSpin Pro · » នៅពីមុខស្លាកកំណែកម្មវិធីលើផ្ទាំងចូលគណនី',
    ],
    changesEn: [
      'Removed the 3 numbered feature rows and divider lines from the login showcase panel for a cleaner layout',
      'Updated the login footer version label to include the EduSpin Pro prefix with automatic New/Current Version switching',
    ],
  },
  {
    version: '3.0.0',
    date: '2026-12-28',
    titleKm: 'ភាពឯកជនគណនី សំណើសុំប្ដូរពាក្យសម្ងាត់ និងតាមដានកំណែកម្មវិធី',
    titleEn: 'Account Privacy, Admin Password Reset Inbox & Version Tracking',
    changesKm: [
      'លាក់ប៊ូតុង Admin ពីអ្នកប្រើប្រាស់ធម្មតា និងពង្រឹងសុវត្ថិភាពសិទ្ធិ Admin លើ Cloud',
      'បន្ថែម «ការកំណត់គណនី» ក្នុងការកំណត់ ដើម្បីប្ដូរឈ្មោះ Username និងពាក្យសម្ងាត់ដោយខ្លួនឯង',
      'បន្ថែមមុខងារ «ភ្លេចពាក្យសម្ងាត់? ស្នើសុំពី Admin» និងប្រអប់សំណើពេលវេលាជាក់ស្ដែងសម្រាប់ Admin',
      'បន្ថែមលេខកំណែកម្មវិធី (Version 3.0.0) និងប្រវត្តិការធ្វើបច្ចុប្បន្នភាពក្នុង «អំពីកម្មវិធី»',
    ],
    changesEn: [
      'Hid Admin controls from regular users and tightened Firestore Admin security rules',
      'Added self-service Account Settings inside Settings to update Display Name, Username, and Password',
      'Added Forgot Password -> Request from Admin flow and a real-time Admin Reset Requests inbox with direct password reset controls',
      'Added centralized version tracking (v3.0.0) and changelog history inside About App',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-28',
    titleKm: 'បង្កើនល្បឿន និងភាពឆបគ្នាលើទូរស័ព្ទគ្រប់ម៉ូដែល',
    titleEn: 'Mobile Responsiveness & Lightweight Performance Optimization',
    changesKm: [
      'ផ្ទុកផ្ទាំង និងម៉ូដាល់តាមតម្រូវការ (Lazy Loading) ដើម្បីឱ្យទូរស័ព្ទចាស់ៗដំណើរការលឿន និងស្រាល',
      'កែលម្អម៉ឺនុយចំហៀងលើទូរស័ព្ទ ប៊ូតុងងាយចុច (≥44px) និងពុម្ពអក្សរខ្មែរច្បាស់ងាយអាន',
    ],
    changesEn: [
      'Added lazy loading and code splitting for tabs, games, and modals for faster startup on older phones',
      'Improved mobile drawer navigation, touch target sizing (≥44px), and Khmer typography legibility',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-27',
    titleKm: 'ភ្ជាប់ទិន្នន័យ Firebase Cloud ពេលវេលាជាក់ស្ដែងគ្រប់ឧបករណ៍',
    titleEn: 'Firebase Cloud Real-Time Cross-Device Sync',
    changesKm: [
      'រក្សាទុកថ្នាក់រៀន សិស្ស ពិន្ទុ វិញ្ញាសា និងកំណត់ចំណាំលើ Firebase Cloud ភ្ជាប់គ្នារវាងកុំព្យូទ័រ និងទូរស័ព្ទ',
      'គាំទ្រការចូលគណនី Google និង Username/Password លើគ្រប់ដូមែន',
    ],
    changesEn: [
      'Synced classes, students, scores, quizzes, and notes in real time across computers and phones via Firebase Cloud',
      'Enabled Google and Username/Password sign-in across deployed domains',
    ],
  },
];

const NEW_VERSION_WINDOW_DAYS = 60;

export function isNewVersionWindow(referenceDate: Date = new Date()): boolean {
  const parts = LAST_UPDATED.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return false;
  }
  const [year, month, day] = parts;
  const updatedUtc = Date.UTC(year, month - 1, day);
  const todayUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const diffDays = Math.floor((todayUtc - updatedUtc) / (1000 * 60 * 60 * 24));
  return diffDays < NEW_VERSION_WINDOW_DAYS;
}

export function formatAppVersion(language: 'km' | 'en' = 'km', referenceDate: Date = new Date()): string {
  const isNew = isNewVersionWindow(referenceDate);
  if (language === 'en') {
    return isNew ? `New Version ${APP_VERSION}` : `Current Version ${APP_VERSION}`;
  }
  return isNew ? `កំណែថ្មី ${APP_VERSION}` : `កំណែបច្ចុប្បន្ន ${APP_VERSION}`;
}

export function formatAppVersionWithBrand(language: 'km' | 'en' = 'km', referenceDate: Date = new Date()): string {
  return `EduSpin Pro · ${formatAppVersion(language, referenceDate)}`;
}
