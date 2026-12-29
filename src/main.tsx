import './lib/legacyPolyfills.ts';
import './lib/safeStorage.ts';
import './lib/suppressQuotaErrors.ts';
import 'firebase/auth';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ConfirmProvider } from './context/ConfirmContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import AppErrorBoundary from './components/AppErrorBoundary.tsx';
import { initAppFont } from './lib/appFont.ts';
import './index.css';

try {
  initAppFont();
} catch (err) {
  console.warn('[Boot] Font initialization fallback:', err);
}

function mountApp() {
  try {
    let container = document.getElementById('root');
    if (!container) {
      container = document.createElement('div');
      container.id = 'root';
      document.body.appendChild(container);
    }

    createRoot(container).render(
      <StrictMode>
        <AppErrorBoundary>
          <LanguageProvider>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </LanguageProvider>
        </AppErrorBoundary>
      </StrictMode>,
    );
  } catch (err) {
    console.error('[Boot] Failed to mount EduSpin Pro:', err);
    const fallbackRoot = document.getElementById('root') || document.body;
    if (fallbackRoot) {
      fallbackRoot.innerHTML =
        '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FAF9F6;padding:24px;font-family:sans-serif;text-align:center;">' +
        '<div style="max-width:360px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">' +
        '<p style="margin:0 0 8px 0;font-size:16px;font-weight:700;color:#1B3B6F;">មានបញ្ហាក្នុងការបើកកម្មវិធី</p>' +
        '<p style="margin:0 0 16px 0;font-size:13px;color:#475569;">សូមចុចផ្ទុកទំព័រឡើងវិញ ដើម្បីចាប់ផ្ដើម EduSpin Pro ។</p>' +
        '<button onclick="window.location.reload()" style="padding:10px 18px;border:none;border-radius:10px;background:#255484;color:#fff;font-weight:600;cursor:pointer;">ផ្ទុកឡើងវិញ (Reload)</button>' +
        '</div></div>';
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountApp, { once: true });
} else {
  mountApp();
}
