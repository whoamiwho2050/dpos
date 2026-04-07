import React, { useState, useCallback } from 'react';
import { varianceAPI } from '../api';
import { TrendingDown, Download, AlertTriangle } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import { toast } from 'react-hot-toast';

export default function FoodCostVariance() {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await varianceAPI.get({ startDate, endDate });
      setData(res.data);
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to load report'); }
    finally { setLoading(false); }
  }, [startDate, endDate]);

  const exportCsv = () => {
    if (!data?.items?.length) return;
    const headers = ['Stock Item', 'Unit', 'Theoretical', 'Actual', 'Waste', 'Variance', 'Variance %', 'Cost Impact ($)'];
    const rows = data.items.map(i => [i.stock_name, i.unit, i.theoretical_usage, i.actual_usage, i.waste_logged, i.variance, i.variance_pct, i.cost_impact]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `food-cost-variance-${startDate}-${endDate}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const varianceColor = (pct) => {
    const abs = Math.abs(pct);
    if (abs <= 5) return 'text-green-600';
    if (abs <= 15) return 'text-amber-600';
    return 'text-red-600';
  };

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <TrendingDown className="w-7 h-7 text-red-500" />
          <h1 className="text-2xl font-bold text-gray-900">Food Cost Variance</h1>
        </div>
      </div>

      {/* Date range + run */}
      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">From</label>
            <input type="date" className="border border-gray-200 rounded px-2 py-1 text-sm" value={startDate} onChange={e => setStartDate(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">To</label>
            <input type="date" className="border border-gray-200 rounded px-2 py-1 text-sm" value={endDate} onChange={e => setEndDate(e.target.value)} />
          </div>
          <Button onClick={loadReport} disabled={loading}>{loading ? 'Loading...' : 'Run Report'}</Button>
          {data?.items?.length > 0 && (
            <Button variant="secondary" onClick={exportCsv} className="flex items-center gap-2">
              <Download className="w-4 h-4" /> Export CSV
            </Button>
          )}
        </div>
      </Card>

      {!data ? (
        <Card>
          <div className="text-center py-12 text-gray-400">
            <TrendingDown className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>Select a date range and click "Run Report" to see variance analysis.</p>
            <p className="text-sm mt-1">Compares theoretical usage (from recipes sold) vs actual usage (stock transactions + waste).</p>
          </div>
        </Card>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <Card className="text-center">
              <div className="text-2xl font-bold text-gray-900">${data.summary.theoretical_cost.toFixed(2)}</div>
              <div className="text-sm text-gray-500">Theoretical Cost</div>
              <div className="text-xs text-gray-400">What should have been used</div>
            </Card>
            <Card className="text-center">
              <div className="text-2xl font-bold text-blue-700">${data.summary.actual_cost.toFixed(2)}</div>
              <div className="text-sm text-gray-500">Actual Cost</div>
              <div className="text-xs text-gray-400">What was actually consumed</div>
            </Card>
            <Card className={`text-center ${data.summary.variance_cost > 0 ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'}`}>
              <div className={`text-2xl font-bold ${data.summary.variance_cost > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {data.summary.variance_cost > 0 ? '+' : ''}${data.summary.variance_cost.toFixed(2)}
              </div>
              <div className="text-sm text-gray-500">Variance</div>
              <div className="text-xs text-gray-400">{data.summary.variance_cost > 0 ? 'Over-used' : 'Under budget'}</div>
            </Card>
          </div>

          {/* Detail table */}
          {data.items.length === 0 ? (
            <Card><div className="text-center py-8 text-gray-400">No data for this period. Ensure orders were placed and prep was completed.</div></Card>
          ) : (
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left pb-3 text-xs font-medium text-gray-500">Stock Item</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Unit</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Theoretical</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Actual</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Waste</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Variance</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Var %</th>
                      <th className="text-right pb-3 text-xs font-medium text-gray-500">Cost Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.items.sort((a, b) => Math.abs(b.cost_impact) - Math.abs(a.cost_impact)).map((item, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="py-2 font-medium text-gray-900 flex items-center gap-1">
                          {Math.abs(item.variance_pct) > 15 && <AlertTriangle className="w-3.5 h-3.5 text-red-500" />}
                          {item.stock_name}
                        </td>
                        <td className="py-2 text-right text-gray-500">{item.unit}</td>
                        <td className="py-2 text-right">{item.theoretical_usage}</td>
                        <td className="py-2 text-right">{item.actual_usage}</td>
                        <td className="py-2 text-right text-orange-600">{item.waste_logged || 0}</td>
                        <td className={`py-2 text-right font-medium ${varianceColor(item.variance_pct)}`}>
                          {item.variance > 0 ? '+' : ''}{item.variance}
                        </td>
                        <td className={`py-2 text-right font-bold ${varianceColor(item.variance_pct)}`}>
                          {item.variance_pct > 0 ? '+' : ''}{item.variance_pct}%
                        </td>
                        <td className={`py-2 text-right font-semibold ${item.cost_impact > 0 ? 'text-red-600' : 'text-green-600'}`}>
                          {item.cost_impact > 0 ? '+' : ''}${item.cost_impact.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex gap-4 text-xs text-gray-400">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" /> Within 5%</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> 5-15%</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> Over 15%</span>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
