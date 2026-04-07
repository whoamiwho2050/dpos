import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { Database, Download, Upload, FileJson, AlertTriangle, CheckCircle } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';
import { API_BASE_URL } from '../config';

function BackupRestore() {
  const { user } = useAuth();
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadBackups();
    }
  }, [user]);

  const loadBackups = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/backup/list`);
      setBackups(res.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading backups:', error);
      setLoading(false);
    }
  };

  const createBackup = async () => {
    if (!window.confirm('Create a new backup of the database? This will save the current state.')) {
      return;
    }

    setCreating(true);
    setMessage(null);

    try {
      const res = await axios.post(`${API_BASE_URL}/backup/create`);
      const msg = `Backup created: ${res.data.filename}`;
      setMessage({ type: 'success', text: msg });
      toast.success(msg);
      loadBackups();
    } catch (error) {
      const errorMsg = error.response?.data?.error || 'Error creating backup';
      setMessage({ type: 'error', text: errorMsg });
      toast.error(errorMsg);
    } finally {
      setCreating(false);
    }
  };

  const restoreBackup = async (filename) => {
    if (!window.confirm(`WARNING: This will replace the current database with the backup "${filename}". This action cannot be undone. Continue?`)) {
      return;
    }

    if (!window.confirm('Are you absolutely sure? This will overwrite all current data!')) {
      return;
    }

    setRestoring(true);
    setMessage(null);

    try {
      const res = await axios.post(`${API_BASE_URL}/backup/restore`, { filename });
      const msg = `Database restored from ${res.data.restored_from}. Please refresh the page.`;
      setMessage({ type: 'success', text: msg });
      toast.success('Database restored successfully. Refreshing...');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (error) {
      const errorMsg = error.response?.data?.error || 'Error restoring backup';
      setMessage({ type: 'error', text: errorMsg });
      toast.error(errorMsg);
      setRestoring(false);
    }
  };

  const downloadBackup = async (filename) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/backup/download/${filename}`, {
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'application/octet-stream' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      toast.success('Backup downloaded successfully');
    } catch (error) {
      toast.error('Error downloading backup: ' + (error.response?.data?.error || error.message));
    }
  };

  const exportAllData = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/export/all`, {
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(blob);
      link.download = `backup-${new Date().toISOString().split('T')[0]}.json`;
      link.click();
      toast.success('Data exported successfully');
    } catch (error) {
      toast.error('Error exporting data: ' + (error.response?.data?.error || error.message));
    }
  };

  if (user?.role !== 'admin') {
    return (
      <Card>
        <Card.Content>
          <div className="p-4 bg-red-50 border-2 border-red-200 rounded-lg text-red-700">
            <h3 className="font-semibold mb-2">Access Denied</h3>
            <p>Only administrators can access backup and restore functions.</p>
          </div>
        </Card.Content>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  const formatSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <Card.Title>Backup & Restore</Card.Title>
        </Card.Header>
        <Card.Content>
          {message && (
            <div className={`p-4 rounded-lg mb-6 flex items-center gap-2 ${
              message.type === 'success'
                ? 'bg-green-50 border-2 border-green-200 text-green-700'
                : 'bg-red-50 border-2 border-red-200 text-red-700'
            }`}>
              {message.type === 'success' ? (
                <CheckCircle className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <Card className="bg-gray-50">
              <Card.Content>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-lg bg-primary-100 flex items-center justify-center">
                    <Database className="w-6 h-6 text-primary-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">Create Backup</h3>
                    <p className="text-sm text-gray-600">Save current database state</p>
                  </div>
                </div>
                <p className="text-sm text-gray-600 mb-4">
                  Create a snapshot of the current database. This saves all your data at this moment.
                </p>
                <Button
                  onClick={createBackup}
                  disabled={creating}
                  className="w-full"
                >
                  {creating ? (
                    <>
                      <Spinner size="sm" className="mr-2" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Database className="w-4 h-4 mr-2" />
                      Create Backup
                    </>
                  )}
                </Button>
              </Card.Content>
            </Card>

            <Card className="bg-gray-50">
              <Card.Content>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-lg bg-primary-100 flex items-center justify-center">
                    <FileJson className="w-6 h-6 text-primary-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">Export Data</h3>
                    <p className="text-sm text-gray-600">Export as JSON file</p>
                  </div>
                </div>
                <p className="text-sm text-gray-600 mb-4">
                  Export all data as JSON file. Useful for data migration or analysis.
                </p>
                <Button
                  variant="secondary"
                  onClick={exportAllData}
                  className="w-full"
                >
                  <FileJson className="w-4 h-4 mr-2" />
                  Export All Data (JSON)
                </Button>
              </Card.Content>
            </Card>
          </div>

          <Card>
            <Card.Header>
              <Card.Title>Available Backups</Card.Title>
            </Card.Header>
            <Card.Content>
              {backups.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <Database className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <p>No backups available. Create your first backup to get started.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Filename</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Size</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Created</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backups.map((backup, idx) => (
                        <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 font-semibold">{backup.filename}</td>
                          <td className="py-3 px-4 text-gray-600">{formatSize(backup.size)}</td>
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {new Date(backup.created_at).toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => downloadBackup(backup.filename)}
                              >
                                <Download className="w-4 h-4 mr-1" />
                                Download
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => restoreBackup(backup.filename)}
                                disabled={restoring}
                              >
                                {restoring ? (
                                  <>
                                    <Spinner size="sm" className="mr-1" />
                                    Restoring...
                                  </>
                                ) : (
                                  <>
                                    <Upload className="w-4 h-4 mr-1" />
                                    Restore
                                  </>
                                )}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card.Content>
          </Card>

          <Card className="border-2 border-warning-300 bg-warning-50">
            <Card.Content>
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-warning-600 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-semibold text-warning-800 mb-2">Important Notes</h4>
                  <ul className="space-y-2 text-sm text-warning-800 list-disc list-inside">
                    <li>Backups are stored on the server. Download them regularly for off-site storage.</li>
                    <li>Restoring a backup will replace ALL current data with the backup data.</li>
                    <li>A backup of the current database is automatically created before restoring.</li>
                    <li>It's recommended to create backups before major changes or updates.</li>
                  </ul>
                </div>
              </div>
            </Card.Content>
          </Card>
        </Card.Content>
      </Card>
    </div>
  );
}

export default BackupRestore;
