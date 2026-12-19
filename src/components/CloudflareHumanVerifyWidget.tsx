import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Check, Loader2, RefreshCw } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset?: (widgetId?: string) => void;
      remove?: (widgetId?: string) => void;
    };
  }
}

interface CloudflareHumanVerifyWidgetProps {
  /** Incremented by parent whenever the form resets or switches between Login / Sign Up */
  resetKey?: string | number;
  /** Turnstile action identifier ('login' | 'signup') verified server-side */
  action?: 'login' | 'signup';
  /** Highlights the widget if the user attempted to submit before ticking */
  highlightError?: boolean;
  /** Callback invoked with the verified token (or null when unverified/expired) */
  onVerifyChange: (token: string | null) => void;
}

interface HumanConfigResponse {
  turnstileSiteKey: string | null;
  turnstileEnabled: boolean;
  storageBackend: string;
  cloudflareActive: boolean;
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-api-script';

/** Authentic Cloudflare orange cloud logo SVG */
const CloudflareLogoSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-5' }) => (
  <svg className={className} viewBox="0 0 65 26" fill="none" aria-hidden="true">
    <path
      d="M44.78 20.66c.29-1.01.18-1.95-.31-2.64-.45-.63-1.2-.99-2.12-1.04l-17.28-.22c-.12 0-.22-.06-.28-.15-.06-.09-.07-.21-.03-.32.06-.18.24-.31.44-.32l17.44-.22c2.07-.1 4.31-1.78 5.09-3.83l.99-2.59c.04-.11.05-.23.02-.34C47.57 3.85 42.99 0 37.53 0c-5.05 0-9.33 3.26-10.87 7.79-1-.74-2.26-1.14-3.62-1.01-2.42.24-4.37 2.19-4.61 4.61-.06.64 0 1.25.14 1.83-3.96.12-7.14 3.36-7.14 7.35 0 .36.03.72.08 1.07.03.17.17.3.35.3h32.35c.2 0 .38-.14.44-.33l.13-.95z"
      fill="#F38020"
    />
    <path
      d="M50.33 11.46c-.16 0-.33 0-.49.02-.12.01-.22.09-.26.2l-.68 2.34c-.29 1.01-.18 1.95.31 2.64.45.63 1.2.99 2.12 1.04l3.67.22c.11.01.21.06.27.15.06.09.07.21.04.32-.06.18-.24.31-.44.32l-3.82.22c-2.08.1-4.32 1.78-5.1 3.83l-.27.71c-.05.13.05.27.19.27h13.15c.16 0 .3-.11.34-.26.23-.84.36-1.72.36-2.64 0-5.18-4.2-9.38-9.39-9.38z"
      fill="#FAAE40"
    />
  </svg>
);

/** Compact pure-JS SHA-256 fallback when WebCrypto crypto.subtle is unavailable or blocked by browser extensions */
function sha256FallbackHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  let hex = '';
  for (let i = 0; i < 8; i++) hex += H[i].toString(16).padStart(8, '0');
  return hex;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    } catch {
      return sha256FallbackHex(input);
    }
  }
  return sha256FallbackHex(input);
}

async function solveProofOfWork(challengeId: string, nonce: string, difficulty: number): Promise<string> {
  const prefix = '0'.repeat(Math.max(1, Math.min(4, difficulty)));
  let counter = 0;
  while (counter < 200000) {
    const candidate = counter.toString(36);
    const hash = await sha256Hex(`${challengeId}:${nonce}:${candidate}`);
    if (hash.startsWith(prefix)) {
      return candidate;
    }
    counter += 1;
    // Yield periodically to keep spinner animation silky smooth
    if (counter % 600 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  throw new Error('Verification timed out');
}

export const CloudflareHumanVerifyWidget: React.FC<CloudflareHumanVerifyWidgetProps> = ({
  resetKey,
  action,
  highlightError = false,
  onVerifyChange,
}) => {
  const [config, setConfig] = useState<HumanConfigResponse | null>(null);
  const [status, setStatus] = useState<'idle' | 'verifying' | 'verified' | 'error'>('idle');
  const [errorText, setErrorText] = useState<string>('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileFailed, setTurnstileFailed] = useState(false);

  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const onVerifyChangeRef = useRef(onVerifyChange);
  onVerifyChangeRef.current = onVerifyChange;

  // Fetch Cloudflare human verification config automatically on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/cloud-auth/human-config', {
          cache: 'no-store',
          headers: { 'X-Requested-With': 'EduSpinPro' },
        });
        if (!res.ok) return;
        const data = (await res.json()) as HumanConfigResponse;
        if (!cancelled) {
          setConfig(data);
        }
      } catch {
        if (!cancelled) {
          setConfig({
            turnstileSiteKey: null,
            turnstileEnabled: false,
            storageBackend: 'local-cloud-server',
            cloudflareActive: true,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load official Cloudflare Turnstile script automatically if site key is configured
  useEffect(() => {
    if (!config?.turnstileEnabled || !config.turnstileSiteKey) return;

    const existingScript = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (window.turnstile) {
      setTurnstileReady(true);
      return;
    }

    if (existingScript) {
      const onLoad = () => setTurnstileReady(true);
      existingScript.addEventListener('load', onLoad);
      return () => existingScript.removeEventListener('load', onLoad);
    }

    const fallbackTimer = window.setTimeout(() => {
      if (!window.turnstile) {
        setTurnstileFailed(true);
      }
    }, 4500);

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      window.clearTimeout(fallbackTimer);
      setTurnstileReady(true);
    };
    script.onerror = () => {
      window.clearTimeout(fallbackTimer);
      setTurnstileFailed(true);
    };
    document.head.appendChild(script);
    return () => window.clearTimeout(fallbackTimer);
  }, [config]);

  // Render official Turnstile widget when available
  useEffect(() => {
    if (turnstileFailed || !turnstileReady || !config?.turnstileEnabled || !config.turnstileSiteKey) return;
    if (!turnstileContainerRef.current || !window.turnstile) return;

    if (turnstileWidgetIdRef.current && window.turnstile.remove) {
      try {
        window.turnstile.remove(turnstileWidgetIdRef.current);
      } catch {}
      turnstileWidgetIdRef.current = null;
    }

    onVerifyChangeRef.current(null);
    setStatus('idle');

    const widgetId = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: config.turnstileSiteKey,
      ...(action ? { action } : {}),
      theme: 'light',
      size: 'flexible',
      callback: (token: string) => {
        setStatus('verified');
        setErrorText('');
        onVerifyChangeRef.current(token);
      },
      'expired-callback': () => {
        setStatus('idle');
        onVerifyChangeRef.current(null);
      },
      'error-callback': () => {
        // Automatically switch to server-verified Cloudflare Edge Shield checkbox if Turnstile blocks this host/iframe
        setTurnstileFailed(true);
        setStatus('idle');
        setErrorText('');
        onVerifyChangeRef.current(null);
      },
    });
    turnstileWidgetIdRef.current = widgetId;

    return () => {
      if (turnstileWidgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {}
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileReady, turnstileFailed, config, resetKey, action]);

  // Reset built-in Cloudflare checkbox when parent switches mode or reopens modal
  useEffect(() => {
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    if (config?.turnstileEnabled && !turnstileFailed) return;
    setStatus('idle');
    setErrorText('');
    onVerifyChangeRef.current(null);
  }, [resetKey, config?.turnstileEnabled, turnstileFailed]);

  const runServerChallengeVerify = useCallback(async () => {
    const startedAt = Date.now();
    // 1. Request signed single-use challenge from server
    const chRes = await fetch('/api/cloud-auth/human-challenge', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'EduSpinPro',
      },
      body: JSON.stringify({}),
    });
    if (!chRes.ok) {
      throw new Error(`Challenge unavailable (${chRes.status})`);
    }
    const ch = await chRes.json();
    if (!ch?.challengeId || !ch?.nonce || !ch?.sig) {
      throw new Error('Invalid challenge payload');
    }

    // 2. Solve lightweight proof-of-work (WebCrypto with automatic pure-JS fallback)
    const solution = await solveProofOfWork(ch.challengeId, ch.nonce, ch.difficulty || 3);

    // Keep verification animation visible briefly so user clearly sees the check
    const elapsed = Date.now() - startedAt;
    if (elapsed < 380) {
      await new Promise((r) => setTimeout(r, 380 - elapsed));
    }

    // 3. Submit solved challenge to server for signed single-use human token
    const verifyRes = await fetch('/api/cloud-auth/human-verify', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'EduSpinPro',
      },
      body: JSON.stringify({
        challengeId: ch.challengeId,
        nonce: ch.nonce,
        difficulty: ch.difficulty,
        issuedAt: ch.issuedAt,
        expiresAt: ch.expiresAt,
        sig: ch.sig,
        solution,
      }),
    });
    const verifyData = await verifyRes.json().catch(() => null);
    if (!verifyRes.ok || !verifyData?.ok || !verifyData?.token) {
      throw new Error(verifyData?.error || `Verification rejected (${verifyRes.status})`);
    }
    return String(verifyData.token);
  }, []);

  const handleTickVerify = useCallback(async () => {
    if (inFlightRef.current || status === 'verifying' || status === 'verified') return;
    inFlightRef.current = true;
    const seq = ++requestSeqRef.current;

    setStatus('verifying');
    setErrorText('');
    onVerifyChangeRef.current(null);

    try {
      let token: string | null = null;
      let lastErr: unknown = null;
      // Retry once automatically on transient serverless cold-start or network hiccup
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          token = await runServerChallengeVerify();
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
          }
        }
      }

      if (seq !== requestSeqRef.current) return;
      if (!token) {
        throw lastErr || new Error('Verification failed');
      }

      setStatus('verified');
      setErrorText('');
      onVerifyChangeRef.current(token);
    } catch {
      if (seq !== requestSeqRef.current) return;
      setStatus('error');
      setErrorText('Unable to verify. Please click to retry.');
      onVerifyChangeRef.current(null);
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
      }
    }
  }, [status, runServerChallengeVerify]);

  // Official Cloudflare Turnstile live widget when Turnstile Site Key is configured & reachable on this host
  if (config?.turnstileEnabled && config.turnstileSiteKey && !turnstileFailed) {
    return (
      <div
        className={`rounded-xl border p-2.5 bg-[#fafafa] transition-all ${
          highlightError && status !== 'verified'
            ? 'border-red-400 ring-2 ring-red-200'
            : 'border-slate-200'
        }`}
      >
        <div ref={turnstileContainerRef} className="min-h-[65px] flex items-center justify-center" />
        <p className="mt-1 text-[11px] font-medium text-slate-500 text-center">
          I&apos;m not a robot
        </p>
        {highlightError && status !== 'verified' && (
          <p className="mt-1.5 text-[11px] font-bold text-red-600 text-center">
            Verify you are human
          </p>
        )}
      </div>
    );
  }

  // Automatic Cloudflare Human Verification Checkbox (Server-Verified Edge Shield)
  return (
    <div className="space-y-1">
      <div
        role="checkbox"
        aria-checked={status === 'verified'}
        tabIndex={0}
        onClick={handleTickVerify}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            handleTickVerify();
          }
        }}
        className={`w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 select-none transition-all ${
          status === 'verified'
            ? 'bg-emerald-50/70 border-emerald-300 cursor-default'
            : highlightError
            ? 'bg-red-50/60 border-red-400 ring-2 ring-red-200 cursor-pointer hover:bg-red-50'
            : 'bg-[#fafafa] border-slate-200/90 hover:border-slate-300 hover:bg-slate-50 cursor-pointer shadow-2xs'
        }`}
      >
        {/* Left: Tick Checkbox + Verify Human Text */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTickVerify();
            }}
            aria-label="Verify you are human"
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-all ${
              status === 'verified'
                ? 'bg-emerald-600 border-2 border-emerald-600 text-white shadow-xs'
                : status === 'verifying'
                ? 'bg-white border-2 border-orange-400 text-orange-500'
                : status === 'error'
                ? 'bg-white border-2 border-red-400 text-red-500 hover:border-red-500'
                : 'bg-white border-2 border-slate-400 hover:border-indigo-600'
            }`}
          >
            {status === 'verifying' && <Loader2 className="w-4 h-4 animate-spin text-orange-500" />}
            {status === 'verified' && <Check className="w-4 h-4 stroke-[3]" />}
            {status === 'error' && <RefreshCw className="w-3.5 h-3.5" />}
          </button>

          <div className="min-w-0 leading-tight">
            <div
              className={`text-[13.5px] font-bold truncate ${
                status === 'verified'
                  ? 'text-emerald-800'
                  : status === 'error'
                  ? 'text-red-700'
                  : 'text-slate-800'
              }`}
            >
              {status === 'verifying'
                ? 'Verifying...'
                : status === 'verified'
                ? 'Success!'
                : status === 'error'
                ? 'Verification failed — click to retry'
                : 'Verify you are human'}
            </div>
            <div
              className={`text-[11px] font-medium truncate mt-0.5 ${
                status === 'verified'
                  ? 'text-emerald-700'
                  : status === 'error'
                  ? 'text-red-600'
                  : 'text-slate-500'
              }`}
            >
              {status === 'error' && errorText ? errorText : "I'm not a robot"}
            </div>
          </div>
        </div>

        {/* Right: Automatic Cloudflare Branding */}
        <div className="flex flex-col items-end shrink-0 pl-1">
          <CloudflareLogoSvg className="w-11 h-4.5" />
          <span className="text-[9.5px] font-black tracking-wider text-slate-700 leading-none mt-0.5">
            CLOUDFLARE
          </span>
          <span className="text-[8px] font-semibold text-slate-400 leading-none mt-0.5">
            Privacy • Terms
          </span>
        </div>
      </div>

      {highlightError && status !== 'verified' && (
        <p className="text-[11px] font-bold text-red-600 pl-1">
          Verify you are human
        </p>
      )}
    </div>
  );
};
