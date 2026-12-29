import React, { useState, useEffect } from 'react';
import {
  DEFAULT_MOEYS_LOGO_URL,
  getActiveSchoolLogoUrl
} from '../lib/driveUtils';

export const GOOGLE_DRIVE_LOGO_INPUT = DEFAULT_MOEYS_LOGO_URL;
export const GOOGLE_DRIVE_DIRECT_URL = DEFAULT_MOEYS_LOGO_URL;

interface SovannaphumiLogoProps {
  className?: string;
  size?: number | string;
  alt?: string;
  src?: string;
}

export const SovannaphumiLogo: React.FC<SovannaphumiLogoProps> = ({ 
  className = "w-11 h-11", 
  size,
  alt = "ក្រសួងអប់រំ យុវជន និងកីឡា - MoEYS Logo",
  src
}) => {
  const [currentSrc, setCurrentSrc] = useState<string>(() => getActiveSchoolLogoUrl(src));

  useEffect(() => {
    setCurrentSrc(getActiveSchoolLogoUrl(src));
  }, [src]);

  useEffect(() => {
    const syncLogo = () => {
      setCurrentSrc(getActiveSchoolLogoUrl(src));
    };
    window.addEventListener('teacher-logo-updated', syncLogo);
    window.addEventListener('storage', syncLogo);
    return () => {
      window.removeEventListener('teacher-logo-updated', syncLogo);
      window.removeEventListener('storage', syncLogo);
    };
  }, [src]);

  const styleProps = size ? { width: size, height: size } : {};

  const handleImgError = () => {
    if (currentSrc !== DEFAULT_MOEYS_LOGO_URL) {
      setCurrentSrc(DEFAULT_MOEYS_LOGO_URL);
    }
  };

  if (!currentSrc) {
    return null;
  }

  return (
    <img 
      src={currentSrc} 
      alt={alt}
      style={styleProps}
      className={`${className} object-contain shrink-0 select-none drop-shadow-xs`}
      onError={handleImgError}
      referrerPolicy="no-referrer"
      loading="eager"
      decoding="async"
    />
  );
};

export default SovannaphumiLogo;
