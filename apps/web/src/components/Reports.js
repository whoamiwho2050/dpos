import React, { useState } from 'react';
import { reportsAPI, accountingAPI } from '../api';
import {
  FileText, Download, BarChart3, Package, Users, CreditCard,
  DollarSign, Clock, AlertTriangle, PieChart, TrendingUp
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';

const TABS = [
  { id: 'sales', label: 'Sales', icon: BarChart3 },
  { id: 'tax', label: 'Tax/GST', icon: DollarSign },
  { id: 'product-mix', label: 'Product Mix', icon: PieChart },
  { id: 'hourly', label: 'Hourly Sales', icon: Clock },
  { id: 'void-waste', label: 'Void/Waste', icon: AlertTriangle },
  { id: 'profit-loss', label: 'Profit & Loss', icon: TrendingUp },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'accounting', label: 'Accounting', icon: FileText },
];

function Reports() {
  const [activeTab, setActiveTab] = useState('sales');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);

  const needsDates = ['sales', 'tax', 'product-mix', 'hourly', 'void-waste', 'profit-loss', 'payments', 'accounting'];

  const generateReport = async () => {
    if (needsDates.includes(activeTab) && (!startDate || !endDate)) {
      toast.error('Please select date range'); return;
    }
    setLoading(true);
    setReportData(null);
    try {
      const params = { startDate, endDate };
      let data;
      switch (activeTab) {
        case 'sales': data = (await reportsAPI.sales(params)).data; break;
        case 'tax': data = (await reportsAPI.tax(params)).data; break;
        case 'product-mix': data = (await reportsAPI.productMix(params)).data; break;
        case 'hourly': data = (await reportsAPI.hourlySales(params)).data; break;
        case 'void-waste': data = (await reportsAPI.voidWaste(params)).data; break;
        case 'profit-loss': data = (await reportsAPI.profitLoss(params)).data; break;
        case 'inventory': data = (await reportsAPI.inventory(params)).data; break;
        case 'customers': data = (await reportsAPI.customers(params)).data; break;
        case 'payments': data = (await reportsAPI.payments(params)).data; break;
        default: data = {};
      }
      setReportData(data);
      toast.success('Report generated');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate report');
    } finally { setLoading(false); }
  };

  const exportXero = async () => {
    try {
      const response = await accountingAPI.xeroJournal({ startDate, endDate });
      const blob = new Blob([response.data], { type: 'text/csv' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(blob);
      link.download = `xero-journal-${startDate}-to-${endDate}.csv`;
      link.click();
      toast.success('Xero journal exported');
    } catch (err) {
      toast.error('Export failed');
    }
  };

  const fmt = (v) => `$${parseFloat(v || 0).toFixed(2)}`;

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <div className="space-y-4">
      {/* Tab Bar */}
      <div className="bg-white rounded-lg border border-gray-200 p-1 flex flex-wrap gap-1">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} onClick={() => { setActiveTab(tab.id); setReportData(null); }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab.id ? 'bg-primary-600 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}>
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Controls */}
      <Card>
        <Card.Content>
          <div className="flex flex-wrap items-end gap-4">
            {needsDates.includes(activeTab) && (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">From</label>
                  <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">To</label>
                  <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none" />
                </div>
              </>
            )}
            <Button onClick={generateReport} disabled={loading}>
              {loading ? <><Spinner size="sm" className="mr-2" />Generating...</> : <><FileText size={14} className="mr-1" />Generate</>}
            </Button>
            {activeTab === 'accounting' && (
              <Button variant="secondary" onClick={exportXero}>
                <Download size={14} className="mr-1" />Export Xero Journal
              </Button>
            )}
          </div>
        </Card.Content>
      </Card>

      {/* Report Results */}
      {reportData && (
        <div className="space-y-4">

          {/* Sales Report */}
          {activeTab === 'sales' && reportData.summary && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard label="Total Orders" value={reportData.summary.total_orders} />
                <StatCard label="Revenue" value={fmt(reportData.summary.total_revenue)} />
                <StatCard label="Completed" value={reportData.summary.completed_orders} color="green" />
                <StatCard label="Cancelled" value={reportData.summary.cancelled_orders} color="red" />
              </div>
              <Card>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-2 px-3 font-semibold">Order #</th>
                          <th className="text-left py-2 px-3 font-semibold">Date</th>
                          <th className="text-left py-2 px-3 font-semibold">Customer</th>
                          <th className="text-left py-2 px-3 font-semibold">Status</th>
                          <th className="text-right py-2 px-3 font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(reportData.orders || []).map(o => (
                          <tr key={o.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-2 px-3 font-medium">{o.order_number}</td>
                            <td className="py-2 px-3 text-gray-600">{new Date(o.created_at).toLocaleString()}</td>
                            <td className="py-2 px-3">{o.customer_name || 'Walk-in'}</td>
                            <td className="py-2 px-3"><Badge variant={o.status === 'completed' ? 'success' : 'warning'} size="sm">{o.status}</Badge></td>
                            <td className="py-2 px-3 text-right font-semibold">{fmt(o.total_amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}

          {/* Tax/GST Report */}
          {activeTab === 'tax' && reportData.summary && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <StatCard label="Total Sales (ex GST)" value={fmt(reportData.summary.total_sales)} />
                <StatCard label="GST Collected" value={fmt(reportData.summary.gst_collected)} color="blue" />
                <StatCard label="Total Revenue" value={fmt(reportData.summary.total_revenue)} />
                <StatCard label="Total Purchases" value={fmt(reportData.summary.total_purchases)} />
                <StatCard label="GST on Purchases" value={fmt(reportData.summary.gst_on_purchases)} color="amber" />
                <StatCard label="Net GST Payable" value={fmt(reportData.summary.net_gst_payable)} color={reportData.summary.net_gst_payable > 0 ? 'red' : 'green'} />
              </div>
              <Card>
                <Card.Header><Card.Title>Daily GST Breakdown</Card.Title></Card.Header>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-2 px-3 font-semibold">Date</th>
                          <th className="text-right py-2 px-3 font-semibold">Sales</th>
                          <th className="text-right py-2 px-3 font-semibold">GST Collected</th>
                          <th className="text-right py-2 px-3 font-semibold">Revenue</th>
                          <th className="text-right py-2 px-3 font-semibold">Orders</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(reportData.sales_by_day || []).map(r => (
                          <tr key={r.date} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-2 px-3 font-medium">{r.date}</td>
                            <td className="py-2 px-3 text-right">{fmt(r.total_sales)}</td>
                            <td className="py-2 px-3 text-right text-blue-600 font-semibold">{fmt(r.gst_collected)}</td>
                            <td className="py-2 px-3 text-right">{fmt(r.total_revenue)}</td>
                            <td className="py-2 px-3 text-right">{r.order_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}

          {/* Product Mix (PMIX) */}
          {activeTab === 'product-mix' && reportData.items && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <StatCard label="Total Revenue" value={fmt(reportData.totals?.total_revenue)} />
                <StatCard label="Total Quantity" value={reportData.totals?.total_quantity || 0} />
              </div>
              <Card>
                <Card.Header><Card.Title>Product Mix Report</Card.Title></Card.Header>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-2 px-3 font-semibold">Item</th>
                          <th className="text-left py-2 px-3 font-semibold">Category</th>
                          <th className="text-right py-2 px-3 font-semibold">Qty Sold</th>
                          <th className="text-right py-2 px-3 font-semibold">Revenue</th>
                          <th className="text-right py-2 px-3 font-semibold">Rev %</th>
                          <th className="text-right py-2 px-3 font-semibold">Qty %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.items.map((item, i) => (
                          <tr key={item.id || i} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-2 px-3 font-medium">{item.name}</td>
                            <td className="py-2 px-3 text-gray-600">{typeof item.category === 'object' ? item.category.name : item.category}</td>
                            <td className="py-2 px-3 text-right">{item.total_qty}</td>
                            <td className="py-2 px-3 text-right font-semibold">{fmt(item.total_revenue)}</td>
                            <td className="py-2 px-3 text-right text-blue-600">{item.revenue_pct}%</td>
                            <td className="py-2 px-3 text-right text-gray-600">{item.qty_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}

          {/* Hourly Sales Heatmap */}
          {activeTab === 'hourly' && Array.isArray(reportData) && (
            <Card>
              <Card.Header><Card.Title>Hourly Sales Heatmap</Card.Title></Card.Header>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        <th className="py-1 px-2 text-left font-semibold">Day</th>
                        {Array.from({ length: 24 }, (_, h) => (
                          <th key={h} className="py-1 px-1 text-center font-medium text-gray-500">{String(h).padStart(2, '0')}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dayNames.map((dayName, dayIdx) => (
                        <tr key={dayIdx}>
                          <td className="py-1 px-2 font-medium">{dayName}</td>
                          {Array.from({ length: 24 }, (_, h) => {
                            const cell = reportData.find(r => parseInt(r.day_of_week) === dayIdx && parseInt(r.hour) === h);
                            const rev = cell?.revenue || 0;
                            const maxRev = Math.max(...reportData.map(r => r.revenue || 0), 1);
                            const intensity = Math.min(rev / maxRev, 1);
                            const bg = rev > 0
                              ? `rgba(37, 99, 235, ${0.15 + intensity * 0.85})`
                              : '#f9fafb';
                            return (
                              <td key={h} className="py-1 px-1 text-center" title={`${dayName} ${h}:00 - ${fmt(rev)} (${cell?.order_count || 0} orders)`}
                                style={{ backgroundColor: bg, color: intensity > 0.5 ? 'white' : '#374151' }}>
                                {cell?.order_count || ''}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-gray-500 mt-2">Numbers = order count. Color intensity = revenue level.</p>
              </Card.Content>
            </Card>
          )}

          {/* Void/Waste Report */}
          {activeTab === 'void-waste' && reportData.summary && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard label="Voided Items" value={reportData.summary.void_count} color="amber" />
                <StatCard label="Void Value" value={fmt(reportData.summary.void_total)} color="amber" />
                <StatCard label="Cancelled Orders" value={reportData.summary.cancel_count} color="red" />
                <StatCard label="Total Waste" value={fmt(reportData.summary.total_waste)} color="red" />
              </div>
              {reportData.summary.by_staff && Object.keys(reportData.summary.by_staff).length > 0 && (
                <Card>
                  <Card.Header><Card.Title>Voids by Staff</Card.Title></Card.Header>
                  <Card.Content>
                    <div className="space-y-2">
                      {Object.entries(reportData.summary.by_staff).map(([name, data]) => (
                        <div key={name} className="flex justify-between items-center p-2 bg-gray-50 rounded">
                          <span className="font-medium">{name}</span>
                          <span className="text-sm text-gray-600">{data.count} voids ({fmt(data.total)})</span>
                        </div>
                      ))}
                    </div>
                  </Card.Content>
                </Card>
              )}
              <Card>
                <Card.Header><Card.Title>Voided Items</Card.Title></Card.Header>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-2 px-3 font-semibold">Item</th>
                          <th className="text-left py-2 px-3 font-semibold">Order</th>
                          <th className="text-left py-2 px-3 font-semibold">Reason</th>
                          <th className="text-left py-2 px-3 font-semibold">Voided By</th>
                          <th className="text-right py-2 px-3 font-semibold">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(reportData.voided_items || []).map((v, i) => (
                          <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-2 px-3 font-medium">{v.item_name}</td>
                            <td className="py-2 px-3">{v.order_number}</td>
                            <td className="py-2 px-3 text-gray-600">{v.void_reason || '-'}</td>
                            <td className="py-2 px-3">{v.voided_by_name || '-'}</td>
                            <td className="py-2 px-3 text-right font-semibold text-red-600">{fmt(v.price * v.quantity)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}

          {/* Profit & Loss */}
          {activeTab === 'profit-loss' && reportData.revenue !== undefined && (
            <Card>
              <Card.Header><Card.Title>Profit & Loss Statement</Card.Title></Card.Header>
              <Card.Content>
                <div className="max-w-lg mx-auto space-y-3">
                  <PLRow label="Revenue" value={reportData.revenue} bold />
                  <PLRow label="Cost of Goods Sold" value={-reportData.cost_of_goods} negative />
                  <div className="border-t-2 border-gray-300 pt-2">
                    <PLRow label="Gross Profit" value={reportData.gross_profit} bold color="blue" />
                    <div className="text-xs text-gray-500 text-right">Margin: {reportData.gross_margin}%</div>
                  </div>
                  <PLRow label="Refunds" value={-reportData.refunds} negative />
                  <PLRow label="Discounts Given" value={-reportData.discounts} negative />
                  <div className="border-t-2 border-gray-900 pt-2">
                    <PLRow label="Net Profit" value={reportData.net_profit} bold color={reportData.net_profit >= 0 ? 'green' : 'red'} />
                  </div>
                  <div className="border-t border-gray-200 pt-3 mt-3 space-y-1 text-sm text-gray-600">
                    <div className="flex justify-between"><span>Tax Collected:</span><span>{fmt(reportData.tax_collected)}</span></div>
                    <div className="flex justify-between"><span>Service Charges:</span><span>{fmt(reportData.service_charges)}</span></div>
                    <div className="flex justify-between"><span>Tips:</span><span>{fmt(reportData.tips)}</span></div>
                    <div className="flex justify-between"><span>Total Orders:</span><span>{reportData.total_orders}</span></div>
                  </div>
                </div>
              </Card.Content>
            </Card>
          )}

          {/* Inventory */}
          {activeTab === 'inventory' && reportData.inventory && (
            <>
              {reportData.summary && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatCard label="Total Items" value={reportData.summary.total_items} />
                  <StatCard label="Low Stock" value={reportData.summary.low_stock_items} color="red" />
                  <StatCard label="Total Value" value={fmt(reportData.summary.total_value)} />
                  <StatCard label="Out of Stock" value={reportData.summary.out_of_stock_items || 0} color="red" />
                </div>
              )}
              <Card>
                <Card.Content>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-gray-200">
                          <th className="text-left py-2 px-3 font-semibold">Item</th>
                          <th className="text-right py-2 px-3 font-semibold">Qty</th>
                          <th className="text-left py-2 px-3 font-semibold">Unit</th>
                          <th className="text-right py-2 px-3 font-semibold">Reorder Level</th>
                          <th className="text-right py-2 px-3 font-semibold">Cost/Unit</th>
                          <th className="text-left py-2 px-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.inventory.map(item => (
                          <tr key={item.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-2 px-3 font-medium">{item.name}</td>
                            <td className="py-2 px-3 text-right">{item.quantity}</td>
                            <td className="py-2 px-3">{item.unit}</td>
                            <td className="py-2 px-3 text-right">{item.reorder_level || item.min_threshold}</td>
                            <td className="py-2 px-3 text-right">{fmt(item.cost_per_unit)}</td>
                            <td className="py-2 px-3">
                              <Badge variant={item.quantity <= (item.reorder_level || item.min_threshold) ? 'danger' : 'success'} size="sm">
                                {item.quantity <= (item.reorder_level || item.min_threshold) ? 'Low' : 'Good'}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card.Content>
              </Card>
            </>
          )}

          {/* Customers */}
          {activeTab === 'customers' && reportData.customers && (
            <Card>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-2 px-3 font-semibold">Name</th>
                        <th className="text-left py-2 px-3 font-semibold">Phone</th>
                        <th className="text-right py-2 px-3 font-semibold">Orders</th>
                        <th className="text-right py-2 px-3 font-semibold">Total Spent</th>
                        <th className="text-right py-2 px-3 font-semibold">Points</th>
                        <th className="text-left py-2 px-3 font-semibold">Tier</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.customers.map(c => (
                        <tr key={c.id} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-2 px-3 font-medium">{c.name}</td>
                          <td className="py-2 px-3 text-gray-600">{c.phone || '-'}</td>
                          <td className="py-2 px-3 text-right">{c.order_count || 0}</td>
                          <td className="py-2 px-3 text-right font-semibold">{fmt(c.total_spent)}</td>
                          <td className="py-2 px-3 text-right">{c.points_balance || 0}</td>
                          <td className="py-2 px-3"><Badge variant={c.tier === 'Gold' ? 'warning' : 'default'} size="sm">{c.tier || 'Bronze'}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card.Content>
            </Card>
          )}

          {/* Payments */}
          {activeTab === 'payments' && reportData.payments && (
            <Card>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b-2 border-gray-200">
                        <th className="text-left py-2 px-3 font-semibold">Date</th>
                        <th className="text-left py-2 px-3 font-semibold">Order #</th>
                        <th className="text-left py-2 px-3 font-semibold">Method</th>
                        <th className="text-right py-2 px-3 font-semibold">Amount</th>
                        <th className="text-left py-2 px-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.payments.map((p, i) => (
                        <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-2 px-3 text-gray-600">{new Date(p.created_at).toLocaleString()}</td>
                          <td className="py-2 px-3 font-medium">{p.order_number}</td>
                          <td className="py-2 px-3">{p.payment_method}</td>
                          <td className="py-2 px-3 text-right font-semibold">{fmt(p.amount)}</td>
                          <td className="py-2 px-3"><Badge variant="success" size="sm">{p.status || 'completed'}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card.Content>
            </Card>
          )}

          {/* Accounting */}
          {activeTab === 'accounting' && (
            <Card>
              <Card.Header><Card.Title>Accounting Export</Card.Title></Card.Header>
              <Card.Content>
                <p className="text-gray-600 mb-4">Export daily sales journals in Xero-compatible CSV format. The export includes daily revenue, GST, and cash/card entries.</p>
                <Button onClick={exportXero}><Download size={14} className="mr-1" />Download Xero Journal CSV</Button>
              </Card.Content>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, color = 'gray' }) {
  const colors = {
    gray: 'bg-gray-50 border-gray-200',
    green: 'bg-green-50 border-green-200',
    red: 'bg-red-50 border-red-200',
    blue: 'bg-blue-50 border-blue-200',
    amber: 'bg-amber-50 border-amber-200',
  };
  const textColors = {
    gray: 'text-gray-900',
    green: 'text-green-700',
    red: 'text-red-700',
    blue: 'text-blue-700',
    amber: 'text-amber-700',
  };
  return (
    <div className={`rounded-lg p-3 border-2 ${colors[color]}`}>
      <p className="text-xs text-gray-600 mb-1">{label}</p>
      <p className={`text-xl font-bold ${textColors[color]}`}>{value}</p>
    </div>
  );
}

function PLRow({ label, value, bold, negative, color }) {
  const textColor = color ? {
    green: 'text-green-700',
    red: 'text-red-700',
    blue: 'text-blue-700'
  }[color] : negative ? 'text-red-600' : 'text-gray-900';

  return (
    <div className={`flex justify-between items-center py-1 ${bold ? 'font-bold text-lg' : 'text-sm'}`}>
      <span className="text-gray-700">{label}</span>
      <span className={textColor}>
        {negative && value < 0 ? '-' : ''}${Math.abs(value || 0).toFixed(2)}
      </span>
    </div>
  );
}

export default Reports;
