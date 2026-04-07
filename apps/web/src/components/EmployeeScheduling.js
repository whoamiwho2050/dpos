import React, { useState, useEffect } from 'react';
import { schedulingAPI } from '../api';
import api from '../api';
import { Calendar, Clock, Plus, Trash2, ChevronLeft, ChevronRight, DollarSign, User } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

function EmployeeScheduling() {
  const [schedules, setSchedules] = useState([]);
  const [users, setUsers] = useState([]);
  const [weekStart, setWeekStart] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - d.getDay());
    return d.toISOString().split('T')[0];
  });
  const [showAddModal, setShowAddModal] = useState(false);
  const [laborCost, setLaborCost] = useState(null);
  const [form, setForm] = useState({ user_id: '', shift_date: '', start_time: '09:00', end_time: '17:00', break_minutes: 30, role: '', notes: '' });

  const weekEnd = (() => {
    const d = new Date(weekStart); d.setDate(d.getDate() + 6);
    return d.toISOString().split('T')[0];
  })();

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(d.getDate() + i);
    return d;
  });

  useEffect(() => {
    loadData();
  }, [weekStart]);

  const loadData = async () => {
    try {
      const [schedRes, usersRes] = await Promise.all([
        schedulingAPI.getAll({ startDate: weekStart, endDate: weekEnd }),
        api.get('/users'),
      ]);
      setSchedules(schedRes.data || []);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.users || []);
      
      schedulingAPI.getLaborCost({ startDate: weekStart, endDate: weekEnd })
        .then(res => setLaborCost(res.data))
        .catch(() => {});
    } catch (err) {
      toast.error('Failed to load schedules');
    }
  };

  const navigateWeek = (dir) => {
    const d = new Date(weekStart); d.setDate(d.getDate() + dir * 7);
    setWeekStart(d.toISOString().split('T')[0]);
  };

  const handleAdd = async () => {
    if (!form.user_id || !form.shift_date) { toast.error('Select employee and date'); return; }
    try {
      await schedulingAPI.create(form);
      toast.success('Shift added');
      setShowAddModal(false);
      setForm({ user_id: '', shift_date: '', start_time: '09:00', end_time: '17:00', break_minutes: 30, role: '', notes: '' });
      loadData();
    } catch (err) {
      toast.error('Failed to add shift');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this shift?')) return;
    try {
      await schedulingAPI.delete(id);
      toast.success('Shift deleted');
      loadData();
    } catch { toast.error('Failed'); }
  };

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const getSchedulesForDay = (date) => {
    const dateStr = date.toISOString().split('T')[0];
    return schedules.filter(s => s.shift_date === dateStr);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Calendar size={24} />Employee Schedule</h1>
        <Button onClick={() => setShowAddModal(true)}><Plus size={16} className="mr-1" />Add Shift</Button>
      </div>

      {/* Week Navigation */}
      <div className="flex items-center justify-between bg-white rounded-lg border p-3">
        <button onClick={() => navigateWeek(-1)} className="p-2 hover:bg-gray-100 rounded"><ChevronLeft size={20} /></button>
        <span className="font-semibold text-gray-900">
          {new Date(weekStart).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} - {new Date(weekEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
        </span>
        <button onClick={() => navigateWeek(1)} className="p-2 hover:bg-gray-100 rounded"><ChevronRight size={20} /></button>
      </div>

      {/* Labor Cost Summary */}
      {laborCost && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
            <p className="text-xs text-gray-600">Total Hours</p>
            <p className="text-xl font-bold text-blue-700">{laborCost.total_hours?.toFixed(1) || 0}h</p>
          </div>
          <div className="bg-green-50 rounded-lg p-3 border border-green-200">
            <p className="text-xs text-gray-600">Total Cost</p>
            <p className="text-xl font-bold text-green-700">${laborCost.total_cost?.toFixed(2) || '0.00'}</p>
          </div>
          <div className="bg-gray-50 rounded-lg p-3 border border-gray-200">
            <p className="text-xs text-gray-600">Shifts</p>
            <p className="text-xl font-bold text-gray-700">{schedules.length}</p>
          </div>
          <div className="bg-purple-50 rounded-lg p-3 border border-purple-200">
            <p className="text-xs text-gray-600">Staff Members</p>
            <p className="text-xl font-bold text-purple-700">{new Set(schedules.map(s => s.user_id)).size}</p>
          </div>
        </div>
      )}

      {/* Schedule Grid */}
      <div className="bg-white rounded-lg border overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50">
              {weekDays.map((day, i) => {
                const isToday = day.toDateString() === new Date().toDateString();
                return (
                  <th key={i} className={`px-3 py-2 text-center border-r last:border-r-0 ${isToday ? 'bg-primary-50' : ''}`}>
                    <div className="text-xs text-gray-500">{dayNames[day.getDay()]}</div>
                    <div className={`text-lg font-bold ${isToday ? 'text-primary-600' : 'text-gray-900'}`}>{day.getDate()}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr>
              {weekDays.map((day, i) => {
                const daySchedules = getSchedulesForDay(day);
                return (
                  <td key={i} className="px-2 py-2 border-r last:border-r-0 align-top min-w-[140px]">
                    <div className="space-y-1">
                      {daySchedules.map(s => (
                        <div key={s.id} className="bg-primary-50 border border-primary-200 rounded-lg p-2 text-xs group relative">
                          <div className="font-semibold text-primary-800">{s.username}</div>
                          <div className="text-primary-600">{s.start_time} - {s.end_time}</div>
                          {s.role && <div className="text-gray-500">{s.role}</div>}
                          <button onClick={() => handleDelete(s.id)}
                            className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 text-red-400 hover:text-red-600">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                      <button onClick={() => { setForm({ ...form, shift_date: day.toISOString().split('T')[0] }); setShowAddModal(true); }}
                        className="w-full py-1 text-xs text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded border border-dashed border-gray-200">
                        + Add
                      </button>
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Add Shift Modal */}
      {showAddModal && (
        <Modal isOpen={true} onClose={() => setShowAddModal(false)} title="Add Shift">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Employee</label>
              <select value={form.user_id} onChange={e => setForm({ ...form, user_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm">
                <option value="">Select...</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.username} ({u.role})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Date</label>
              <input type="date" value={form.shift_date} onChange={e => setForm({ ...form, shift_date: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Start</label>
                <input type="time" value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">End</label>
                <input type="time" value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Break (min)</label>
              <input type="number" value={form.break_minutes} onChange={e => setForm({ ...form, break_minutes: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Notes</label>
              <input type="text" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="Optional notes" />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowAddModal(false)}>Cancel</Button>
              <Button onClick={handleAdd}>Add Shift</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default EmployeeScheduling;
