export const APP_VERSION = '3.4.4';
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const LAST_UPDATED = '2026-12-29';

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
    version: '3.4.4',
    date: '2026-12-29',
    titleKm: 'ជួសជុលបញ្ហា Sync Error, កំហុសកុងសូល និងការពារបញ្ជីឈ្មោះសិស្សក្នុងឧបករណ៍',
    titleEn: 'Fixed Console Errors, Firebase Sync Error & Local Student Roster Protection',
    changesKm: [
      'ជួសជុលបញ្ហាកំហុសកុងសូលពីការហៅ session sync ស្ទួនគ្នា និងច្បាប់សុវត្ថិភាព Firestore subcollection (lessonMaterials, settings, students, classes)',
      'គណនាទំហំបំណែកទិន្នន័យ Cloud តាម UTF-8 bytes ពិតប្រាកដសម្រាប់អក្សរខ្មែរ សម្អាតតម្លៃ undefined ក្នុងអារ៉េ/អុបជិកដោយស្វ័យប្រវត្តិ និងបន្ថែម tooltip បង្ហាញមូលហេតុលម្អិតលើប៊ូតុង Sync Error / Retry Sync',
      'ការពារបញ្ជីឈ្មោះសិស្ស និងថ្នាក់រៀនក្នុង localStorage មិនឱ្យត្រូវបានលុបជា 0 នាក់ឡើយ នៅពេល Cloud sync មានបញ្ហា ឬត្រឡប់ទិន្នន័យទទេ',
    ],
    changesEn: [
      'Resolved console errors from concurrent duplicate session restores, snapshot error logging, and missing Firestore subcollection rules (lessonMaterials, settings)',
      'Fixed UTF-8 byte sizing for Khmer Unicode Firestore workspace chunks, recursively stripped undefined values from objects and arrays, and added concise error tooltips on the Sync Error / Retry Sync badge',
      'Added strict zero-wipe protection so failed or empty Cloud reads never overwrite existing localStorage classes or student rosters with 0 students',
    ],
  },
  {
    version: '3.4.3',
    date: '2026-12-29',
    titleKm: 'រៀបចំប៊ូតុងក្រោមកងបង្វិលឱ្យនៅជួរដេកតែមួយយ៉ាងស្អាត',
    titleEn: 'Unified Horizontal Wheel Controls Row',
    changesKm: [
      'រៀបចំប៊ូតុង «+ Add ឈ្មោះ», «បញ្ជីសិស្ស & គ្រូហៅផ្ទាល់», «Profile / Emoji» និងកុងតាក់ iPhone ឱ្យស្ថិតនៅជួរដេកតែមួយស្អាតនៅខាងក្រោមកងបង្វិល (ពីឆ្វេងទៅស្ដាំ)',
      'រក្សាសារជូនដំណឹង 3 វិនាទី («បានបើក៖ លាក់ឈ្មោះបានហៅ» / «បានបិទ៖ បង្ហាញឈ្មោះទាំងអស់») និងការបត់បែនស្អាតលើគ្រប់ទំហំអេក្រង់',
    ],
    changesEn: [
      'Aligned "+ Add ឈ្មោះ", "បញ្ជីសិស្ស & គ្រូហៅផ្ទាល់", "Profile / Emoji", and the standalone iPhone-style toggle switch into a single clean horizontal row below the wheel',
      'Preserved the 3-second floating toast notification and responsive wrapping on narrow mobile screens',
    ],
  },
  {
    version: '3.4.2',
    date: '2026-12-29',
    titleKm: 'សារជូនដំណឹងរយៈពេល 3 វិនាទីសម្រាប់កុងតាក់កងបង្វិល',
    titleEn: '3-Second Khmer Toast Notification for Wheel Toggle Switch',
    changesKm: [
      'បន្ថែមសារជូនដំណឹងអណ្ដែតនៅផ្នែកខាងលើកណ្ដាលកងបង្វិលរយៈពេល 3 វិនាទី («បានបើក៖ លាក់ឈ្មោះបានហៅ» / «បានបិទ៖ បង្ហាញឈ្មោះទាំងអស់») ដោយរលាយបាត់ដោយរលូន និងមិនរំខានការចុច (pointer-events-none)',
      'កំណត់ការចាប់ផ្ដើមម៉ោងរាប់ 3 វិនាទីឡើងវិញយ៉ាងស្អាត (clearTimeout) នៅពេលចុចបើក-បិទញឹកញាប់',
    ],
    changesEn: [
      'Added a smooth 3-second floating top-center toast notification when toggling the standalone wheel switch ("បានបើក៖ លាក់ឈ្មោះបានហៅ" / "បានបិទ៖ បង្ហាញឈ្មោះទាំងអស់") with pointer-events-none',
      'Reset the 3-second auto-hide timer cleanly with clearTimeout on rapid toggles while keeping the toggle switch completely label-free',
    ],
  },
  {
    version: '3.4.1',
    date: '2026-12-29',
    titleKm: 'សម្រួលកុងតាក់កងបង្វិលឱ្យស្អាតនៅជ្រុងខាងលើស្ដាំ',
    titleEn: 'Simplified Wheel Toggle Switch at Top-Right Corner',
    changesKm: [
      'លុបអក្សរ «លាក់អ្នកបានហៅ», ស្លាក «ប្រុស⇄ស្រី» និងប្រអប់ស៊ុមជុំវិញចេញ ដោយទុកតែកុងតាក់បែប iPhone ស្អាតមួយនៅជ្រុងខាងលើស្ដាំនៃកងបង្វិល (មាន tooltip ពេលដាក់កណ្ដុរលើ)',
      'រក្សាដំណើរការឆ្លាស់ភេទ ប្រុស-ស្រី និងមុខងារ Mode OFF / Mode ON ទាំងអស់ឱ្យដំណើរការល្អដដែលនៅផ្ទៃខាងក្រោយ',
    ],
    changesEn: [
      'Removed all visible labels, badges, and the outer pill border from the wheel toggle, keeping only a clean standalone iPhone-style switch at the top-right corner with a hover tooltip',
      'Preserved all existing Mode OFF / Mode ON and background smart gender-alternating spin logic unchanged',
    ],
  },
  {
    version: '3.4.0',
    date: '2026-12-29',
    titleKm: 'ជួសជុលអក្សរខ្មែរដាច់លើ iPad/Safari, បង្វិលឆ្លាស់ភេទ ប្រុស-ស្រី និងកុងតាក់លាក់អ្នកបានហៅ',
    titleEn: 'iPad Safari Wheel Fix, Smart Gender Alternation & Remove Called Toggle Mode',
    changesKm: [
      'ជួសជុលបញ្ហាឈ្មោះសិស្សខ្មែរដាច់ពាក់កណ្ដាលនៅគែមកងបង្វិលលើ iPad/Safari ទាំងផ្ទាំង «កងបង្វិលឈ្មោះ» និង «ក្តារសំណួរ» ដោយប្រើទីតាំង textRadius = 0.80R, maxWidth = 0.56R និងគណនាតម្រឹមស្ដាំដោយផ្ទាល់ដើម្បីគេចផុតពី WebKit CoreText bug (រក្សាទម្រង់កុំព្យូទ័រដដែល)',
      'បន្ថែមប្រព័ន្ធបង្វិលឆ្លាស់ភេទស្វ័យប្រវត្តិ (ប្រុស ⇄ ស្រី) ដោយប្តូរទៅភេទដែលនៅសល់ដោយស្វ័យប្រវត្តិនៅពេលសល់តែមួយភេទក្នុងជុំបច្ចុប្បន្ន',
      'បន្ថែមកុងតាក់បែប iPhone «លាក់អ្នកបានហៅ» (Mode OFF / Mode ON)៖ Mode OFF រក្សាសិស្សទាំងអស់លើកងដោយមិនហៅស្ទួន, Mode ON លាក់សិស្សដែលបានហៅ និងទទួលពិន្ទុចេញពីកងភ្លាមៗ (មិនលុបពីបញ្ជី/Database), ទុកឱកាសទី២ជាជម្រើសចុងក្រោយសម្រាប់សិស្សបាន 0 ពិន្ទុ និងចាប់ផ្ដើមជុំថ្មីស្វ័យប្រវត្តិ («ចាប់ផ្ដើមជុំថ្មី!»)',
    ],
    changesEn: [
      'Fixed iPad/Safari Khmer student name clipping in both Full Wheel and Question Board views using textRadius = 0.80R, maxWidth = 0.56R, and manual left-aligned right-anchoring to bypass WebKit CoreText right-align bugs while preserving the Desktop PC layout',
      'Added Smart Gender-Alternating spinning logic (Male ⇄ Female) with automatic fallback when only one gender remains uncalled in the round',
      'Added an iPhone-style Remove Called toggle switch (Mode OFF: keep all visible without repeats; Mode ON: hide called+scored students without deleting them, keep 0-point called students as last-resort second-chance priority, and auto-reset rounds with a subtle toast)',
    ],
  },
  {
    version: '3.3.1',
    date: '2026-12-29',
    titleKm: 'ជួសជុលឈ្មោះសិស្សខ្មែរដាច់គែមលើកងបង្វិលសម្រាប់ iPad / Safari',
    titleEn: 'Fixed iPad / Safari Spinning Wheel Khmer Text Clipping & Canvas Scaling',
    changesKm: [
      'កំណត់ទីតាំងសរសេរឈ្មោះសិស្សខ្មែរចូលក្នុងគែមកងបង្វិលដោយសុវត្ថិភាព (radius * 0.88 និង maxWidth = radius * 0.62) ព្រមទាំងគណនា overhang របស់ស្រៈខ្មែរលើ Safari/CoreText ដើម្បីកុំឱ្យដាច់អក្សរនៅគែមរង្វង់',
      'កំណត់ Canvas DPR scaling (អតិបរមា 2x) និងទំហំ CSS logical pixels ឱ្យត្រូវគ្នាជាក់លាក់ជាមួយ setTransform(dpr, 0, 0, dpr, 0, 0) សម្រាប់ iPadOS Safari',
      'បន្ថែម overflow-hidden និង min-w-0 លើផ្ទាំងកងបង្វិល និងដាក់ canvas ជា absolute inset-0 ដើម្បីការពារការរុញផ្ទាំងបញ្ជីសិស្សខាងស្ដាំចេញក្រៅអេក្រង់លើ iPad',
    ],
    changesEn: [
      'Inset spinning wheel Khmer student labels safely inside the outer rim (radius * 0.88, maxWidth = radius * 0.62) with CoreText actualBoundingBoxRight overhang protection so names never clip on iPad Safari',
      'Locked explicit logical CSS pixel dimensions and capped Retina Canvas DPR at 2x with ctx.setTransform(dpr, 0, 0, dpr, 0, 0) on every draw',
      'Positioned the wheel canvas with absolute inset-0 and added strict overflow-hidden / min-w-0 flex guards to prevent horizontal overflow on iPad',
    ],
  },
  {
    version: '3.3.0',
    date: '2026-12-29',
    titleKm: 'រូបមន្តផ្លូវការ MoEYS, សមីការ Word (.docx), ឈ្មោះឯកសារ PDF និងប្រអប់ចម្លើយត្រឹមត្រូវច្បាស់',
    titleEn: 'MoEYS Formulas, Native Word Equations, Matched PDF Filenames & Bold Answer Key Boxes',
    changesKm: [
      'ជួសជុលបញ្ហាកំហុសកុងសូល (Firestore security rules សម្រាប់ការធ្វើសមកាលកម្មទិន្នន័យថ្នាក់ និងតំណភ្ជាប់ពុម្ពអក្សរដែលលែងដំណើរការ)',
      'អនុវត្តទម្រង់រូបមន្តសីតុណ្ហភាពផ្លូវការរបស់ក្រសួងអប់រំ MoEYS (T = t + 273, F = 1.8t + 32) នៅគ្រប់ការបង្កើតសំណួរ AI, ការបង្ហាញផ្ទាល់, Print/PDF និង Word',
      'បម្លែងរូបមន្តគណិតវិទ្យា និងរូបវិទ្យាទៅជាសមីការ Microsoft Word ពិតប្រាកដ (OMML) ដែលអាចកែសម្រួលបានក្នុងឯកសារ .docx',
      'កំណត់ឈ្មោះឯកសារ PDF ស្វ័យប្រវត្តិពេលបោះពុម្ពឱ្យត្រូវគ្នានឹងឈ្មោះឯកសារ Word (ឧ. វិញ្ញាសា_មេរៀនទី១ សីតុណ្ហភាព)',
      'ពង្រឹងប្រអប់ស៊ុមពណ៌បៃតងដិតច្បាស់ (2px #15803D) សម្រាប់ចម្លើយត្រឹមត្រូវទាំងលើការបង្ហាញ, Print/PDF និង Word (.doc/.docx)',
    ],
    changesEn: [
      'Fixed the remaining console error by updating Firestore class sync security rules and removing stale 404 font URLs',
      'Enforced official MoEYS physics temperature formula notation (T = t + 273, F = 1.8t + 32) across AI generation, live preview, Print/PDF, and Word exports',
      'Converted math & physics formulas in .docx exports into native editable Microsoft Word Equations (OMML) with italic variables, upright numbers/units, and true stacked fractions',
      'Synced Print-to-PDF default filenames automatically with the Word export filename and restored the page title afterward',
      'Upgraded correct-answer highlights to crisp, bold dark-green outline boxes (2px solid #15803D, #F0FDF4 tint, #14532D bold text) across Preview, Print/PDF, and Word exports',
    ],
  },
  {
    version: '3.2.1',
    date: '2026-12-29',
    titleKm: 'ជួសជុលបញ្ហាការផ្ទុកផ្ទាំងសំណួរ (QuizPanel) និងពង្រឹងស្ថិរភាពម៉ូឌុល',
    titleEn: 'Fixed QuizPanel Dynamic Import Crash & Hardened Module Loading',
    changesKm: [
      'ប្ដូរការផ្ទុក QuizPanel ទៅជា static import ដោយផ្ទាល់ និងបន្ថែមប្រព័ន្ធសាកល្បងម្ដងទៀត (retry) សម្រាប់គ្រប់ផ្ទាំង lazy-loaded ដើម្បីការពារបញ្ហា «Failed to fetch dynamically imported module»',
      'កំណត់ការរៀបចំកញ្ចប់បណ្ណាល័យសំខាន់ៗទុកជាមុនក្នុង Vite (optimizeDeps) ដើម្បីឱ្យផ្ទាំងសំណួរបើកបានភ្លាមៗ និងរលូនជានិច្ច',
    ],
    changesEn: [
      'Switched QuizPanel to a direct static import and added a resilient retry/recovery wrapper for all lazy-loaded modules to prevent dynamic import fetch errors',
      'Pre-bundled core dependencies (docx, canvas-confetti, katex, lucide-react, motion/react) in Vite optimizeDeps to prevent mid-session 504 Outdated Optimize Dep failures',
    ],
  },
  {
    version: '3.2.0',
    date: '2026-12-29',
    titleKm: 'ភាគរយដំណើរការបង្កើតសំណួរ AI និងប៊ូតុងប្ដូរផ្ទៃភ្លឺ/ងងឹតលើផ្ទាំងសំណួរពេញអេក្រង់',
    titleEn: 'Live AI Generation Progress % & Full-Screen Q&A Light/Dark Toggle',
    changesKm: [
      'បន្ថែមភាគរយពេលវេលាជាក់ស្ដែង (0% – 100%) ចំនួនសំណួរដែលកំពុងបង្កើត និងរបារដំណើរការរលូននៅផ្នែកខាងក្រោមប៊ូតុងបង្កើតសំណួរ AI ដោយរក្សាប៊ូតុងឈប់បង្កើត (Stop) ដំណើរការល្អដដែល',
      'បន្ថែមប៊ូតុងប្ដូរផ្ទៃភ្លឺ/ងងឹតបែប iPhone (ព្រះអាទិត្យ/ព្រះចន្ទ) លើផ្ទាំងសំណួរ-ចម្លើយពេញអេក្រង់ ដោយកំណត់លំនាំដើមជាផ្ទៃភ្លឺ (#FFFFFF / អក្សរខ្មៅច្បាស់ #111827) និងរក្សាទុកជម្រើសអ្នកប្រើប្រាស់ដោយស្វ័យប្រវត្តិ',
    ],
    changesEn: [
      'Added real-time progress percentage (0%–100%), live question count, and a sleek animated bottom progress bar to the AI Question Generator loading button while keeping Stop Generate working',
      'Added an iPhone-style Sun/Moon Light/Dark mode pill toggle in the full-screen Q&A header (defaulting to high-contrast Light Mode #FFFFFF / #111827, persisted in localStorage)',
    ],
  },
  {
    version: '3.1.4',
    date: '2026-12-28',
    titleKm: 'កែសម្រួលការពង្រីក-បង្រួម (Pinch-to-Zoom) កងបង្វិលលើ iPad និងផ្ទាំងលទ្ធផលលើទូរស័ព្ទ',
    titleEn: 'Pinch-to-Zoom, Responsive iPad Wheel Fit & Scrollable Mobile Winner Modal',
    changesKm: [
      'បើកដំណើរការការពង្រីក-បង្រួមដោយម្រាមដៃពីរ (Pinch-to-Zoom) លើគ្រប់ឧបករណ៍ iPhone, Android, iPad និងកុំព្យូទ័រ',
      'កែសម្រួលទំហំកងបង្វិលឱ្យសមស្របពេញលេញលើអេក្រង់ iPad ដោយមិនដាច់គែមឈ្មោះសិស្សខាងក្រៅ',
      'បន្ថែមការអូសចុះឡើង (max-height 85dvh) ប៊ូតុងបិទ (X) ជាប់ផ្នែកខាងលើ និងចុចផ្ទៃខាងក្រៅដើម្បីបិទផ្ទាំងលទ្ធផលលើទូរស័ព្ទ',
    ],
    changesEn: [
      'Enabled native two-finger pinch-to-zoom across iPhone, Android, iPad, and laptops',
      'Constrained the spinning wheel strictly to its parent flex column and viewport height so outer student names never clip on iPad',
      'Made the winner popup modal scrollable (85dvh max-height) with a pinned top-right Close (X) button, pinned footer actions, and tap-outside-to-close on mobile',
    ],
  },
  {
    version: '3.1.3',
    date: '2026-12-28',
    titleKm: 'ពង្រីកអក្សរឈ្មោះសិស្សលើកងបង្វិលឱ្យធំច្បាស់សម្រាប់ថ្នាក់ ៥០-៦០+ នាក់',
    titleEn: 'Larger, Sharper HiDPI Khmer Typography on Spinning Wheel',
    changesKm: [
      'ប្ដូរកងបង្វិលទៅប្រើ Retina/HiDPI Canvas (devicePixelRatio) ជាមួយពុម្ពអក្សរ Kantumruy Pro ដិត (700) ដើម្បីឱ្យស្រៈ និងជើងអក្សរខ្មែរច្បាស់ឥតព្រាល',
      'គណនាទំហំអក្សរធំដោយស្វ័យប្រវត្តិតាមប្រវែងផ្នែកខាងក្រៅនៃចំណិត បង្រួមប៊ូតុងកណ្ដាល និងបង្កើនកម្រិតផ្ទុយពណ៌ (#FFFFFF / #111827)',
    ],
    changesEn: [
      'Upgraded the spinning wheel to a Retina/HiDPI Canvas renderer with bold Kantumruy Pro (700) typography for razor-sharp Khmer script',
      'Maximized dynamic font sizing from the outer slice arc, tightened rim padding, increased wheel diameter, and enforced high-contrast #FFFFFF / #111827 slice text colors',
    ],
  },
  {
    version: '3.1.2',
    date: '2026-12-28',
    titleKm: 'ពង្រឹងប្រព័ន្ធចាប់ផ្ដើមកម្មវិធី និងការការពារផ្ទាំងផ្ទុក',
    titleEn: 'Boot Stability, Safe Loading Fallback & Preview Recovery',
    changesKm: [
      'បន្ថែមប្រព័ន្ធការពារពេលចាប់ផ្ដើមកម្មវិធី (try/catch និង fallback) ដើម្បីកុំឱ្យអេក្រង់ស ឬគាំងពេលផ្ទុក',
      'កំណត់ពេលវេលាការពារអតិបរមាសម្រាប់ផ្ទាំងផ្ទុក Cloud ដើម្បីចូលកម្មវិធីបានរលូន ទោះអ៊ីនធឺណិតយឺត',
    ],
    changesEn: [
      'Hardened app bootstrap and React root mounting with safe fallbacks so startup never fails to a blank screen',
      'Added a safety timeout around Cloud hydration and pointer-safe fade-out on the spinning-wheel loader',
    ],
  },
  {
    version: '3.1.1',
    date: '2026-12-28',
    titleKm: 'រូបសញ្ញាផ្ទុកកងបង្វិលស្រាលបំផុត (បង្វិលយឺត -> បង្វិលលឿនបញ្ចប់)',
    titleEn: 'Minimalist Spinning-Wheel Loader (Slow Idle -> Fast Finish Spin)',
    changesKm: [
      'ប្ដូររូបសញ្ញាផ្ទុកទៅជាកងបង្វិល SVG ៨ ផ្នែកពណ៌ខៀវ ទឹកក្រូច និងបៃតងស្រាល ជាមួយព្រួញខាងលើ ដោយគ្មានស្រមោល ឬ Blur',
      'បន្ថែមចលនា CSS ២ ដំណាក់កាល (បង្វិលយឺតពេលរង់ចាំ និងបង្វិលលឿន ៣៦០° មុនបើកទំព័រ) រលូនល្អលើទូរស័ព្ទចាស់ៗ',
    ],
    changesEn: [
      'Replaced the loader with a flat 8-segment blue/orange/green inline SVG spinning wheel and simple top pointer',
      'Added a GPU-only two-stage CSS animation (calm slow spin while loading, crisp 360° fast finish spin and smooth fade-out on completion)',
    ],
  },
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
