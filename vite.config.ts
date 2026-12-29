import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

/**
 * Exact OKLCH -> sRGB converter (Björn Ottosson OKLab matrices).
 * Ensures Tailwind v4 color tokens render on iPhone 5 (iOS 10), iPhone 6 (iOS 12),
 * and iPhone 7 (iOS 15.0–15.3) where oklch() is unsupported.
 */
function oklchToSrgbCss(lRaw: string, cRaw: string, hRaw: string, aRaw?: string): string {
  let L = parseFloat(lRaw);
  if (lRaw.trim().endsWith('%')) L /= 100;
  L = Math.max(0, Math.min(1, L));

  let C = parseFloat(cRaw);
  if (cRaw.trim().endsWith('%')) C = (C / 100) * 0.4;
  C = Math.max(0, C);

  let H = parseFloat(hRaw);
  const hTrim = hRaw.trim().toLowerCase();
  if (hTrim.endsWith('rad')) H = (H * 180) / Math.PI;
  else if (hTrim.endsWith('grad')) H = H * 0.9;
  else if (hTrim.endsWith('turn')) H = H * 360;
  const hRad = (H * Math.PI) / 180;

  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const rLin = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const gLin = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3;

  const toSrgb = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  };

  const r = Math.round(toSrgb(rLin) * 255);
  const g = Math.round(toSrgb(gLin) * 255);
  const bl = Math.round(toSrgb(bLin) * 255);

  if (aRaw !== undefined && aRaw.trim() !== '') {
    let alpha = parseFloat(aRaw);
    if (aRaw.trim().endsWith('%')) alpha /= 100;
    alpha = Math.max(0, Math.min(1, alpha));
    if (alpha < 1) {
      return `rgba(${r},${g},${bl},${Number(alpha.toFixed(3))})`;
    }
  }
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(bl)}`;
}

/**
 * Unwraps top-level CSS `@layer name { ... }` blocks while preserving order,
 * and removes statement-only `@layer a, b, c;` declarations.
 * iOS Safari < 15.4 ignores the entire contents of `@layer` blocks.
 */
function unwrapCssLayers(css: string): string {
  const out = css.replace(/@layer\s+[^{;]+;/g, '');
  let result = '';
  let i = 0;

  while (i < out.length) {
    const idx = out.indexOf('@layer', i);
    if (idx === -1) {
      result += out.slice(i);
      break;
    }

    const afterKeyword = out[idx + 6];
    if (afterKeyword !== ' ' && afterKeyword !== '{' && afterKeyword !== '\n' && afterKeyword !== '\t') {
      result += out.slice(i, idx + 6);
      i = idx + 6;
      continue;
    }

    const braceStart = out.indexOf('{', idx);
    if (braceStart === -1) {
      result += out.slice(i);
      break;
    }

    let depth = 0;
    let j = braceStart;
    while (j < out.length) {
      const ch = out[j];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) break;
      }
      j++;
    }

    if (depth !== 0) {
      result += out.slice(i);
      break;
    }

    result += out.slice(i, idx);
    const inner = out.slice(braceStart + 1, j);
    result += unwrapCssLayers(inner);
    i = j + 1;
  }

  return result;
}

/**
 * Post-processes emitted CSS assets for iPhone 5 / 6 / 7 (iOS 10–15) compatibility:
 * 1. Converts oklch() tokens -> exact #rrggbb / rgba()
 * 2. Unwraps @layer blocks so older Safari applies Tailwind styles
 * 3. Adds 100vh fallbacks before 100dvh declarations
 */
function legacyCssCompatPlugin(): Plugin {
  return {
    name: 'legacy-css-compat',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.css')) continue;
        if (typeof file.source !== 'string') continue;

        let css = file.source;

        css = css.replace(
          /oklch\(\s*([^\s/]+)\s+([^\s/]+)\s+([^\s/)]+)(?:\s*\/\s*([^)]+))?\s*\)/gi,
          (match, l, c, h, a) => {
            if (l.includes('var(') || c.includes('var(') || h.includes('var(') || (a && a.includes('var('))) {
              return match;
            }
            return oklchToSrgbCss(l, c, h, a);
          }
        );

        css = unwrapCssLayers(css);

        css = css.replace(/((?:min-|max-)?height\s*:\s*)(\d+(?:\.\d+)?)dvh/gi, (_match, prop, num) => {
          return `${prop}${num}vh;${prop}${num}dvh`;
        });

        file.source = css;
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      legacyCssCompatPlugin(),
    ],
    build: {
      target: ['es2017', 'safari11'],
      cssTarget: 'safari11',
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/motion/') || id.includes('node_modules/framer-motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('node_modules/xlsx/')) {
              return 'vendor-xlsx';
            }
            if (id.includes('node_modules/docx/')) {
              return 'vendor-docx';
            }
            if (id.includes('node_modules/pdfjs-dist/')) {
              return 'vendor-pdf';
            }
            if (id.includes('node_modules/@aiden0z/pptx-renderer/')) {
              return 'vendor-pptx';
            }
            if (id.includes('node_modules/jszip/')) {
              return 'vendor-jszip';
            }
            if (id.includes('node_modules/katex/')) {
              return 'vendor-katex';
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'lucide-react',
        'motion/react',
        'canvas-confetti',
        'docx',
        'katex',
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
