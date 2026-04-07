import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Search, X, Package, ChefHat, Layers } from 'lucide-react';

const TYPE_ICONS = {
  purchased: { icon: Package, color: 'text-blue-500', bg: 'bg-blue-50', label: 'Raw' },
  produced:  { icon: ChefHat, color: 'text-green-500', bg: 'bg-green-50', label: 'Prep' },
  phantom:   { icon: Layers, color: 'text-purple-500', bg: 'bg-purple-50', label: 'Asm' },
};

/**
 * Search-as-you-type combobox for linking kitchen items, menu items, suppliers, etc.
 * Replaces `<select>` dropdowns with a fast, searchable, keyboard-navigable picker.
 */
export default function SearchCombobox({
  items = [],              // [{ id, name, item_type?, unit?, category?, ... }]
  value = null,            // selected item id
  onChange,                // (item) => void
  onSearch,                // (query) => void (optional, for remote search)
  placeholder = 'Search...',
  displayField = 'name',
  showType = true,         // show type badges (for kitchen items)
  className = '',
  disabled = false,
  excludeIds = [],         // IDs to exclude from results
}) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const filtered = items.filter(item =>
    !excludeIds.includes(item.id) &&
    (item[displayField] || '').toLowerCase().includes(query.toLowerCase())
  ).slice(0, 20);

  const debouncedSearch = useCallback(() => {
    if (onSearch) onSearch(query);
  }, [query, onSearch]);

  useEffect(() => {
    const timer = setTimeout(debouncedSearch, 200);
    return () => clearTimeout(timer);
  }, [debouncedSearch]);

  useEffect(() => { setHighlightIdx(0); }, [query]);

  const select = (item) => {
    onChange(item);
    setQuery('');
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') { setIsOpen(true); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowDown') { setHighlightIdx(i => Math.min(i + 1, filtered.length - 1)); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setHighlightIdx(i => Math.max(i - 1, 0)); e.preventDefault(); }
    if (e.key === 'Enter' && filtered[highlightIdx]) { select(filtered[highlightIdx]); e.preventDefault(); }
    if (e.key === 'Escape') { setIsOpen(false); e.preventDefault(); }
  };

  // Scroll highlighted item into view
  useEffect(() => {
    if (listRef.current && listRef.current.children[highlightIdx]) {
      listRef.current.children[highlightIdx].scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIdx]);

  const selectedItem = value ? items.find(i => i.id === value) : null;

  return (
    <div className={`relative ${className}`}>
      <div className="relative">
        <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={isOpen ? query : (selectedItem ? selectedItem[displayField] : query)}
          onChange={e => { setQuery(e.target.value); if (!isOpen) setIsOpen(true); }}
          onFocus={() => { setIsOpen(true); setQuery(''); }}
          onBlur={() => setTimeout(() => setIsOpen(false), 200)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className="w-full pl-8 pr-8 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-400 bg-white"
        />
        {(selectedItem || query) && !disabled && (
          <button
            className="absolute right-2 top-2 text-gray-400 hover:text-gray-600"
            onMouseDown={e => { e.preventDefault(); setQuery(''); onChange(null); }}>
            <X size={14} />
          </button>
        )}
      </div>

      {/* Dropdown */}
      {isOpen && filtered.length > 0 && (
        <div className="absolute z-50 w-full mt-1 bg-white border rounded-lg shadow-large max-h-60 overflow-y-auto"
          ref={listRef}
          style={{ animation: 'scaleIn 0.15s ease-out' }}>
          {filtered.map((item, idx) => {
            const typeInfo = showType && item.item_type ? TYPE_ICONS[item.item_type] : null;
            const Icon = typeInfo?.icon;
            return (
              <button
                key={item.id}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${
                  idx === highlightIdx ? 'bg-primary-50 text-primary-700' : 'hover:bg-gray-50'
                }`}
                onMouseDown={e => { e.preventDefault(); select(item); }}
                onMouseEnter={() => setHighlightIdx(idx)}>
                {Icon && (
                  <span className={`flex-shrink-0 w-6 h-6 rounded flex items-center justify-center ${typeInfo.bg}`}>
                    <Icon size={13} className={typeInfo.color} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{item[displayField]}</div>
                  {(item.category || item.unit) && (
                    <div className="text-[11px] text-gray-400 truncate">
                      {item.category}{item.category && item.unit ? ' · ' : ''}{item.unit}
                    </div>
                  )}
                </div>
                {typeInfo && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${typeInfo.bg} ${typeInfo.color} font-medium flex-shrink-0`}>
                    {typeInfo.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {isOpen && query && filtered.length === 0 && (
        <div className="absolute z-50 w-full mt-1 bg-white border rounded-lg shadow-large p-4 text-center">
          <p className="text-sm text-gray-500">No items found for "{query}"</p>
        </div>
      )}
    </div>
  );
}
