import React from 'react';

export default function Loading({ size = 'md', color = 'indigo' }) {
  const sizeMap = {
    sm: 'w-6 h-6 border-[3px]',
    md: 'w-8 h-8 border-4',
    lg: 'w-12 h-12 border-4',
  };
  const paddingMap = { sm: 'py-8', md: 'py-20', lg: 'py-20' };

  return (
    <div className={`flex items-center justify-center ${paddingMap[size]}`}>
      <div className={`animate-spin ${sizeMap[size]} border-${color}-600 border-t-transparent rounded-full`} />
    </div>
  );
}
