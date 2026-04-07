import React, { useState, useEffect } from 'react';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { 
  Monitor, Plus, Edit, Trash2, Power, PowerOff, Clock, 
  Activity, User, Search, RefreshCw 
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import Spinner from './ui/Spinner';

function TerminalManagement() {
  const { user } = useAuth();
  const [terminals, setTerminals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [newTerminalName, setNewTerminalName] = useState('');
  const [editingTerminal, setEditingTerminal] = useState(null);

  useEffect(() => {
    loadTerminals();
  }, []);

  const loadTerminals = async () => {
    try {
      setLoading(true);
      const res = await api.get('/terminals');
      setTerminals(res.data || []);
    } catch (err) {
      console.error('Failed to load terminals:', err);
      toast.error('Failed to load terminals');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!newTerminalName.trim()) {
      toast.error('Terminal name is required');
      return;
    }

    try {
      await api.post('/terminals/register', {
        terminal_name: newTerminalName.trim()
      });
      toast.success('Terminal registered successfully');
      setShowRegisterModal(false);
      setNewTerminalName('');
      loadTerminals();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to register terminal');
    }
  };

  const handleUpdate = async (terminalId, updates) => {
    try {
      await api.put(`/terminals/${terminalId}`, updates);
      toast.success('Terminal updated successfully');
      setEditingTerminal(null);
      loadTerminals();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update terminal');
    }
  };

  const handleDeactivate = async (terminalId) => {
    if (!window.confirm('Are you sure you want to deactivate this terminal?')) {
      return;
    }

    try {
      await api.delete(`/terminals/${terminalId}`);
      toast.success('Terminal deactivated successfully');
      loadTerminals();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to deactivate terminal');
    }
  };

  const filteredTerminals = terminals.filter(term =>
    term.terminal_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    term.terminal_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    term.location?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Terminal Management</h1>
          <p className="text-gray-600 mt-1">Manage POS terminals for your venue</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={loadTerminals}
            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          <button
            onClick={() => setShowRegisterModal(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-primary-600 rounded-lg hover:bg-primary-700"
          >
            <Plus className="w-4 h-4" />
            Register Terminal
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Search terminals..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      </div>

      {/* Terminals List */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        {filteredTerminals.length === 0 ? (
          <div className="p-12 text-center">
            <Monitor className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600">No terminals found</p>
            <p className="text-sm text-gray-500 mt-2">
              Register a terminal to get started
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Terminal
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Location
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Last Seen
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Active Sessions
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredTerminals.map((terminal) => (
                  <tr key={terminal.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <Monitor className="w-5 h-5 text-gray-400 mr-3" />
                        <div>
                          <div className="text-sm font-medium text-gray-900">
                            {terminal.terminal_name}
                          </div>
                          <div className="text-sm text-gray-500">
                            {terminal.terminal_code}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {terminal.is_online ? (
                          <>
                            <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                            <span className="text-sm text-green-700">Online</span>
                          </>
                        ) : (
                          <>
                            <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
                            <span className="text-sm text-gray-600">Offline</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {terminal.location || '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {terminal.last_seen_at ? (
                        <div className="flex items-center gap-1">
                          <Clock className="w-4 h-4" />
                          {new Date(terminal.last_seen_at).toLocaleString()}
                        </div>
                      ) : (
                        'Never'
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      <div className="flex items-center gap-1">
                        <User className="w-4 h-4" />
                        {terminal.active_sessions || 0}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setEditingTerminal(terminal)}
                          className="text-primary-600 hover:text-primary-900"
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeactivate(terminal.id)}
                          className="text-red-600 hover:text-red-900"
                          title="Deactivate"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Register Modal */}
      {showRegisterModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Register New Terminal</h2>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Terminal Name
              </label>
              <input
                type="text"
                value={newTerminalName}
                onChange={(e) => setNewTerminalName(e.target.value)}
                placeholder="e.g., Front Counter, Bar Terminal"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowRegisterModal(false);
                  setNewTerminalName('');
                }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={handleRegister}
                className="px-4 py-2 text-sm text-white bg-primary-600 rounded-lg hover:bg-primary-700"
              >
                Register
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingTerminal && (
        <EditTerminalModal
          terminal={editingTerminal}
          onClose={() => setEditingTerminal(null)}
          onUpdate={handleUpdate}
        />
      )}
    </div>
  );
}

function EditTerminalModal({ terminal, onClose, onUpdate }) {
  const [name, setName] = useState(terminal.terminal_name);
  const [location, setLocation] = useState(terminal.location || '');
  const [isActive, setIsActive] = useState(terminal.is_active);

  const handleSubmit = () => {
    onUpdate(terminal.id, {
      terminal_name: name,
      location: location,
      is_active: isActive
    });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 w-full max-w-md">
        <h2 className="text-xl font-bold mb-4">Edit Terminal</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Terminal Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Location
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Front Counter, Bar Area"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isActive"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
            />
            <label htmlFor="isActive" className="text-sm text-gray-700">
              Active
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            className="px-4 py-2 text-sm text-white bg-primary-600 rounded-lg hover:bg-primary-700"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

export default TerminalManagement;
