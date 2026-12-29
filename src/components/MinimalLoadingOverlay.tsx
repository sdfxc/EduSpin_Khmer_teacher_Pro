import React, { useEffect, useRef, useState } from 'react';

interface MinimalLoadingOverlayProps {
  /** 'fullscreen' covers viewport, 'overlay' fixes over entire screen, 'inline' fills parent container */
  variant?: 'fullscreen' | 'overlay' | 'inline';
  /** When false after being true, plays a crisp 360° fast finish spin and smoothly fades out before unmounting */
  active?: boolean;
  className?: string;
}

const WHEEL_SEGMENTS: Array<{ d: string; fill: string }> = [
  // 8 equal 45° segments starting from 12 o'clock (center 54,54; radius 50)
  { d: 'M 54 54 L 54 4 A 50 50 0 0 1 89.36 18.64 Z', fill: '#74A9F7' },   // 12:00–1:30 Soft Blue
  { d: 'M 54 54 L 89.36 18.64 A 50 50 0 0 1 104 54 Z', fill: '#F7A262' }, // 1:30–3:00 Soft Orange
  { d: 'M 54 54 L 104 54 A 50 50 0 0 1 89.36 89.36 Z', fill: '#72D693' }, // 3:00–4:30 Soft Green
  { d: 'M 54 54 L 89.36 89.36 A 50 50 0 0 1 54 104 Z', fill: '#74A9F7' }, // 4:30–6:00 Soft Blue
  { d: 'M 54 54 L 54 104 A 50 50 0 0 1 18.64 89.36 Z', fill: '#F7A262' }, // 6:00–7:30 Soft Orange
  { d: 'M 54 54 L 18.64 89.36 A 50 50 0 0 1 4 54 Z', fill: '#74A9F7' },   // 7:30–9:00 Soft Blue
  { d: 'M 54 54 L 4 54 A 50 50 0 0 1 18.64 18.64 Z', fill: '#F7A262' },   // 9:00–10:30 Soft Orange
  { d: 'M 54 54 L 18.64 18.64 A 50 50 0 0 1 54 4 Z', fill: '#72D693' },   // 10:30–12:00 Soft Green
];

/**
 * Ultra-lightweight, flat, CSS-only minimalist spinning-wheel loader.
 * Zero blur, zero glow, zero shadow, zero gradients — GPU transform & opacity only.
 * Stage 1 (active=true): slow calm spin (2.8s linear infinite).
 * Stage 2 (active becomes false): adds .is-finishing for one quick 360° spin (0.4s) + smooth opacity fade-out.
 */
export const MinimalLoadingOverlay: React.FC<MinimalLoadingOverlayProps> = ({
  variant = 'inline',
  active = true,
  className = '',
}) => {
  const [shouldRender, setShouldRender] = useState(active);
  const [isFinishing, setIsFinishing] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const wasActiveRef = useRef(active);

  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      setShouldRender(true);
      setIsFinishing(false);
      setIsFadingOut(false);
      return;
    }

    // Transition from active -> done: play brief fast finish spin, then smooth fade-out
    if (wasActiveRef.current) {
      wasActiveRef.current = false;
      setIsFinishing(true);
      const fadeTimer = window.setTimeout(() => {
        setIsFadingOut(true);
      }, 240);
      const unmountTimer = window.setTimeout(() => {
        setShouldRender(false);
        setIsFinishing(false);
        setIsFadingOut(false);
      }, 470);
      return () => {
        window.clearTimeout(fadeTimer);
        window.clearTimeout(unmountTimer);
      };
    }

    setShouldRender(false);
  }, [active]);

  if (!shouldRender) return null;

  const containerClass =
    variant === 'overlay'
      ? 'fixed inset-0 z-[100] flex items-center justify-center'
      : variant === 'fullscreen'
      ? 'min-h-screen min-h-[100dvh] w-full flex items-center justify-center'
      : 'flex-1 w-full h-full min-h-[240px] flex items-center justify-center';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`eduspin-loader-overlay ${isFinishing ? 'is-finishing' : ''} ${
        isFadingOut ? 'is-fading-out' : ''
      } ${containerClass} bg-[#FAF9F6] px-6 select-none ${className}`}
    >
      <div className="flex flex-col items-center justify-center text-center">
        {/* Flat Minimalist 8-Segment Spinning Wheel + Static Top Pointer */}
        <div className="relative w-[84px] h-[92px] flex items-end justify-center mb-4">
          {/* Static top pointer triangle */}
          <svg
            width="20"
            height="18"
            viewBox="0 0 20 18"
            fill="none"
            aria-hidden="true"
            className="absolute top-0 left-1/2 -translate-x-1/2 z-10 pointer-events-none"
          >
            <path
              d="M 3.2 2.2 L 16.8 2.2 C 17.7 2.2 18.2 3.2 17.7 4 L 10.9 15.6 C 10.5 16.3 9.5 16.3 9.1 15.6 L 2.3 4 C 1.8 3.2 2.3 2.2 3.2 2.2 Z"
              fill="#6AA6E8"
              stroke="#FAF9F6"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </svg>

          {/* GPU-only rotating flat wheel SVG */}
          <svg
            width="80"
            height="80"
            viewBox="0 0 108 108"
            fill="none"
            aria-hidden="true"
            className="eduspin-wheel-rotor block"
          >
            {WHEEL_SEGMENTS.map((seg, i) => (
              <path
                key={i}
                d={seg.d}
                fill={seg.fill}
                stroke="#FAF9F6"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
            ))}
            <circle cx="54" cy="54" r="14" fill="#FAF9F6" />
          </svg>
        </div>

        <p className="text-[17px] font-bold text-[#1B3B6F] leading-snug">
          កំពុងដំណើរការ...
        </p>
        <p className="text-[13.5px] font-semibold text-[#D97A36] mt-1 leading-snug">
          សូមរង់ចាំបន្តិច!
        </p>
      </div>
    </div>
  );
};

export default MinimalLoadingOverlay;
