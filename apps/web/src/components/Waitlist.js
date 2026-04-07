import React, { useState, useEffect } from 'react';
import { waitlistAPI, tablesAPI } from '../api';
import { Users, Clock, CheckCircle, XCircle, Plus, Phone } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

const STATUS_CONFIG = {
  waiting: { label: 'Waiting', color: 'warning', icon: Clock },
  seated: { label: 'Seated', color: 'success', icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: 'danger', icon: XCircle },
  no_show: { label: 'No Show', color: 'secondary', icon: XCircle },
};

function Waitlist() {
  const { hasPermission } = useAuth();
  const [waitlist, setWaitlist] = useState([]);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState({
    customer_name: '',
    customer_phone: '',
    party_size: 2,
    notes: ''
  });

  useEffect(() => {
    loadWaitlist();
    loadTables();
  }, []);

  const loadWaitlist = async () => {
    try {
      setLoading(true);
      const res = await waitlistAPI.getAll({ status: 'waiting' });
      setWaitlist(res.data || []);
    } catch (error) {
      console.error('Error loading waitlist:', error);
      toast.error('Failed to load waitlist');
    } finally {
      setLoading(false);
    }
  };

  const loadTables = async () => {
    try {
      const res = await tablesAPI.getAll();
      setTables(res.data || []);
    } catch (error) {
      console.error('Error loading tables:', error);
    }
  };

  const handleAdd = async () => {
    if (!formData.customer_name || !formData.party_size) {
      toast.error('Please enter customer name and party size');
      return;
    }

    try {
      await waitlistAPI.add(formData);
      toast.success('Added to waitlist');
      setShowAddModal(false);
      setFormData({ customer_name: '', customer_phone: '', party_size: 2, notes: '' });
      loadWaitlist();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to add to waitlist');
    }
  };

  const handleSeat = async (id) => {
    try {
      await waitlistAPI.seat(id);
      toast.success('Marked as seated');
      loadWaitlist();
    } catch (error) {
      toast.error('Failed to mark as seated');
    }
  };

  const getAvailableTables = () => {
    return tables.filter(t => t.status === 'available' && t.capacity >= formData.party_size);
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Waitlist Management</Card.Title>
          <Button onClick={() => setShowAddModal(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add to Waitlist
          </Button>
        </Card.Header>
        <Card.Content>
          {waitlist.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Users className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p className="text-lg font-medium">No one waiting</p>
              <p className="text-sm">The waitlist is empty</p>
            </div>
          ) : (
            <div className="space-y-3">
              {waitlist.map(entry => {
                const StatusIcon = STATUS_CONFIG[entry.status]?.icon || Clock;
                return (
                  <div key={entry.id} className="border-2 border-gray-200 rounded-lg p-4 hover:shadow-md transition-all">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-primary-100 rounded-full flex items-center justify-center">
                          <Users className="w-6 h-6 text-primary-600" />
                        </div>
                        <div>
                          <div className="font-bold text-lg">{entry.customer_name}</div>
                          {entry.customer_phone && (
                            <div className="text-sm text-gray-500 flex items-center gap-1">
                              <Phone className="w-3 h-3" />
                              {entry.customer_phone}
                            </div>
                          )}
                        </div>
                      </div>
                      <Badge variant={STATUS_CONFIG[entry.status]?.color || 'default'}>
                        <StatusIcon className="w-3 h-3 inline mr-1" />
                        {STATUS_CONFIG[entry.status]?.label || entry.status}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-4 mb-3">
                      <div>
                        <div className="text-xs text-gray-500 mb-1">Party Size</div>
                        <div className="font-semibold">{entry.party_size} guests</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">Est. Wait</div>
                        <div className="font-semibold">{entry.estimated_wait || 'N/A'} min</div>
                      </div>
                      <div>
                        <div className="text-xs text-gray-500 mb-1">Added</div>
                        <div className="font-semibold text-sm">
                          {new Date(entry.added_at).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                    {entry.notes && (
                      <div className="text-sm text-gray-600 mb-3 p-2 bg-gray-50 rounded">
                        <strong>Notes:</strong> {entry.notes}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Button size="sm" variant="success" onClick={() => handleSeat(entry.id)}>
                        <CheckCircle className="w-4 h-4 mr-2" />
                        Mark Seated
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Add to Waitlist Modal */}
      {showAddModal && (
        <Modal isOpen={true} onClose={() => {
          setShowAddModal(false);
          setFormData({ customer_name: '', customer_phone: '', party_size: 2, notes: '' });
        }} title="Add to Waitlist">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Customer Name <span className="text-red-500">*</span></label>
              <input type="text" value={formData.customer_name}
                onChange={e => setFormData({...formData, customer_name: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Customer name" autoFocus />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Phone Number</label>
              <input type="text" value={formData.customer_phone}
                onChange={e => setFormData({...formData, customer_phone: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Phone number" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Party Size <span className="text-red-500">*</span></label>
              <input type="number" min="1" value={formData.party_size}
                onChange={e => setFormData({...formData, party_size: parseInt(e.target.value) || 1})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Notes</label>
              <textarea value={formData.notes}
                onChange={e => setFormData({...formData, notes: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                rows="3" placeholder="Special requests, dietary restrictions, etc." />
            </div>
            {getAvailableTables().length > 0 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <div className="text-sm text-green-700">
                  <strong>{getAvailableTables().length}</strong> table(s) available for {formData.party_size} guests
                </div>
              </div>
            )}
            <Modal.Footer>
              <Button variant="secondary" onClick={() => {
                setShowAddModal(false);
                setFormData({ customer_name: '', customer_phone: '', party_size: 2, notes: '' });
              }}>Cancel</Button>
              <Button onClick={handleAdd}>Add to Waitlist</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default Waitlist;
