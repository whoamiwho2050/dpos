import React, { useState, useEffect } from 'react';
import axios from 'axios';
import socket from '../socket';
import {
  Upload, FileText, CheckCircle, AlertCircle, Loader, History,
  Download, Trash2, Eye, X, Edit2, Save, ShieldAlert
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { API_BASE_URL } from '../config';
import { useAuth } from '../contexts/AuthContext';

function OcrConfidenceBadge({ value }) {
  if (value == null) return null;
  const pct = (value * 100).toFixed(1);
  if (value > 0.8) return <span className="text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded">OCR {pct}% ✓</span>;
  if (value > 0.6) return <span className="text-xs font-semibold text-yellow-700 bg-yellow-100 px-2 py-0.5 rounded">OCR {pct}% ~</span>;
  return <span className="text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded">OCR {pct}% !</span>;
}

function ApprovalBadge({ status }) {
  if (!status || status === 'not_required') return null;
  const map = {
    pending_approval: ['warning', 'Awaiting Approval'],
    approved: ['success', 'Approved'],
    rejected: ['danger', 'Approval Rejected'],
  };
  const [variant, label] = map[status] || ['default', status];
  return <Badge variant={variant} size="sm"><ShieldAlert className="w-3 h-3 inline mr-1" />{label}</Badge>;
}

function InvoiceUpload() {
  const { permissions } = useAuth();
  const canApprove = permissions.includes('invoices.approve');

  const [activeTab, setActiveTab] = useState('upload');
  // Multi-file upload state
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [bulkResults, setBulkResults] = useState(null); // array of per-file results
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [stockItems, setStockItems] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');

  // History state
  const [invoices, setInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoiceFilters, setInvoiceFilters] = useState({
    status: '', startDate: '', endDate: '', invoiceNumber: '', approvalStatus: ''
  });

  // Detail modal
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [amendMode, setAmendMode] = useState(false);
  const [amendItems, setAmendItems] = useState([]);
  const [amendSaving, setAmendSaving] = useState(false);

  useEffect(() => {
    axios.get(`${API_BASE_URL}/stock`).then(r => setStockItems(r.data)).catch(() => {});
    axios.get(`${API_BASE_URL}/suppliers`).then(r => setSuppliers(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab === 'history') loadInvoices();
  }, [activeTab, invoiceFilters]);

  const loadInvoices = async () => {
    setInvoicesLoading(true);
    try {
      const params = { limit: 100 };
      if (invoiceFilters.status) params.status = invoiceFilters.status;
      if (invoiceFilters.startDate) params.startDate = invoiceFilters.startDate;
      if (invoiceFilters.endDate) params.endDate = invoiceFilters.endDate;
      if (invoiceFilters.invoiceNumber) params.invoiceNumber = invoiceFilters.invoiceNumber;
      if (invoiceFilters.approvalStatus) params.approvalStatus = invoiceFilters.approvalStatus;
      const res = await axios.get(`${API_BASE_URL}/invoices`, { params });
      setInvoices(res.data);
    } catch {
      toast.error('Error loading invoice history');
    } finally {
      setInvoicesLoading(false);
    }
  };

  const handleFilesChange = (e) => {
    const selected = Array.from(e.target.files);
    const oversized = selected.filter(f => f.size > 10 * 1024 * 1024);
    if (oversized.length) { setError('Each file must be less than 10MB'); return; }
    setFiles(selected);
    setError(null);
    setBulkResults(null);
  };

  const handleUpload = async () => {
    if (!files.length) { setError('Please select at least one file'); return; }
    setUploading(true);
    setError(null);
    setSuccess(null);
    const formData = new FormData();
    files.forEach(f => formData.append('invoices', f));
    if (selectedSupplierId) formData.append('supplier_id', selectedSupplierId);
    try {
      const { data } = await axios.post(`${API_BASE_URL}/invoices/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const results = data.results || [data]; // backward-compat single response
      setBulkResults(results);
      const ok = results.filter(r => !r.error).length;
      setSuccess(`${ok} of ${results.length} invoice(s) processed.`);
      toast.success(`${ok} invoice(s) processed`);
      setFiles([]);
      const inp = document.getElementById('invoice-file');
      if (inp) inp.value = '';
    } catch (err) {
      const msg = err.response?.data?.error || err.message;
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmSingle = async (invoiceId) => {
    try {
      await axios.post(`${API_BASE_URL}/invoices/${invoiceId}/confirm`);
      toast.success('Inventory updated');
      setBulkResults(prev => prev.map(r => r.invoiceId === invoiceId ? { ...r, confirmed: true } : r));
      socket.emit('inventory:updated');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error confirming invoice');
    }
  };

  const handleViewInvoice = async (invoiceId) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/invoices/${invoiceId}`);
      setSelectedInvoice(res.data);
      setAmendMode(false);
      setAmendItems((res.data.items || []).map(it => ({ ...it })));
      setShowInvoiceModal(true);
    } catch {
      toast.error('Error loading invoice details');
    }
  };

  const handleDownloadInvoice = async (invoiceId, filename) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/invoices/${invoiceId}/download`, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(new Blob([response.data]));
      link.download = filename;
      link.click();
      toast.success('Downloaded');
    } catch {
      toast.error('Error downloading invoice');
    }
  };

  const handleDeleteInvoice = async (invoiceId) => {
    if (!window.confirm('Delete this invoice?')) return;
    try {
      await axios.delete(`${API_BASE_URL}/invoices/${invoiceId}`);
      toast.success('Invoice deleted');
      loadInvoices();
    } catch {
      toast.error('Error deleting invoice');
    }
  };

  const handleRejectInvoice = async (invoiceId) => {
    try {
      await axios.put(`${API_BASE_URL}/invoices/${invoiceId}/status`, { status: 'rejected' });
      toast.success('Invoice rejected');
      loadInvoices();
    } catch {
      toast.error('Error rejecting invoice');
    }
  };

  const handleApprove = async (invoiceId) => {
    try {
      await axios.post(`${API_BASE_URL}/invoices/${invoiceId}/approve`);
      toast.success('Invoice approved');
      loadInvoices();
      setShowInvoiceModal(false);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error approving');
    }
  };

  const handleRejectApproval = async (invoiceId) => {
    const notes = window.prompt('Reason for rejection (optional):');
    if (notes === null) return; // cancelled
    try {
      await axios.post(`${API_BASE_URL}/invoices/${invoiceId}/reject-approval`, { notes });
      toast.success('Approval rejected');
      loadInvoices();
      setShowInvoiceModal(false);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error');
    }
  };

  const handleSaveAmendment = async () => {
    if (!selectedInvoice) return;
    setAmendSaving(true);
    try {
      await axios.put(`${API_BASE_URL}/invoices/${selectedInvoice.id}/items`, { items: amendItems });
      toast.success('Items saved. Invoice reset to pending.');
      setAmendMode(false);
      handleViewInvoice(selectedInvoice.id);
      loadInvoices();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Error saving');
    } finally {
      setAmendSaving(false);
    }
  };

  const getStatusBadge = (status) => ({
    pending: 'warning', confirmed: 'success', rejected: 'danger'
  })[status] || 'default';

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <Card>
        <Card.Content className="p-0">
          <div className="flex border-b border-gray-200">
            {['upload', 'history'].map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`flex-1 px-6 py-4 font-medium text-sm transition-colors ${
                  activeTab === tab
                    ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                {tab === 'upload' ? <><Upload className="w-4 h-4 inline mr-2" />Upload Invoice</> : <><History className="w-4 h-4 inline mr-2" />Invoice History</>}
              </button>
            ))}
          </div>
        </Card.Content>
      </Card>

      {activeTab === 'upload' && (
        <>
          <Card>
            <Card.Header><Card.Title>Invoice Upload & Inventory Update</Card.Title></Card.Header>
            <Card.Content>
              <p className="text-gray-600 mb-6">
                Upload one or more invoices (PDF or image). OCR extracts items and matches them to stock automatically.
              </p>

              {error && (
                <div className="p-4 bg-red-50 border-2 border-red-200 rounded-lg text-red-700 mb-4 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" /><span>{error}</span>
                </div>
              )}
              {success && (
                <div className="p-4 bg-green-50 border-2 border-green-200 rounded-lg text-green-700 mb-4 flex items-center gap-2">
                  <CheckCircle className="w-5 h-5" /><span>{success}</span>
                </div>
              )}

              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Select Invoice Files (up to 10)</label>
                <input
                  id="invoice-file"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  multiple
                  onChange={handleFilesChange}
                  className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-2 file:border-primary-600 file:text-primary-600 file:bg-white file:cursor-pointer hover:file:bg-primary-50"
                />
                <p className="text-xs text-gray-500 mt-2">PDF, JPEG, PNG — Max 10MB each</p>
                {files.length > 0 && (
                  <ul className="mt-2 text-xs text-gray-600 space-y-0.5">
                    {files.map((f, i) => <li key={i}>• {f.name} ({(f.size / 1024).toFixed(0)} KB)</li>)}
                  </ul>
                )}
              </div>

              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Supplier (Optional)</label>
                <select value={selectedSupplierId} onChange={e => setSelectedSupplierId(e.target.value)}
                  className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500">
                  <option value="">Select a supplier...</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>

              <Button onClick={handleUpload} disabled={!files.length || uploading} className="w-full">
                {uploading ? <><Loader className="w-4 h-4 mr-2 animate-spin" />Processing...</> : <><Upload className="w-4 h-4 mr-2" />Upload & Process</>}
              </Button>

              {/* Bulk results */}
              {bulkResults && (
                <div className="mt-6 space-y-4">
                  {bulkResults.map((result, idx) => (
                    <div key={idx} className={`border-2 rounded-lg p-4 ${result.error ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-gray-50'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <p className="font-medium text-sm text-gray-800">{result.originalName || `File ${idx + 1}`}</p>
                        <div className="flex items-center gap-2">
                          {result.ocrConfidence != null && <OcrConfidenceBadge value={result.ocrConfidence} />}
                          {result.approvalStatus && result.approvalStatus !== 'not_required' && (
                            <ApprovalBadge status={result.approvalStatus} />
                          )}
                          {result.isDuplicate && <Badge variant="warning" size="sm">Possible Duplicate</Badge>}
                        </div>
                      </div>

                      {result.error ? (
                        <p className="text-sm text-red-700">{result.error}</p>
                      ) : (
                        <>
                          <div className="text-xs text-gray-600 flex flex-wrap gap-4 mb-3">
                            {result.invoiceNumber && <span><strong>Inv #:</strong> {result.invoiceNumber}</span>}
                            {result.extractedAmount != null && <span><strong>Amount:</strong> ${result.extractedAmount?.toFixed(2)}</span>}
                            {result.subtotal != null && <span><strong>Subtotal:</strong> ${result.subtotal?.toFixed(2)}</span>}
                            {result.taxAmount != null && <span><strong>GST:</strong> ${result.taxAmount?.toFixed(2)}</span>}
                            {result.extractedDate && <span><strong>Date:</strong> {result.extractedDate}</span>}
                            {result.items?.length > 0 && <span><strong>Items:</strong> {result.items.length} detected</span>}
                          </div>

                          {result.items?.length > 0 && (
                            <div className="overflow-x-auto mb-3">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-gray-200">
                                    <th className="text-left py-1 px-2">Item</th>
                                    <th className="text-left py-1 px-2">Qty</th>
                                    <th className="text-left py-1 px-2">Unit Price</th>
                                    <th className="text-left py-1 px-2">Match</th>
                                    <th className="text-left py-1 px-2">Method</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {result.items.map((it, i) => (
                                    <tr key={i} className="border-b border-gray-100">
                                      <td className="py-1 px-2">{it.raw_name}</td>
                                      <td className="py-1 px-2">{it.quantity}</td>
                                      <td className="py-1 px-2">{it.unit_price != null ? `$${it.unit_price.toFixed(2)}` : '—'}</td>
                                      <td className="py-1 px-2">
                                        <Badge variant={it.matched_stock_id ? 'success' : 'warning'} size="sm">
                                          {it.matched_stock_id ? 'Matched' : 'Unmatched'}
                                        </Badge>
                                      </td>
                                      <td className="py-1 px-2 text-gray-500">{it.match_method || '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {result.approvalStatus === 'pending_approval' ? (
                            <p className="text-sm text-orange-700 font-medium">
                              <ShieldAlert className="w-4 h-4 inline mr-1" />
                              Invoice exceeds approval threshold. A manager must approve before confirming.
                            </p>
                          ) : !result.confirmed && (
                            <Button size="sm" variant="success" onClick={() => handleConfirmSingle(result.invoiceId)}>
                              <CheckCircle className="w-4 h-4 mr-1" />Confirm & Update Inventory
                            </Button>
                          )}
                          {result.confirmed && (
                            <p className="text-sm text-green-700 font-semibold"><CheckCircle className="w-4 h-4 inline mr-1" />Inventory updated</p>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card.Content>
          </Card>
        </>
      )}

      {activeTab === 'history' && (
        <Card>
          <Card.Header><Card.Title>Invoice History</Card.Title></Card.Header>
          <Card.Content>
            {/* Filters */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-6 p-4 bg-gray-50 rounded-lg">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
                <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  value={invoiceFilters.status}
                  onChange={e => setInvoiceFilters({ ...invoiceFilters, status: e.target.value })}>
                  <option value="">All</option>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Approval</label>
                <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  value={invoiceFilters.approvalStatus}
                  onChange={e => setInvoiceFilters({ ...invoiceFilters, approvalStatus: e.target.value })}>
                  <option value="">All</option>
                  <option value="not_required">Not Required</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Invoice #</label>
                <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  placeholder="INV-123"
                  value={invoiceFilters.invoiceNumber}
                  onChange={e => setInvoiceFilters({ ...invoiceFilters, invoiceNumber: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Start Date</label>
                <input type="date" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  value={invoiceFilters.startDate}
                  onChange={e => setInvoiceFilters({ ...invoiceFilters, startDate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">End Date</label>
                <input type="date" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                  value={invoiceFilters.endDate}
                  onChange={e => setInvoiceFilters({ ...invoiceFilters, endDate: e.target.value })} />
              </div>
            </div>

            {invoicesLoading ? (
              <div className="flex items-center justify-center py-12"><Spinner size="lg" /></div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Inv #</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">File</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Status</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Approval</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Total</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">OCR</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map(invoice => (
                        <tr key={invoice.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {new Date(invoice.processed_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 text-sm font-mono">{invoice.invoice_number || '—'}</td>
                          <td className="py-3 px-4 font-medium text-sm">{invoice.original_name || invoice.filename}</td>
                          <td className="py-3 px-4">
                            <Badge variant={getStatusBadge(invoice.status)} size="sm">{invoice.status}</Badge>
                          </td>
                          <td className="py-3 px-4">
                            <ApprovalBadge status={invoice.approval_status} />
                            {(!invoice.approval_status || invoice.approval_status === 'not_required') && <span className="text-xs text-gray-400">—</span>}
                          </td>
                          <td className="py-3 px-4 text-sm">
                            {invoice.total_amount ? `$${parseFloat(invoice.total_amount).toFixed(2)}` : '—'}
                          </td>
                          <td className="py-3 px-4">
                            <OcrConfidenceBadge value={invoice.ocr_confidence} />
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" onClick={() => handleViewInvoice(invoice.id)}>
                                <Eye className="w-4 h-4" />
                              </Button>
                              <Button size="sm" variant="ghost"
                                onClick={() => handleDownloadInvoice(invoice.id, invoice.original_name || invoice.filename)}>
                                <Download className="w-4 h-4" />
                              </Button>
                              {invoice.status === 'pending' && (
                                <Button size="sm" variant="danger" onClick={() => handleRejectInvoice(invoice.id)}>
                                  <X className="w-4 h-4" />
                                </Button>
                              )}
                              {canApprove && invoice.approval_status === 'pending_approval' && (
                                <>
                                  <Button size="sm" variant="success" onClick={() => handleApprove(invoice.id)}>
                                    <CheckCircle className="w-4 h-4" />
                                  </Button>
                                  <Button size="sm" variant="danger" onClick={() => handleRejectApproval(invoice.id)}>
                                    <ShieldAlert className="w-4 h-4" />
                                  </Button>
                                </>
                              )}
                              <Button size="sm" variant="danger" onClick={() => handleDeleteInvoice(invoice.id)}>
                                <Trash2 className="w-4 h-4" />
                              </Button>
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
                    <p>No invoices found</p>
                  </div>
                )}
              </>
            )}
          </Card.Content>
        </Card>
      )}

      {/* Invoice Detail Modal */}
      <Modal
        isOpen={showInvoiceModal}
        onClose={() => { setShowInvoiceModal(false); setAmendMode(false); }}
        title={`Invoice: ${selectedInvoice?.invoice_number || selectedInvoice?.original_name || ''}`}
        size="xl"
      >
        {selectedInvoice && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-gray-600 mb-1">Status</p>
                <Badge variant={getStatusBadge(selectedInvoice.status)} size="sm">{selectedInvoice.status}</Badge>
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">Approval</p>
                <ApprovalBadge status={selectedInvoice.approval_status} />
                {(!selectedInvoice.approval_status || selectedInvoice.approval_status === 'not_required') && <span className="text-xs text-gray-400">Not required</span>}
              </div>
              <div>
                <p className="text-xs text-gray-600 mb-1">OCR Confidence</p>
                <OcrConfidenceBadge value={selectedInvoice.ocr_confidence} />
                {selectedInvoice.ocr_confidence == null && <span className="text-xs text-gray-400">PDF</span>}
              </div>
              {selectedInvoice.invoice_number && (
                <div>
                  <p className="text-xs text-gray-600 mb-1">Invoice Number</p>
                  <p className="text-sm font-mono font-semibold">{selectedInvoice.invoice_number}</p>
                </div>
              )}
              {selectedInvoice.total_amount != null && (
                <div>
                  <p className="text-xs text-gray-600 mb-1">Total</p>
                  <p className="text-sm font-semibold">${parseFloat(selectedInvoice.total_amount).toFixed(2)}</p>
                </div>
              )}
              {selectedInvoice.subtotal != null && (
                <div>
                  <p className="text-xs text-gray-600 mb-1">Subtotal / GST</p>
                  <p className="text-sm">${parseFloat(selectedInvoice.subtotal).toFixed(2)} / ${parseFloat(selectedInvoice.tax_amount || 0).toFixed(2)}</p>
                </div>
              )}
            </div>

            {/* Approval actions */}
            {canApprove && selectedInvoice.approval_status === 'pending_approval' && (
              <div className="flex gap-3 p-3 bg-orange-50 border border-orange-200 rounded-lg">
                <p className="text-sm text-orange-800 flex-1">This invoice requires approval before confirming.</p>
                <Button size="sm" variant="success" onClick={() => handleApprove(selectedInvoice.id)}>Approve</Button>
                <Button size="sm" variant="danger" onClick={() => handleRejectApproval(selectedInvoice.id)}>Reject</Button>
              </div>
            )}

            {/* Line items */}
            {(selectedInvoice.items?.length > 0 || amendMode) && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-gray-800">Line Items</p>
                  {selectedInvoice.status !== 'rejected' && !amendMode && (
                    <Button size="sm" variant="ghost" onClick={() => setAmendMode(true)}>
                      <Edit2 className="w-3 h-3 mr-1" />Amend
                    </Button>
                  )}
                </div>

                {amendMode ? (
                  <div className="space-y-2">
                    {amendItems.map((it, i) => (
                      <div key={i} className="grid grid-cols-3 gap-2 items-center text-sm">
                        <span className="font-medium">{it.raw_name}</span>
                        <input type="number" min="0" step="0.01"
                          className="px-2 py-1 border border-gray-300 rounded text-sm"
                          value={it.quantity}
                          onChange={e => {
                            const updated = [...amendItems];
                            updated[i] = { ...updated[i], quantity: parseFloat(e.target.value) || 0 };
                            setAmendItems(updated);
                          }} />
                        <select className="px-2 py-1 border border-gray-300 rounded text-sm"
                          value={it.matched_stock_id || ''}
                          onChange={e => {
                            const updated = [...amendItems];
                            updated[i] = { ...updated[i], matched_stock_id: e.target.value ? parseInt(e.target.value) : null };
                            setAmendItems(updated);
                          }}>
                          <option value="">— No match —</option>
                          {stockItems.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                    ))}
                    <div className="flex gap-2 mt-3">
                      <Button size="sm" variant="success" onClick={handleSaveAmendment} disabled={amendSaving}>
                        {amendSaving ? <Loader className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3 mr-1" />}Save Changes
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setAmendMode(false)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-2 px-3">Item</th>
                          <th className="text-left py-2 px-3">Qty</th>
                          <th className="text-left py-2 px-3">Unit Price</th>
                          <th className="text-left py-2 px-3">Total</th>
                          <th className="text-left py-2 px-3">Match</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInvoice.items.map((it, i) => (
                          <tr key={i} className="border-b border-gray-100">
                            <td className="py-2 px-3">{it.raw_name}</td>
                            <td className="py-2 px-3">{it.quantity}</td>
                            <td className="py-2 px-3">{it.unit_price != null ? `$${parseFloat(it.unit_price).toFixed(2)}` : '—'}</td>
                            <td className="py-2 px-3">{it.line_total != null ? `$${parseFloat(it.line_total).toFixed(2)}` : '—'}</td>
                            <td className="py-2 px-3">
                              <Badge variant={it.matched_stock_id ? 'success' : 'warning'} size="sm">
                                {it.matched_stock_id ? `#${it.matched_stock_id}` : 'Unmatched'}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <Modal.Footer>
              <Button variant="secondary" onClick={() => { setShowInvoiceModal(false); setAmendMode(false); }}>Close</Button>
              {selectedInvoice.file_path && (
                <Button onClick={() => handleDownloadInvoice(selectedInvoice.id, selectedInvoice.original_name || selectedInvoice.filename)}>
                  <Download className="w-4 h-4 mr-2" />Download
                </Button>
              )}
            </Modal.Footer>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default InvoiceUpload;
