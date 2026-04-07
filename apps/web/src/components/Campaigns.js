import React, { useState, useEffect } from 'react';
import { campaignsAPI, segmentsAPI } from '../api';
import { Mail, Send, Plus, Calendar, Users, Clock } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

function Campaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [segments, setSegments] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showSegment, setShowSegment] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'email', segment_id: '', subject: '', body: '' });
  const [segForm, setSegForm] = useState({ name: '', criteria_json: {} });

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      const [campRes, segRes] = await Promise.all([campaignsAPI.getAll(), segmentsAPI.getAll()]);
      setCampaigns(campRes.data || []);
      setSegments(segRes.data || []);
    } catch { toast.error('Failed to load data'); }
  };

  const handleCreate = async () => {
    if (!form.name || !form.subject) { toast.error('Name and subject required'); return; }
    try {
      await campaignsAPI.create(form);
      toast.success('Campaign created');
      setShowCreate(false);
      setForm({ name: '', type: 'email', segment_id: '', subject: '', body: '' });
      loadData();
    } catch { toast.error('Failed'); }
  };

  const handleSend = async (id) => {
    if (!window.confirm('Send this campaign?')) return;
    try {
      await campaignsAPI.send(id);
      toast.success('Campaign sent');
      loadData();
    } catch { toast.error('Failed'); }
  };

  const handleCreateSegment = async () => {
    if (!segForm.name) { toast.error('Segment name required'); return; }
    try {
      await segmentsAPI.create(segForm);
      toast.success('Segment created');
      setShowSegment(false);
      setSegForm({ name: '', criteria_json: {} });
      loadData();
    } catch { toast.error('Failed'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Mail size={24} />Campaigns & Marketing</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowSegment(true)}><Users size={16} className="mr-1" />Segments</Button>
          <Button onClick={() => setShowCreate(true)}><Plus size={16} className="mr-1" />New Campaign</Button>
        </div>
      </div>

      {/* Segments Overview */}
      {segments.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {segments.map(s => (
            <span key={s.id} className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm font-medium border border-blue-200">
              <Users size={12} className="inline mr-1" />{s.name}
            </span>
          ))}
        </div>
      )}

      {/* Campaigns List */}
      <div className="space-y-3">
        {campaigns.length === 0 ? (
          <Card>
            <Card.Content>
              <div className="text-center py-8 text-gray-500">
                <Mail size={40} className="mx-auto mb-2 text-gray-300" />
                <p>No campaigns yet. Create one to engage your customers.</p>
              </div>
            </Card.Content>
          </Card>
        ) : campaigns.map(c => (
          <Card key={c.id}>
            <Card.Content>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-gray-900">{c.name}</h3>
                  <p className="text-sm text-gray-600">{c.subject}</p>
                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Mail size={10} />{c.type}</span>
                    {c.segment_name && <span className="flex items-center gap-1"><Users size={10} />{c.segment_name}</span>}
                    <span className="flex items-center gap-1"><Clock size={10} />{new Date(c.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === 'sent' ? 'success' : c.status === 'draft' ? 'warning' : 'default'} size="sm">{c.status}</Badge>
                  {c.status === 'draft' && (
                    <Button size="sm" onClick={() => handleSend(c.id)}><Send size={12} className="mr-1" />Send</Button>
                  )}
                </div>
              </div>
            </Card.Content>
          </Card>
        ))}
      </div>

      {/* Create Campaign Modal */}
      {showCreate && (
        <Modal isOpen={true} onClose={() => setShowCreate(false)} title="Create Campaign">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Campaign Name</label>
              <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="e.g. Weekend Special Promo" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Type</label>
                <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm">
                  <option value="email">Email</option>
                  <option value="sms">SMS</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Target Segment</label>
                <select value={form.segment_id} onChange={e => setForm({ ...form, segment_id: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm">
                  <option value="">All Customers</option>
                  {segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Subject</label>
              <input type="text" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="Email subject line" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Content</label>
              <textarea value={form.body} onChange={e => setForm({ ...form, body: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" rows={5} placeholder="Campaign content..." />
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={handleCreate}>Create Campaign</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}

      {/* Create Segment Modal */}
      {showSegment && (
        <Modal isOpen={true} onClose={() => setShowSegment(false)} title="Create Customer Segment">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Segment Name</label>
              <input type="text" value={segForm.name} onChange={e => setSegForm({ ...segForm, name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="e.g. VIP Customers, Dormant Users" />
            </div>
            <p className="text-xs text-gray-500">Segments help you target specific customer groups for campaigns. Examples: VIP (top spenders), Regular (3+ orders/month), Dormant (no order 60+ days).</p>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowSegment(false)}>Cancel</Button>
              <Button onClick={handleCreateSegment}>Create Segment</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default Campaigns;
