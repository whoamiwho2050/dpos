import React, { useState, useEffect } from 'react';
import { apiKeysAPI, webhooksAPI } from '../api';
import { Key, Link2, Plus, Trash2, Copy, Shield, Activity } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

function APIManagement() {
  const [tab, setTab] = useState('keys');
  const [apiKeys, setApiKeys] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showWebhookModal, setShowWebhookModal] = useState(false);
  const [newKey, setNewKey] = useState(null);
  const [keyForm, setKeyForm] = useState({ name: '', rate_limit: 100 });
  const [webhookForm, setWebhookForm] = useState({ url: '', events: [] });

  const WEBHOOK_EVENTS = ['order.created', 'order.completed', 'payment.processed', 'stock.low', 'order.cancelled'];

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      const [keysRes, whRes] = await Promise.all([apiKeysAPI.getAll(), webhooksAPI.getAll()]);
      setApiKeys(keysRes.data || []);
      setWebhooks(whRes.data || []);
    } catch { toast.error('Failed to load'); }
  };

  const createKey = async () => {
    if (!keyForm.name) { toast.error('Key name required'); return; }
    try {
      const res = await apiKeysAPI.create(keyForm);
      setNewKey(res.data.api_key);
      toast.success('API key created');
      loadData();
    } catch { toast.error('Failed'); }
  };

  const deleteKey = async (id) => {
    if (!window.confirm('Delete this API key?')) return;
    try {
      await apiKeysAPI.delete(id);
      toast.success('Key deleted');
      loadData();
    } catch { toast.error('Failed'); }
  };

  const createWebhook = async () => {
    if (!webhookForm.url || webhookForm.events.length === 0) { toast.error('URL and events required'); return; }
    try {
      await webhooksAPI.create(webhookForm);
      toast.success('Webhook created');
      setShowWebhookModal(false);
      setWebhookForm({ url: '', events: [] });
      loadData();
    } catch { toast.error('Failed'); }
  };

  const deleteWebhook = async (id) => {
    if (!window.confirm('Delete this webhook?')) return;
    try {
      await webhooksAPI.delete(id);
      toast.success('Webhook deleted');
      loadData();
    } catch { toast.error('Failed'); }
  };

  const toggleEvent = (event) => {
    setWebhookForm(prev => ({
      ...prev,
      events: prev.events.includes(event) ? prev.events.filter(e => e !== event) : [...prev.events, event]
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Shield size={24} />API Management</h1>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {[{ id: 'keys', label: 'API Keys', icon: Key }, { id: 'webhooks', label: 'Webhooks', icon: Link2 }].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
              tab === t.id ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 border hover:bg-gray-50'
            }`}>
            <t.icon size={14} />{t.label}
          </button>
        ))}
      </div>

      {/* API Keys */}
      {tab === 'keys' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button onClick={() => { setShowKeyModal(true); setNewKey(null); }}><Plus size={14} className="mr-1" />Generate API Key</Button>
          </div>
          {apiKeys.length === 0 ? (
            <Card><Card.Content><p className="text-center text-gray-500 py-8">No API keys yet</p></Card.Content></Card>
          ) : apiKeys.map(k => (
            <Card key={k.id}>
              <Card.Content>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold">{k.name}</h3>
                    <div className="text-xs text-gray-500 mt-1">
                      <span>Rate limit: {k.rate_limit}/hr</span> &middot;
                      <span> Created: {new Date(k.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={k.is_active ? 'success' : 'danger'} size="sm">{k.is_active ? 'Active' : 'Inactive'}</Badge>
                    <button onClick={() => deleteKey(k.id)} className="p-1 text-red-400 hover:text-red-600"><Trash2 size={14} /></button>
                  </div>
                </div>
              </Card.Content>
            </Card>
          ))}
        </div>
      )}

      {/* Webhooks */}
      {tab === 'webhooks' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button onClick={() => setShowWebhookModal(true)}><Plus size={14} className="mr-1" />Add Webhook</Button>
          </div>
          {webhooks.length === 0 ? (
            <Card><Card.Content><p className="text-center text-gray-500 py-8">No webhooks configured</p></Card.Content></Card>
          ) : webhooks.map(w => (
            <Card key={w.id}>
              <Card.Content>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-mono text-sm">{w.url}</h3>
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {(JSON.parse(w.events || '[]')).map(e => (
                        <Badge key={e} variant="default" size="sm">{e}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={w.is_active ? 'success' : 'danger'} size="sm">{w.is_active ? 'Active' : 'Inactive'}</Badge>
                    <button onClick={() => deleteWebhook(w.id)} className="p-1 text-red-400 hover:text-red-600"><Trash2 size={14} /></button>
                  </div>
                </div>
              </Card.Content>
            </Card>
          ))}
        </div>
      )}

      {/* Create Key Modal */}
      {showKeyModal && (
        <Modal isOpen={true} onClose={() => setShowKeyModal(false)} title="Generate API Key">
          {newKey ? (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <p className="text-sm text-amber-800 font-medium mb-2">Save this key - it won't be shown again!</p>
                <div className="bg-white border rounded p-3 font-mono text-xs break-all">{newKey}</div>
                <button onClick={() => { navigator.clipboard.writeText(newKey); toast.success('Copied!'); }}
                  className="mt-2 flex items-center gap-1 text-sm text-primary-600 hover:underline"><Copy size={12} />Copy to clipboard</button>
              </div>
              <Button onClick={() => { setShowKeyModal(false); setNewKey(null); }}>Done</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Key Name</label>
                <input type="text" value={keyForm.name} onChange={e => setKeyForm({ ...keyForm, name: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="e.g. Online Ordering Integration" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Rate Limit (per hour)</label>
                <input type="number" value={keyForm.rate_limit} onChange={e => setKeyForm({ ...keyForm, rate_limit: parseInt(e.target.value) || 100 })}
                  className="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
              <Modal.Footer>
                <Button variant="secondary" onClick={() => setShowKeyModal(false)}>Cancel</Button>
                <Button onClick={createKey}>Generate Key</Button>
              </Modal.Footer>
            </div>
          )}
        </Modal>
      )}

      {/* Create Webhook Modal */}
      {showWebhookModal && (
        <Modal isOpen={true} onClose={() => setShowWebhookModal(false)} title="Add Webhook">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Webhook URL</label>
              <input type="url" value={webhookForm.url} onChange={e => setWebhookForm({ ...webhookForm, url: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="https://your-server.com/webhook" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Events</label>
              <div className="space-y-2">
                {WEBHOOK_EVENTS.map(event => (
                  <label key={event} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={webhookForm.events.includes(event)} onChange={() => toggleEvent(event)}
                      className="rounded border-gray-300" />
                    <span className="font-mono text-xs">{event}</span>
                  </label>
                ))}
              </div>
            </div>
            <Modal.Footer>
              <Button variant="secondary" onClick={() => setShowWebhookModal(false)}>Cancel</Button>
              <Button onClick={createWebhook}>Add Webhook</Button>
            </Modal.Footer>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default APIManagement;
