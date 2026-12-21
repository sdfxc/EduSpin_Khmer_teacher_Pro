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

initAppFont();

createRoot(document.getElementById('root')!).render(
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
