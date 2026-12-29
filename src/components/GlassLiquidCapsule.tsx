import React from 'react';
import { motion } from 'motion/react';

export type GlassVariant = 
  | 'dark-glass' 
  | 'indigo-glass' 
  | 'emerald-glass' 
  | 'orange-glass'
  | 'blue-glass' 
  | 'sky-glass' 
  | 'google-glass' 
  | 'crystal-glass'
  | 'liquid-glass'
  | 'email-glass'
  | 'amber-glass';

interface GlassLiquidOverlayProps {
  layoutId?: string;
  isDarkMode?: boolean;
  variant?: GlassVariant;
  className?: string;
  glow?: boolean;
}

function shouldUseLiteVisuals(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    if (window.matchMedia('(max-width: 768px)').matches) return true;
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true;
    const mem = (navigator as any).deviceMemory;
    if (typeof mem === 'number' && mem <= 4) return true;
  } catch {}
  return false;
}

export function GlassLiquidOverlay({
  layoutId,
  isDarkMode = true,
  variant = 'dark-glass',
  className = '',
  glow = true,
}: GlassLiquidOverlayProps) {
  const liteMode = React.useMemo(() => shouldUseLiteVisuals(), []);

  const getVariantStyles = () => {
    if (variant === 'crystal-glass' || variant === 'liquid-glass' || variant === 'dark-glass') {
      return isDarkMode
        ? 'bg-neutral-800/90 border-t border-t-white/30 border-x border-white/15 border-b border-black/40 shadow-md md:backdrop-blur-md'
        : 'bg-white/95 border-t border-t-white border-x border-white/80 border-b border-neutral-200/80 shadow-md md:backdrop-blur-md';
    }
    if (variant === 'indigo-glass' || variant === 'email-glass') {
      return 'bg-gradient-to-b from-indigo-500 via-indigo-600 to-purple-800 border-t border-white/70 border-b border-indigo-950/80 shadow-lg shadow-indigo-600/35';
    }
    if (variant === 'emerald-glass') {
      return 'bg-gradient-to-b from-emerald-500 via-emerald-600 to-teal-800 border-t border-white/70 border-b border-emerald-950/80 shadow-lg shadow-emerald-600/35';
    }
    if (variant === 'orange-glass' || variant === 'amber-glass') {
      return 'bg-gradient-to-b from-orange-500 via-amber-500 to-orange-600 border-t border-white/75 border-b border-orange-950/80 shadow-lg shadow-orange-500/35';
    }
    if (variant === 'blue-glass') {
      return 'bg-gradient-to-b from-blue-500 via-blue-600 to-blue-800 border-t border-white/70 border-b border-blue-950/80 shadow-lg shadow-blue-600/35';
    }
    if (variant === 'sky-glass') {
      return 'bg-gradient-to-b from-sky-500 via-sky-600 to-cyan-700 border-t border-white/70 border-b border-sky-950/80 shadow-lg shadow-sky-600/35';
    }
    if (variant === 'google-glass') {
      return isDarkMode
        ? 'bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900 border-t border-white/45 border-b border-black/80 shadow-md'
        : 'bg-gradient-to-b from-white via-slate-50 to-slate-100 border-t border-white border-b border-slate-300 shadow-md';
    }
    return isDarkMode
      ? 'bg-gradient-to-b from-slate-700/90 via-black/75 to-black/90 border-t border-white/40 border-b border-black/80 shadow-md'
      : 'bg-gradient-to-b from-white/95 via-white/90 to-slate-100/95 border-t border-white border-b border-slate-300 shadow-md';
  };

  const isColorVariant = 
    variant === 'indigo-glass' || 
    variant === 'emerald-glass' || 
    variant === 'orange-glass' || 
    variant === 'amber-glass' || 
    variant === 'blue-glass' || 
    variant === 'sky-glass' ||
    variant === 'email-glass';

  const isCustomRounded = className.includes('rounded-');
  const roundedClass = isCustomRounded ? '' : 'rounded-full';
  const roundedTopClass = isCustomRounded ? 'rounded-t-[inherit]' : 'rounded-t-full';

  const content = (
    <div
      className={`absolute inset-0 ${roundedClass} border overflow-hidden pointer-events-none transition-colors ${getVariantStyles()} ${className}`}
    >
      {/* Top Specular Highlight */}
      <div
        className={`absolute top-0 inset-x-1.5 h-[50%] ${roundedTopClass} pointer-events-none ${
          isColorVariant
            ? 'bg-gradient-to-b from-white/55 via-white/15 to-transparent'
            : isDarkMode
              ? 'bg-gradient-to-b from-white/40 via-white/10 to-transparent'
              : 'bg-gradient-to-b from-white/90 via-white/35 to-transparent'
        }`}
      />

      {/* Lightweight Shimmer Only on Capable Desktop Devices */}
      {!liteMode && glow && (
        <motion.div
          className="absolute inset-y-0 w-1/3 -skew-x-25 bg-gradient-to-r from-transparent via-white/35 dark:via-white/25 to-transparent pointer-events-none"
          animate={{ x: ['-120%', '350%'] }}
          transition={{
            repeat: Infinity,
            duration: 3.2,
            ease: [0.4, 0, 0.2, 1],
            repeatDelay: 1.5,
          }}
        />
      )}

      {/* Bottom Subtle Light Rim */}
      <div
        className={`absolute bottom-0 inset-x-3 h-[1px] bg-gradient-to-r from-transparent to-transparent pointer-events-none ${
          isColorVariant
            ? 'via-white/60'
            : isDarkMode
              ? 'via-white/40'
              : 'via-white/90'
        }`}
      />
    </div>
  );

  if (layoutId && !liteMode) {
    return (
      <motion.div
        layoutId={layoutId}
        transition={{
          type: 'spring',
          stiffness: 380,
          damping: 26,
          mass: 0.65,
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {content}
      </motion.div>
    );
  }

  return content;
}

interface GlassLiquidButtonProps {
  children: React.ReactNode;
  isDarkMode?: boolean;
  variant?: GlassVariant;
  className?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  id?: string;
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function GlassLiquidButton({
  children,
  isDarkMode = true,
  variant = 'dark-glass',
  className = '',
  icon,
  disabled = false,
  type = 'button',
  id,
  title,
  onClick,
  ...rest
}: GlassLiquidButtonProps) {
  const isColorVariant = 
    variant === 'indigo-glass' || 
    variant === 'emerald-glass' || 
    variant === 'orange-glass' || 
    variant === 'amber-glass' || 
    variant === 'blue-glass' || 
    variant === 'sky-glass' ||
    variant === 'email-glass';

  return (
    <motion.button
      type={type}
      id={id}
      title={title}
      disabled={disabled}
      onClick={onClick}
      whileHover={disabled ? undefined : { scale: 1.04, y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.94, scaleY: 0.9, scaleX: 1.05 }}
      transition={{ type: 'spring', stiffness: 500, damping: 20 }}
      className={`relative px-4 py-2.5 rounded-full text-xs font-black flex items-center gap-2 select-none whitespace-nowrap focus:outline-none isolate transition-shadow ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${
        isColorVariant
          ? 'text-white'
          : isDarkMode
            ? 'text-slate-100 hover:text-white'
            : 'text-slate-800 hover:text-slate-950'
      } ${className}`}
      {...(rest as any)}
    >
      <GlassLiquidOverlay isDarkMode={isDarkMode} variant={variant} />
      {icon && (
        <span className="relative z-10 w-6 h-6 rounded-full bg-white/25 border border-white/40 shadow-[0_0_8px_rgba(255,255,255,0.35)] flex items-center justify-center shrink-0 text-white">
          {icon}
        </span>
      )}
      <span className="relative z-10 flex items-center gap-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
        {children}
      </span>
    </motion.button>
  );
}

