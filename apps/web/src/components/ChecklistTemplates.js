import React, { useState, useEffect, useCallback } from 'react';
import { checklistsAPI } from '../api';
import { Settings2, Plus, Edit2, Trash2, AlertTriangle, X, Calendar, Zap, Clock, Repeat, Users } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

const ROLES = ['admin', 'manager', 'cashier', 'cook', 'kitchen', 'waiter'];
const CATEGORIES = ['safety', 'cleaning', 'inventory', 'security', 'foh', 'other'];
const TYPES = ['opening', 'closing', 'custom'];
const FREQUENCIES = [
  { value: 'daily', label: 'Daily', desc: 'Every day' },
  { value: 'weekly', label: 'Weekly', desc: 'Specific days of week' },
  { value: 'monthly', label: 'Monthly', desc: 'Specific day of month' },
  { value: 'once', label: 'Once-off', desc: 'Only when manually deployed' },
];
const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ASSIGN_MODES = [
  { value: 'all_staff', label: 'Full list to all', desc: 'Every matched staff member gets the complete checklist' },
  { value: 'divide_equally', label: 'Divide equally', desc: 'Items are split round-robin among matched staff' },
  { value: 'single_assignee', label: 'Single assignee', desc: 'One person gets the entire checklist' },
];

function TemplateEditor({ template, onSave, onClose }) {
  const isEdit = !!template?.id;
  const [form, setForm] = useState({
    name: template?.name || '',
    type: template?.type || 'closing',
    description: template?.description || '',
    role_assignments: template?.role_assignments || [],
    is_active: template?.is_active !== undefined ? template.is_active : 1,
    frequency: template?.frequency || 'daily',
    recurrence_config: template?.recurrence_config || null,
    assign_mode: template?.assign_mode || 'all_staff',
  });
  const [items, setItems] = useState(template?.items || []);
  const [saving, setSaving] = useState(false);

  const toggleRole = (role) => {
    setForm(f => ({
      ...f,
      role_assignments: f.role_assignments.includes(role)
        ? f.role_assignments.filter(r => r !== role)
        : [...f.role_assignments, role],
    }));
  };

  const toggleWeekDay = (day) => {
    const cfg = form.recurrence_config || { days: [] };
    const days = cfg.days || [];
    const updated = days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort();
    setForm(f => ({ ...f, recurrence_config: { ...cfg, days: updated } }));
  };

  const addItem = () => setItems(prev => [...prev, { label: '', description: '', category: '', is_critical: 0 }]);
  const updateItem = (idx, field, value) => setItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));
  const removeItem = (idx) => setItems(prev => prev.filter((_, i) => i !== idx));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Name is required');
    if (!items.some(i => i.label.trim())) return toast.error('Add at least one checklist item');
    if (form.frequency === 'weekly') {
      const days = form.recurrence_config?.days || [];
      if (!days.length) return toast.error('Select at least one day for weekly recurrence');
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        items: items.filter(i => i.label.trim()).map((item, idx) => ({ ...item, sort_order: idx })),
      };
      if (isEdit) {
        await checklistsAPI.updateTemplate(template.id, payload);
        toast.success('Template updated');
      } else {
        await checklistsAPI.createTemplate(payload);
        toast.success('Template created');
      }
      onSave();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={isEdit ? `Edit: ${template.name}` : 'New Checklist Template'} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Template Name *</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Kitchen Closing Checklist" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
              {TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
        </div>

        {/* Frequency */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Frequency</label>
          <div className="flex flex-wrap gap-2">
            {FREQUENCIES.map(f => (
              <button key={f.value} type="button" onClick={() => setForm(prev => ({ ...prev, frequency: f.value }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  form.frequency === f.value
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                }`}>
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-1">
            {FREQUENCIES.find(f => f.value === form.frequency)?.desc}
          </p>

          {/* Weekly day picker */}
          {form.frequency === 'weekly' && (
            <div className="mt-2 flex gap-1">
              {DAYS_OF_WEEK.map((day, i) => (
                <button key={i} type="button" onClick={() => toggleWeekDay(i)}
                  className={`w-10 h-8 rounded text-xs font-medium border transition-colors ${
                    (form.recurrence_config?.days || []).includes(i)
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-gray-500 border-gray-300'
                  }`}>
                  {day}
                </button>
              ))}
            </div>
          )}

          {/* Monthly day picker */}
          {form.frequency === 'monthly' && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-sm text-gray-600">Day of month:</span>
              <input type="number" min="1" max="28"
                className="w-16 border border-gray-300 rounded px-2 py-1 text-sm"
                value={form.recurrence_config?.day || ''}
                onChange={e => setForm(f => ({ ...f, recurrence_config: { day: parseInt(e.target.value) || 1 } }))} />
            </div>
          )}
        </div>

        {/* Assignment mode */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Task Assignment</label>
          <div className="grid grid-cols-3 gap-2">
            {ASSIGN_MODES.map(m => (
              <button key={m.value} type="button" onClick={() => setForm(f => ({ ...f, assign_mode: m.value }))}
                className={`p-2 rounded-lg border text-left transition-colors ${
                  form.assign_mode === m.value
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}>
                <div className="text-xs font-semibold text-gray-900">{m.label}</div>
                <div className="text-xs text-gray-400 mt-0.5">{m.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Role assignments */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Auto-assign to roles
          </label>
          <div className="flex flex-wrap gap-2">
            {ROLES.map(role => (
              <button key={role} type="button" onClick={() => toggleRole(role)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  form.role_assignments.includes(role)
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
                }`}>
                {role}
              </button>
            ))}
          </div>
          {form.role_assignments.length === 0 && (
            <p className="text-xs text-amber-600 mt-1">No roles selected — assigned to ALL staff on shift.</p>
          )}
        </div>

        {/* Checklist items */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-700">Checklist Items</h3>
            <button type="button" onClick={addItem}
              className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1">
              <Plus className="w-3 h-3" /> Add item
            </button>
          </div>
          {items.length === 0 && (
            <p className="text-xs text-gray-400 italic">No items yet — click "Add item" to start.</p>
          )}
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {items.map((item, idx) => (
              <div key={idx} className={`flex items-start gap-2 p-2 rounded-lg ${item.is_critical ? 'bg-red-50 border border-red-100' : 'bg-gray-50'}`}>
                <div className="flex-1 space-y-1">
                  <input className="w-full text-sm border border-gray-200 rounded px-2 py-1"
                    placeholder="Item label (e.g. Gas burners off)"
                    value={item.label} onChange={e => updateItem(idx, 'label', e.target.value)} />
                  <div className="flex gap-2">
                    <input className="flex-1 text-xs border border-gray-200 rounded px-2 py-0.5"
                      placeholder="Description (optional)"
                      value={item.description || ''} onChange={e => updateItem(idx, 'description', e.target.value)} />
                    <select className="text-xs border border-gray-200 rounded px-1 py-0.5"
                      value={item.category || ''} onChange={e => updateItem(idx, 'category', e.target.value)}>
                      <option value="">Category</option>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-1 text-xs text-red-600 whitespace-nowrap mt-1 cursor-pointer">
                  <input type="checkbox" checked={!!item.is_critical}
                    onChange={e => updateItem(idx, 'is_critical', e.target.checked ? 1 : 0)} />
                  <AlertTriangle className="w-3 h-3" /> Critical
                </label>
                <button type="button" onClick={() => removeItem(idx)}
                  className="text-gray-400 hover:text-red-600 mt-1">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : (isEdit ? 'Save Changes' : 'Create Template')}</Button>
        </div>
      </form>
    </Modal>
  );
}

const FREQ_COLORS = {
  daily:   'bg-green-100 text-green-700',
  weekly:  'bg-blue-100 text-blue-700',
  monthly: 'bg-orange-100 text-orange-700',
  once:    'bg-gray-100 text-gray-500',
};
const TYPE_COLORS = {
  opening: 'bg-green-100 text-green-700',
  closing: 'bg-purple-100 text-purple-700',
  custom:  'bg-gray-100 text-gray-600',
};

function freqLabel(template) {
  const f = template.frequency || 'daily';
  if (f === 'weekly' && template.recurrence_config?.days?.length) {
    return 'Weekly: ' + template.recurrence_config.days.map(d => DAYS_OF_WEEK[d]).join(', ');
  }
  if (f === 'monthly' && template.recurrence_config?.day) {
    return 'Monthly: day ' + template.recurrence_config.day;
  }
  return f.charAt(0).toUpperCase() + f.slice(1);
}

export default function ChecklistTemplates() {
  const today = new Date().toISOString().slice(0, 10);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genLog, setGenLog] = useState([]);

  // Deployment panel state
  const [deployMode, setDeployMode] = useState('today');
  const [deployDate, setDeployDate] = useState(today);
  const [deployStart, setDeployStart] = useState(today);
  const [deployEnd, setDeployEnd] = useState(today);
  const [includeOnce, setIncludeOnce] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, logRes] = await Promise.all([
        checklistsAPI.getTemplates(),
        checklistsAPI.getGenerationLog({ limit: 5 }),
      ]);
      setTemplates(tplRes.data || []);
      setGenLog(logRes.data || []);
    } catch {
      toast.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Auto-compute date range from mode
  useEffect(() => {
    const base = deployDate || today;
    if (deployMode === 'today') {
      setDeployStart(base); setDeployEnd(base);
    } else if (deployMode === 'week') {
      const end = new Date(base + 'T00:00:00');
      end.setDate(end.getDate() + 6);
      setDeployStart(base); setDeployEnd(end.toISOString().slice(0, 10));
    } else if (deployMode === 'month') {
      const y = parseInt(base.slice(0, 4)), m = parseInt(base.slice(5, 7));
      const first = `${y}-${String(m).padStart(2, '0')}-01`;
      const last = new Date(y, m, 0).getDate();
      setDeployStart(first); setDeployEnd(`${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`);
    }
  }, [deployMode, deployDate, today]);

  const handleDelete = async (template) => {
    if (!window.confirm(`Archive "${template.name}"?`)) return;
    try {
      await checklistsAPI.deleteTemplate(template.id);
      toast.success('Template archived');
      load();
    } catch {
      toast.error('Failed to archive template');
    }
  };

  const openEditor = async (template = null) => {
    if (template) {
      try {
        const res = await checklistsAPI.getTemplate(template.id);
        setEditingTemplate(res.data);
      } catch {
        setEditingTemplate(template);
      }
    } else {
      setEditingTemplate(null);
    }
    setShowEditor(true);
  };

  const handleDeploy = async () => {
    setGenerating(true);
    try {
      const payload = deployMode === 'today'
        ? { date: deployStart, includeOnce }
        : { startDate: deployStart, endDate: deployEnd, includeOnce };
      const res = await checklistsAPI.generate(payload);
      const days = res.data.dates_processed || 1;
      toast.success(`Deployed ${res.data.created} checklist${res.data.created !== 1 ? 's' : ''} across ${days} day${days !== 1 ? 's' : ''}`);
      // Refresh log
      checklistsAPI.getGenerationLog({ limit: 5 }).then(r => setGenLog(r.data || [])).catch(() => {});
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to deploy checklists');
    } finally {
      setGenerating(false);
    }
  };

  // Estimate preview count
  const estimateCount = () => {
    const s = new Date(deployStart + 'T00:00:00'), e = new Date(deployEnd + 'T00:00:00');
    let days = 0;
    for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) days++;
    const active = templates.filter(t => t.is_active);
    return `~${active.length} template${active.length !== 1 ? 's' : ''} x ${days} day${days !== 1 ? 's' : ''}`;
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Settings2 className="w-7 h-7 text-purple-500" />
          <h1 className="text-2xl font-bold text-gray-900">Checklist Setup</h1>
        </div>
        <Button onClick={() => openEditor()} className="flex items-center gap-2">
          <Plus className="w-4 h-4" /> New Template
        </Button>
      </div>

      {/* Deployment panel */}
      <Card className="mb-6 border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50">
        <h2 className="text-sm font-semibold text-indigo-900 mb-3 flex items-center gap-2">
          <Zap className="w-4 h-4" /> Deploy Checklists
        </h2>
        <div className="flex flex-wrap items-end gap-3 mb-3">
          {/* Mode tabs */}
          <div className="flex rounded-lg border border-indigo-200 overflow-hidden">
            {[
              { value: 'today', label: 'Today' },
              { value: 'week', label: 'This Week' },
              { value: 'month', label: 'This Month' },
              { value: 'custom', label: 'Custom' },
            ].map(m => (
              <button key={m.value} onClick={() => setDeployMode(m.value)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  deployMode === m.value
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-gray-600 hover:bg-indigo-50'
                }`}>
                {m.label}
              </button>
            ))}
          </div>

          {/* Date inputs */}
          {deployMode !== 'custom' && (
            <div>
              <label className="block text-xs text-indigo-700 mb-0.5">Starting from</label>
              <input type="date" className="border border-indigo-200 rounded px-2 py-1 text-sm bg-white"
                value={deployDate} onChange={e => setDeployDate(e.target.value)} />
            </div>
          )}
          {deployMode === 'custom' && (
            <>
              <div>
                <label className="block text-xs text-indigo-700 mb-0.5">From</label>
                <input type="date" className="border border-indigo-200 rounded px-2 py-1 text-sm bg-white"
                  value={deployStart} onChange={e => setDeployStart(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs text-indigo-700 mb-0.5">To</label>
                <input type="date" className="border border-indigo-200 rounded px-2 py-1 text-sm bg-white"
                  value={deployEnd} onChange={e => setDeployEnd(e.target.value)} />
              </div>
            </>
          )}

          <label className="flex items-center gap-1.5 text-xs text-indigo-700 cursor-pointer">
            <input type="checkbox" checked={includeOnce} onChange={e => setIncludeOnce(e.target.checked)} />
            Include once-off
          </label>

          <Button onClick={handleDeploy} disabled={generating} className="flex items-center gap-2">
            <Calendar className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Deploying...' : 'Deploy'}
          </Button>
        </div>

        <p className="text-xs text-indigo-600 mb-2">
          {estimateCount()} — frequency rules applied automatically (weekly templates only on matching days, etc.)
        </p>

        {/* Recent deployments */}
        {genLog.length > 0 && (
          <div className="border-t border-indigo-200 pt-2 mt-2">
            <p className="text-xs font-medium text-indigo-700 mb-1">Recent deployments</p>
            <div className="space-y-0.5">
              {genLog.map(log => (
                <div key={log.id} className="flex items-center gap-2 text-xs text-indigo-600">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
                    log.trigger_type === 'roster_sync' ? 'bg-cyan-400' :
                    log.trigger_type === 'redistribute' ? 'bg-orange-400' : 'bg-indigo-400'
                  }`} />
                  <span>
                    {log.date_range_start === log.date_range_end
                      ? log.date_range_start
                      : `${log.date_range_start} to ${log.date_range_end}`}
                    {' '}&mdash; {log.instances_created} instance{log.instances_created !== 1 ? 's' : ''}
                    {' '}({log.trigger_type}{log.generated_by_name ? `, ${log.generated_by_name}` : ''})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Templates list */}
      {loading ? (
        <div className="flex items-center justify-center h-40 text-gray-400">Loading...</div>
      ) : templates.length === 0 ? (
        <Card>
          <div className="text-center py-12 text-gray-400">
            <Settings2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No checklist templates yet</p>
            <button onClick={() => openEditor()} className="mt-3 text-sm text-blue-600 hover:text-blue-800">
              Create your first template
            </button>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {templates.map(template => (
            <Card key={template.id} className="hover:shadow-md transition-shadow">
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h3 className="font-semibold text-gray-900">{template.name}</h3>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${TYPE_COLORS[template.type] || TYPE_COLORS.custom}`}>
                      {template.type}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${FREQ_COLORS[template.frequency] || FREQ_COLORS.daily}`}>
                      {freqLabel(template)}
                    </span>
                    {template.assign_mode === 'divide_equally' && (
                      <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                        <Users className="w-3 h-3" /> Divided
                      </span>
                    )}
                    {template.assign_mode === 'single_assignee' && (
                      <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Single</span>
                    )}
                    {!template.is_active && (
                      <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">archived</span>
                    )}
                  </div>
                  {template.description && (
                    <p className="text-sm text-gray-500 mb-2">{template.description}</p>
                  )}
                  <div className="flex items-center gap-3 text-xs text-gray-400">
                    <span>{template.item_count || 0} items</span>
                    {template.role_assignments?.length > 0 ? (
                      <span className="flex gap-1 flex-wrap">
                        {template.role_assignments.map(r => (
                          <span key={r} className="bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">{r}</span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-amber-600">all roles</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openEditor(template)}
                    className="p-1.5 text-gray-400 hover:text-blue-600 rounded">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(template)}
                    className="p-1.5 text-gray-400 hover:text-red-600 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {showEditor && (
        <TemplateEditor
          template={editingTemplate}
          onSave={() => { setShowEditor(false); setEditingTemplate(null); load(); }}
          onClose={() => { setShowEditor(false); setEditingTemplate(null); }}
        />
      )}
    </div>
  );
}
