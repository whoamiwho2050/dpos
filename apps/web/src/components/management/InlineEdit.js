import React, { useState, useRef, useEffect } from 'react';
import { Check, X, Pencil } from 'lucide-react';

/**
 * Click-to-edit inline editor.
 * Shows display value normally, switches to input on click.
 * Enter saves, Escape cancels, blur saves.
 */
export default function InlineEdit({
  value,
  onSave,
  type = 'text',       // text | number | textarea | select
  options = [],        // for select type: [{ value, label }]
  placeholder = '',
  prefix = '',         // e.g. "$" before number
  suffix = '',         // e.g. "kg" after number
  className = '',
  displayClassName = 'text-sm font-medium text-gray-900',
  disabled = false,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef(null);

  useEffect(() => { setDraft(value); }, [value]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      if (type === 'text' || type === 'number') inputRef.current.select();
    }
  }, [editing, type]);

  const save = () => {
    setEditing(false);
    if (draft !== value) {
      onSave(type === 'number' ? parseFloat(draft) || 0 : draft);
    }
  };

  const cancel = () => {
    setEditing(false);
    setDraft(value);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && type !== 'textarea') save();
    if (e.key === 'Escape') cancel();
  };

  if (disabled || !onSave) {
    return (
      <span className={`${displayClassName} ${className}`}>
        {prefix}{value}{suffix}
      </span>
    );
  }

  if (!editing) {
    return (
      <button
        className={`group inline-flex items-center gap-1 rounded px-1 -mx-1 hover:bg-gray-100 transition-colors cursor-text ${className}`}
        onClick={() => setEditing(true)}
        title="Click to edit">
        <span className={displayClassName}>{prefix}{value || <span className="text-gray-400 italic">{placeholder || 'Click to edit'}</span>}{suffix}</span>
        <Pencil size={11} className="text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
      </button>
    );
  }

  if (type === 'select') {
    return (
      <select
        ref={inputRef}
        value={draft}
        onChange={e => { setDraft(e.target.value); }}
        onBlur={save}
        onKeyDown={handleKeyDown}
        className="text-sm border border-primary-300 rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-primary-500/30">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }

  if (type === 'textarea') {
    return (
      <div className="relative">
        <textarea
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape') cancel(); }}
          rows={3}
          className="w-full text-sm border border-primary-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary-500/30 resize-none" />
        <div className="flex gap-1 mt-1">
          <button onClick={save} className="p-1 bg-primary-600 text-white rounded hover:bg-primary-700"><Check size={12} /></button>
          <button onClick={cancel} className="p-1 bg-gray-200 text-gray-600 rounded hover:bg-gray-300"><X size={12} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-0.5">
      {prefix && <span className="text-sm text-gray-500">{prefix}</span>}
      <input
        ref={inputRef}
        type={type}
        step={type === 'number' ? '0.01' : undefined}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={handleKeyDown}
        className="text-sm border border-primary-300 rounded px-2 py-0.5 w-28 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
        placeholder={placeholder} />
      {suffix && <span className="text-sm text-gray-500 ml-0.5">{suffix}</span>}
    </div>
  );
}
