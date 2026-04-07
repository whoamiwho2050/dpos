import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { areasAPI, tablesAPI, reservationsAPI, ordersAPI } from '../api';
import socket from '../socket';
import { toast } from 'react-hot-toast';
import {
  Plus, Edit, Trash2, Users, Clock, ArrowRightLeft, Merge,
  CalendarPlus, Check, X, XCircle, UserCheck, ChevronDown,
  DollarSign, Settings, RefreshCw, Timer, Flame, Utensils
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';

const STATUS_COLORS = {
  available: { bg: 'bg-green-100', border: 'border-green-500', text: 'text-green-700', label: 'Available' },
  occupied: { bg: 'bg-red-100', border: 'border-red-500', text: 'text-red-700', label: 'Occupied' },
  reserved: { bg: 'bg-yellow-100', border: 'border-yellow-500', text: 'text-yellow-700', label: 'Reserved' },
  cleaning: { bg: 'bg-gray-200', border: 'border-gray-400', text: 'text-gray-600', label: 'Cleaning' },
  blocked: { bg: 'bg-gray-400', border: 'border-gray-600', text: 'text-gray-800', label: 'Blocked' },
};

function TableManagement() {
  const navigate = useNavigate();
  const [tables, setTables] = useState([]);
  const [areas, setAreas] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedArea, setSelectedArea] = useState('all');
  const [showTableModal, setShowTableModal] = useState(false);
  const [showAreaModal, setShowAreaModal] = useState(false);
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [editingArea, setEditingArea] = useState(null);
  const [selectedTable, setSelectedTable] = useState(null);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);

  const [tableForm, setTableForm] = useState({ area_id: '', table_number: '', capacity: 4, shape: 'square' });
  const [areaForm, setAreaForm] = useState({ name: '', display_order: 0 });
  const [reservationForm, setReservationForm] = useState({
    table_id: '', customer_name: '', customer_phone: '', party_size: 2,
    reservation_date: new Date().toISOString().split('T')[0],
    reservation_time: '19:00', duration_minutes: 90, notes: ''
  });
  const [transferTargetId, setTransferTargetId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');

  useEffect(() => {
    loadData();
    socket.on('tables:updated', loadData);
    socket.on('table:status-changed', loadData);
    socket.on('reservations:updated', loadReservations);
    socket.on('orders:updated', loadData);
    return () => {
      socket.off('tables:updated');
      socket.off('table:status-changed');
      socket.off('reservations:updated');
      socket.off('orders:updated');
    };
  }, []);

  const loadData = async () => {
    try {
      const [tablesRes, areasRes] = await Promise.all([
        tablesAPI.getAll(),
        areasAPI.getAll(),
      ]);
      const raw = Array.isArray(tablesRes.data) ? tablesRes.data : [];
      // Dedupe by table id if API ever returned duplicate rows (e.g. multiple open sessions)
      const byId = new Map();
      raw.forEach((t) => {
        if (t && t.id != null && !byId.has(t.id)) byId.set(t.id, t);
      });
      setTables(Array.from(byId.values()));
      setAreas(Array.isArray(areasRes.data) ? areasRes.data : []);
      await loadReservations();
      setLoading(false);
    } catch (error) {
      console.error('Error loading data:', error);
      setLoading(false);
    }
  };

  const loadReservations = async () => {
    try {
      const res = await reservationsAPI.getAll({ upcoming: 'true' });
      setReservations(Array.isArray(res.data) ? res.data : []);
    } catch (e) {}
  };

  const filteredTables = selectedArea === 'all' ? tables : tables.filter(t => String(t.area_id) === String(selectedArea));

  const getTimeElapsed = (date) => {
    if (!date) return '';
    const diff = Math.floor((new Date() - new Date(date)) / 1000 / 60);
    if (diff < 1) return 'Just now';
    if (diff < 60) return `${diff}m`;
    return `${Math.floor(diff / 60)}h ${diff % 60}m`;
  };

  // --- Table actions ---
  const handleOpenTable = async (table) => {
    if (table.status !== 'available' && table.status !== 'reserved') return;
    const covers = prompt('Number of covers (guests):', '2');
    if (covers === null) return;
    try {
      await tablesAPI.open(table.id, parseInt(covers) || 2);
      toast.success(`Table ${table.table_number} opened`);
      navigate(`/?table=${table.id}&covers=${covers}&order_type=dine_in`);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error opening table');
    }
  };

  const handleCloseTable = async (table) => {
    if (!window.confirm(`Close table ${table.table_number}?`)) return;
    try {
      await tablesAPI.close(table.id);
      toast.success(`Table ${table.table_number} closed`);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error closing table');
    }
  };

  const handleSetAvailable = async (table) => {
    try {
      await tablesAPI.updateStatus(table.id, 'available');
      toast.success(`Table ${table.table_number} is now available`);
    } catch (e) {
      toast.error('Error updating status');
    }
  };

  const handleTransfer = async () => {
    if (!selectedTable || !transferTargetId) return;
    try {
      await tablesAPI.transfer(selectedTable.id, parseInt(transferTargetId));
      toast.success('Order transferred');
      setShowTransferModal(false);
      setSelectedTable(null);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error transferring');
    }
  };

  const handleMerge = async () => {
    if (!selectedTable || !mergeTargetId) return;
    try {
      await tablesAPI.merge(selectedTable.id, parseInt(mergeTargetId));
      toast.success('Tables merged');
      setShowMergeModal(false);
      setSelectedTable(null);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error merging');
    }
  };

  // --- CRUD ---
  const saveTable = async () => {
    try {
      if (editingTable) {
        await tablesAPI.update(editingTable.id, tableForm);
      } else {
        await tablesAPI.create(tableForm);
      }
      setShowTableModal(false);
      toast.success(editingTable ? 'Table updated' : 'Table created');
      loadData();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Error saving table');
    }
  };

  const deleteTable = async (id) => {
    if (!window.confirm('Delete this table?')) return;
    try { await tablesAPI.delete(id); toast.success('Table deleted'); } catch (e) { toast.error('Error'); }
  };

  const saveArea = async () => {
    try {
      if (editingArea) { await areasAPI.update(editingArea.id, areaForm); }
      else { await areasAPI.create(areaForm); }
      setShowAreaModal(false);
      toast.success(editingArea ? 'Area updated' : 'Area created');
      loadData();
    } catch (e) { toast.error('Error saving area'); }
  };

  const deleteArea = async (id) => {
    if (!window.confirm('Delete this area?')) return;
    try { await areasAPI.delete(id); toast.success('Area deleted'); } catch (e) { toast.error('Error'); }
  };

  const saveReservation = async () => {
    try {
      await reservationsAPI.create(reservationForm);
      setShowReservationModal(false);
      toast.success('Reservation created');
      loadReservations();
    } catch (e) { toast.error(e.response?.data?.error || 'Error creating reservation'); }
  };

  const seatReservation = async (id) => {
    try { await reservationsAPI.seat(id); toast.success('Guest seated'); } catch (e) { toast.error('Error seating'); }
  };
  const cancelReservation = async (id) => {
    try { await reservationsAPI.cancel(id); toast.success('Reservation cancelled'); } catch (e) { toast.error('Error'); }
  };
  const noShowReservation = async (id) => {
    try { await reservationsAPI.noShow(id); toast.success('Marked as no-show'); } catch (e) { toast.error('Error'); }
  };

  // --- Summary stats ---
  const stats = {
    total: tables.length,
    available: tables.filter(t => t.status === 'available').length,
    occupied: tables.filter(t => t.status === 'occupied').length,
    reserved: tables.filter(t => t.status === 'reserved').length,
    covers: tables.reduce((s, t) => s + (t.current_covers || 0), 0),
  };

  if (loading) return <div className="flex items-center justify-center min-h-[60vh]"><Spinner size="xl" /></div>;

  return (
    <div className="space-y-4">
      {/* Header */}
      <Card>
        <Card.Header>
          <Card.Title>Table Management</Card.Title>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setShowSettingsPanel(!showSettingsPanel); }}>
              <Settings className="w-4 h-4 mr-1" />Setup
            </Button>
            <Button size="sm" onClick={() => { setReservationForm({ ...reservationForm, table_id: '', reservation_date: new Date().toISOString().split('T')[0] }); setShowReservationModal(true); }}>
              <CalendarPlus className="w-4 h-4 mr-1" />Reservation
            </Button>
          </div>
        </Card.Header>
      </Card>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Tables', value: stats.total, color: 'text-gray-900' },
          { label: 'Available', value: stats.available, color: 'text-green-600' },
          { label: 'Occupied', value: stats.occupied, color: 'text-red-600' },
          { label: 'Reserved', value: stats.reserved, color: 'text-yellow-600' },
          { label: 'Covers', value: stats.covers, color: 'text-blue-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl border p-3 text-center">
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-gray-500">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Setup Panel (collapsible) */}
      {showSettingsPanel && (
        <Card>
          <Card.Header>
            <Card.Title>Setup: Areas & Tables</Card.Title>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => { setEditingArea(null); setAreaForm({ name: '', display_order: areas.length }); setShowAreaModal(true); }}>
                <Plus className="w-4 h-4 mr-1" />Area
              </Button>
              <Button size="sm" onClick={() => { setEditingTable(null); setTableForm({ area_id: areas[0]?.id || '', table_number: '', capacity: 4, shape: 'square' }); setShowTableModal(true); }}>
                <Plus className="w-4 h-4 mr-1" />Table
              </Button>
            </div>
          </Card.Header>
          <Card.Content>
            <div className="space-y-3">
              {areas.map(area => (
                <div key={area.id} className="border rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-semibold">{area.name} <span className="text-xs text-gray-400">({area.table_count || 0} tables)</span></h4>
                    <div className="flex gap-1">
                      <button className="p-1 hover:bg-gray-100 rounded" onClick={() => { setEditingArea(area); setAreaForm({ name: area.name, display_order: area.display_order }); setShowAreaModal(true); }}><Edit className="w-3.5 h-3.5 text-gray-500" /></button>
                      <button className="p-1 hover:bg-red-100 rounded" onClick={() => deleteArea(area.id)}><Trash2 className="w-3.5 h-3.5 text-red-500" /></button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tables.filter(t => t.area_id === area.id).map(t => (
                      <div key={t.id} className="text-xs bg-gray-100 rounded px-2 py-1 flex items-center gap-1">
                        {t.table_number} ({t.capacity}p)
                        <button className="hover:text-blue-600" onClick={() => { setEditingTable(t); setTableForm({ area_id: t.area_id, table_number: t.table_number, capacity: t.capacity, shape: t.shape }); setShowTableModal(true); }}><Edit className="w-3 h-3" /></button>
                        <button className="hover:text-red-600" onClick={() => deleteTable(t.id)}><Trash2 className="w-3 h-3" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      {/* Area filter */}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setSelectedArea('all')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedArea === 'all' ? 'bg-primary-600 text-white shadow' : 'bg-white border text-gray-700 hover:bg-gray-50'}`}>
          All Areas
        </button>
        {areas.map(area => (
          <button key={area.id} onClick={() => setSelectedArea(area.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${String(selectedArea) === String(area.id) ? 'bg-primary-600 text-white shadow' : 'bg-white border text-gray-700 hover:bg-gray-50'}`}>
            {area.name}
          </button>
        ))}
      </div>

      {/* Floor plan grid + Reservations */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
        {/* Tables grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
          {filteredTables.map(table => {
            const sc = STATUS_COLORS[table.status] || STATUS_COLORS.available;
            return (
              <div key={table.id}
                className={`${sc.bg} border-2 ${sc.border} rounded-xl p-3 cursor-pointer hover:shadow-lg transition-all relative`}
                onClick={() => {
                  if (table.status === 'available' || table.status === 'reserved') handleOpenTable(table);
                  else if (table.status === 'occupied') navigate(`/?table=${table.id}&order_type=dine_in`);
                  else if (table.status === 'cleaning') handleSetAvailable(table);
                }}>

                {/* Shape indicator */}
                <div className={`w-10 h-10 mx-auto mb-2 flex items-center justify-center border-2 ${sc.border} ${
                  table.shape === 'round' ? 'rounded-full' : table.shape === 'rectangle' ? 'rounded-md w-14' : 'rounded-sm'
                } ${table.status === 'occupied' ? 'bg-red-200' : table.status === 'reserved' ? 'bg-yellow-200' : 'bg-white'}`}>
                  <span className={`text-sm font-bold ${sc.text}`}>{table.table_number}</span>
                </div>

                <div className="text-center">
                  <div className="text-xs text-gray-500 mb-0.5"><Users className="w-3 h-3 inline mr-0.5" />{table.current_covers || 0}/{table.capacity}</div>
                  <Badge size="sm" variant={table.status === 'available' ? 'success' : table.status === 'occupied' ? 'danger' : table.status === 'reserved' ? 'warning' : 'default'}>
                    {sc.label}
                  </Badge>
                </div>

                {/* Occupied info */}
                {table.status === 'occupied' && table.order_number && (
                  <div className="mt-2 text-center border-t pt-1.5">
                    <div className="text-[10px] text-gray-500 font-mono">{table.order_number}</div>
                    <div className="text-xs font-bold text-red-700">${parseFloat(table.order_total || 0).toFixed(2)}</div>
                    <div className="text-[10px] text-gray-400 flex items-center justify-center gap-0.5">
                      <Timer className="w-3 h-3" /> {getTimeElapsed(table.seated_at || table.session_opened_at || table.order_created_at)}
                    </div>
                  </div>
                )}
                {/* Course progress indicators */}
                {table.status === 'occupied' && table.courses && table.courses.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-0.5 justify-center">
                    {table.courses.map((oc, idx) => {
                      const courseStatusColors = {
                        waiting: 'bg-gray-200 text-gray-600',
                        fired: 'bg-orange-200 text-orange-700',
                        preparing: 'bg-blue-200 text-blue-700',
                        ready: 'bg-green-200 text-green-700',
                        served: 'bg-gray-300 text-gray-500',
                      };
                      const colorClass = courseStatusColors[oc.status] || courseStatusColors.waiting;
                      return (
                        <span key={idx} className={`text-[8px] px-1 py-0.5 rounded font-medium ${colorClass}`} title={`${oc.course_name}: ${oc.status}`}>
                          {oc.course_name?.slice(0, 3)}
                          {oc.status === 'fired' && oc.fired_at && <span className="ml-0.5">{getTimeElapsed(oc.fired_at)}</span>}
                        </span>
                      );
                    })}
                  </div>
                )}
                {/* Ready for bill indicator */}
                {table.status === 'occupied' && table.courses && table.courses.length > 0 &&
                 table.courses.every(oc => oc.status === 'served') && (
                  <div className="mt-1 text-center">
                    <span className="text-[9px] px-1.5 py-0.5 bg-green-100 text-green-700 rounded-full font-bold animate-pulse">
                      Ready for bill
                    </span>
                  </div>
                )}

                {/* Action buttons for occupied */}
                {table.status === 'occupied' && (
                  <div className="mt-2 flex gap-1 justify-center" onClick={e => e.stopPropagation()}>
                    <button className="p-1 bg-white/80 rounded hover:bg-blue-100" title="Transfer"
                      onClick={() => { setSelectedTable(table); setTransferTargetId(''); setShowTransferModal(true); }}>
                      <ArrowRightLeft className="w-3 h-3 text-blue-600" />
                    </button>
                    <button className="p-1 bg-white/80 rounded hover:bg-purple-100" title="Merge"
                      onClick={() => { setSelectedTable(table); setMergeTargetId(''); setShowMergeModal(true); }}>
                      <Merge className="w-3 h-3 text-purple-600" />
                    </button>
                    <button className="p-1 bg-white/80 rounded hover:bg-green-100" title="Close table"
                      onClick={() => handleCloseTable(table)}>
                      <Check className="w-3 h-3 text-green-600" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {filteredTables.length === 0 && (
            <div className="col-span-full text-center py-12 text-gray-400 text-sm">No tables in this area</div>
          )}
        </div>

        {/* Reservations sidebar */}
        <div className="space-y-3">
          <Card>
            <Card.Header>
              <Card.Title>Upcoming Reservations</Card.Title>
            </Card.Header>
            <Card.Content>
              {reservations.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No upcoming reservations</p>
              ) : (
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {reservations.map(r => (
                    <div key={r.id} className={`border rounded-lg p-2.5 text-sm ${r.status === 'seated' ? 'bg-blue-50 border-blue-300' : 'bg-white'}`}>
                      <div className="flex justify-between items-start mb-1">
                        <div>
                          <div className="font-semibold">{r.customer_name}</div>
                          {r.customer_phone && <div className="text-xs text-gray-400">{r.customer_phone}</div>}
                        </div>
                        <Badge size="sm" variant={r.status === 'confirmed' ? 'info' : r.status === 'seated' ? 'success' : 'default'}>{r.status}</Badge>
                      </div>
                      <div className="text-xs text-gray-500 space-y-0.5">
                        <div><Clock className="w-3 h-3 inline mr-1" />{r.reservation_date} at {r.reservation_time}</div>
                        <div><Users className="w-3 h-3 inline mr-1" />{r.party_size} guests{r.table_number ? ` · Table ${r.table_number}` : ''}</div>
                        {r.notes && <div className="text-gray-400 italic">{r.notes}</div>}
                      </div>
                      {r.status === 'confirmed' && (
                        <div className="flex gap-1 mt-2">
                          <Button size="sm" onClick={() => seatReservation(r.id)}><UserCheck className="w-3 h-3 mr-1" />Seat</Button>
                          <Button size="sm" variant="secondary" onClick={() => cancelReservation(r.id)}><X className="w-3 h-3" /></Button>
                          <Button size="sm" variant="secondary" onClick={() => noShowReservation(r.id)}><XCircle className="w-3 h-3" /></Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card.Content>
          </Card>

          {/* Legend */}
          <Card>
            <Card.Content>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {Object.entries(STATUS_COLORS).map(([status, sc]) => (
                  <div key={status} className="flex items-center gap-1.5">
                    <div className={`w-3 h-3 rounded-sm ${sc.bg} border ${sc.border}`} />
                    <span className={sc.text}>{sc.label}</span>
                  </div>
                ))}
              </div>
            </Card.Content>
          </Card>
        </div>
      </div>

      {/* Table CRUD Modal */}
      <Modal isOpen={showTableModal} onClose={() => setShowTableModal(false)} title={editingTable ? 'Edit Table' : 'Add Table'}>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Area</label>
            <select value={tableForm.area_id} onChange={e => setTableForm({ ...tableForm, area_id: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm">
              <option value="">Select area</option>
              {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Table Number</label>
              <input type="text" value={tableForm.table_number} onChange={e => setTableForm({ ...tableForm, table_number: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="e.g. T1, B1" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Capacity</label>
              <input type="number" value={tableForm.capacity} onChange={e => setTableForm({ ...tableForm, capacity: parseInt(e.target.value) || 4 })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Shape</label>
            <select value={tableForm.shape} onChange={e => setTableForm({ ...tableForm, shape: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm">
              <option value="square">Square</option>
              <option value="round">Round</option>
              <option value="rectangle">Rectangle</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="secondary" onClick={() => setShowTableModal(false)}>Cancel</Button>
            <Button onClick={saveTable}>{editingTable ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>

      {/* Area CRUD Modal */}
      <Modal isOpen={showAreaModal} onClose={() => setShowAreaModal(false)} title={editingArea ? 'Edit Area' : 'Add Area'}>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Area Name</label>
            <input type="text" value={areaForm.name} onChange={e => setAreaForm({ ...areaForm, name: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="e.g. Main Floor, Patio" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Display Order</label>
            <input type="number" value={areaForm.display_order} onChange={e => setAreaForm({ ...areaForm, display_order: parseInt(e.target.value) || 0 })}
              className="w-full px-3 py-2 border rounded-lg text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="secondary" onClick={() => setShowAreaModal(false)}>Cancel</Button>
            <Button onClick={saveArea}>{editingArea ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>

      {/* Reservation Modal */}
      <Modal isOpen={showReservationModal} onClose={() => setShowReservationModal(false)} title="New Reservation">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Guest Name *</label>
              <input type="text" value={reservationForm.customer_name} onChange={e => setReservationForm({ ...reservationForm, customer_name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input type="text" value={reservationForm.customer_phone} onChange={e => setReservationForm({ ...reservationForm, customer_phone: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
              <input type="date" value={reservationForm.reservation_date} onChange={e => setReservationForm({ ...reservationForm, reservation_date: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Time *</label>
              <input type="time" value={reservationForm.reservation_time} onChange={e => setReservationForm({ ...reservationForm, reservation_time: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Party Size</label>
              <input type="number" value={reservationForm.party_size} onChange={e => setReservationForm({ ...reservationForm, party_size: parseInt(e.target.value) || 2 })}
                className="w-full px-3 py-2 border rounded-lg text-sm" min="1" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Table</label>
            <select value={reservationForm.table_id} onChange={e => setReservationForm({ ...reservationForm, table_id: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm">
              <option value="">Auto-assign later</option>
              {tables.filter(t => t.status === 'available').map(t => (
                <option key={t.id} value={t.id}>{t.table_number} ({t.capacity}p) - {t.area_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
            <textarea value={reservationForm.notes} onChange={e => setReservationForm({ ...reservationForm, notes: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm" rows={2} />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="secondary" onClick={() => setShowReservationModal(false)}>Cancel</Button>
            <Button onClick={saveReservation}>Create Reservation</Button>
          </div>
        </div>
      </Modal>

      {/* Transfer Modal */}
      <Modal isOpen={showTransferModal} onClose={() => setShowTransferModal(false)} title={`Transfer from ${selectedTable?.table_number || ''}`}>
        <div className="space-y-3">
          <p className="text-sm text-gray-500">Select the destination table:</p>
          <select value={transferTargetId} onChange={e => setTransferTargetId(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">Select table</option>
            {tables.filter(t => t.id !== selectedTable?.id && t.status === 'available').map(t => (
              <option key={t.id} value={t.id}>{t.table_number} ({t.capacity}p) - {t.area_name}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="secondary" onClick={() => setShowTransferModal(false)}>Cancel</Button>
            <Button onClick={handleTransfer} disabled={!transferTargetId}>Transfer</Button>
          </div>
        </div>
      </Modal>

      {/* Merge Modal */}
      <Modal isOpen={showMergeModal} onClose={() => setShowMergeModal(false)} title={`Merge into ${selectedTable?.table_number || ''}`}>
        <div className="space-y-3">
          <p className="text-sm text-gray-500">Select the table to merge (its order will be combined into this one):</p>
          <select value={mergeTargetId} onChange={e => setMergeTargetId(e.target.value)}
            className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">Select table</option>
            {tables.filter(t => t.id !== selectedTable?.id && t.status === 'occupied').map(t => (
              <option key={t.id} value={t.id}>{t.table_number} - {t.order_number || 'No order'}</option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-3 border-t">
            <Button variant="secondary" onClick={() => setShowMergeModal(false)}>Cancel</Button>
            <Button onClick={handleMerge} disabled={!mergeTargetId}>Merge</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default TableManagement;
