import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { superAdminApi as api } from '../../api';
import { Search, Building2, ArrowRight, X } from 'lucide-react';
import SUPER_ADMIN_NAV from './navConfig';

const quickActions = [
  ...SUPER_ADMIN_NAV.map(n => ({ label: n.label, path: n.path, icon: n.icon, group: 'Navigation' })),
  { label: 'Create New Tenant', path: '/super-admin/tenants/new', icon: Building2, group: 'Actions' },
];

function CommandPalette({ isOpen, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [tenantResults, setTenantResults] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTenantResults([]);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const searchTenants = useCallback(async (q) => {
    if (q.length < 2) {
      setTenantResults([]);
      return;
    }
    try {
      setSearching(true);
      const res = await api.get('/api/saas/tenants', { params: { search: q } });
      setTenantResults((res.data || []).slice(0, 5));
    } catch {
      setTenantResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => searchTenants(query), 300);
    return () => clearTimeout(timer);
  }, [query, searchTenants]);

  const filteredActions = query
    ? quickActions.filter(a => a.label.toLowerCase().includes(query.toLowerCase()))
    : quickActions;

  const allResults = [
    ...tenantResults.map(t => ({
      type: 'tenant',
      label: t.name,
      sublabel: `${t.slug} - ${t.plan} (${t.subscription_status})`,
      path: `/super-admin/tenants/${t.id}`,
      icon: Building2
    })),
    ...filteredActions.map(a => ({
      type: 'action',
      label: a.label,
      sublabel: a.group,
      path: a.path,
      icon: a.icon
    }))
  ];

  const handleSelect = (item) => {
    navigate(item.path);
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(i => Math.min(i + 1, allResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && allResults[selectedIndex]) {
      e.preventDefault();
      handleSelect(allResults[selectedIndex]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-200">
          <Search size={18} className="text-gray-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search tenants, navigate..."
            className="flex-1 text-sm outline-none placeholder-gray-400"
          />
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto">
          {allResults.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-gray-500">
              {searching ? 'Searching...' : 'No results found'}
            </div>
          ) : (
            <div className="py-1">
              {tenantResults.length > 0 && (
                <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                  Tenants
                </div>
              )}
              {allResults.map((item, index) => {
                const Icon = item.icon;
                if (item.type === 'action' && index === tenantResults.length && tenantResults.length > 0) {
                  return (
                    <React.Fragment key={item.path}>
                      <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                        Quick Actions
                      </div>
                      <ResultItem
                        item={item}
                        Icon={Icon}
                        isSelected={index === selectedIndex}
                        onSelect={() => handleSelect(item)}
                        onHover={() => setSelectedIndex(index)}
                      />
                    </React.Fragment>
                  );
                }
                return (
                  <ResultItem
                    key={item.path + index}
                    item={item}
                    Icon={Icon}
                    isSelected={index === selectedIndex}
                    onSelect={() => handleSelect(item)}
                    onHover={() => setSelectedIndex(index)}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-4 px-4 py-2 border-t border-gray-100 text-[10px] text-gray-400">
          <span><kbd className="px-1 py-0.5 bg-gray-100 rounded text-[10px]">↑↓</kbd> navigate</span>
          <span><kbd className="px-1 py-0.5 bg-gray-100 rounded text-[10px]">↵</kbd> select</span>
          <span><kbd className="px-1 py-0.5 bg-gray-100 rounded text-[10px]">esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}

function ResultItem({ item, Icon, isSelected, onSelect, onHover }) {
  return (
    <button
      onClick={onSelect}
      onMouseEnter={onHover}
      className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
        isSelected ? 'bg-indigo-50 text-indigo-900' : 'text-gray-700 hover:bg-gray-50'
      }`}
    >
      <Icon size={16} className={isSelected ? 'text-indigo-500' : 'text-gray-400'} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.label}</p>
        {item.sublabel && (
          <p className="text-xs text-gray-400 truncate">{item.sublabel}</p>
        )}
      </div>
      {isSelected && <ArrowRight size={14} className="text-indigo-400" />}
    </button>
  );
}

export default CommandPalette;
