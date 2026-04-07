import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Plus, Trash2, Send, Download, CheckCircle, FileText,
  Eye, X, Loader, DollarSign
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { API_BASE_URL } from '../config';

const STATUS_BADGE = {
  draft: 'default',
  sent: 'info',
  viewed: 'primary',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'default',
};

const emptyItem = () => ({ description: '', quantity: 1, unit_price: '' });

function computeTotals(items, taxRate) {
  const subtotal = items.reduce((sum, it) => sum + (parseFloat(it.quantity) || 0) * (parseFloat(it.unit_price) || 0), 0);
  const tax = subtotal * ((parseFloat(taxRate) || 0) / 100);
  return { subtotal, tax, total: subtotal + tax };
}

export default function InvoiceGenerate() {
  const [activeTab, setActiveTab] = useState('create');

  // Create form state
  const [form, setForm] = useState({
    customer_name: '',
    customer_email: '',
    customer_address: '',
    issue_date: new Date().toISOString().slice(0, 10),
    due_date: '',
    notes: '',
    tax_rate: '15',
  });
  const [lineItems, setLineItems] = useState([emptyItem()]);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  // List state
  const [invoices, setInvoices] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listFilters, setListFilters] = useState({ status: '', search: '' });

  // Detail modal
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showModal, setShowModal] = useState(false);

  const { subtotal, tax, total } = computeTotals(lineItems, form.tax_rate);

  useEffect(() => {
    axios.get(`${API_BASE_URL}/customers?limit=200`).then(r => setCustomers(r.data || [])).catch(() => {});
  }, []);

  const loadInvoices = useCallback(async () => {
    setListLoading(true);
    try {
      const params = { limit: 100 };
      if (listFilters.status) params.status = listFilters.status;
      if (listFilters.search) params.search = listFilters.search;
      const { data } = await axios.get(`${API_BASE_URL}/customer-invoices`, { params });
      setInvoices(data);
    } catch {
      toast.error('Failed to load invoices');
    } finally {
      setListLoading(false);
    }
  }, [listFilters]);

  useEffect(() => {
    if (activeTab === 'list') loadInvoices();
  }, [activeTab, loadInvoices]);

  const handleFormChange = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  const handleItemChange = (idx, field, value) => {
    setLineItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it));
  };

  const addItem = () => setLineItems(prev => [...prev, emptyItem()]);
  const removeItem = (idx) => setLineItems(prev => prev.filter((_, i) => i !== idx));

  const handleSelectCustomer = (c) => {
    setForm(prev => ({
      ...prev,
      customer_name: c.name || '',
      customer_email: c.email || '',
      customer_address: c.address || '',
    }));
    setCustomerSearch(c.name || '');
    setShowCustomerDropdown(false);
  };

  const buildPayload = () => ({
    ...form,
    tax_rate: parseFloat(form.tax_rate) || 0,
    items: lineItems.map(it => ({
      description: it.description,
      quantity: parseFloat(it.quantity) || 1,
      unit_price: parseFloat(it.unit_price) || 0,
    })).filter(it => it.description.trim()),
  });

  const handleSaveDraft = async () => {
    if (!form.customer_name.trim()) { toast.error('Customer name is required'); return; }
    const payload = buildPayload();
    if (!payload.items.length) { toast.error('Add at least one line item'); return; }
    setSaving(true);
    try {
      await axios.post(`${API_BASE_URL}/customer-invoices`, payload);
      toast.success('Draft saved');
      resetForm();
      setActiveTab('list');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSendNow = async () => {
    if (!form.customer_name.trim()) { toast.error('Customer name is required'); return; }
    if (!form.customer_email.trim()) { toast.error('Customer email is required to send'); return; }
    const payload = buildPayload();
    if (!payload.items.length) { toast.error('Add at least one line item'); return; }
    setSending(true);
    try {
      const { data } = await axios.post(`${API_BASE_URL}/customer-invoices`, payload);
      await axios.post(`${API_BASE_URL}/customer-invoices/${data.id}/send`);
      toast.success('Invoice sent!');
      resetForm();
      setActiveTab('list');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Send failed');
    } finally {
      setSending(false);
    }
  };

  const resetForm = () => {
    setForm({ customer_name: '', customer_email: '', customer_address: '', issue_date: new Date().toISOString().slice(0, 10), due_date: '', notes: '', tax_rate: '15' });
    setLineItems([emptyItem()]);
    setCustomerSearch('');
  };

  const handleView = async (id) => {
    try {
      const { data } = await axios.get(`${API_BASE_URL}/customer-invoices/${id}`);
      setSelectedInvoice(data);
      setShowModal(true);
    } catch {
      toast.error('Failed to load invoice');
    }
  };

  const handleDownloadPdf = async (id, invNum) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/customer-invoices/${id}/pdf`, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      link.download = `${invNum || id}.pdf`;
      link.click();
    } catch {
      toast.error('Failed to download PDF');
    }
  };

  const handleSend = async (id) => {
    try {
      await axios.post(`${API_BASE_URL}/customer-invoices/${id}/send`);
      toast.success('Invoice sent');
      loadInvoices();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Send failed');
    }
  };

  const handleMarkPaid = async (id) => {
    try {
      await axios.put(`${API_BASE_URL}/customer-invoices/${id}/status`, { status: 'paid' });
      toast.success('Marked as paid');
      loadInvoices();
      setShowModal(false);
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this draft invoice?')) return;
    try {
      await axios.delete(`${API_BASE_URL}/customer-invoices/${id}`);
      toast.success('Deleted');
      loadInvoices();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Delete failed');
    }
  };

  const filteredCustomers = customerSearch
    ? customers.filter(c => (c.name || '').toLowerCase().includes(customerSearch.toLowerCase()))
    : customers.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <Card>
        <Card.Content className="p-0">
          <div className="flex border-b border-gray-200">
            {[['create', 'Create Invoice'], ['list', 'Invoice List']].map(([key, label]) => (
              <button key={key} onClick={() => setActiveTab(key)}
                className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                  activeTab === key
                    ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                {key === 'create' ? <><Plus className="w-4 h-4 inline mr-2" />{label}</> : <><FileText className="w-4 h-4 inline mr-2" />{label}</>}
              </button>
            ))}
          </div>
        </Card.Content>
      </Card>

      {activeTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main form */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <Card.Header><Card.Title>Customer Details</Card.Title></Card.Header>
              <Card.Content className="space-y-4">
                {/* Customer autocomplete */}
                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Customer Name *</label>
                  <input
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    placeholder="Search or type customer name..."
                    value={customerSearch || form.customer_name}
                    onChange={e => {
                      setCustomerSearch(e.target.value);
                      setForm(prev => ({ ...prev, customer_name: e.target.value }));
                      setShowCustomerDropdown(true);
                    }}
                    onFocus={() => setShowCustomerDropdown(true)}
                    onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 200)}
                  />
                  {showCustomerDropdown && filteredCustomers.length > 0 && (
                    <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {filteredCustomers.map(c => (
                        <button key={c.id} type="button"
                          className="w-full text-left px-4 py-2 text-sm hover:bg-gray-50"
                          onMouseDown={() => handleSelectCustomer(c)}
                        >
                          <span className="font-medium">{c.name}</span>
                          {c.email && <span className="text-gray-500 ml-2">{c.email}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Customer Email</label>
                  <input type="email" className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg"
                    placeholder="customer@example.com" value={form.customer_email}
                    onChange={e => handleFormChange('customer_email', e.target.value)} />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Customer Address</label>
                  <textarea rows={2} className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg resize-none"
                    placeholder="123 Main St, Auckland 1010" value={form.customer_address}
                    onChange={e => handleFormChange('customer_address', e.target.value)} />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Issue Date *</label>
                    <input type="date" className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg"
                      value={form.issue_date} onChange={e => handleFormChange('issue_date', e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Due Date</label>
                    <input type="date" className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg"
                      value={form.due_date} onChange={e => handleFormChange('due_date', e.target.value)} />
                  </div>
                </div>
              </Card.Content>
            </Card>

            <Card>
              <Card.Header>
                <div className="flex items-center justify-between">
                  <Card.Title>Line Items</Card.Title>
                  <Button size="sm" variant="ghost" onClick={addItem}>
                    <Plus className="w-4 h-4 mr-1" />Add Row
                  </Button>
                </div>
              </Card.Header>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200 text-sm text-gray-700">
                        <th className="text-left py-2 px-3 font-semibold">Description</th>
                        <th className="text-right py-2 px-3 font-semibold w-24">Qty</th>
                        <th className="text-right py-2 px-3 font-semibold w-32">Unit Price</th>
                        <th className="text-right py-2 px-3 font-semibold w-32">Total</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((it, idx) => {
                        const lineTotal = (parseFloat(it.quantity) || 0) * (parseFloat(it.unit_price) || 0);
                        return (
                          <tr key={idx} className="border-b border-gray-100">
                            <td className="py-2 px-3">
                              <input className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                                placeholder="Service or item description"
                                value={it.description}
                                onChange={e => handleItemChange(idx, 'description', e.target.value)} />
                            </td>
                            <td className="py-2 px-3">
                              <input type="number" min="0.01" step="0.01"
                                className="w-full px-2 py-1 border border-gray-300 rounded text-sm text-right"
                                value={it.quantity}
                                onChange={e => handleItemChange(idx, 'quantity', e.target.value)} />
                            </td>
                            <td className="py-2 px-3">
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                                <input type="number" min="0" step="0.01"
                                  className="w-full pl-6 pr-2 py-1 border border-gray-300 rounded text-sm text-right"
                                  placeholder="0.00"
                                  value={it.unit_price}
                                  onChange={e => handleItemChange(idx, 'unit_price', e.target.value)} />
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right text-sm font-medium">
                              ${lineTotal.toFixed(2)}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {lineItems.length > 1 && (
                                <button type="button" onClick={() => removeItem(idx)} className="text-gray-400 hover:text-red-600">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card.Content>
            </Card>

            <Card>
              <Card.Header><Card.Title>Notes</Card.Title></Card.Header>
              <Card.Content>
                <textarea rows={3} className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg resize-none"
                  placeholder="Payment terms, additional instructions..."
                  value={form.notes} onChange={e => handleFormChange('notes', e.target.value)} />
              </Card.Content>
            </Card>
          </div>

          {/* Sidebar summary */}
          <div className="space-y-6">
            <Card>
              <Card.Header><Card.Title>Summary</Card.Title></Card.Header>
              <Card.Content className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">GST Rate (%)</label>
                  <input type="number" min="0" max="100" step="0.5"
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg"
                    value={form.tax_rate} onChange={e => handleFormChange('tax_rate', e.target.value)} />
                </div>
                <div className="border-t border-gray-200 pt-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Subtotal</span>
                    <span className="font-medium">${subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">GST ({form.tax_rate || 0}%)</span>
                    <span className="font-medium">${tax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-semibold">
                    <span>Total</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>
              </Card.Content>
            </Card>

            <div className="space-y-3">
              <Button className="w-full" onClick={handleSaveDraft} disabled={saving || sending}>
                {saving ? <Loader className="w-4 h-4 mr-2 animate-spin" /> : <FileText className="w-4 h-4 mr-2" />}
                Save Draft
              </Button>
              <Button className="w-full" variant="success" onClick={handleSendNow} disabled={saving || sending}>
                {sending ? <Loader className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                Send Now
              </Button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'list' && (
        <Card>
          <Card.Header><Card.Title>Customer Invoices</Card.Title></Card.Header>
          <Card.Content>
            <div className="flex flex-wrap gap-3 mb-6 p-4 bg-gray-50 rounded-lg">
              <div className="flex-1 min-w-40">
                <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
                <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  value={listFilters.status}
                  onChange={e => setListFilters({ ...listFilters, status: e.target.value })}>
                  <option value="">All</option>
                  {['draft', 'sent', 'viewed', 'paid', 'overdue', 'cancelled'].map(s => (
                    <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1 min-w-48">
                <label className="block text-xs font-medium text-gray-700 mb-1">Search customer</label>
                <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  placeholder="Name..."
                  value={listFilters.search}
                  onChange={e => setListFilters({ ...listFilters, search: e.target.value })} />
              </div>
            </div>

            {listLoading ? (
              <div className="flex justify-center py-12"><Spinner size="lg" /></div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200 text-sm text-gray-700">
                        <th className="text-left py-3 px-4 font-semibold">Inv #</th>
                        <th className="text-left py-3 px-4 font-semibold">Customer</th>
                        <th className="text-left py-3 px-4 font-semibold">Issue Date</th>
                        <th className="text-left py-3 px-4 font-semibold">Due Date</th>
                        <th className="text-right py-3 px-4 font-semibold">Total</th>
                        <th className="text-left py-3 px-4 font-semibold">Status</th>
                        <th className="text-left py-3 px-4 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map(inv => (
                        <tr key={inv.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 font-mono text-sm">{inv.invoice_number}</td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-sm">{inv.customer_name}</p>
                            {inv.customer_email && <p className="text-xs text-gray-500">{inv.customer_email}</p>}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-600">{inv.issue_date}</td>
                          <td className="py-3 px-4 text-sm text-gray-600">{inv.due_date || '—'}</td>
                          <td className="py-3 px-4 text-sm font-semibold text-right">
                            ${parseFloat(inv.total_amount || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant={STATUS_BADGE[inv.status] || 'default'} size="sm">
                              {inv.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" onClick={() => handleView(inv.id)}>
                                <Eye className="w-4 h-4" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => handleDownloadPdf(inv.id, inv.invoice_number)}>
                                <Download className="w-4 h-4" />
                              </Button>
                              {['draft', 'viewed'].includes(inv.status) && (
                                <Button size="sm" variant="ghost" onClick={() => handleSend(inv.id)}>
                                  <Send className="w-4 h-4" />
                                </Button>
                              )}
                              {['sent', 'viewed', 'overdue'].includes(inv.status) && (
                                <Button size="sm" variant="success" onClick={() => handleMarkPaid(inv.id)}>
                                  <DollarSign className="w-4 h-4" />
                                </Button>
                              )}
                              {inv.status === 'draft' && (
                                <Button size="sm" variant="danger" onClick={() => handleDelete(inv.id)}>
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {invoices.length === 0 && (
                  <div className="text-center py-12 text-gray-500">
                    <FileText className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                    <p>No customer invoices found</p>
                    <Button className="mt-4" onClick={() => setActiveTab('create')}>
                      <Plus className="w-4 h-4 mr-2" />Create Invoice
                    </Button>
                  </div>
                )}
              </>
            )}
          </Card.Content>
        </Card>
      )}

      {/* Detail modal */}
      <Modal isOpen={showModal} onClose={() => setShowModal(false)}
        title={selectedInvoice ? `Invoice ${selectedInvoice.invoice_number}` : ''}
        size="lg">
        {selectedInvoice && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-gray-500">Customer</p>
                <p className="font-semibold">{selectedInvoice.customer_name}</p>
                {selectedInvoice.customer_email && <p className="text-gray-600">{selectedInvoice.customer_email}</p>}
              </div>
              <div>
                <p className="text-xs text-gray-500">Status</p>
                <Badge variant={STATUS_BADGE[selectedInvoice.status] || 'default'} size="sm">
                  {selectedInvoice.status}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-gray-500">Issue / Due</p>
                <p>{selectedInvoice.issue_date} / {selectedInvoice.due_date || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Total</p>
                <p className="font-semibold">${parseFloat(selectedInvoice.total_amount || 0).toFixed(2)}</p>
              </div>
            </div>

            {selectedInvoice.items?.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 px-3">Description</th>
                      <th className="text-right py-2 px-3">Qty</th>
                      <th className="text-right py-2 px-3">Unit</th>
                      <th className="text-right py-2 px-3">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedInvoice.items.map((it, i) => (
                      <tr key={i} className="border-b border-gray-100">
                        <td className="py-2 px-3">{it.description}</td>
                        <td className="py-2 px-3 text-right">{it.quantity}</td>
                        <td className="py-2 px-3 text-right">${parseFloat(it.unit_price || 0).toFixed(2)}</td>
                        <td className="py-2 px-3 text-right font-medium">${parseFloat(it.line_total || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-gray-200 text-sm">
                    <tr>
                      <td colSpan={3} className="py-2 px-3 text-right text-gray-600">Subtotal</td>
                      <td className="py-2 px-3 text-right">${parseFloat(selectedInvoice.subtotal || 0).toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="py-2 px-3 text-right text-gray-600">GST ({selectedInvoice.tax_rate}%)</td>
                      <td className="py-2 px-3 text-right">${parseFloat(selectedInvoice.tax_amount || 0).toFixed(2)}</td>
                    </tr>
                    <tr className="font-semibold">
                      <td colSpan={3} className="py-2 px-3 text-right">Total</td>
                      <td className="py-2 px-3 text-right">${parseFloat(selectedInvoice.total_amount || 0).toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {selectedInvoice.notes && (
              <div className="bg-gray-50 p-3 rounded text-sm">
                <p className="text-xs text-gray-500 mb-1">Notes</p>
                <p>{selectedInvoice.notes}</p>
              </div>
            )}

            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowModal(false)}>Close</Button>
              <Button variant="ghost" onClick={() => handleDownloadPdf(selectedInvoice.id, selectedInvoice.invoice_number)}>
                <Download className="w-4 h-4 mr-2" />PDF
              </Button>
              {['draft', 'viewed'].includes(selectedInvoice.status) && (
                <Button onClick={() => { handleSend(selectedInvoice.id); setShowModal(false); }}>
                  <Send className="w-4 h-4 mr-2" />Send
                </Button>
              )}
              {['sent', 'viewed', 'overdue'].includes(selectedInvoice.status) && (
                <Button variant="success" onClick={() => handleMarkPaid(selectedInvoice.id)}>
                  <CheckCircle className="w-4 h-4 mr-2" />Mark Paid
                </Button>
              )}
            </Modal.Footer>
          </div>
        )}
      </Modal>
    </div>
  );
}
