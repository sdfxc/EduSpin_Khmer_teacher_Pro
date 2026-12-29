import React from 'react';

interface MinimalLoadingOverlayProps {
  /** 'fullscreen' covers viewport, 'overlay' fixes over entire screen, 'inline' fills parent container */
  variant?: 'fullscreen' | 'overlay' | 'inline';
  className?: string;
}

/**
 * Ultra-lightweight, flat, CSS-only loading indicator designed for older/low-end phones.
 * Uses zero blur, zero glow, zero box-shadow, zero gradients, and zero JS animation loops.
 */
export const MinimalLoadingOverlay: React.FC<MinimalLoadingOverlayProps> = ({
  variant = 'inline',
  className = '',
}) => {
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
      className={`${containerClass} bg-[#FAF9F6] px-6 select-none ${className}`}
    >
      <div className="flex flex-col items-center justify-center text-center">
        {/* Simple flat rotating ring: strictly teal (#1B5E63) and warm gold (#D4A34A) arcs */}
        <svg
          width="48"
          height="48"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className="animate-spin mb-4"
          style={{ animationDuration: '0.95s' }}
        >
          {/* Teal primary arc */}
          <circle
            cx="24"
            cy="24"
            r="19"
            stroke="#1B5E63"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray="68 52"
            strokeDashoffset="0"
          />
          {/* Warm gold accent arc */}
          <circle
            cx="24"
            cy="24"
            r="19"
            stroke="#D4A34A"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray="34 86"
            strokeDashoffset="-78"
          />
        </svg>

        <p className="text-[16px] font-bold text-[#1B5E63] leading-snug">
          កំពុងដំណើរការ...
        </p>
        <p className="text-[13px] font-medium text-[#D4A34A] mt-1 leading-snug">
          សូមរង់ចាំបន្តិច!
        </p>
      </div>
    </div>
  );
};

export default MinimalLoadingOverlay;
