import React, { useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { superAdminApi as api } from '../../api';

function AlertBanner({ alerts, onResolve }) {
  const [dismissed, setDismissed] = useState([]);

  const handleDismiss = async (alertId) => {
    try {
      await api.post(`/api/saas/health/alerts/${alertId}/resolve`);
      setDismissed(prev => [...prev, alertId]);
      if (onResolve) onResolve();
    } catch (error) {
      console.error('Error dismissing alert:', error);
    }
  };

  const visibleAlerts = alerts.filter(a => !dismissed.includes(a.id));

  if (visibleAlerts.length === 0) return null;

  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-4">
      <div className="flex items-start">
        <AlertCircle className="text-red-500 mr-3 flex-shrink-0 mt-0.5" size={20} />
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-red-800 mb-2">
            {visibleAlerts.length} Critical Alert{visibleAlerts.length > 1 ? 's' : ''}
          </h3>
          <div className="space-y-2">
            {visibleAlerts.slice(0, 3).map(alert => (
              <div key={alert.id} className="flex items-start justify-between">
                <div className="flex-1">
                  <p className="text-sm text-red-700 font-medium">{alert.title}</p>
                  {alert.message && (
                    <p className="text-xs text-red-600 mt-0.5">{alert.message}</p>
                  )}
                </div>
                <button
                  onClick={() => handleDismiss(alert.id)}
                  className="ml-4 text-red-400 hover:text-red-600"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          {visibleAlerts.length > 3 && (
            <p className="text-xs text-red-600 mt-2">
              +{visibleAlerts.length - 3} more
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default AlertBanner;
