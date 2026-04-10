import React, { useState, useEffect, useCallback } from 'react';
import { menuItemsAPI, modifiersAPI, stockAPI, menuCategoriesAPI, dietaryTagsAPI, modifierGroupsAPI, comboMealsAPI, coursesAPI, printStationsAPI, recommendationsAPI } from '../api';
import socket from '../socket';
import { Plus, Edit, Trash2, Search, Package, Tag, Layers, Grid3X3, Utensils, ChevronRight, ChevronDown, Clock, DollarSign, Flame, Star, GripVertical, Settings, AlertTriangle, RotateCcw, FileUp } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Modal from './ui/Modal';
import MenuImportModal from './Menu/MenuImportModal';
import Spinner from './ui/Spinner';
import { toast } from 'react-hot-toast';

const TABS = [
  { id: 'items', label: 'Menu Items', icon: Utensils },
  { id: 'categories', label: 'Categories', icon: Grid3X3 },
  { id: 'modifier-groups', label: 'Modifier Groups', icon: Layers },
  { id: 'combos', label: 'Combo Meals', icon: Package },
  { id: 'tags', label: 'Dietary Tags', icon: Tag },
  { id: 'recommendations', label: 'Recommendations', icon: Star },
];

const COURSE_TYPES = ['appetizer', 'soup', 'salad', 'first_course', 'second_course', 'main', 'dessert', 'beverage', 'side'];
const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function MenuManagement() {
  const [activeTab, setActiveTab] = useState('items');
  const [loading, setLoading] = useState(true);

  // Shared data
  const [menuItems, setMenuItems] = useState([]);
  const [modifiers, setModifiers] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryTree, setCategoryTree] = useState([]);
  const [tags, setTags] = useState([]);
  const [modifierGroups, setModifierGroups] = useState([]);
  const [combos, setCombos] = useState([]);
  const [courses, setCourses] = useState([]);
  const [stations, setStations] = useState([]);

  const loadData = useCallback(async () => {
    try {
      const [menuRes, modRes, stockRes, catRes, tagRes, mgRes, comboRes, courseRes, stationRes] = await Promise.all([
        menuItemsAPI.getAll(),
        modifiersAPI.getAll(),
        stockAPI.getAll(),
        menuCategoriesAPI.getAll(),
        dietaryTagsAPI.getAll(),
        modifierGroupsAPI.getAll(),
        comboMealsAPI.getAll(),
        coursesAPI.getAll(),
        printStationsAPI.getAll(),
      ]);
      setMenuItems(menuRes.data);
      setModifiers(modRes.data);
      setStockItems(stockRes.data);
      setCategories(catRes.data.categories || []);
      setCategoryTree(catRes.data.tree || []);
      setTags(tagRes.data);
      setModifierGroups(mgRes.data);
      setCombos(comboRes.data);
      setCourses(courseRes.data);
      setStations(stationRes.data);
      setLoading(false);
    } catch (error) {
      console.error('Error loading data:', error);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    socket.on('menu-items:updated', loadData);
    socket.on('menu-categories:updated', loadData);
    socket.on('modifier-groups:updated', loadData);
    socket.on('combo-meals:updated', loadData);
    return () => {
      socket.off('menu-items:updated', loadData);
      socket.off('menu-categories:updated', loadData);
      socket.off('modifier-groups:updated', loadData);
      socket.off('combo-meals:updated', loadData);
    };
  }, [loadData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2 bg-white rounded-xl p-2 shadow-sm border border-gray-200">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm transition-all ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-primary-600 to-primary-700 text-white shadow-md'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'items' && (
        <MenuItemsTab
          menuItems={menuItems}
          modifiers={modifiers}
          stockItems={stockItems}
          categories={categories}
          tags={tags}
          modifierGroups={modifierGroups}
          courses={courses}
          stations={stations}
          onReload={loadData}
        />
      )}
      {activeTab === 'categories' && (
        <CategoriesTab categories={categories} categoryTree={categoryTree} stations={stations} onReload={loadData} />
      )}
      {activeTab === 'modifier-groups' && (
        <ModifierGroupsTab modifierGroups={modifierGroups} modifiers={modifiers} onReload={loadData} />
      )}
      {activeTab === 'combos' && (
        <CombosTab combos={combos} menuItems={menuItems} categories={categories} onReload={loadData} />
      )}
      {activeTab === 'tags' && (
        <TagsTab tags={tags} onReload={loadData} />
      )}
      {activeTab === 'recommendations' && (
        <RecommendationsTab menuItems={menuItems} />
      )}
    </div>
  );
}

// ==================== MENU ITEMS TAB ====================
function MenuItemsTab({ menuItems, modifiers, stockItems, categories, tags, modifierGroups, courses, stations, onReload }) {
  const [showImportModal, setShowImportModal] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [formData, setFormData] = useState(getEmptyItemForm());

  function getEmptyItemForm() {
    return {
      name: '', description: '', price: '', category: '', image_url: '', is_available: true,
      modifiers: [], ingredients: [],
      category_id: '', preparation_time: '', calories: '', tax_rate: '0',
      display_order: '0', is_featured: false, is_seasonal: false, course_type: '',
      default_course_id: '', spice_level: '0', serving_size: '', print_station_id: '',
      tag_ids: [], modifier_group_ids: [],
      marketplace_price: '', marketplace_visible: true
    };
  }

  const handleOpenModal = async (item = null) => {
    if (item) {
      try {
        const res = await menuItemsAPI.getById(item.id);
        const data = res.data;
        setFormData({
          name: data.name || '', description: data.description || '', price: data.price || '',
          category: data.category || '', image_url: data.image_url || '',
          is_available: data.is_available !== 0,
          modifiers: data.modifiers ? data.modifiers.map(m => m.id) : [],
          ingredients: data.ingredients ? data.ingredients.map(i => ({ stock_id: i.id, quantity_required: i.quantity_required })) : [],
          category_id: data.category_id || '', preparation_time: data.preparation_time || '',
          calories: data.calories || '', tax_rate: data.tax_rate || '0',
          display_order: data.display_order || '0', is_featured: !!data.is_featured,
          is_seasonal: !!data.is_seasonal, course_type: data.course_type || '',
          default_course_id: data.default_course_id || '', spice_level: data.spice_level || '0',
          serving_size: data.serving_size || '', print_station_id: data.print_station_id || '',
          tag_ids: data.tag_ids || [], modifier_group_ids: data.modifier_group_ids || [],
          marketplace_price: data.marketplace_price != null ? data.marketplace_price : '',
          marketplace_visible: data.marketplace_visible !== false
        });
        setEditingItem(item);
      } catch (e) {
        toast.error('Error loading item');
        return;
      }
    } else {
      setFormData(getEmptyItemForm());
      setEditingItem(null);
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = { ...formData, price: parseFloat(formData.price), tax_rate: parseFloat(formData.tax_rate || 0),
        display_order: parseInt(formData.display_order || 0), spice_level: parseInt(formData.spice_level || 0),
        preparation_time: formData.preparation_time ? parseInt(formData.preparation_time) : null,
        calories: formData.calories ? parseInt(formData.calories) : null,
        category_id: formData.category_id || null, default_course_id: formData.default_course_id || null,
        print_station_id: formData.print_station_id || null,
        marketplace_price: formData.marketplace_price !== '' ? parseFloat(formData.marketplace_price) : null };

      if (editingItem) {
        await menuItemsAPI.update(editingItem.id, data);
        toast.success('Menu item updated');
      } else {
        await menuItemsAPI.create(data);
        toast.success('Menu item created');
      }
      onReload();
      setShowModal(false);
    } catch (error) {
      toast.error('Error: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this menu item?')) {
      try {
        await menuItemsAPI.delete(id);
        toast.success('Deleted');
        onReload();
      } catch (error) {
        toast.error('Error: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  const toggleArrayItem = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: prev[field].includes(value)
        ? prev[field].filter(v => v !== value)
        : [...prev[field], value]
    }));
  };

  const addIngredient = () => setFormData(prev => ({ ...prev, ingredients: [...prev.ingredients, { stock_id: '', quantity_required: 1 }] }));
  const removeIngredient = (idx) => setFormData(prev => ({ ...prev, ingredients: prev.ingredients.filter((_, i) => i !== idx) }));
  const updateIngredient = (idx, field, val) => setFormData(prev => ({
    ...prev, ingredients: prev.ingredients.map((ing, i) => i === idx ? { ...ing, [field]: val } : ing)
  }));

  const [show86dOnly, setShow86dOnly] = useState(false);

  const filteredItems = menuItems.filter(item => {
    if (show86dOnly && !item.is_86d) return false;
    if (filterCategory !== 'all' && String(item.category_id) !== filterCategory && item.category !== filterCategory) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return item.name.toLowerCase().includes(q) || item.category?.toLowerCase().includes(q) || item.category_name?.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <>
      <MenuImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        mode="tenant"
        onSuccess={onReload}
      />
      <Card>
        <Card.Header>
          <Card.Title>Menu Items ({filteredItems.length})</Card.Title>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowImportModal(true)}>
              <FileUp className="w-4 h-4 mr-2" />
              Import from file
            </Button>
            <Button onClick={() => handleOpenModal()}>
              <Plus className="w-4 h-4 mr-2" />Add Item
            </Button>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="flex flex-wrap gap-4 mb-6">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              <input type="text" placeholder="Search menu items..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent" />
            </div>
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}
              className="px-4 py-2.5 border-2 border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
              <option value="all">All Categories</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button onClick={() => setShow86dOnly(!show86dOnly)}
              className={`px-4 py-2.5 border-2 rounded-lg font-medium transition-colors ${
                show86dOnly 
                  ? 'border-red-500 bg-red-50 text-red-700' 
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}>
              <AlertTriangle className="w-4 h-4 inline mr-2" />
              {show86dOnly ? 'Show All' : 'Show 86\'d Only'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map(item => (
              <div key={item.id} className="bg-white border-2 border-gray-200 rounded-xl p-4 hover:shadow-lg transition-all">
                {item.image_url ? (
                  <img src={item.image_url} alt={item.name} className="w-full h-32 object-cover rounded-lg mb-3" />
                ) : (
                  <div className="w-full h-32 bg-gradient-to-br from-primary-100 to-primary-200 rounded-lg mb-3 flex items-center justify-center">
                    <Package className="w-12 h-12 text-primary-400" />
                  </div>
                )}
                <div className="flex justify-between items-start mb-2">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-lg text-gray-900 truncate">{item.name}</h3>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {(item.category_name || item.category) && <Badge variant="info" size="sm">{item.category_name || (typeof item.category === 'object' ? item.category.name : item.category)}</Badge>}
                      {item.course_type && <Badge variant="default" size="sm">{item.course_type}</Badge>}
                      {item.is_featured ? <Badge variant="warning" size="sm"><Star className="w-3 h-3 inline mr-0.5" />Featured</Badge> : null}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    {item.is_86d ? (
                      <Badge variant="danger" size="sm" className="bg-red-600">86'd</Badge>
                    ) : (
                      <Badge variant={item.is_available ? 'success' : 'danger'} size="sm">
                        {item.is_available ? 'On' : 'Off'}
                      </Badge>
                    )}
                  </div>
                </div>
                {item.tags && item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2">
                    {item.tags.map(t => (
                      <span key={t.id} className="text-xs px-1.5 py-0.5 rounded-full" style={{ backgroundColor: t.color + '20', color: t.color }}>
                        {t.icon} {t.name}
                      </span>
                    ))}
                  </div>
                )}
                {item.description && <p className="text-sm text-gray-600 mb-2 line-clamp-2">{item.description}</p>}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xl font-bold text-primary-600">${parseFloat(item.price).toFixed(2)}</span>
                    {item.preparation_time && <span className="text-xs text-gray-500 ml-2"><Clock className="w-3 h-3 inline" /> {item.preparation_time}min</span>}
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => handleOpenModal(item)}><Edit className="w-4 h-4" /></Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(item.id)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {filteredItems.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Package className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No menu items found</p>
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Add/Edit Item Modal */}
      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editingItem ? 'Edit Menu Item' : 'Add Menu Item'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
          {/* Basic Info */}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <textarea className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-vertical min-h-[60px]"
                value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Price *</label>
              <input type="number" step="0.01" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.category_id} onChange={(e) => {
                  const cat = categories.find(c => c.id === parseInt(e.target.value));
                  setFormData({ ...formData, category_id: e.target.value, category: cat ? cat.name : formData.category });
                }}>
                <option value="">Select category</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {/* Course & Prep */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Course Type</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.course_type} onChange={(e) => setFormData({ ...formData, course_type: e.target.value })}>
                <option value="">None</option>
                {COURSE_TYPES.map(ct => <option key={ct} value={ct}>{ct.replace('_', ' ')}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Default Course</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.default_course_id} onChange={(e) => setFormData({ ...formData, default_course_id: e.target.value })}>
                <option value="">None</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Prep Time (min)</label>
              <input type="number" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.preparation_time} onChange={(e) => setFormData({ ...formData, preparation_time: e.target.value })} />
            </div>
          </div>

          {/* Details */}
          <div className="grid grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Tax Rate (%)</label>
              <input type="number" step="0.01" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.tax_rate} onChange={(e) => setFormData({ ...formData, tax_rate: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Calories</label>
              <input type="number" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.calories} onChange={(e) => setFormData({ ...formData, calories: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Spice Level</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.spice_level} onChange={(e) => setFormData({ ...formData, spice_level: e.target.value })}>
                {[0,1,2,3,4,5].map(l => <option key={l} value={l}>{l === 0 ? 'None' : '🌶️'.repeat(l)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Serving Size</label>
              <input type="text" placeholder="e.g., 250ml" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.serving_size} onChange={(e) => setFormData({ ...formData, serving_size: e.target.value })} />
            </div>
          </div>

          {/* Station & Flags */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Print Station (override)</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.print_station_id} onChange={(e) => setFormData({ ...formData, print_station_id: e.target.value })}>
                <option value="">Use category default</option>
                {stations.map(s => <option key={s.id} value={s.id}>{s.name} ({s.station_type})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Image URL</label>
              <input type="url" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.image_url} onChange={(e) => setFormData({ ...formData, image_url: e.target.value })} />
            </div>
          </div>

          <div className="flex gap-6">
            {[{ field: 'is_available', label: 'Available' }, { field: 'is_featured', label: 'Featured' }, { field: 'is_seasonal', label: 'Seasonal' }].map(({ field, label }) => (
              <label key={field} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                  checked={formData[field]} onChange={(e) => setFormData({ ...formData, [field]: e.target.checked })} />
                <span className="text-sm font-medium text-gray-700">{label}</span>
              </label>
            ))}
          </div>

          {/* Marketplace overrides */}
          <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 space-y-3">
            <p className="text-xs font-semibold text-teal-800 uppercase tracking-wide">Marketplace</p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Marketplace Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Same as POS price"
                  className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent"
                  value={formData.marketplace_price}
                  onChange={(e) => setFormData({ ...formData, marketplace_price: e.target.value })}
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 text-teal-600 rounded focus:ring-teal-500"
                    checked={formData.marketplace_visible}
                    onChange={(e) => setFormData({ ...formData, marketplace_visible: e.target.checked })}
                  />
                  <span className="text-sm font-medium text-gray-700">Visible on marketplace</span>
                </label>
              </div>
            </div>
          </div>

          {/* Dietary Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Dietary Tags & Allergens</label>
            <div className="flex flex-wrap gap-2 border-2 border-gray-200 rounded-lg p-3">
              {tags.map(tag => (
                <button key={tag.id} type="button"
                  onClick={() => toggleArrayItem('tag_ids', tag.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                    formData.tag_ids.includes(tag.id) ? 'ring-2 ring-offset-1' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: tag.color + '20', color: tag.color, borderColor: tag.color }}>
                  {tag.icon} {tag.name}
                </button>
              ))}
            </div>
          </div>

          {/* Modifier Groups */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Modifier Groups</label>
            <div className="space-y-2 border-2 border-gray-200 rounded-lg p-3 max-h-32 overflow-y-auto">
              {modifierGroups.map(g => (
                <label key={g.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1.5 rounded">
                  <input type="checkbox" className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                    checked={formData.modifier_group_ids.includes(g.id)} onChange={() => toggleArrayItem('modifier_group_ids', g.id)} />
                  <span className="text-sm">{g.name}
                    {g.is_required ? <Badge variant="danger" size="sm" className="ml-1">Required</Badge> : null}
                    {g.max_selections > 0 ? <span className="text-xs text-gray-500 ml-1">(max {g.max_selections})</span> : null}
                  </span>
                </label>
              ))}
              {modifierGroups.length === 0 && <p className="text-sm text-gray-400">No modifier groups created yet</p>}
            </div>
          </div>

          {/* Legacy Modifiers */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Individual Modifiers</label>
            <div className="space-y-1 max-h-32 overflow-y-auto border-2 border-gray-200 rounded-lg p-3">
              {modifiers.map(mod => (
                <label key={mod.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1.5 rounded">
                  <input type="checkbox" className="w-4 h-4 text-primary-600 rounded focus:ring-primary-500"
                    checked={formData.modifiers.includes(mod.id)} onChange={() => toggleArrayItem('modifiers', mod.id)} />
                  <span className="flex-1 text-sm">{mod.name} ({mod.type})
                    {mod.price_adjustment !== 0 && <span className={mod.price_adjustment > 0 ? 'text-green-600' : 'text-red-600'}>
                      {' '}({mod.price_adjustment > 0 ? '+' : ''}${mod.price_adjustment.toFixed(2)})
                    </span>}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Ingredients */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-medium text-gray-700">Ingredients</label>
              <Button type="button" size="sm" variant="secondary" onClick={addIngredient}><Plus className="w-3 h-3 mr-1" />Add</Button>
            </div>
            <div className="space-y-2">
              {formData.ingredients.map((ing, idx) => (
                <div key={idx} className="flex gap-2">
                  <select className="flex-1 px-3 py-2 border-2 border-gray-300 rounded-lg text-sm" value={ing.stock_id}
                    onChange={(e) => updateIngredient(idx, 'stock_id', parseInt(e.target.value))}>
                    <option value="">Select</option>
                    {stockItems.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <input type="number" step="0.01" className="w-20 px-3 py-2 border-2 border-gray-300 rounded-lg text-sm" placeholder="Qty"
                    value={ing.quantity_required} onChange={(e) => updateIngredient(idx, 'quantity_required', parseFloat(e.target.value))} />
                  <Button type="button" size="sm" variant="danger" onClick={() => removeIngredient(idx)}><Trash2 className="w-3 h-3" /></Button>
                </div>
              ))}
            </div>
          </div>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">{editingItem ? 'Update' : 'Create'}</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  );
}

// ==================== CATEGORIES TAB ====================
function CategoriesTab({ categories, categoryTree, stations, onReload }) {
  const [showModal, setShowModal] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [formData, setFormData] = useState({
    name: '', description: '', parent_id: '', display_order: '0', icon: '', color: '#6366f1',
    is_active: true, available_from: '', available_until: '', available_days: [], print_station_id: ''
  });

  const handleOpen = (cat = null) => {
    if (cat) {
      setFormData({
        name: cat.name, description: cat.description || '', parent_id: cat.parent_id || '',
        display_order: cat.display_order || '0', icon: cat.icon || '', color: cat.color || '#6366f1',
        is_active: cat.is_active !== 0, available_from: cat.available_from || '',
        available_until: cat.available_until || '',
        available_days: cat.available_days ? cat.available_days.split(',').map(d => d.trim()) : [],
        print_station_id: cat.print_station_id || ''
      });
      setEditingCat(cat);
    } else {
      setFormData({ name: '', description: '', parent_id: '', display_order: '0', icon: '', color: '#6366f1',
        is_active: true, available_from: '', available_until: '', available_days: [], print_station_id: '' });
      setEditingCat(null);
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = { ...formData, display_order: parseInt(formData.display_order || 0),
        available_days: formData.available_days.length > 0 ? formData.available_days.join(',') : null,
        parent_id: formData.parent_id || null, print_station_id: formData.print_station_id || null };

      if (editingCat) {
        await menuCategoriesAPI.update(editingCat.id, data);
        toast.success('Category updated');
      } else {
        await menuCategoriesAPI.create(data);
        toast.success('Category created');
      }
      onReload();
      setShowModal(false);
    } catch (error) {
      toast.error('Error: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this category? Items will be unlinked.')) {
      try {
        await menuCategoriesAPI.delete(id);
        toast.success('Deleted');
        onReload();
      } catch (error) {
        toast.error('Error: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  const toggleDay = (day) => {
    setFormData(prev => ({
      ...prev,
      available_days: prev.available_days.includes(day) ? prev.available_days.filter(d => d !== day) : [...prev.available_days, day]
    }));
  };

  const renderCategoryNode = (cat, depth = 0) => (
    <div key={cat.id}>
      <div className={`flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors border-b border-gray-100`}
        style={{ paddingLeft: `${depth * 24 + 12}px` }}>
        <GripVertical className="w-4 h-4 text-gray-400 cursor-grab" />
        {cat.color && <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />}
        <div className="flex-1 min-w-0">
          <div className="font-medium text-gray-900">{cat.icon} {cat.name}</div>
          {cat.available_from && cat.available_until && (
            <div className="text-xs text-gray-500"><Clock className="w-3 h-3 inline" /> {cat.available_from} - {cat.available_until}</div>
          )}
          {cat.available_days && <div className="text-xs text-gray-500">{cat.available_days}</div>}
          {cat.station_name && <div className="text-xs text-blue-600">Station: {cat.station_name}</div>}
        </div>
        <Badge variant={cat.is_active ? 'success' : 'danger'} size="sm">{cat.is_active ? 'Active' : 'Inactive'}</Badge>
        <Button size="sm" variant="ghost" onClick={() => handleOpen(cat)}><Edit className="w-4 h-4" /></Button>
        <Button size="sm" variant="danger" onClick={() => handleDelete(cat.id)}><Trash2 className="w-4 h-4" /></Button>
      </div>
      {cat.children && cat.children.map(child => renderCategoryNode(child, depth + 1))}
    </div>
  );

  return (
    <>
      <Card>
        <Card.Header>
          <Card.Title>Categories ({categories.length})</Card.Title>
          <Button onClick={() => handleOpen()}><Plus className="w-4 h-4 mr-2" />Add Category</Button>
        </Card.Header>
        <Card.Content>
          {categoryTree.length > 0 ? (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              {categoryTree.map(cat => renderCategoryNode(cat))}
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500">
              <Grid3X3 className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No categories yet</p>
            </div>
          )}
        </Card.Content>
      </Card>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editingCat ? 'Edit Category' : 'Add Category'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Parent Category</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.parent_id} onChange={(e) => setFormData({ ...formData, parent_id: e.target.value })}>
                <option value="">None (top level)</option>
                {categories.filter(c => !editingCat || c.id !== editingCat.id).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Print Station</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.print_station_id} onChange={(e) => setFormData({ ...formData, print_station_id: e.target.value })}>
                <option value="">None</option>
                {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Icon (emoji)</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.icon} onChange={(e) => setFormData({ ...formData, icon: e.target.value })} placeholder="🍝" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Color</label>
              <div className="flex gap-2 items-center">
                <input type="color" className="w-10 h-10 rounded cursor-pointer border-0"
                  value={formData.color} onChange={(e) => setFormData({ ...formData, color: e.target.value })} />
                <input type="text" className="flex-1 px-3 py-2 border-2 border-gray-300 rounded-lg" value={formData.color}
                  onChange={(e) => setFormData({ ...formData, color: e.target.value })} />
              </div>
            </div>
          </div>

          {/* Time Scheduling */}
          <div className="border-t border-gray-200 pt-4">
            <h4 className="text-sm font-medium text-gray-700 mb-3">Availability Schedule (optional)</h4>
            <div className="grid grid-cols-2 gap-4 mb-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Available From</label>
                <input type="time" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                  value={formData.available_from} onChange={(e) => setFormData({ ...formData, available_from: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Available Until</label>
                <input type="time" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                  value={formData.available_until} onChange={(e) => setFormData({ ...formData, available_until: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Available Days</label>
              <div className="flex gap-2">
                {DAYS_OF_WEEK.map(day => (
                  <button key={day} type="button" onClick={() => toggleDay(day)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      formData.available_days.includes(day) ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}>{day}</button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 text-primary-600 rounded" checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} />
            <span className="text-sm font-medium text-gray-700">Active</span>
          </label>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">{editingCat ? 'Update' : 'Create'}</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  );
}

// ==================== MODIFIER GROUPS TAB ====================
function ModifierGroupsTab({ modifierGroups, modifiers, onReload }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState({
    name: '', display_order: '0', is_required: false, min_selections: '0', max_selections: '0'
  });

  const handleOpen = (group = null) => {
    if (group) {
      setFormData({
        name: group.name, display_order: group.display_order || '0',
        is_required: !!group.is_required, min_selections: group.min_selections || '0',
        max_selections: group.max_selections || '0'
      });
      setEditing(group);
    } else {
      setFormData({ name: '', display_order: '0', is_required: false, min_selections: '0', max_selections: '0' });
      setEditing(null);
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = { ...formData, display_order: parseInt(formData.display_order),
        min_selections: parseInt(formData.min_selections), max_selections: parseInt(formData.max_selections) };

      if (editing) {
        await modifierGroupsAPI.update(editing.id, data);
        toast.success('Group updated');
      } else {
        await modifierGroupsAPI.create(data);
        toast.success('Group created');
      }
      onReload();
      setShowModal(false);
    } catch (error) {
      toast.error('Error: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this modifier group? Modifiers will be unlinked.')) {
      try {
        await modifierGroupsAPI.delete(id);
        toast.success('Deleted');
        onReload();
      } catch (error) {
        toast.error('Error: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  // Handle assigning a modifier to a group
  const assignModifierToGroup = async (modifierId, groupId) => {
    try {
      await modifiersAPI.update(modifierId, {
        ...modifiers.find(m => m.id === modifierId),
        group_id: groupId || null
      });
      onReload();
    } catch (error) {
      toast.error('Error assigning modifier');
    }
  };

  return (
    <>
      <Card>
        <Card.Header>
          <Card.Title>Modifier Groups ({modifierGroups.length})</Card.Title>
          <Button onClick={() => handleOpen()}><Plus className="w-4 h-4 mr-2" />Add Group</Button>
        </Card.Header>
        <Card.Content>
          {modifierGroups.length > 0 ? (
            <div className="space-y-4">
              {modifierGroups.map(group => (
                <div key={group.id} className="border-2 border-gray-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="font-bold text-gray-900">{group.name}</h3>
                      <div className="flex gap-2 mt-1">
                        {group.is_required ? <Badge variant="danger" size="sm">Required</Badge> : <Badge variant="default" size="sm">Optional</Badge>}
                        {group.min_selections > 0 && <Badge variant="info" size="sm">Min: {group.min_selections}</Badge>}
                        {group.max_selections > 0 && <Badge variant="info" size="sm">Max: {group.max_selections}</Badge>}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => handleOpen(group)}><Edit className="w-4 h-4" /></Button>
                      <Button size="sm" variant="danger" onClick={() => handleDelete(group.id)}><Trash2 className="w-4 h-4" /></Button>
                    </div>
                  </div>
                  {group.modifiers && group.modifiers.length > 0 ? (
                    <div className="space-y-1">
                      {group.modifiers.map(mod => (
                        <div key={mod.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                          <span>{mod.name}</span>
                          <span className="text-gray-500">{mod.price_adjustment !== 0 ? `${mod.price_adjustment > 0 ? '+' : ''}$${mod.price_adjustment.toFixed(2)}` : 'No charge'}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400 italic">No modifiers assigned to this group</p>
                  )}
                  {/* Unassigned modifiers dropdown */}
                  <div className="mt-3">
                    <select className="text-sm px-3 py-1.5 border border-gray-300 rounded-lg"
                      onChange={(e) => { if (e.target.value) { assignModifierToGroup(parseInt(e.target.value), group.id); e.target.value = ''; } }}
                      value="">
                      <option value="">+ Add modifier to group...</option>
                      {modifiers.filter(m => !m.group_id || m.group_id !== group.id).map(m => (
                        <option key={m.id} value={m.id}>{m.name} ({m.type})</option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500">
              <Layers className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No modifier groups yet</p>
            </div>
          )}
        </Card.Content>
      </Card>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Modifier Group' : 'Add Modifier Group'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Group Name *</label>
            <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required placeholder="e.g., Choose Size, Add Toppings" />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Min Selections</label>
              <input type="number" min="0" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.min_selections} onChange={(e) => setFormData({ ...formData, min_selections: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max Selections</label>
              <input type="number" min="0" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.max_selections} onChange={(e) => setFormData({ ...formData, max_selections: e.target.value })} />
              <p className="text-xs text-gray-400 mt-1">0 = unlimited</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Display Order</label>
              <input type="number" min="0" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.display_order} onChange={(e) => setFormData({ ...formData, display_order: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 text-primary-600 rounded" checked={formData.is_required}
              onChange={(e) => setFormData({ ...formData, is_required: e.target.checked })} />
            <span className="text-sm font-medium text-gray-700">Required (customer must make a selection)</span>
          </label>
          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Update' : 'Create'}</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  );
}

// ==================== COMBOS TAB ====================
function CombosTab({ combos, menuItems, categories, onReload }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState({
    name: '', description: '', price: '', discount_type: 'fixed', discount_value: '0',
    is_active: true, category_id: '', image_url: '', items: []
  });

  const handleOpen = (combo = null) => {
    if (combo) {
      setFormData({
        name: combo.name, description: combo.description || '', price: combo.price,
        discount_type: combo.discount_type || 'fixed', discount_value: combo.discount_value || '0',
        is_active: combo.is_active !== 0, category_id: combo.category_id || '', image_url: combo.image_url || '',
        items: combo.items || []
      });
      setEditing(combo);
    } else {
      setFormData({ name: '', description: '', price: '', discount_type: 'fixed', discount_value: '0',
        is_active: true, category_id: '', image_url: '', items: [] });
      setEditing(null);
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const data = { ...formData, price: parseFloat(formData.price), discount_value: parseFloat(formData.discount_value || 0),
        category_id: formData.category_id || null };

      if (editing) {
        await comboMealsAPI.update(editing.id, data);
        toast.success('Combo updated');
      } else {
        await comboMealsAPI.create(data);
        toast.success('Combo created');
      }
      onReload();
      setShowModal(false);
    } catch (error) {
      toast.error('Error: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this combo meal?')) {
      try {
        await comboMealsAPI.delete(id);
        toast.success('Deleted');
        onReload();
      } catch (error) {
        toast.error('Error: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  const addComboItem = () => setFormData(prev => ({ ...prev, items: [...prev.items, { menu_item_id: '', is_required: true, group_name: '' }] }));
  const removeComboItem = (idx) => setFormData(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  const updateComboItem = (idx, field, val) => setFormData(prev => ({
    ...prev, items: prev.items.map((item, i) => i === idx ? { ...item, [field]: val } : item)
  }));

  return (
    <>
      <Card>
        <Card.Header>
          <Card.Title>Combo Meals ({combos.length})</Card.Title>
          <Button onClick={() => handleOpen()}><Plus className="w-4 h-4 mr-2" />Add Combo</Button>
        </Card.Header>
        <Card.Content>
          {combos.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {combos.map(combo => (
                <div key={combo.id} className="border-2 border-gray-200 rounded-xl p-4 hover:shadow-lg transition-all">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <h3 className="font-bold text-gray-900">{combo.name}</h3>
                      {combo.category_name && <Badge variant="info" size="sm">{combo.category_name}</Badge>}
                    </div>
                    <Badge variant={combo.is_active ? 'success' : 'danger'} size="sm">{combo.is_active ? 'Active' : 'Off'}</Badge>
                  </div>
                  {combo.description && <p className="text-sm text-gray-600 mb-2">{combo.description}</p>}
                  <div className="text-xl font-bold text-primary-600 mb-2">${parseFloat(combo.price).toFixed(2)}</div>
                  {combo.items && combo.items.length > 0 && (
                    <div className="space-y-1 border-t pt-2">
                      {combo.items.map((item, idx) => (
                        <div key={idx} className="text-sm text-gray-600 flex justify-between">
                          <span>{item.item_name}</span>
                          <span className="text-gray-400">${parseFloat(item.item_price).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1 mt-3 pt-2 border-t">
                    <Button size="sm" variant="ghost" onClick={() => handleOpen(combo)}><Edit className="w-4 h-4" /></Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(combo.id)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500">
              <Package className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p>No combo meals yet</p>
            </div>
          )}
        </Card.Content>
      </Card>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Combo Meal' : 'Add Combo Meal'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <textarea className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg resize-vertical min-h-[60px]"
                value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Price *</label>
              <input type="number" step="0.01" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.category_id} onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}>
                <option value="">None</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {/* Combo Items */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-medium text-gray-700">Included Items</label>
              <Button type="button" size="sm" variant="secondary" onClick={addComboItem}><Plus className="w-3 h-3 mr-1" />Add Item</Button>
            </div>
            <div className="space-y-2">
              {formData.items.map((item, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <select className="flex-1 px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                    value={item.menu_item_id} onChange={(e) => updateComboItem(idx, 'menu_item_id', parseInt(e.target.value))}>
                    <option value="">Select item</option>
                    {menuItems.map(mi => <option key={mi.id} value={mi.id}>{mi.name} (${parseFloat(mi.price).toFixed(2)})</option>)}
                  </select>
                  <input type="text" placeholder="Group" className="w-24 px-3 py-2 border-2 border-gray-300 rounded-lg text-sm"
                    value={item.group_name || ''} onChange={(e) => updateComboItem(idx, 'group_name', e.target.value)} />
                  <label className="flex items-center gap-1 text-sm whitespace-nowrap">
                    <input type="checkbox" checked={item.is_required} onChange={(e) => updateComboItem(idx, 'is_required', e.target.checked)} />
                    Req
                  </label>
                  <Button type="button" size="sm" variant="danger" onClick={() => removeComboItem(idx)}><Trash2 className="w-3 h-3" /></Button>
                </div>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 text-primary-600 rounded" checked={formData.is_active}
              onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} />
            <span className="text-sm font-medium text-gray-700">Active</span>
          </label>

          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Update' : 'Create'}</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  );
}

// ==================== TAGS TAB ====================
function TagsTab({ tags, onReload }) {
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ name: '', type: 'dietary', icon: '', color: '#22c55e' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await dietaryTagsAPI.create(formData);
      toast.success('Tag created');
      onReload();
      setShowModal(false);
    } catch (error) {
      toast.error('Error: ' + (error.response?.data?.error || error.message));
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this tag?')) {
      try {
        await dietaryTagsAPI.delete(id);
        toast.success('Deleted');
        onReload();
      } catch (error) {
        toast.error('Error: ' + (error.response?.data?.error || error.message));
      }
    }
  };

  const dietaryTags = tags.filter(t => t.type === 'dietary');
  const allergenTags = tags.filter(t => t.type === 'allergen');

  return (
    <>
      <Card>
        <Card.Header>
          <Card.Title>Dietary Tags & Allergens ({tags.length})</Card.Title>
          <Button onClick={() => { setFormData({ name: '', type: 'dietary', icon: '', color: '#22c55e' }); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-2" />Add Tag
          </Button>
        </Card.Header>
        <Card.Content>
          {/* Dietary */}
          <h3 className="font-semibold text-gray-700 mb-3">Dietary Labels</h3>
          <div className="flex flex-wrap gap-2 mb-6">
            {dietaryTags.map(tag => (
              <div key={tag.id} className="flex items-center gap-2 px-3 py-2 rounded-full border"
                style={{ backgroundColor: tag.color + '15', borderColor: tag.color + '40' }}>
                <span style={{ color: tag.color }}>{tag.icon} {tag.name}</span>
                <button onClick={() => handleDelete(tag.id)} className="text-gray-400 hover:text-red-500 transition-colors">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            {dietaryTags.length === 0 && <p className="text-sm text-gray-400">No dietary tags</p>}
          </div>

          {/* Allergens */}
          <h3 className="font-semibold text-gray-700 mb-3">Allergens</h3>
          <div className="flex flex-wrap gap-2">
            {allergenTags.map(tag => (
              <div key={tag.id} className="flex items-center gap-2 px-3 py-2 rounded-full border"
                style={{ backgroundColor: tag.color + '15', borderColor: tag.color + '40' }}>
                <span style={{ color: tag.color }}>{tag.icon} {tag.name}</span>
                <button onClick={() => handleDelete(tag.id)} className="text-gray-400 hover:text-red-500 transition-colors">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            {allergenTags.length === 0 && <p className="text-sm text-gray-400">No allergen tags</p>}
          </div>
        </Card.Content>
      </Card>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add Tag">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
            <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
              <select className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value })}>
                <option value="dietary">Dietary</option>
                <option value="allergen">Allergen</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Icon (emoji)</label>
              <input type="text" className="w-full px-3 py-2 border-2 border-gray-300 rounded-lg"
                value={formData.icon} onChange={(e) => setFormData({ ...formData, icon: e.target.value })} placeholder="🥬" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Color</label>
              <input type="color" className="w-full h-10 rounded cursor-pointer"
                value={formData.color} onChange={(e) => setFormData({ ...formData, color: e.target.value })} />
            </div>
          </div>
          <Modal.Footer>
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit">Create</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  );
}

// ==================== RECOMMENDATIONS TAB ====================
const REC_TYPES = [
  { value: 'frequently_ordered', label: 'Frequently Ordered', color: 'bg-blue-100 text-blue-800' },
  { value: 'goes_well_with', label: 'Goes Well With', color: 'bg-green-100 text-green-800' },
  { value: 'upsell', label: 'Upsell', color: 'bg-purple-100 text-purple-800' },
  { value: 'addon', label: 'Add-on', color: 'bg-amber-100 text-amber-800' },
  { value: 'wine_pairing', label: 'Wine Pairing', color: 'bg-red-100 text-red-800' },
  { value: 'food_pairing', label: 'Food Pairing', color: 'bg-orange-100 text-orange-800' },
];

function RecommendationsTab({ menuItems }) {
  const [sourceItemId, setSourceItemId] = useState(null);
  const [recs, setRecs] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ recommended_item_id: '', recommendation_type: 'frequently_ordered', priority: 0 });
  const [searchSource, setSearchSource] = useState('');
  const [searchTarget, setSearchTarget] = useState('');
  const [saving, setSaving] = useState(false);

  const loadRecs = useCallback(async (itemId) => {
    if (!itemId) return;
    setLoadingRecs(true);
    try {
      const res = await recommendationsAPI.getForItem(itemId);
      setRecs(res.data || []);
    } catch { setRecs([]); }
    finally { setLoadingRecs(false); }
  }, []);

  useEffect(() => { if (sourceItemId) loadRecs(sourceItemId); }, [sourceItemId, loadRecs]);

  const filteredSource = searchSource
    ? menuItems.filter(i => i.name.toLowerCase().includes(searchSource.toLowerCase()))
    : menuItems;

  const filteredTarget = menuItems.filter(i => {
    if (i.id === sourceItemId) return false;
    if (recs.some(r => r.recommended_item_id === i.id)) return false;
    if (searchTarget && !i.name.toLowerCase().includes(searchTarget.toLowerCase())) return false;
    return true;
  });

  const handleAdd = async () => {
    if (!addForm.recommended_item_id) return;
    setSaving(true);
    try {
      await recommendationsAPI.create(sourceItemId, addForm);
      toast.success('Recommendation added');
      setShowAddModal(false);
      setAddForm({ recommended_item_id: '', recommendation_type: 'frequently_ordered', priority: 0 });
      setSearchTarget('');
      loadRecs(sourceItemId);
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to add'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (recId) => {
    try {
      await recommendationsAPI.remove(sourceItemId, recId);
      toast.success('Removed');
      loadRecs(sourceItemId);
    } catch { toast.error('Failed to remove'); }
  };

  const getTypeBadge = (type) => {
    const t = REC_TYPES.find(r => r.value === type);
    return t ? <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${t.color}`}>{t.label}</span> : type;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Source item picker */}
      <Card className="lg:col-span-1">
        <div className="p-4 border-b border-gray-100">
          <h3 className="font-bold text-gray-900 text-sm">Select Menu Item</h3>
          <input
            type="text" placeholder="Search items..." value={searchSource}
            onChange={e => setSearchSource(e.target.value)}
            className="w-full mt-2 px-3 py-2 border border-gray-200 rounded-lg text-sm"
          />
        </div>
        <div className="max-h-[60vh] overflow-y-auto divide-y divide-gray-50">
          {filteredSource.slice(0, 50).map(item => (
            <button key={item.id} onClick={() => { setSourceItemId(item.id); setSearchSource(''); }}
              className={`w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-gray-50 transition-colors ${sourceItemId === item.id ? 'bg-primary-50 border-l-3 border-primary-500' : ''}`}>
              {item.image_url ? (
                <img src={item.image_url} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-xs">🍽️</div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                <p className="text-xs text-gray-500">{typeof item.category === 'object' ? item.category.name : item.category || 'Uncategorized'} · ${parseFloat(item.price || 0).toFixed(2)}</p>
              </div>
            </button>
          ))}
        </div>
      </Card>

      {/* Recommendations list */}
      <Card className="lg:col-span-2">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 text-sm">
              {sourceItemId ? `Recommendations for "${menuItems.find(i => i.id === sourceItemId)?.name}"` : 'Select an item to manage recommendations'}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">Upsells, pairings, and add-on suggestions</p>
          </div>
          {sourceItemId && (
            <Button size="sm" onClick={() => setShowAddModal(true)} icon={<Plus size={14} />}>Add</Button>
          )}
        </div>

        {loadingRecs ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : !sourceItemId ? (
          <div className="text-center py-16 text-gray-400">
            <Star size={32} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm">Pick a menu item from the left to see and manage its recommendations</p>
          </div>
        ) : recs.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <p className="text-sm">No recommendations yet</p>
            <p className="text-xs mt-1">Click "Add" to create one</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {recs.map(rec => (
              <div key={rec.id} className="px-4 py-3 flex items-center gap-3">
                {rec.image_url ? (
                  <img src={rec.image_url} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-sm">🍽️</div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{rec.name}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {getTypeBadge(rec.recommendation_type)}
                    <span className="text-xs text-gray-400">Priority: {rec.priority}</span>
                    <span className="text-xs text-gray-500 font-medium">${parseFloat(rec.price || 0).toFixed(2)}</span>
                  </div>
                </div>
                <button onClick={() => handleDelete(rec.id)} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add Recommendation Modal */}
      {showAddModal && (
        <Modal isOpen onClose={() => setShowAddModal(false)} title="Add Recommendation">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Recommended Item</label>
              <input type="text" placeholder="Search items..." value={searchTarget} onChange={e => setSearchTarget(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mb-2" />
              <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-50">
                {filteredTarget.slice(0, 20).map(item => (
                  <button key={item.id}
                    onClick={() => setAddForm({ ...addForm, recommended_item_id: item.id })}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-gray-50 text-sm ${addForm.recommended_item_id === item.id ? 'bg-primary-50 text-primary-700 font-semibold' : ''}`}>
                    <span className="truncate">{item.name}</span>
                    <span className="text-xs text-gray-400 ml-auto">${parseFloat(item.price || 0).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
              <select value={addForm.recommendation_type} onChange={e => setAddForm({ ...addForm, recommendation_type: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm">
                {REC_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Priority (0-100)</label>
              <input type="number" min="0" max="100" value={addForm.priority}
                onChange={e => setAddForm({ ...addForm, priority: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" />
            </div>
          </div>
          <Modal.Footer>
            <Button variant="ghost" onClick={() => setShowAddModal(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!addForm.recommended_item_id || saving}>
              {saving ? 'Adding...' : 'Add Recommendation'}
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </div>
  );
}

export default MenuManagement;
