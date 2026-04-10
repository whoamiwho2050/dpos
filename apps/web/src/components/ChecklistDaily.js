import React, { useState, useEffect, useCallback } from 'react';
import { checklistsAPI } from '../api';
import { useAuth } from '../contexts/AuthContext';
import { CheckSquare, Square, AlertTriangle, ChevronLeft, ChevronRight, Shield, Check, Zap, Repeat, RefreshCw } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import { toast } from 'react-hot-toast';

const STATUS_COLORS = {
  pending:        'bg-gray-100 text-gray-600',
  in_progress:    'bg-yellow-100 text-yellow-700',
  completed:      'bg-blue-100 text-blue-700',
  approved:       'bg-green-100 text-green-700',
  redistributed:  'bg-orange-100 text-orange-600',
};

const FREQ_BADGE = {
  daily:   null,
  weekly:  { cls: 'bg-blue-50 text-blue-600', label: 'Weekly' },
  monthly: { cls: 'bg-orange-50 text-orange-600', label: 'Monthly' },
  once:    { cls: 'bg-gray-50 text-gray-500', label: 'Once-off' },
};

function fmt(date) {
  return new Date(date + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short' });
}

function ChecklistDetail({ checklistId, currentUser, onBack, onUpdate }) {
  const [checklist, setChecklist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);
  const [showAckModal, setShowAckModal] = useState(false);
  const [ackConfirmed, setAckConfirmed] = useState(false);

  const isManager = ['admin', 'manager'].includes(currentUser?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await checklistsAPI.getById(checklistId);
      setChecklist(res.data);
    } catch {
      toast.error('Failed to load checklist');
    } finally {
      setLoading(false);
    }
  }, [checklistId]);

  useEffect(() => { load(); }, [load]);

  const handleToggleItem = async (item) => {
    if (!['pending', 'in_progress', 'completed'].includes(checklist.status)) return;
    try {
      await checklistsAPI.updateItem(checklistId, item.id, { completed: !item.completed });
      await load();
      onUpdate?.();
    } catch {
      toast.error('Failed to update item');
    }
  };

  const handleAcknowledge = async () => {
    setAcknowledging(true);
    try {
      await checklistsAPI.acknowledgeCritical(checklistId);
      setShowAckModal(false);
      setAckConfirmed(false);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to acknowledge');
    } finally {
      setAcknowledging(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    try {
      await checklistsAPI.approve(checklistId);
      toast.success('Checklist approved');
      await load();
      onUpdate?.();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to approve';
      if (err.response?.data?.pending_critical) {
        setShowAckModal(true);
        toast.error(`${err.response.data.pending_critical} critical item(s) not completed`);
      } else {
        toast.error(msg);
      }
    } finally {
      setApproving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-40 text-gray-400">Loading...</div>;
  if (!checklist) return null;

  const incompleteCritical = (checklist.items || []).filter(i => i.is_critical && !i.completed);
  const allNonCriticalDone = (checklist.items || []).filter(i => !i.is_critical).every(i => i.completed);
  const totalItems = checklist.items?.length || 0;
  const completedItems = checklist.items?.filter(i => i.completed).length || 0;

  return (
    <div>
      <button onClick={onBack} className="text-sm text-blue-600 hover:text-blue-800 mb-3 flex items-center gap-1">
        <ChevronLeft className="w-4 h-4" /> Back to list
      </button>

      <Card>
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{checklist.template_name}</h2>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[checklist.status]}`}>
                {checklist.status}
              </span>
              <span className="text-xs text-gray-400">{completedItems}/{totalItems} done</span>
              {checklist.assigned_to_name && (
                <span className="text-xs text-gray-400">Assigned to {checklist.assigned_to_name}</span>
              )}
              {checklist.auto_generated === 1 && (
                <span className="text-xs bg-cyan-50 text-cyan-700 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                  <Zap className="w-3 h-3" /> Auto-synced
                </span>
              )}
              {checklist.frequency && FREQ_BADGE[checklist.frequency] && (
                <span className={`text-xs px-2 py-0.5 rounded-full ${FREQ_BADGE[checklist.frequency].cls}`}>
                  {FREQ_BADGE[checklist.frequency].label}
                </span>
              )}
              {checklist.assign_mode === 'divide_equally' && (
                <span className="text-xs bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">Divided tasks</span>
              )}
            </div>
          </div>
          {/* Progress ring */}
          <div className="relative w-10 h-10">
            <svg viewBox="0 0 36 36" className="w-10 h-10 -rotate-90">
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e5e7eb" strokeWidth="3" />
              <circle cx="18" cy="18" r="15.9" fill="none" stroke={checklist.status === 'approved' ? '#22c55e' : '#3b82f6'} strokeWidth="3"
                strokeDasharray={`${totalItems ? (completedItems / totalItems) * 100 : 0} 100`} strokeLinecap="round" />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-gray-700">
              {totalItems ? Math.round((completedItems / totalItems) * 100) : 0}%
            </span>
          </div>
        </div>

        {/* Critical warning */}
        {incompleteCritical.length > 0 && checklist.status !== 'approved' && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-700">
                {incompleteCritical.length} critical item{incompleteCritical.length !== 1 ? 's' : ''} not completed
              </p>
              <p className="text-xs text-amber-600 mt-0.5">
                {incompleteCritical.map(i => i.label).join(', ')}
              </p>
            </div>
          </div>
        )}

        {/* Items */}
        <div className="space-y-2 mb-4">
          {(checklist.items || []).map(item => (
            <button key={item.id} onClick={() => handleToggleItem(item)}
              disabled={['approved', 'redistributed'].includes(checklist.status)}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors text-left ${
                item.completed ? 'bg-green-50 border-green-200'
                  : item.is_critical ? 'bg-red-50 border-red-200 hover:bg-red-100'
                  : 'bg-white border-gray-200 hover:bg-gray-50'
              } disabled:cursor-not-allowed`}>
              <div className="flex-shrink-0">
                {item.completed ? <CheckSquare className="w-5 h-5 text-green-600" /> : <Square className="w-5 h-5 text-gray-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <span className={`text-sm font-medium ${item.completed ? 'line-through text-gray-400' : 'text-gray-900'}`}>
                  {item.label}
                </span>
                {item.is_critical && !item.completed && <AlertTriangle className="inline w-3.5 h-3.5 text-amber-500 ml-1" />}
              </div>
              {item.category && (
                <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full flex-shrink-0">{typeof item.category === 'object' ? item.category.name : item.category}</span>
              )}
              {item.completed && item.completed_by_name && (
                <span className="text-xs text-gray-400 flex-shrink-0">{item.completed_by_name}</span>
              )}
            </button>
          ))}
        </div>

        {/* Approval */}
        {isManager && !['approved', 'redistributed'].includes(checklist.status) && (
          <div className="pt-3 border-t flex items-center justify-between">
            <span className="text-sm text-gray-600">
              {allNonCriticalDone ? 'Ready for approval.' : 'Complete items before approving.'}
            </span>
            <Button onClick={handleApprove} disabled={approving} className="flex items-center gap-2">
              <Shield className="w-4 h-4" /> {approving ? 'Approving...' : 'Approve'}
            </Button>
          </div>
        )}

        {checklist.status === 'approved' && (
          <div className="pt-3 border-t flex items-center gap-2 text-green-700">
            <Check className="w-4 h-4" />
            <span className="text-sm font-medium">
              Approved by {checklist.approved_by_name} at {new Date(checklist.approved_at).toLocaleTimeString()}
            </span>
          </div>
        )}

        {checklist.status === 'redistributed' && (
          <div className="pt-3 border-t flex items-center gap-2 text-orange-600">
            <Repeat className="w-4 h-4" />
            <span className="text-sm font-medium">Tasks redistributed to other staff</span>
          </div>
        )}
      </Card>

      {/* Acknowledge critical modal */}
      {showAckModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-gray-900">Critical Items Not Completed</h3>
                <p className="text-sm text-gray-600 mt-1">The following critical safety items were not marked complete:</p>
                <ul className="mt-2 space-y-1">
                  {incompleteCritical.map(item => (
                    <li key={item.id} className="text-sm text-red-700 font-medium">- {item.label}</li>
                  ))}
                </ul>
              </div>
            </div>
            <label className="flex items-start gap-2 cursor-pointer mb-4">
              <input type="checkbox" className="mt-0.5" checked={ackConfirmed} onChange={e => setAckConfirmed(e.target.checked)} />
              <span className="text-sm text-gray-700">
                I confirm that I have personally verified all critical safety items listed above.
              </span>
            </label>
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => { setShowAckModal(false); setAckConfirmed(false); }}>Cancel</Button>
              <Button onClick={handleAcknowledge} disabled={!ackConfirmed || acknowledging}
                className="bg-amber-600 hover:bg-amber-700">
                {acknowledging ? 'Acknowledging...' : 'Acknowledge & Continue'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChecklistDaily() {
  const { user } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [checklists, setChecklists] = useState([]);
  const [activeTab, setActiveTab] = useState('opening');
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quickGenerating, setQuickGenerating] = useState(false);
  const [redistributing, setRedistributing] = useState(null);

  const isManager = ['admin', 'manager'].includes(user?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { date };
      if (!isManager) params.assigned_to = user?.id;
      const res = await checklistsAPI.getAll(params);
      setChecklists(res.data || []);
    } catch {
      toast.error('Failed to load checklists');
    } finally {
      setLoading(false);
    }
  }, [date, user?.id, isManager]);

  useEffect(() => { load(); }, [load]);

  const shiftDate = (days) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    setDate(d.toISOString().slice(0, 10));
    setSelectedId(null);
  };

  const handleQuickGenerate = async () => {
    setQuickGenerating(true);
    try {
      const res = await checklistsAPI.generate({ date });
      toast.success(`Generated ${res.data.created} checklist${res.data.created !== 1 ? 's' : ''}`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate');
    } finally {
      setQuickGenerating(false);
    }
  };

  const handleRedistribute = async (instance) => {
    if (!window.confirm(`Redistribute uncompleted items from ${instance.assigned_to_name || 'this checklist'} to other staff on shift?`)) return;
    setRedistributing(instance.id);
    try {
      const res = await checklistsAPI.redistribute({ instance_id: instance.id });
      toast.success(`Redistributed ${res.data.redistributed} item${res.data.redistributed !== 1 ? 's' : ''}`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to redistribute');
    } finally {
      setRedistributing(null);
    }
  };

  const filtered = checklists.filter(c => c.type === activeTab);

  const tabCounts = {
    opening: checklists.filter(c => c.type === 'opening').length,
    closing: checklists.filter(c => c.type === 'closing').length,
    custom:  checklists.filter(c => c.type === 'custom').length,
  };

  if (selectedId) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <ChecklistDetail
          checklistId={selectedId}
          currentUser={user}
          onBack={() => setSelectedId(null)}
          onUpdate={load}
        />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <CheckSquare className="w-7 h-7 text-green-600" />
          <h1 className="text-2xl font-bold text-gray-900">Checklists</h1>
        </div>
      </div>

      {/* Date nav */}
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => shiftDate(-1)} className="p-1.5 rounded hover:bg-gray-100">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <input type="date" className="border border-gray-200 rounded px-2 py-1 text-sm"
          value={date} onChange={e => { setDate(e.target.value); setSelectedId(null); }} />
        <button onClick={() => shiftDate(1)} className="p-1.5 rounded hover:bg-gray-100">
          <ChevronRight className="w-4 h-4" />
        </button>
        <span className="text-sm text-gray-600 font-medium">{fmt(date)}</span>
        {date === today && <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Today</span>}
      </div>

      {/* Type tabs */}
      <div className="flex gap-1 mb-4 border-b border-gray-200">
        {['opening', 'closing', 'custom'].map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors relative ${
              activeTab === tab
                ? 'text-blue-600 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-blue-600'
                : 'text-gray-500 hover:text-gray-700'
            }`}>
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
            {tabCounts[tab] > 0 && (
              <span className="ml-1.5 text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full">{tabCounts[tab]}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40 text-gray-400">Loading...</div>
      ) : filtered.length === 0 ? (
        <Card>
          <div className="text-center py-10 text-gray-400">
            <CheckSquare className="w-10 h-10 mx-auto mb-2 opacity-30" />
            <p>No {activeTab} checklists for {fmt(date)}</p>
            {isManager && (
              <div className="mt-3">
                <Button size="sm" onClick={handleQuickGenerate} disabled={quickGenerating}
                  className="flex items-center gap-2 mx-auto">
                  <Zap className={`w-4 h-4 ${quickGenerating ? 'animate-pulse' : ''}`} />
                  {quickGenerating ? 'Generating...' : 'Generate for this date'}
                </Button>
                <p className="text-xs mt-2 text-gray-400">Or go to Checklist Setup for batch deployment.</p>
              </div>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(checklist => {
            const pct = checklist.total_items
              ? Math.round((checklist.completed_items / checklist.total_items) * 100)
              : 0;
            const freqBadge = FREQ_BADGE[checklist.frequency];
            return (
              <div key={checklist.id} className="flex items-center gap-2">
                <button onClick={() => setSelectedId(checklist.id)} className="flex-1 text-left">
                  <Card className="hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-3">
                      {/* Progress ring */}
                      <div className="relative w-10 h-10 flex-shrink-0">
                        <svg viewBox="0 0 36 36" className="w-10 h-10 -rotate-90">
                          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e5e7eb" strokeWidth="3" />
                          <circle cx="18" cy="18" r="15.9" fill="none"
                            stroke={checklist.status === 'approved' ? '#22c55e' : checklist.status === 'redistributed' ? '#f97316' : '#3b82f6'}
                            strokeWidth="3" strokeDasharray={`${pct} 100`} strokeLinecap="round" />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-gray-700">{pct}%</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-medium text-gray-900">{checklist.template_name}</h3>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[checklist.status]}`}>
                            {checklist.status === 'redistributed' ? 'redistributed' : checklist.status}
                          </span>
                          {checklist.auto_generated === 1 && (
                            <span className="text-xs bg-cyan-50 text-cyan-600 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                              <Zap className="w-2.5 h-2.5" /> Auto
                            </span>
                          )}
                          {freqBadge && (
                            <span className={`text-xs px-1.5 py-0.5 rounded-full ${freqBadge.cls}`}>{freqBadge.label}</span>
                          )}
                          {checklist.assign_mode === 'divide_equally' && (
                            <span className="text-xs bg-amber-50 text-amber-600 px-1.5 py-0.5 rounded-full">Divided</span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
                          {checklist.assigned_to_name && <span>{checklist.assigned_to_name}</span>}
                          <span>{checklist.completed_items}/{checklist.total_items} done</span>
                          {checklist.status === 'approved' && (
                            <span className="text-green-600 flex items-center gap-0.5">
                              <Shield className="w-3 h-3" /> Approved
                            </span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
                    </div>
                  </Card>
                </button>
                {/* Redistribute button for managers */}
                {isManager && ['pending', 'in_progress'].includes(checklist.status) && (
                  <button
                    onClick={() => handleRedistribute(checklist)}
                    disabled={redistributing === checklist.id}
                    title="Redistribute to other staff"
                    className="p-2 text-gray-400 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors flex-shrink-0">
                    <RefreshCw className={`w-4 h-4 ${redistributing === checklist.id ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quick generate floating button for managers when checklists exist but incomplete */}
      {isManager && checklists.length === 0 && !loading && activeTab === 'opening' && null}
    </div>
  );
}
