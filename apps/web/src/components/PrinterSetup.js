import React, { useState, useEffect } from 'react';
import { printStationsAPI, printJobsAPI, menuCategoriesAPI } from '../api';
import { Printer, Plus, Edit, Trash2, TestTube2, RefreshCw, Wifi, Monitor, AlertCircle, CheckCircle, Settings } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';

function PrinterSetup() {
  const [stations, setStations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [printJobs, setPrintJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('stations');
  const [showModal, setShowModal] = useState(false);
  const [editingStation, setEditingStation] = useState(null);
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [mappingStation, setMappingStation] = useState(null);
  const [mappingCategories, setMappingCategories] = useState([]);
  const [testResults, setTestResults] = useState({});

  const [form, setForm] = useState({
    name: '',
    station_type: 'kitchen',
    printer_type: 'network',
    printer_ip: '',
    printer_port: 9100,
    is_active: 1,
    print_header: '',
    display_order: 0,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [stationsRes, categoriesRes, jobsRes] = await Promise.all([
        printStationsAPI.getAll(),
        menuCategoriesAPI.getAll(),
        printJobsAPI.getAll(),
      ]);
      setStations(Array.isArray(stationsRes.data) ? stationsRes.data : []);
      const catData = categoriesRes.data?.categories || categoriesRes.data;
      setCategories(Array.isArray(catData) ? catData : []);
      setPrintJobs(Array.isArray(jobsRes.data) ? jobsRes.data : []);
      setLoading(false);
    } catch (error) {
      console.error('Error loading data:', error);
      setLoading(false);
    }
  };

  const openAddModal = () => {
    setEditingStation(null);
    setForm({
      name: '',
      station_type: 'kitchen',
      printer_type: 'network',
      printer_ip: '',
      printer_port: 9100,
      is_active: 1,
      print_header: '',
      display_order: stations.length + 1,
    });
    setShowModal(true);
  };

  const openEditModal = (station) => {
    setEditingStation(station);
    setForm({
      name: station.name,
      station_type: station.station_type,
      printer_type: station.printer_type,
      printer_ip: station.printer_ip || '',
      printer_port: station.printer_port || 9100,
      is_active: station.is_active,
      print_header: station.print_header || '',
      display_order: station.display_order || 0,
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    try {
      if (editingStation) {
        await printStationsAPI.update(editingStation.id, form);
      } else {
        await printStationsAPI.create(form);
      }
      setShowModal(false);
      loadData();
    } catch (error) {
      console.error('Error saving station:', error);
      alert('Error saving station: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this station?')) return;
    try {
      await printStationsAPI.delete(id);
      loadData();
    } catch (error) {
      console.error('Error deleting station:', error);
    }
  };

  const handleTestPrint = async (stationId) => {
    setTestResults(prev => ({ ...prev, [stationId]: 'testing' }));
    try {
      await printStationsAPI.testPrint(stationId);
      setTestResults(prev => ({ ...prev, [stationId]: 'success' }));
      setTimeout(() => setTestResults(prev => ({ ...prev, [stationId]: null })), 3000);
    } catch (error) {
      setTestResults(prev => ({ ...prev, [stationId]: 'failed' }));
      setTimeout(() => setTestResults(prev => ({ ...prev, [stationId]: null })), 3000);
    }
  };

  const openMappingModal = async (station) => {
    setMappingStation(station);
    try {
      const res = await printStationsAPI.getCategories(station.id);
      const catData = Array.isArray(res.data) ? res.data : [];
      setMappingCategories(catData.map(c => c.category_id || c.id));
    } catch {
      setMappingCategories([]);
    }
    setShowMappingModal(true);
  };

  const toggleCategory = (catId) => {
    setMappingCategories(prev =>
      prev.includes(catId) ? prev.filter(id => id !== catId) : [...prev, catId]
    );
  };

  const saveMappings = async () => {
    try {
      await printStationsAPI.updateCategories(mappingStation.id, mappingCategories);
      setShowMappingModal(false);
      loadData();
    } catch (error) {
      console.error('Error saving category mappings:', error);
      alert('Error saving mappings');
    }
  };

  const handleRetryJob = async (jobId) => {
    try {
      await printJobsAPI.retry(jobId);
      loadData();
    } catch (error) {
      console.error('Error retrying print job:', error);
    }
  };

  const tabs = [
    { id: 'stations', label: 'Print Stations' },
    { id: 'jobs', label: 'Print Jobs' },
  ];

  if (loading) return <div className="flex items-center justify-center min-h-[60vh]"><Spinner size="xl" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <Card.Header>
          <Card.Title>Printer & Station Setup</Card.Title>
          <div className="flex items-center gap-3">
            <div className="flex bg-gray-100 rounded-lg p-1">
              {tabs.map(tab => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-all ${activeTab === tab.id ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}>
                  {tab.label}
                </button>
              ))}
            </div>
            {activeTab === 'stations' && (
              <Button onClick={openAddModal}><Plus className="w-4 h-4 mr-1" />Add Station</Button>
            )}
          </div>
        </Card.Header>
      </Card>

      {activeTab === 'stations' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {stations.map(station => (
            <Card key={station.id}>
              <Card.Content>
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    {station.printer_type === 'screen' ? (
                      <Monitor className="w-5 h-5 text-blue-500" />
                    ) : (
                      <Printer className="w-5 h-5 text-gray-600" />
                    )}
                    <div>
                      <h3 className="font-semibold text-gray-900">{station.name}</h3>
                      <span className="text-xs text-gray-500 capitalize">{station.station_type}</span>
                    </div>
                  </div>
                  <Badge variant={station.is_active ? 'success' : 'default'}>
                    {station.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <div className="space-y-2 text-sm text-gray-600 mb-3">
                  <div className="flex justify-between">
                    <span>Printer Type:</span>
                    <span className="font-medium capitalize">{station.printer_type}</span>
                  </div>
                  {station.printer_ip && (
                    <div className="flex justify-between">
                      <span>IP Address:</span>
                      <span className="font-mono text-xs">{station.printer_ip}:{station.printer_port}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Display Order:</span>
                    <span className="font-medium">{station.display_order}</span>
                  </div>
                </div>

                {/* Test result indicator */}
                {testResults[station.id] && (
                  <div className={`text-xs px-2 py-1 rounded mb-2 ${
                    testResults[station.id] === 'testing' ? 'bg-blue-50 text-blue-600' :
                    testResults[station.id] === 'success' ? 'bg-green-50 text-green-600' :
                    'bg-red-50 text-red-600'
                  }`}>
                    {testResults[station.id] === 'testing' ? 'Sending test print...' :
                     testResults[station.id] === 'success' ? '✓ Test print sent' :
                     '✗ Test print failed'}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2 border-t">
                  <Button size="sm" variant="secondary" onClick={() => openEditModal(station)}>
                    <Edit className="w-3 h-3 mr-1" />Edit
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openMappingModal(station)}>
                    <Settings className="w-3 h-3 mr-1" />Categories
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleTestPrint(station.id)}>
                    <TestTube2 className="w-3 h-3 mr-1" />Test
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => handleDelete(station.id)}>
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </Card.Content>
            </Card>
          ))}

          {stations.length === 0 && (
            <div className="col-span-full text-center py-12 bg-gray-50 rounded-xl border-2 border-dashed border-gray-200">
              <Printer className="w-12 h-12 mx-auto text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm">No print stations configured</p>
              <Button className="mt-3" onClick={openAddModal}><Plus className="w-4 h-4 mr-1" />Add First Station</Button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'jobs' && (
        <Card>
          <Card.Content>
            {printJobs.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                <Printer className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                <p className="text-sm">No print jobs found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500 border-b">
                      <th className="pb-2 font-medium">Job ID</th>
                      <th className="pb-2 font-medium">Order</th>
                      <th className="pb-2 font-medium">Station</th>
                      <th className="pb-2 font-medium">Status</th>
                      <th className="pb-2 font-medium">Created</th>
                      <th className="pb-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {printJobs.map(job => (
                      <tr key={job.id} className="border-b last:border-0">
                        <td className="py-2">#{job.id}</td>
                        <td className="py-2">{job.order_number || `Order #${job.order_id}`}</td>
                        <td className="py-2">{job.station_name || `Station #${job.station_id}`}</td>
                        <td className="py-2">
                          <Badge size="sm" variant={
                            job.status === 'pending' ? 'warning' :
                            job.status === 'printed' ? 'success' :
                            job.status === 'failed' ? 'danger' : 'default'
                          }>{job.status}</Badge>
                        </td>
                        <td className="py-2 text-gray-500">{new Date(job.created_at).toLocaleString()}</td>
                        <td className="py-2">
                          {(job.status === 'failed' || job.status === 'pending') && (
                            <Button size="sm" variant="secondary" onClick={() => handleRetryJob(job.id)}>
                              <RefreshCw className="w-3 h-3 mr-1" />Retry
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card.Content>
        </Card>
      )}

      {/* Add/Edit Station Modal */}
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editingStation ? 'Edit Station' : 'Add Station'}>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Station Name</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              placeholder="e.g. Main Kitchen, Bar, Grill Station" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Station Type</label>
              <select value={form.station_type} onChange={(e) => setForm({ ...form, station_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500">
                <option value="kitchen">Kitchen</option>
                <option value="bar">Bar</option>
                <option value="pass">Pass</option>
                <option value="expeditor">Expeditor</option>
                <option value="prep">Prep Station</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Printer Type</label>
              <select value={form.printer_type} onChange={(e) => setForm({ ...form, printer_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500">
                <option value="network">Network (ESC/POS)</option>
                <option value="usb">USB</option>
                <option value="screen">Screen Display</option>
              </select>
            </div>
          </div>

          {form.printer_type !== 'screen' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Printer IP Address</label>
                <input type="text" value={form.printer_ip} onChange={(e) => setForm({ ...form, printer_ip: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  placeholder="192.168.1.100" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Port</label>
                <input type="number" value={form.printer_port} onChange={(e) => setForm({ ...form, printer_port: parseInt(e.target.value) || 9100 })}
                  className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Print Header</label>
            <textarea value={form.print_header} onChange={(e) => setForm({ ...form, print_header: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              rows={2} placeholder="Custom text to print at the top of each docket" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Display Order</label>
              <input type="number" value={form.display_order} onChange={(e) => setForm({ ...form, display_order: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_active === 1}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 text-primary-600 rounded" />
                Active
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleSave}>{editingStation ? 'Update' : 'Create'} Station</Button>
          </div>
        </div>
      </Modal>

      {/* Category Mapping Modal */}
      <Modal isOpen={showMappingModal} onClose={() => setShowMappingModal(false)}
        title={`Category Routing — ${mappingStation?.name || ''}`}>
        <div className="space-y-3">
          <p className="text-sm text-gray-500">Select which menu categories should route to this station. Orders containing items from these categories will print dockets here.</p>
          <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto">
            {categories.map(cat => (
              <label key={cat.id} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                mappingCategories.includes(cat.id) ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:bg-gray-50'
              }`}>
                <input type="checkbox" checked={mappingCategories.includes(cat.id)}
                  onChange={() => toggleCategory(cat.id)}
                  className="w-4 h-4 text-primary-600 rounded" />
                <span className="text-sm font-medium">{cat.name}</span>
              </label>
            ))}
          </div>
          {categories.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-4">No menu categories found. Create categories first in Menu Management.</p>
          )}
          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button variant="secondary" onClick={() => setShowMappingModal(false)}>Cancel</Button>
            <Button onClick={saveMappings}>Save Mappings</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default PrinterSetup;
