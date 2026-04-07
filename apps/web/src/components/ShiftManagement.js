import React, { useState, useEffect } from 'react';
import { shiftsAPI } from '../api';
import { Clock, DollarSign, TrendingUp, TrendingDown, FileText, X, CheckCircle } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function ShiftManagement() {
  const { user } = useAuth();
  const [currentShift, setCurrentShift] = useState(null);
  const [shiftHistory, setShiftHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showCashMovementModal, setShowCashMovementModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [openingFloat, setOpeningFloat] = useState('');
  const [closingCash, setClosingCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [cashMovement, setCashMovement] = useState({ type: 'cash_in', amount: '', reason: '' });

  useEffect(() => {
    loadCurrentShift();
    loadShiftHistory();
  }, []);

  const loadCurrentShift = async () => {
    try {
      const res = await shiftsAPI.getCurrent();
      setCurrentShift(res.data);
      if (!res.data) {
        setShowOpenModal(true);
      }
    } catch (error) {
      console.error('Error loading current shift:', error);
    }
  };

  const loadShiftHistory = async () => {
    try {
      setLoading(true);
      const res = await shiftsAPI.getAll({ limit: 50 });
      setShiftHistory(res.data || []);
    } catch (error) {
      console.error('Error loading shift history:', error);
      toast.error('Failed to load shift history');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenShift = async () => {
    if (!openingFloat || parseFloat(openingFloat) < 0) {
      toast.error('Please enter a valid opening float amount');
      return;
    }

    try {
      await shiftsAPI.open({ opening_float: parseFloat(openingFloat) });
      toast.success('Shift opened successfully');
      setShowOpenModal(false);
      setOpeningFloat('');
      loadCurrentShift();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to open shift');
    }
  };

  const handleCloseShift = async () => {
    if (!closingCash || parseFloat(closingCash) < 0) {
      toast.error('Please enter a valid closing cash amount');
      return;
    }

    try {
      await shiftsAPI.close({ closing_cash: parseFloat(closingCash), notes: closeNotes });
      toast.success('Shift closed successfully');
      setShowCloseModal(false);
      setClosingCash('');
      setCloseNotes('');
      loadCurrentShift();
      loadShiftHistory();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to close shift');
    }
  };

  const handleCashMovement = async () => {
    if (!cashMovement.amount || parseFloat(cashMovement.amount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    try {
      await shiftsAPI.addCashMovement({
        type: cashMovement.type,
        amount: parseFloat(cashMovement.amount),
        reason: cashMovement.reason
      });
      toast.success('Cash movement recorded');
      setShowCashMovementModal(false);
      setCashMovement({ type: 'cash_in', amount: '', reason: '' });
      loadCurrentShift();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to record cash movement');
    }
  };

  const handleGenerateReport = async (shiftId, type) => {
    try {
      const res = await shiftsAPI.getReport(shiftId, type);
      setReportData(res.data);
      setShowReportModal(true);
    } catch (error) {
      toast.error('Failed to generate report');
    }
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Shift Management</Card.Title>
        </Card.Header>
        <Card.Content>
          {currentShift ? (
            <div className="space-y-4">
              <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-5 h-5 text-green-600" />
                    <span className="font-bold text-green-700">Shift Open</span>
                  </div>
                  <Badge variant="success">Active</Badge>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Opened At</p>
                    <p className="font-semibold">{new Date(currentShift.opened_at).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Opening Float</p>
                    <p className="font-semibold">${parseFloat(currentShift.opening_float || 0).toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Duration</p>
                    <p className="font-semibold">
                      {Math.floor((new Date() - new Date(currentShift.opened_at)) / 60000)} min
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 mb-1">Cash Movements</p>
                    <p className="font-semibold">{currentShift.movements?.length || 0}</p>
                  </div>
                </div>
              </div>

              {currentShift.movements && currentShift.movements.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Recent Cash Movements</h3>
                  <div className="space-y-2">
                    {currentShift.movements.slice(0, 5).map(movement => (
                      <div key={movement.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2">
                          {movement.type === 'cash_in' ? (
                            <TrendingUp className="w-4 h-4 text-green-600" />
                          ) : (
                            <TrendingDown className="w-4 h-4 text-red-600" />
                          )}
                          <span className="text-sm font-medium">{movement.type.replace('_', ' ')}</span>
                          {movement.reason && <span className="text-xs text-gray-500">- {movement.reason}</span>}
                        </div>
                        <span className={`font-semibold ${movement.type === 'cash_in' ? 'text-green-600' : 'text-red-600'}`}>
                          {movement.type === 'cash_in' ? '+' : '-'}${parseFloat(movement.amount).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <Button onClick={() => setShowCashMovementModal(true)}>
                  Record Cash Movement
                </Button>
                <Button variant="secondary" onClick={() => handleGenerateReport(currentShift.id, 'x')}>
                  <FileText className="w-4 h-4 mr-2" />
                  X Report
                </Button>
                <Button variant="warning" onClick={() => setShowCloseModal(true)}>
                  Close Shift
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-8">
              <Clock className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="text-lg font-medium text-gray-600 mb-2">No active shift</p>
              <Button onClick={() => setShowOpenModal(true)}>
                Open New Shift
              </Button>
            </div>
          )}
        </Card.Content>
      </Card>

      <Card>
        <Card.Header>
          <Card.Title>Shift History</Card.Title>
        </Card.Header>
        <Card.Content>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Date</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">User</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Opening Float</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Expected Cash</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Closing Cash</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Difference</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shiftHistory.map(shift => (
                  <tr key={shift.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 text-sm">
                      {new Date(shift.opened_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-sm">{shift.user_name || 'N/A'}</td>
                    <td className="py-3 px-4 text-sm">${parseFloat(shift.opening_float || 0).toFixed(2)}</td>
                    <td className="py-3 px-4 text-sm">${parseFloat(shift.expected_cash || 0).toFixed(2)}</td>
                    <td className="py-3 px-4 text-sm">
                      {shift.closing_cash ? `$${parseFloat(shift.closing_cash).toFixed(2)}` : '-'}
                    </td>
                    <td className="py-3 px-4">
                      {shift.cash_difference !== null && (
                        <span className={`font-semibold ${
                          Math.abs(shift.cash_difference) < 0.01 ? 'text-green-600' : 'text-red-600'
                        }`}>
                          ${parseFloat(shift.cash_difference).toFixed(2)}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {shift.status === 'closed' && (
                        <Button size="sm" variant="ghost" onClick={() => handleGenerateReport(shift.id, 'z')}>
                          <FileText className="w-4 h-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card.Content>
      </Card>

      {/* Open Shift Modal */}
      {showOpenModal && (
        <Modal isOpen={true} onClose={() => setShowOpenModal(false)} title="Open Shift">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Opening Float Amount</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                <input type="number" step="0.01" min="0" value={openingFloat}
                  onChange={e => setOpeningFloat(e.target.value)}
                  className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="0.00" autoFocus />
              </div>
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowOpenModal(false)}>Cancel</Button>
              <Button onClick={handleOpenShift}>Open Shift</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Close Shift Modal */}
      {showCloseModal && (
        <Modal isOpen={true} onClose={() => setShowCloseModal(false)} title="Close Shift">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Closing Cash Amount</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                <input type="number" step="0.01" min="0" value={closingCash}
                  onChange={e => setClosingCash(e.target.value)}
                  className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="0.00" autoFocus />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Notes (Optional)</label>
              <textarea value={closeNotes} onChange={e => setCloseNotes(e.target.value)}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                rows="3" placeholder="Any notes about this shift..." />
            </div>
            {currentShift && (
              <div className="bg-gray-50 rounded-lg p-3">
                <div className="text-sm text-gray-600 mb-1">Expected Cash:</div>
                <div className="text-lg font-bold">${parseFloat(currentShift.expected_cash || 0).toFixed(2)}</div>
              </div>
            )}
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowCloseModal(false)}>Cancel</Button>
              <Button variant="warning" onClick={handleCloseShift}>Close Shift</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Cash Movement Modal */}
      {showCashMovementModal && (
        <Modal isOpen={true} onClose={() => setShowCashMovementModal(false)} title="Record Cash Movement">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Type</label>
              <select value={cashMovement.type} onChange={e => setCashMovement({...cashMovement, type: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg">
                <option value="cash_in">Cash In</option>
                <option value="cash_out">Cash Out</option>
                <option value="tip_out">Tip Out</option>
                <option value="petty_cash">Petty Cash</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Amount</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">$</span>
                <input type="number" step="0.01" min="0" value={cashMovement.amount}
                  onChange={e => setCashMovement({...cashMovement, amount: e.target.value})}
                  className="w-full pl-8 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="0.00" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Reason (Optional)</label>
              <input type="text" value={cashMovement.reason}
                onChange={e => setCashMovement({...cashMovement, reason: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Reason for this movement..." />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowCashMovementModal(false)}>Cancel</Button>
              <Button onClick={handleCashMovement}>Record</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Report Modal */}
      {showReportModal && reportData && (
        <Modal isOpen={true} onClose={() => setShowReportModal(false)} title="Shift Report" size="lg">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Total Sales</p>
                <p className="text-xl font-bold">${parseFloat(reportData.summary?.total_sales || 0).toFixed(2)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Total Orders</p>
                <p className="text-xl font-bold">{reportData.summary?.total_orders || 0}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Expected Cash</p>
                <p className="text-xl font-bold">${parseFloat(reportData.summary?.expected_cash || 0).toFixed(2)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-600 mb-1">Cash Difference</p>
                <p className={`text-xl font-bold ${
                  Math.abs(reportData.summary?.cash_difference || 0) < 0.01 ? 'text-green-600' : 'text-red-600'
                }`}>
                  ${parseFloat(reportData.summary?.cash_difference || 0).toFixed(2)}
                </p>
              </div>
            </div>

            {reportData.summary?.payments_by_method && (
              <div>
                <h3 className="font-semibold mb-2">Payments by Method</h3>
                <div className="space-y-1">
                  {Object.entries(reportData.summary.payments_by_method).map(([method, amount]) => (
                    <div key={method} className="flex justify-between p-2 bg-gray-50 rounded">
                      <span className="capitalize">{method.replace('_', ' ')}</span>
                      <span className="font-semibold">${parseFloat(amount).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowReportModal(false)}>Close</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default ShiftManagement;
