import React from 'react';
import { BRAND_LOGO_URL } from '@/src/lib/brandLogo';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-8 h-8 rounded-lg',
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-12 h-12 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
  xl: 'w-24 h-24 rounded-2xl',
};

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  return (
    <div
      className={`bg-white overflow-hidden flex items-center justify-center shrink-0 shadow-sm border border-slate-200/80 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={BRAND_LOGO_URL}
        alt="ACTION - Trade Marketing & Execução"
        className="w-full h-full object-contain scale-[1.85]"
        draggable={false}
      />
    </div>
  );
}
