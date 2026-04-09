import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import api from '../api';
import { DollarSign, ShoppingCart, TrendingUp, Package, ArrowUp, ArrowDown, Utensils, Users, CalendarCheck } from 'lucide-react';
import Card from './ui/Card';
import Badge from './ui/Badge';
import Spinner from './ui/Spinner';
import Button from './ui/Button';
import MarketplaceWidget from './MarketplaceWidget';

const COLORS = ['#667eea', '#764ba2', '#f093fb', '#4facfe', '#00f2fe', '#43e97b', '#fa709a'];

function Dashboard() {
  const [stats, setStats] = useState(null);
  const [salesData, setSalesData] = useState([]);
  const [topItems, setTopItems] = useState([]);
  const [salesByCategory, setSalesByCategory] = useState([]);
  const [inventoryStatus, setInventoryStatus] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [comprehensiveStats, setComprehensiveStats] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [performance, setPerformance] = useState(null);
  const [customerInsights, setCustomerInsights] = useState(null);
  const [tableStats, setTableStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('7');
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    loadDashboardData();
  }, [period]);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const [
        statsRes,
        salesRes,
        topItemsRes,
        categoryRes,
        inventoryRes,
        ordersRes,
        movementsRes,
        comprehensiveRes,
        forecastRes,
        performanceRes,
        customerRes,
        tableStatsRes
      ] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get(`/dashboard/sales?period=${period}`),
        api.get('/dashboard/top-items?limit=10'),
        api.get('/dashboard/sales-by-category'),
        api.get('/dashboard/inventory-status'),
        api.get('/dashboard/recent-orders?limit=5'),
        api.get(`/dashboard/stock-movements?period=${period}`),
        api.get('/dashboard/comprehensive').catch(() => null),
        api.get('/dashboard/forecast?days=7').catch(() => null),
        api.get('/dashboard/performance?period=month').catch(() => null),
        api.get('/dashboard/customer-insights').catch(() => null),
        api.get('/dashboard/table-stats').catch(() => null)
      ]);

      setStats(statsRes.data);
      setSalesData(salesRes.data || []);
      setTopItems(topItemsRes.data || []);
      setSalesByCategory(categoryRes.data || []);
      setInventoryStatus(inventoryRes.data || []);
      setRecentOrders(ordersRes.data || []);
      setStockMovements(movementsRes.data || []);
      if (comprehensiveRes) setComprehensiveStats(comprehensiveRes.data);
      if (forecastRes) setForecast(forecastRes.data);
      if (performanceRes) setPerformance(performanceRes.data);
      if (customerRes) setCustomerInsights(customerRes.data);
      if (tableStatsRes) setTableStats(tableStatsRes.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading dashboard data:', error);
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
        Error loading dashboard data
      </div>
    );
  }

  const lowStockItems = (inventoryStatus || []).filter(item => item.status === 'low');
  const warningStockItems = (inventoryStatus || []).filter(item => item.status === 'warning');

  const MetricCard = ({ title, value, subtitle, icon: Icon, color = 'primary', trend }) => (
    <Card hover className="relative overflow-hidden">
      <div className={`absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-${color}-100 to-${color}-200 rounded-full -mr-16 -mt-16 opacity-50`} />
      <div className="relative">
        <div className="flex items-center justify-between mb-4">
          <div className={`w-12 h-12 rounded-lg bg-${color}-100 flex items-center justify-center`}>
            <Icon className={`w-6 h-6 text-${color}-600`} />
          </div>
          {trend && (
            <div className={`flex items-center gap-1 text-sm font-medium ${trend >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {trend >= 0 ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
              {Math.abs(trend)}%
            </div>
          )}
        </div>
        <h3 className="text-sm font-medium text-gray-600 mb-1">{title}</h3>
        <p className="text-3xl font-bold text-gray-900 mb-1">{value}</p>
        {subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}
      </div>
    </Card>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <Card.Header>
          <Card.Title>Dashboard</Card.Title>
          <div className="flex items-center gap-4">
            <div className="flex gap-2">
              {['overview', 'analytics', 'forecast', 'customers'].map(tab => (
                <Button
                  key={tab}
                  variant={activeTab === tab ? 'primary' : 'ghost'}
                  size="sm"
                  onClick={() => setActiveTab(tab)}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Button>
              ))}
            </div>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="px-4 py-2 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            >
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
              <option value="all">All Time</option>
            </select>
          </div>
        </Card.Header>
      </Card>

      {activeTab === 'overview' && (
        <>
          {/* Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <MetricCard
              title="Total Revenue"
              value={`$${parseFloat(stats.sales?.total_revenue || 0).toFixed(2)}`}
              subtitle={`${stats.sales?.total_orders || 0} total orders`}
              icon={DollarSign}
              color="primary"
            />
            <MetricCard
              title="Today's Revenue"
              value={`$${parseFloat(stats.today?.today_revenue || 0).toFixed(2)}`}
              subtitle={`${stats.today?.today_orders || 0} orders today`}
              icon={TrendingUp}
              color="success"
            />
            <MetricCard
              title="Avg Order Value"
              value={`$${parseFloat(stats.sales?.avg_order_value || 0).toFixed(2)}`}
              subtitle="Per order"
              icon={ShoppingCart}
              color="warning"
            />
            <MetricCard
              title="Inventory Value"
              value={`$${parseFloat(stats.inventory?.total_inventory_value || 0).toFixed(2)}`}
              subtitle={`${stats.inventory?.total_items || 0} items`}
              icon={Package}
              color="info"
            />
          </div>

          {/* Marketplace Widget */}
          <MarketplaceWidget />

          {/* Sales Chart */}
            <Card>
              <Card.Header>
                <Card.Title>Sales Trend</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={salesData || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'white',
                      border: '1px solid #e5e7eb',
                      borderRadius: '8px'
                    }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    stroke="#667eea"
                    strokeWidth={3}
                    name="Revenue ($)"
                    dot={{ fill: '#667eea', r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="orders"
                    stroke="#764ba2"
                    strokeWidth={3}
                    name="Orders"
                    dot={{ fill: '#764ba2', r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </Card.Content>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Selling Items */}
            <Card>
              <Card.Header>
                <Card.Title>Top Selling Items</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={(topItems || []).slice(0, 5)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Bar dataKey="total_sold" fill="#667eea" name="Quantity Sold" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>

            {/* Sales by Category */}
            <Card>
              <Card.Header>
                <Card.Title>Sales by Category</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={salesByCategory || []}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="revenue"
                    >
                      {(salesByCategory || []).map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Inventory Status */}
            <Card>
              <Card.Header>
                <Card.Title>Inventory Status</Card.Title>
              </Card.Header>
              <Card.Content>
                {lowStockItems.length > 0 && (
                  <div className="mb-6">
                    <h4 className="text-red-600 font-semibold mb-3 flex items-center gap-2">
                      ⚠️ Low Stock ({lowStockItems.length})
                    </h4>
                    <div className="space-y-2">
                      {lowStockItems.slice(0, 5).map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-red-50 rounded-lg border border-red-200">
                          <div>
                            <div className="font-semibold text-gray-900">{item.name}</div>
                            <div className="text-sm text-gray-600">
                              {item.quantity} / {item.min_threshold} {item.unit}
                            </div>
                          </div>
                          <Badge variant="danger">{item.quantity}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {warningStockItems.length > 0 && (
                  <div>
                    <h4 className="text-yellow-600 font-semibold mb-3 flex items-center gap-2">
                      ⚠️ Warning ({warningStockItems.length})
                    </h4>
                    <div className="space-y-2">
                      {warningStockItems.slice(0, 5).map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                          <div>
                            <div className="font-semibold text-gray-900">{item.name}</div>
                            <div className="text-sm text-gray-600">
                              {item.quantity} / {item.min_threshold} {item.unit}
                            </div>
                          </div>
                          <Badge variant="warning">{item.quantity}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {lowStockItems.length === 0 && warningStockItems.length === 0 && (
                  <div className="text-center py-12 text-gray-500">
                    <div className="text-4xl mb-2">✅</div>
                    <p>All inventory levels are good!</p>
                  </div>
                )}
              </Card.Content>
            </Card>

            {/* Recent Orders */}
            <Card>
              <Card.Header>
                <Card.Title>Recent Orders</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Order #</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Customer</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Amount</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(recentOrders || []).map((order) => (
                        <tr key={order.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 font-medium">{order.order_number}</td>
                          <td className="py-3 px-4 text-gray-600">{order.customer_name || '-'}</td>
                          <td className="py-3 px-4 font-semibold">${parseFloat(order.total_amount).toFixed(2)}</td>
                          <td className="py-3 px-4 text-sm text-gray-500">
                            {new Date(order.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {recentOrders.length === 0 && (
                  <div className="text-center py-12 text-gray-500">No orders yet</div>
                )}
              </Card.Content>
            </Card>
          </div>

          {/* Stock Movements */}
          {(stockMovements || []).length > 0 && (
            <Card>
              <Card.Header>
                <Card.Title>Stock Movements (Last {period} days)</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={(stockMovements || []).slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Legend />
                    <Bar dataKey="restocked" fill="#10b981" name="Restocked" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="used" fill="#ef4444" name="Used" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          )}

          {/* Table & Dine-In Stats */}
          {tableStats && (
            <Card>
              <Card.Header>
                <Card.Title>Table & Dine-In Overview</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
                  <div className="text-center p-3 bg-blue-50 rounded-lg border border-blue-200">
                    <Utensils className="w-5 h-5 text-blue-600 mx-auto mb-1" />
                    <p className="text-2xl font-bold text-blue-700">{tableStats.occupancy?.occupied || 0}</p>
                    <p className="text-xs text-blue-600">Occupied</p>
                  </div>
                  <div className="text-center p-3 bg-green-50 rounded-lg border border-green-200">
                    <div className="w-5 h-5 bg-green-400 rounded-full mx-auto mb-1" />
                    <p className="text-2xl font-bold text-green-700">{tableStats.occupancy?.available || 0}</p>
                    <p className="text-xs text-green-600">Available</p>
                  </div>
                  <div className="text-center p-3 bg-purple-50 rounded-lg border border-purple-200">
                    <CalendarCheck className="w-5 h-5 text-purple-600 mx-auto mb-1" />
                    <p className="text-2xl font-bold text-purple-700">{tableStats.today_reservations || 0}</p>
                    <p className="text-xs text-purple-600">Today's Reservations</p>
                  </div>
                  <div className="text-center p-3 bg-amber-50 rounded-lg border border-amber-200">
                    <Users className="w-5 h-5 text-amber-600 mx-auto mb-1" />
                    <p className="text-2xl font-bold text-amber-700">{tableStats.today_covers || 0}</p>
                    <p className="text-xs text-amber-600">Today's Covers</p>
                  </div>
                  <div className="text-center p-3 bg-gray-50 rounded-lg border border-gray-200">
                    <TrendingUp className="w-5 h-5 text-gray-600 mx-auto mb-1" />
                    <p className="text-2xl font-bold text-gray-700">{tableStats.avg_session_minutes || 0}m</p>
                    <p className="text-xs text-gray-600">Avg Turn Time</p>
                  </div>
                </div>

                {/* Occupancy bar */}
                {tableStats.occupancy?.total_tables > 0 && (
                  <div className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-700">Table Occupancy</span>
                      <span className="text-sm text-gray-500">
                        {tableStats.occupancy.occupied}/{tableStats.occupancy.total_tables} tables
                      </span>
                    </div>
                    <div className="w-full h-4 bg-gray-200 rounded-full overflow-hidden flex">
                      <div className="h-full bg-blue-500" style={{ width: `${(tableStats.occupancy.occupied / tableStats.occupancy.total_tables * 100)}%` }} />
                      <div className="h-full bg-purple-400" style={{ width: `${(tableStats.occupancy.reserved / tableStats.occupancy.total_tables * 100)}%` }} />
                      <div className="h-full bg-amber-400" style={{ width: `${(tableStats.occupancy.cleaning / tableStats.occupancy.total_tables * 100)}%` }} />
                    </div>
                    <div className="flex gap-4 mt-2 text-xs text-gray-500">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 bg-blue-500 rounded-full" />Occupied</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 bg-purple-400 rounded-full" />Reserved</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 bg-amber-400 rounded-full" />Cleaning</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 bg-green-400 rounded-full" />Available</span>
                    </div>
                  </div>
                )}

                {/* Revenue by Order Type */}
                {(tableStats.revenue_by_type || []).length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-gray-700 mb-3">Revenue by Order Type (Last 7 days)</h4>
                    <div className="space-y-2">
                      {tableStats.revenue_by_type.map(rt => (
                        <div key={rt.order_type} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                          <div className="flex items-center gap-2">
                            {rt.order_type === 'dine_in' ? <Utensils className="w-4 h-4 text-blue-600" /> :
                             rt.order_type === 'delivery' ? <Package className="w-4 h-4 text-green-600" /> :
                             <ShoppingCart className="w-4 h-4 text-amber-600" />}
                            <span className="text-sm font-medium text-gray-700 capitalize">
                              {rt.order_type === 'dine_in' ? 'Dine-In' : rt.order_type === 'delivery' ? 'Delivery' : 'Takeaway'}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-sm font-bold text-gray-900">${parseFloat(rt.revenue || 0).toFixed(2)}</span>
                            <span className="text-xs text-gray-500 ml-2">({rt.order_count} orders)</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card.Content>
            </Card>
          )}
        </>
      )}

      {activeTab === 'analytics' && comprehensiveStats && (
        <div className="space-y-6">
          {comprehensiveStats.payments && comprehensiveStats.payments.length > 0 && (
            <Card>
              <Card.Header>
                <Card.Title>Payment Methods</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={comprehensiveStats.payments}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ payment_method, total }) => `${payment_method}: $${parseFloat(total).toFixed(2)}`}
                      outerRadius={100}
                      fill="#8884d8"
                      dataKey="total"
                    >
                      {comprehensiveStats.payments.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          )}

          {comprehensiveStats.hourly && comprehensiveStats.hourly.length > 0 && (
            <Card>
              <Card.Header>
                <Card.Title>Hourly Sales Distribution</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={comprehensiveStats.hourly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="hour" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Legend />
                    <Bar dataKey="revenue" fill="#667eea" name="Revenue ($)" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="order_count" fill="#764ba2" name="Orders" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          )}

          {performance && (
            <Card>
              <Card.Header>
                <Card.Title>Performance Metrics</Card.Title>
              </Card.Header>
              <Card.Content>
                {performance.growth && (
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-600 mb-1">Revenue Growth</p>
                      <p className={`text-2xl font-bold ${parseFloat(performance.growth.revenue) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {performance.growth.revenue >= 0 ? '+' : ''}{performance.growth.revenue}%
                      </p>
                    </div>
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-600 mb-1">Orders Growth</p>
                      <p className={`text-2xl font-bold ${parseFloat(performance.growth.orders) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {performance.growth.orders >= 0 ? '+' : ''}{performance.growth.orders}%
                      </p>
                    </div>
                  </div>
                )}
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={performance.metrics || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" stroke="#6b7280" />
                    <YAxis yAxisId="left" stroke="#6b7280" />
                    <YAxis yAxisId="right" orientation="right" stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Legend />
                    <Line yAxisId="left" type="monotone" dataKey="revenue" stroke="#667eea" strokeWidth={3} name="Revenue ($)" />
                    <Line yAxisId="left" type="monotone" dataKey="avg_order_value" stroke="#764ba2" strokeWidth={3} name="Avg Order Value ($)" />
                    <Line yAxisId="right" type="monotone" dataKey="orders" stroke="#10b981" strokeWidth={3} name="Orders" />
                    <Line yAxisId="right" type="monotone" dataKey="unique_customers" stroke="#f59e0b" strokeWidth={3} name="Unique Customers" />
                  </LineChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'forecast' && forecast && (
        <div className="space-y-6">
          <Card>
            <Card.Header>
              <Card.Title>7-Day Sales Forecast</Card.Title>
            </Card.Header>
            <Card.Content>
              {forecast.message ? (
                <div className="text-center py-12 text-gray-500">{forecast.message}</div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={[...(forecast.historical || []), ...(forecast.forecast || [])]}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="revenue" stroke="#667eea" strokeWidth={3} name="Historical Revenue ($)" />
                    <Line type="monotone" dataKey="projected_revenue" stroke="#10b981" strokeWidth={3} strokeDasharray="5 5" name="Projected Revenue ($)" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </Card.Content>
          </Card>

          {forecast.forecast && forecast.forecast.length > 0 && (
            <Card>
              <Card.Header>
                <Card.Title>Forecast Details</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Projected Revenue</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Projected Orders</th>
                      </tr>
                    </thead>
                    <tbody>
                      {forecast.forecast.map((day, idx) => (
                        <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4">{new Date(day.date).toLocaleDateString()}</td>
                          <td className="py-3 px-4 font-semibold">${parseFloat(day.projected_revenue).toFixed(2)}</td>
                          <td className="py-3 px-4">{day.projected_orders}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card.Content>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'customers' && customerInsights && (
        <div className="space-y-6">
          <Card>
            <Card.Header>
              <Card.Title>Top Customers</Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Customer</th>
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Total Orders</th>
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Total Spent</th>
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Loyalty Points</th>
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Tier</th>
                      <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Last Order</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerInsights.topCustomers?.map((customer) => (
                      <tr key={customer.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="py-3 px-4 font-semibold">{customer.name}</td>
                        <td className="py-3 px-4">{customer.total_orders}</td>
                        <td className="py-3 px-4 font-semibold">${parseFloat(customer.total_spent).toFixed(2)}</td>
                        <td className="py-3 px-4">{customer.points_balance || 0}</td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={customer.tier === 'Gold' ? 'warning' : customer.tier === 'Silver' ? 'default' : 'default'}
                            size="sm"
                          >
                            {customer.tier || 'Bronze'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-500">
                          {customer.last_order_date ? new Date(customer.last_order_date).toLocaleDateString() : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card.Content>
          </Card>

          {customerInsights.acquisition && customerInsights.acquisition.length > 0 && (
            <Card>
              <Card.Header>
                <Card.Title>Customer Acquisition (Last 30 Days)</Card.Title>
              </Card.Header>
              <Card.Content>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={customerInsights.acquisition}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="date" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px'
                      }}
                    />
                    <Bar dataKey="new_customers" fill="#667eea" name="New Customers" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Card.Content>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

export default Dashboard;
