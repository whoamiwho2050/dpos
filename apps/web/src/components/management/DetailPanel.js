import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Right-side slide-in detail panel. Replaces modals for item detail views.
 * Animates in from the right with backdrop blur option.
 */
export default function DetailPanel({ isOpen, onClose, title, subtitle, width = 'w-[480px]', actions, children }) {
  const panelRef = useRef(null);

  useEffect(() => {
    const handleEsc = (e) => { if (e.key === 'Escape') onClose(); };
    if (isOpen) document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className={`fixed inset-y-0 right-0 ${width} bg-white shadow-large z-40 flex flex-col animate-[slideInRight_0.3s_ease-out]`}
      ref={panelRef}
      style={{ animation: 'slideInRight 0.25s cubic-bezier(0.32, 0.72, 0, 1)' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-gray-50/80">
        <div className="min-w-0">
          {title && <h3 className="text-base font-semibold text-gray-900 truncate">{title}</h3>}
          {subtitle && <p className="text-xs text-gray-500 truncate mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 ml-3 flex-shrink-0">
          {actions}
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-200 transition-colors text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
      </div>
      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {children}
      </div>
    </div>
  );
}

/**
 * Tabs inside a DetailPanel
 */
export function PanelTabs({ tabs, activeTab, onChange }) {
  return (
    <div className="flex gap-0.5 px-5 pt-3 pb-0 border-b bg-white sticky top-0 z-10">
      {tabs.map(tab => (
        <button key={tab.id}
          className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === tab.id
              ? 'border-primary-600 text-primary-700'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
          }`}
          onClick={() => onChange(tab.id)}>
          {tab.icon && <tab.icon size={13} className="inline mr-1 -mt-0.5" />}
          {tab.label}
          {tab.count !== undefined && (
            <span className="ml-1.5 text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full">{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
