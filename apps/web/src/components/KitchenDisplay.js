import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import socket from '../socket';
import { coursesAPI, ordersAPI } from '../api';
import { API_BASE_URL } from '../config';
import {
  Clock, Flame, ChefHat, CheckCircle, Utensils,
  ShoppingBag, Truck, Timer, Volume2, VolumeX
} from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';

function formatElapsed(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const d = new Date(dateStr);
  const diff = Math.floor((now - d) / 1000 / 60);
  if (diff < 1) return 'Just now';
  if (diff < 60) return `${diff}m`;
  return `${Math.floor(diff / 60)}h ${diff % 60}m`;
}

function KitchenDisplay() {
  const [activeOrders, setActiveOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [viewMode, setViewMode] = useState('kanban'); // kanban | course | table
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [courseFires, setCourseFires] = useState([]); // Recent course fire notifications
  const audioRef = useRef(null);
  const [, setTick] = useState(0); // Force re-render for timers

  // Timer tick every 30 seconds to update elapsed times
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    loadActiveOrders();
    const refreshHandler = () => { if (autoRefresh) loadActiveOrders(); };
    socket.on('orders:updated', refreshHandler);
    socket.on('order:status-updated', refreshHandler);
    socket.on('order-courses:updated', refreshHandler);
    socket.on('order:items-added', refreshHandler);
    socket.on('order:item-voided', refreshHandler);

    // Course fire notification
    socket.on('course:fired', (data) => {
      const label = data.table_number
        ? `🔥 ${data.course_name?.toUpperCase() || 'COURSE'} AWAY — Table ${data.table_number}`
        : `🔥 ${data.course_name?.toUpperCase() || 'COURSE'} AWAY — #${data.order_number}`;
      setCourseFires(prev => [{ ...data, label, time: new Date().toISOString() }, ...prev].slice(0, 10));
      toast(label, { icon: '🔥', duration: 5000, style: { fontWeight: 'bold', fontSize: '16px' } });
      if (soundEnabled && audioRef.current) {
        try { audioRef.current.play(); } catch (e) {}
      }
      refreshHandler();
    });

    const interval = setInterval(() => { if (autoRefresh) loadActiveOrders(); }, 15000);
    return () => {
      socket.off('orders:updated', refreshHandler);
      socket.off('order:status-updated', refreshHandler);
      socket.off('order-courses:updated', refreshHandler);
      socket.off('order:items-added', refreshHandler);
      socket.off('order:item-voided', refreshHandler);
      socket.off('course:fired');
      clearInterval(interval);
    };
  }, [autoRefresh, soundEnabled]);

  const loadActiveOrders = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/orders/active`);
      const ordersWithDetails = await Promise.all(
        (res.data || []).map(async (order) => {
          try {
            const [courseRes, detailRes] = await Promise.all([
              coursesAPI.getForOrder(order.id),
              ordersAPI.getById(order.id).catch(() => ({ data: null }))
            ]);
            return {
              ...order,
              courses: courseRes.data || [],
              items: detailRes.data?.items || [],
              session: detailRes.data?.session || null
            };
          } catch {
            return { ...order, courses: [], items: [], session: null };
          }
        })
      );
      setActiveOrders(ordersWithDetails);
      setLoading(false);
    } catch (error) {
      console.error('Error loading active orders:', error);
      setLoading(false);
    }
  };

  const updateStatus = async (orderId, status) => {
    try {
      await axios.put(`${API_BASE_URL}/orders/${orderId}/status`, { status });
      loadActiveOrders();
    } catch (error) {
      console.error('Error updating status:', error);
    }
  };

  const updateCourseStatus = async (orderId, courseId, status) => {
    try {
      await coursesAPI.updateStatus(orderId, courseId, status);
      loadActiveOrders();
    } catch (error) {
      console.error('Error updating course status:', error);
    }
  };

  const fireCourse = async (orderId, courseId) => {
    try {
      await coursesAPI.fireCourse(orderId, courseId);
      loadActiveOrders();
    } catch (error) {
      console.error('Error firing course:', error);
    }
  };

  const getOrdersByStatus = (status) => activeOrders.filter(order => order.status === status);

  // Group dine-in orders by table for table view
  const dineInOrders = activeOrders.filter(o => o.order_type === 'dine_in' && o.table_number);
  const otherOrders = activeOrders.filter(o => o.order_type !== 'dine_in' || !o.table_number);

  if (loading) return <div className="flex items-center justify-center min-h-[60vh]"><Spinner size="xl" /></div>;

  return (
    <div className="space-y-4">
      {/* Hidden audio for course fire notification */}
      <audio ref={audioRef} preload="auto">
        <source src="data:audio/wav;base64,UklGRl9vT19teleWQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQ==" type="audio/wav" />
      </audio>

      {/* Header */}
      <Card>
        <Card.Header>
          <Card.Title>
            <div className="flex items-center gap-2">
              <ChefHat className="w-5 h-5" /> Kitchen Display System
              {activeOrders.length > 0 && (
                <Badge variant="danger">{activeOrders.length} active</Badge>
              )}
            </div>
          </Card.Title>
          <div className="flex items-center gap-3">
            <div className="flex bg-gray-100 rounded-lg p-1">
              {['kanban', 'course', 'table'].map(mode => (
                <button key={mode} onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 rounded text-sm font-medium transition-all capitalize ${viewMode === mode ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}>
                  {mode === 'table' ? 'By Table' : mode === 'course' ? 'By Course' : 'Kanban'}
                </button>
              ))}
            </div>
            <button onClick={() => setSoundEnabled(!soundEnabled)}
              className={`p-2 rounded-lg transition-colors ${soundEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}
              title={soundEnabled ? 'Sound on' : 'Sound off'}>
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)}
                className="w-4 h-4 text-primary-600 rounded" />
              Auto-refresh
            </label>
          </div>
        </Card.Header>
      </Card>

      {/* Course Fire Notifications Banner */}
      {courseFires.length > 0 && (
        <div className="bg-orange-50 border-2 border-orange-300 rounded-xl p-3">
          <div className="flex items-center gap-2 mb-2">
            <Flame className="w-5 h-5 text-orange-600" />
            <span className="text-sm font-bold text-orange-800">Recent Course Calls</span>
            <button onClick={() => setCourseFires([])} className="ml-auto text-xs text-orange-500 hover:text-orange-700">Clear</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {courseFires.slice(0, 5).map((fire, idx) => (
              <div key={idx} className="bg-white border border-orange-200 rounded-lg px-3 py-1.5 text-sm font-bold text-orange-800 flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-500" />
                {fire.label}
                <span className="text-xs text-orange-400 font-normal">{formatElapsed(fire.time)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== KANBAN VIEW ===== */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { status: 'pending', color: 'yellow', label: 'Pending' },
            { status: 'preparing', color: 'blue', label: 'Preparing' },
            { status: 'ready', color: 'green', label: 'Ready' },
          ].map(col => {
            const orders = getOrdersByStatus(col.status);
            return (
              <div key={col.status}>
                <div className="flex items-center gap-2 mb-3 px-2">
                  <div className={`w-3 h-3 rounded-full bg-${col.color}-500`} />
                  <h3 className="font-bold text-gray-700">{col.label} ({orders.length})</h3>
                </div>
                <div className="space-y-3">
                  {orders.map(order => (
                    <OrderCard key={order.id} order={order}
                      onStatusUpdate={updateStatus}
                      onCourseStatusUpdate={updateCourseStatus}
                      onFireCourse={fireCourse} />
                  ))}
                  {orders.length === 0 && <EmptyColumn text={`No ${col.label.toLowerCase()} orders`} />}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===== COURSE VIEW ===== */}
      {viewMode === 'course' && (
        <div className="space-y-4">
          {activeOrders.filter(o => o.courses && o.courses.length > 0).map(order => (
            <Card key={order.id}>
              <Card.Header>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-lg">{order.order_number}</span>
                  <OrderTypeBadge order={order} />
                  <Badge variant={order.status === 'pending' ? 'warning' : order.status === 'preparing' ? 'info' : 'success'}>
                    {order.status}
                  </Badge>
                  <span className="text-sm text-gray-500">{order.customer_name || 'Walk-in'}</span>
                  <span className="text-sm text-gray-400 flex items-center gap-1"><Clock className="w-3 h-3" />{formatElapsed(order.created_at)}</span>
                </div>
              </Card.Header>
              <Card.Content>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {order.courses.map(oc => {
                    // Get items for this course
                    const courseItems = (order.items || []).filter(i => i.course_id === oc.course_id);
                    return (
                      <div key={oc.course_id} className={`border-2 rounded-xl p-3 transition-all ${
                        oc.status === 'fired' ? 'border-orange-400 bg-orange-50' :
                        oc.status === 'preparing' ? 'border-blue-400 bg-blue-50' :
                        oc.status === 'ready' ? 'border-green-400 bg-green-50' :
                        oc.status === 'served' ? 'border-gray-300 bg-gray-100' :
                        'border-gray-200'
                      }`}>
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-semibold text-sm">{oc.course_name}</h4>
                            {oc.call_type && (
                              <span className="text-[9px] bg-orange-200 text-orange-700 px-1 py-0.5 rounded font-bold uppercase">
                                {oc.call_type.replace('_', ' ')}
                              </span>
                            )}
                          </div>
                          <Badge size="sm" variant={
                            oc.status === 'waiting' ? 'default' : oc.status === 'fired' ? 'warning' :
                            oc.status === 'preparing' ? 'info' : oc.status === 'ready' ? 'success' : 'default'
                          }>{oc.status}</Badge>
                        </div>
                        {/* Elapsed since fired */}
                        {oc.fired_at && (
                          <div className="text-[10px] text-gray-500 mb-1.5 flex items-center gap-1">
                            <Timer className="w-3 h-3" /> Fired {formatElapsed(oc.fired_at)} ago
                          </div>
                        )}
                        {/* Items for this course */}
                        {courseItems.length > 0 ? courseItems.map((item, idx) => (
                          <div key={idx} className={`text-sm py-0.5 flex justify-between ${item.voided_at ? 'line-through text-red-400' : 'text-gray-700'}`}>
                            <span>
                              {item.quantity}x {item.menu_item_name}
                              {item.voided_at && <span className="ml-1 text-[9px] bg-red-100 text-red-600 px-1 rounded font-bold">VOID</span>}
                            </span>
                            {item.special_instructions && <span className="text-[10px] text-amber-600 italic">{item.special_instructions}</span>}
                          </div>
                        )) : (oc.items || []).map((item, idx) => (
                          <div key={idx} className="text-sm text-gray-700 py-0.5">
                            {item.quantity}x {item.menu_item_name}
                          </div>
                        ))}
                        <div className="mt-2 flex gap-1">
                          {oc.status === 'waiting' && (
                            <Button size="sm" onClick={() => fireCourse(order.id, oc.course_id)}>
                              <Flame className="w-3 h-3 mr-1" />Fire
                            </Button>
                          )}
                          {oc.status === 'fired' && (
                            <Button size="sm" variant="secondary" onClick={() => updateCourseStatus(order.id, oc.course_id, 'preparing')}>
                              Start Prep
                            </Button>
                          )}
                          {oc.status === 'preparing' && (
                            <Button size="sm" onClick={() => updateCourseStatus(order.id, oc.course_id, 'ready')}>
                              <CheckCircle className="w-3 h-3 mr-1" />Ready
                            </Button>
                          )}
                          {oc.status === 'ready' && (
                            <Button size="sm" variant="secondary" onClick={() => updateCourseStatus(order.id, oc.course_id, 'served')}>
                              Served
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card.Content>
            </Card>
          ))}
          {/* Orders without courses */}
          {activeOrders.filter(o => !o.courses || o.courses.length === 0).length > 0 && (
            <Card>
              <Card.Header><Card.Title>Orders Without Courses</Card.Title></Card.Header>
              <Card.Content>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {activeOrders.filter(o => !o.courses || o.courses.length === 0).map(order => (
                    <OrderCard key={order.id} order={order} onStatusUpdate={updateStatus} onCourseStatusUpdate={() => {}} onFireCourse={() => {}} />
                  ))}
                </div>
              </Card.Content>
            </Card>
          )}
        </div>
      )}

      {/* ===== TABLE VIEW ===== */}
      {viewMode === 'table' && (
        <div className="space-y-4">
          {/* Dine-in orders grouped by table */}
          {dineInOrders.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {dineInOrders.map(order => (
                <Card key={order.id} className="overflow-hidden">
                  <div className="bg-blue-600 text-white px-4 py-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Utensils className="w-4 h-4" />
                      <span className="font-bold">Table {order.table_number}</span>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="opacity-80">#{order.order_number}</span>
                      <span className="flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5" />
                        {formatElapsed(order.session?.seated_at || order.created_at)}
                      </span>
                    </div>
                  </div>
                  <Card.Content>
                    {/* Course progress bar */}
                    {order.courses && order.courses.length > 0 && (
                      <div className="mb-3">
                        <div className="flex gap-1 mb-1">
                          {order.courses.map(oc => {
                            const colors = {
                              waiting: 'bg-gray-200',
                              fired: 'bg-orange-400',
                              preparing: 'bg-blue-400',
                              ready: 'bg-green-400',
                              served: 'bg-green-600',
                            };
                            return (
                              <div key={oc.course_id} className="flex-1">
                                <div className={`h-2 rounded-full ${colors[oc.status] || colors.waiting}`} title={`${oc.course_name}: ${oc.status}`} />
                                <div className="text-[8px] text-center text-gray-500 mt-0.5">{oc.course_name}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Items grouped by course */}
                    {order.courses && order.courses.length > 0 ? (
                      order.courses.map(oc => {
                        const courseItems = (order.items || []).filter(i => i.course_id === oc.course_id);
                        if (courseItems.length === 0) return null;
                        return (
                          <div key={oc.course_id} className="mb-2">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${
                                oc.status === 'fired' ? 'text-orange-600' :
                                oc.status === 'preparing' ? 'text-blue-600' :
                                oc.status === 'ready' ? 'text-green-600' :
                                oc.status === 'served' ? 'text-gray-400' :
                                'text-gray-500'
                              }`}>{oc.course_name}</span>
                              {oc.fired_at && oc.status !== 'served' && (
                                <span className="text-[9px] text-gray-400">{formatElapsed(oc.fired_at)}</span>
                              )}
                              {oc.status === 'waiting' && (
                                <button onClick={() => fireCourse(order.id, oc.course_id)}
                                  className="ml-auto text-[10px] px-1.5 py-0.5 bg-orange-500 text-white rounded font-bold hover:bg-orange-600 flex items-center gap-0.5">
                                  <Flame className="w-2.5 h-2.5" /> FIRE
                                </button>
                              )}
                              {oc.status === 'fired' && (
                                <button onClick={() => updateCourseStatus(order.id, oc.course_id, 'preparing')}
                                  className="ml-auto text-[10px] px-1.5 py-0.5 bg-blue-500 text-white rounded font-bold hover:bg-blue-600">
                                  START
                                </button>
                              )}
                              {oc.status === 'preparing' && (
                                <button onClick={() => updateCourseStatus(order.id, oc.course_id, 'ready')}
                                  className="ml-auto text-[10px] px-1.5 py-0.5 bg-green-500 text-white rounded font-bold hover:bg-green-600">
                                  READY
                                </button>
                              )}
                              {oc.status === 'ready' && (
                                <button onClick={() => updateCourseStatus(order.id, oc.course_id, 'served')}
                                  className="ml-auto text-[10px] px-1.5 py-0.5 bg-gray-500 text-white rounded font-bold hover:bg-gray-600">
                                  SERVED
                                </button>
                              )}
                            </div>
                            {courseItems.map((item, idx) => (
                              <div key={idx} className={`text-sm py-0.5 pl-2 ${item.voided_at ? 'line-through text-red-400' : ''}`}>
                                <span className="font-mono text-gray-400 mr-1">{item.quantity}x</span>
                                {item.menu_item_name}
                                {item.voided_at && <span className="ml-1 text-[9px] bg-red-100 text-red-600 px-1 rounded font-bold">VOID</span>}
                                {item.special_instructions && (
                                  <div className="text-[10px] text-amber-600 italic pl-5">→ {item.special_instructions}</div>
                                )}
                                {item.modifiers && item.modifiers.length > 0 && (
                                  <div className="text-[10px] text-gray-400 pl-5">+ {item.modifiers.map(m => m.name).join(', ')}</div>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })
                    ) : (
                      /* Items without courses */
                      (order.items || []).map((item, idx) => (
                        <div key={idx} className={`text-sm py-0.5 ${item.voided_at ? 'line-through text-red-400' : ''}`}>
                          <span className="font-mono text-gray-400 mr-1">{item.quantity}x</span>
                          {item.menu_item_name}
                          {item.voided_at && <span className="ml-1 text-[9px] bg-red-100 text-red-600 px-1 rounded font-bold">VOID</span>}
                          {item.special_instructions && (
                            <div className="text-[10px] text-amber-600 italic pl-5">→ {item.special_instructions}</div>
                          )}
                        </div>
                      ))
                    )}

                    {/* Overall order actions */}
                    <div className="flex gap-2 mt-3 pt-2 border-t">
                      {order.status === 'pending' && (
                        <Button size="sm" onClick={() => updateStatus(order.id, 'preparing')}>Start Preparing</Button>
                      )}
                      {order.status === 'preparing' && (
                        <Button size="sm" onClick={() => updateStatus(order.id, 'ready')}>All Ready</Button>
                      )}
                      {order.status === 'ready' && (
                        <Button size="sm" variant="secondary" onClick={() => updateStatus(order.id, 'completed')}>Complete</Button>
                      )}
                    </div>
                  </Card.Content>
                </Card>
              ))}
            </div>
          )}

          {/* Takeaway / Delivery orders */}
          {otherOrders.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3 px-2">Takeaway & Delivery</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {otherOrders.map(order => (
                  <OrderCard key={order.id} order={order}
                    onStatusUpdate={updateStatus}
                    onCourseStatusUpdate={updateCourseStatus}
                    onFireCourse={fireCourse} />
                ))}
              </div>
            </div>
          )}

          {dineInOrders.length === 0 && otherOrders.length === 0 && (
            <EmptyColumn text="No active orders" />
          )}
        </div>
      )}
    </div>
  );
}

function OrderTypeBadge({ order }) {
  if (order.order_type === 'dine_in') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-semibold">
        <Utensils className="w-2.5 h-2.5" />
        {order.table_number ? `T${order.table_number}` : 'Dine-In'}
      </span>
    );
  }
  if (order.order_type === 'delivery') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-green-100 text-green-700 text-[10px] font-semibold">
        <Truck className="w-2.5 h-2.5" />DEL
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-semibold">
      <ShoppingBag className="w-2.5 h-2.5" />T/A
    </span>
  );
}

function OrderCard({ order, onStatusUpdate, onCourseStatusUpdate, onFireCourse }) {
  const [expanded, setExpanded] = useState(false);
  const [orderDetails, setOrderDetails] = useState(null);

  const loadDetails = async () => {
    if (!expanded && !orderDetails) {
      try {
        const res = await ordersAPI.getById(order.id);
        setOrderDetails(res.data);
      } catch (error) {}
    }
    setExpanded(!expanded);
  };

  const getUrgencyColor = () => {
    const diff = Math.floor((new Date() - new Date(order.created_at)) / 1000 / 60);
    if (diff > 30) return 'border-l-red-500';
    if (diff > 15) return 'border-l-orange-400';
    return 'border-l-blue-400';
  };

  return (
    <div className={`bg-white rounded-xl shadow-sm border-2 border-gray-200 border-l-4 ${getUrgencyColor()} p-3 cursor-pointer hover:shadow-md transition-all`}
      onClick={loadDetails}>
      <div className="flex justify-between items-start mb-2">
        <div>
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="font-bold text-sm">{order.order_number}</span>
            <OrderTypeBadge order={order} />
          </div>
          <div className="text-xs text-gray-500">{order.customer_name || 'Walk-in'}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-400 flex items-center gap-1"><Clock className="w-3 h-3" />{formatElapsed(order.created_at)}</div>
          <div className="text-xs text-gray-500">{order.item_count || (order.items || []).length} items</div>
        </div>
      </div>

      {/* Course status indicators */}
      {order.courses && order.courses.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {order.courses.map(oc => (
            <span key={oc.course_id} className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
              oc.status === 'waiting' ? 'bg-gray-100 text-gray-600' :
              oc.status === 'fired' ? 'bg-orange-100 text-orange-700' :
              oc.status === 'preparing' ? 'bg-blue-100 text-blue-700' :
              oc.status === 'ready' ? 'bg-green-100 text-green-700' :
              'bg-gray-200 text-gray-600'
            }`}>
              {oc.course_name}: {oc.status}
              {oc.fired_at && oc.status !== 'served' && <span className="ml-0.5 opacity-70">({formatElapsed(oc.fired_at)})</span>}
            </span>
          ))}
        </div>
      )}

      {expanded && orderDetails && (
        <div className="mt-2 pt-2 border-t" onClick={(e) => e.stopPropagation()}>
          <div className="space-y-1 mb-3">
            {(orderDetails.items || []).map((item, idx) => (
              <div key={idx} className={`text-sm flex justify-between ${item.voided_at ? 'line-through text-red-400' : ''}`}>
                <span>
                  {item.quantity}x {item.menu_item_name}
                  {item.voided_at && <span className="ml-1 text-[9px] bg-red-100 text-red-600 px-1 rounded font-bold">VOID</span>}
                  {item.modifiers?.length > 0 && <span className="text-xs text-gray-400 ml-1">({item.modifiers.map(m => m.name).join(', ')})</span>}
                </span>
                <span className="text-gray-500">${parseFloat(item.price).toFixed(2)}</span>
              </div>
            ))}
          </div>

          {/* Course fire controls */}
          {order.courses && order.courses.length > 0 && (
            <div className="space-y-2 mb-3 border-t pt-2">
              <div className="text-xs font-medium text-gray-500">Course Control:</div>
              {order.courses.map(oc => (
                <div key={oc.course_id} className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium">{oc.course_name}</span>
                    {oc.fired_at && <span className="text-[9px] text-gray-400">{formatElapsed(oc.fired_at)}</span>}
                  </div>
                  <div className="flex gap-1">
                    {oc.status === 'waiting' && (
                      <Button size="sm" onClick={() => onFireCourse(order.id, oc.course_id)}>
                        <Flame className="w-3 h-3" /> Fire
                      </Button>
                    )}
                    {oc.status === 'fired' && (
                      <Button size="sm" variant="secondary" onClick={() => onCourseStatusUpdate(order.id, oc.course_id, 'preparing')}>
                        Start
                      </Button>
                    )}
                    {oc.status === 'preparing' && (
                      <Button size="sm" onClick={() => onCourseStatusUpdate(order.id, oc.course_id, 'ready')}>
                        Ready
                      </Button>
                    )}
                    {oc.status === 'ready' && (
                      <Button size="sm" variant="secondary" onClick={() => onCourseStatusUpdate(order.id, oc.course_id, 'served')}>
                        Served
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            {order.status === 'pending' && (
              <Button size="sm" onClick={() => onStatusUpdate(order.id, 'preparing')}>Start Preparing</Button>
            )}
            {order.status === 'preparing' && (
              <Button size="sm" onClick={() => onStatusUpdate(order.id, 'ready')}>Mark Ready</Button>
            )}
            {order.status === 'ready' && (
              <Button size="sm" variant="secondary" onClick={() => onStatusUpdate(order.id, 'completed')}>Complete</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyColumn({ text }) {
  return (
    <div className="text-center py-8 text-gray-400 text-sm bg-gray-50 rounded-xl border-2 border-dashed border-gray-200">
      {text}
    </div>
  );
}

export default KitchenDisplay;
