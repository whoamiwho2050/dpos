import React, { useState, useEffect } from 'react';
import { deliveryAPI, ordersAPI } from '../api';
import { Truck, MapPin, Clock, CheckCircle, XCircle, User, Search } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

const STATUS_CONFIG = {
  pending: { label: 'Pending', color: 'warning', icon: Clock },
  assigned: { label: 'Assigned', color: 'info', icon: User },
  picked_up: { label: 'Picked Up', color: 'info', icon: Truck },
  delivered: { label: 'Delivered', color: 'success', icon: CheckCircle },
  failed: { label: 'Failed', color: 'danger', icon: XCircle },
};

function DeliveryManagement() {
  const { hasPermission } = useAuth();
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ status: '', driver_id: '' });
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignData, setAssignData] = useState({ driver_id: '', driver_name: '' });

  useEffect(() => {
    loadDeliveries();
  }, [filters]);

  const loadDeliveries = async () => {
    try {
      setLoading(true);
      // Only include non-empty filters
      const params = {};
      if (filters.status) params.status = filters.status;
      if (filters.driver_id) params.driver_id = filters.driver_id;
      
      const res = await deliveryAPI.getAll(params);
      setDeliveries(res.data || []);
    } catch (error) {
      console.error('Error loading deliveries:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to load deliveries';
      toast.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (deliveryId, newStatus) => {
    try {
      await deliveryAPI.updateStatus(deliveryId, { status: newStatus });
      toast.success('Delivery status updated');
      loadDeliveries();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to update status');
    }
  };

  const handleAssign = async () => {
    if (!assignData.driver_id || !assignData.driver_name) {
      toast.error('Please enter driver information');
      return;
    }

    try {
      await deliveryAPI.assignDriver(selectedDelivery.id, assignData.driver_id, assignData.driver_name);
      toast.success('Driver assigned');
      setShowAssignModal(false);
      setSelectedDelivery(null);
      setAssignData({ driver_id: '', driver_name: '' });
      loadDeliveries();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to assign driver');
    }
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Delivery Management</Card.Title>
        </Card.Header>
        <Card.Content>
          <div className="mb-4 flex gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input type="text" placeholder="Search by order number..." 
                  className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg" />
              </div>
            </div>
            <select value={filters.status} onChange={e => setFilters({...filters, status: e.target.value})}
              className="px-4 py-2 border-2 border-gray-300 rounded-lg">
              <option value="">All Statuses</option>
              {Object.keys(STATUS_CONFIG).map(status => (
                <option key={status} value={status}>{STATUS_CONFIG[status].label}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-200">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Order #</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Address</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Driver</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Status</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Fee</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Est. Time</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-gray-600 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {deliveries.map(delivery => {
                  const StatusIcon = STATUS_CONFIG[delivery.status]?.icon || Clock;
                  return (
                    <tr key={delivery.id} className="hover:bg-gray-50">
                      <td className="py-3 px-4">
                        <span className="font-semibold">{delivery.order_number}</span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-gray-400" />
                          <span className="text-sm">{delivery.delivery_address}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-sm">
                        {delivery.driver_name || delivery.driver_username || '-'}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={STATUS_CONFIG[delivery.status]?.color || 'default'}>
                          <StatusIcon className="w-3 h-3 inline mr-1" />
                          {STATUS_CONFIG[delivery.status]?.label || delivery.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-sm">${parseFloat(delivery.delivery_fee || 0).toFixed(2)}</td>
                      <td className="py-3 px-4 text-sm">
                        {delivery.estimated_time ? `${delivery.estimated_time} min` : '-'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex gap-2">
                          {delivery.status === 'pending' && (
                            <Button size="sm" onClick={() => {
                              setSelectedDelivery(delivery);
                              setShowAssignModal(true);
                            }}>
                              Assign Driver
                            </Button>
                          )}
                          {delivery.status === 'assigned' && (
                            <Button size="sm" variant="info" onClick={() => handleStatusUpdate(delivery.id, 'picked_up')}>
                              Mark Picked Up
                            </Button>
                          )}
                          {delivery.status === 'picked_up' && (
                            <Button size="sm" variant="success" onClick={() => handleStatusUpdate(delivery.id, 'delivered')}>
                              Mark Delivered
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {deliveries.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Truck className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p className="text-lg font-medium">No deliveries found</p>
              <p className="text-sm">No deliveries match the selected filters</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Assign Driver Modal */}
      {showAssignModal && selectedDelivery && (
        <Modal isOpen={true} onClose={() => {
          setShowAssignModal(false);
          setSelectedDelivery(null);
        }} title="Assign Driver">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Driver ID</label>
              <input type="number" value={assignData.driver_id} onChange={e => setAssignData({...assignData, driver_id: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" placeholder="Driver user ID" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Driver Name</label>
              <input type="text" value={assignData.driver_name} onChange={e => setAssignData({...assignData, driver_name: e.target.value})}
                className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg" placeholder="Driver name" />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => {
                setShowAssignModal(false);
                setSelectedDelivery(null);
              }}>Cancel</Button>
              <Button onClick={handleAssign}>Assign</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default DeliveryManagement;
