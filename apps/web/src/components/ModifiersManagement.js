import React, { useState, useEffect } from 'react';
import { modifiersAPI } from '../api';
import socket from '../socket';
import { Plus, Edit, Trash2, Tag } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';

function ModifiersManagement() {
  const [modifiers, setModifiers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingModifier, setEditingModifier] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    type: '',
    price_adjustment: 0
  });

  useEffect(() => {
    loadModifiers();

    socket.on('modifiers:updated', () => {
      loadModifiers();
    });

    socket.on('modifier:created', (modifier) => {
      setModifiers(prev => [...prev, modifier]);
    });

    socket.on('modifier:updated', (modifier) => {
      setModifiers(prev => prev.map(m => m.id === modifier.id ? modifier : m));
    });

    socket.on('modifier:deleted', ({ id }) => {
      setModifiers(prev => prev.filter(m => m.id !== id));
    });

    return () => {
      socket.off('modifiers:updated');
      socket.off('modifier:created');
      socket.off('modifier:updated');
      socket.off('modifier:deleted');
    };
  }, []);

  const loadModifiers = async () => {
    try {
      const res = await modifiersAPI.getAll();
      setModifiers(res.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading modifiers:', error);
      setLoading(false);
    }
  };

  const handleOpenModal = (modifier = null) => {
    if (modifier) {
      setFormData({
        name: modifier.name,
        type: modifier.type,
        price_adjustment: modifier.price_adjustment
      });
      setEditingModifier(modifier);
    } else {
      setFormData({
        name: '',
        type: '',
        price_adjustment: 0
      });
      setEditingModifier(null);
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingModifier(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = {
        ...formData,
        price_adjustment: parseFloat(formData.price_adjustment)
      };

      if (editingModifier) {
        await modifiersAPI.update(editingModifier.id, data);
        toast.success('Modifier updated successfully');
      } else {
        await modifiersAPI.create(data);
        toast.success('Modifier created successfully');
      }
      
      loadModifiers();
      handleCloseModal();
    } catch (error) {
      console.error('Error saving modifier:', error);
      toast.error('Error saving modifier: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this modifier?')) {
      try {
        await modifiersAPI.delete(id);
        toast.success('Modifier deleted successfully');
        loadModifiers();
      } catch (error) {
        console.error('Error deleting modifier:', error);
        toast.error('Error deleting modifier: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  // Group modifiers by type
  const groupedModifiers = modifiers.reduce((acc, modifier) => {
    if (!acc[modifier.type]) {
      acc[modifier.type] = [];
    }
    acc[modifier.type].push(modifier);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Modifiers Management</Card.Title>
          <Button onClick={() => handleOpenModal()}>
            <Plus className="w-4 h-4 mr-2" />
            Add Modifier
          </Button>
        </Card.Header>
        <Card.Content>
          <p className="text-gray-600 mb-6">
            Modifiers are add-ons, size options, or customizations that can be applied to menu items (e.g., "Extra Cheese", "Large Size", "No Onions").
          </p>

          {Object.keys(groupedModifiers).map(type => (
            <div key={type} className="mb-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Tag className="w-5 h-5 text-primary-600" />
                {type}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {groupedModifiers[type].map(modifier => (
                  <div
                    key={modifier.id}
                    className="bg-white border-2 border-gray-200 rounded-lg p-4 hover:shadow-md transition-all duration-200"
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex-1">
                        <h4 className="font-semibold text-gray-900">{modifier.name}</h4>
                        {modifier.price_adjustment !== 0 && (
                          <p className={`text-sm font-medium mt-1 ${
                            modifier.price_adjustment > 0 ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {modifier.price_adjustment > 0 ? '+' : ''}${modifier.price_adjustment.toFixed(2)}
                          </p>
                        )}
                      </div>
                      <Badge variant="info" size="sm">{type}</Badge>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenModal(modifier)}
                        className="flex-1"
                      >
                        <Edit className="w-4 h-4 mr-1" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => handleDelete(modifier.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {modifiers.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Tag className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No modifiers found. Add your first modifier to get started.</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Modal */}
      <Modal
        isOpen={showModal}
        onClose={handleCloseModal}
        title={editingModifier ? 'Edit Modifier' : 'Add Modifier'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Name *</label>
            <input
              type="text"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Type *</label>
            <input
              type="text"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              placeholder="e.g., Size, Add-ons, Customizations"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Price Adjustment</label>
            <input
              type="number"
              step="0.01"
              className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.price_adjustment}
              onChange={(e) => setFormData({ ...formData, price_adjustment: e.target.value })}
            />
            <p className="text-xs text-gray-500 mt-1">
              Use positive values to add cost, negative to subtract (e.g., -0.50 for "No Onions")
            </p>
          </div>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={handleCloseModal}>
              Cancel
            </Button>
            <Button type="submit">
              {editingModifier ? 'Update' : 'Create'}
            </Button>
          </Modal.Footer>
        </form>
      </Modal>
    </div>
  );
}

export default ModifiersManagement;
