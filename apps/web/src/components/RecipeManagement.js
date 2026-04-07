import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { recipesAPI, kitchenStationsAPI } from '../api';
import api from '../api';
import { Plus, Edit2, Trash2, Search, ChefHat, X, GripVertical, Copy, DollarSign, Clock, Upload, AlertTriangle, Flame, Snowflake, CakeSlice, Salad, Wine } from 'lucide-react';
import Card from './ui/Card';
import Button from './ui/Button';
import Modal from './ui/Modal';
import { toast } from 'react-hot-toast';

const CATEGORIES = ['sauce', 'base', 'protein', 'garnish', 'pastry', 'beverage', 'side', 'other'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const ALLERGENS_LIST = ['Gluten', 'Dairy', 'Eggs', 'Nuts', 'Peanuts', 'Soy', 'Fish', 'Shellfish', 'Sesame', 'Celery', 'Mustard', 'Lupin'];

const STATION_ICONS = { hot: Flame, cold: Snowflake, pastry: CakeSlice, prep: Salad, bar: Wine };

function RecipeEditor({ recipe, stockItems, allRecipes, stations, onSave, onClose }) {
  const isEdit = !!recipe?.id;
  const [form, setForm] = useState({
    name: recipe?.name || '', description: recipe?.description || '', category: recipe?.category || '',
    yield_quantity: recipe?.yield_quantity || 1, yield_unit: recipe?.yield_unit || 'portion',
    prep_time_mins: recipe?.prep_time_mins || '', cost_per_yield: recipe?.cost_per_yield || '',
    station_id: recipe?.station_id || '', difficulty: recipe?.difficulty || 'medium',
    shelf_life_hours: recipe?.shelf_life_hours || '', par_level: recipe?.par_level || '',
    par_unit: recipe?.par_unit || '', chef_notes: recipe?.chef_notes || '',
    allergens: recipe?.allergens || [],
  });
  const [ingredients, setIngredients] = useState(recipe?.ingredients || []);
  const [instructions, setInstructions] = useState(recipe?.instructions || []);
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState('basics');

  const toggleAllergen = (a) => setForm(f => ({ ...f, allergens: f.allergens.includes(a) ? f.allergens.filter(x => x !== a) : [...f.allergens, a] }));
  const addIngredient = () => setIngredients(prev => [...prev, { stock_id: '', sub_recipe_id: '', quantity: '', unit: '', notes: '', type: 'stock' }]);
  const updateIngredient = (idx, field, value) => setIngredients(prev => prev.map((ing, i) => i === idx ? { ...ing, [field]: value } : ing));
  const removeIngredient = (idx) => setIngredients(prev => prev.filter((_, i) => i !== idx));
  const addStep = () => setInstructions(prev => [...prev, { step: prev.length + 1, text: '', time_mins: '' }]);
  const updateStep = (idx, field, value) => setInstructions(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  const removeStep = (idx) => setInstructions(prev => prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, step: i + 1 })));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Name is required');
    setSaving(true);
    try {
      const payload = {
        ...form,
        yield_quantity: parseFloat(form.yield_quantity) || 1,
        prep_time_mins: form.prep_time_mins ? parseInt(form.prep_time_mins) : null,
        cost_per_yield: form.cost_per_yield ? parseFloat(form.cost_per_yield) : null,
        station_id: form.station_id ? parseInt(form.station_id) : null,
        shelf_life_hours: form.shelf_life_hours ? parseInt(form.shelf_life_hours) : null,
        par_level: form.par_level ? parseFloat(form.par_level) : null,
        instructions: instructions.filter(s => s.text.trim()),
        ingredients: ingredients.filter(ing => (ing.type === 'stock' ? ing.stock_id : ing.sub_recipe_id) && ing.quantity)
          .map(ing => ({ stock_id: ing.type === 'stock' ? (ing.stock_id || null) : null, sub_recipe_id: ing.type === 'recipe' ? (ing.sub_recipe_id || null) : null, quantity: parseFloat(ing.quantity), unit: ing.unit || null, notes: ing.notes || null })),
      };
      if (isEdit) { await recipesAPI.update(recipe.id, payload); toast.success('Recipe updated'); }
      else { await recipesAPI.create(payload); toast.success('Recipe created'); }
      onSave();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to save recipe'); }
    finally { setSaving(false); }
  };

  const sections = [
    { id: 'basics', label: 'Details' },
    { id: 'ingredients', label: `Ingredients (${ingredients.length})` },
    { id: 'steps', label: `Steps (${instructions.length})` },
    { id: 'kitchen', label: 'Kitchen' },
  ];

  return (
    <Modal isOpen onClose={onClose} title={isEdit ? `Edit: ${recipe.name}` : 'New Recipe'} size="lg">
      <form onSubmit={handleSubmit}>
        {/* Section tabs */}
        <div className="flex gap-1 mb-4 border-b border-gray-200">
          {sections.map(s => (
            <button key={s.id} type="button" onClick={() => setActiveSection(s.id)}
              className={`px-3 py-2 text-xs font-medium transition-colors relative ${activeSection === s.id ? 'text-blue-600 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-blue-600' : 'text-gray-500 hover:text-gray-700'}`}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="max-h-[60vh] overflow-y-auto pr-1 space-y-4">
          {/* BASICS */}
          {activeSection === 'basics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Recipe Name *</label>
                  <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Bechamel Sauce" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                  <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                    <option value="">- select -</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Difficulty</label>
                  <div className="flex gap-2">
                    {DIFFICULTIES.map(d => (
                      <button key={d} type="button" onClick={() => setForm(f => ({ ...f, difficulty: d }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${form.difficulty === d ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}>
                        {d.charAt(0).toUpperCase() + d.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Yield Qty</label>
                  <input type="number" min="0.01" step="0.01" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={form.yield_quantity} onChange={e => setForm(f => ({ ...f, yield_quantity: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Yield Unit</label>
                  <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.yield_unit}
                    onChange={e => setForm(f => ({ ...f, yield_unit: e.target.value }))} placeholder="portion, litre, kg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prep Time (mins)</label>
                  <input type="number" min="0" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={form.prep_time_mins} onChange={e => setForm(f => ({ ...f, prep_time_mins: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cost / Yield ($)</label>
                  <input type="number" min="0" step="0.01" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={form.cost_per_yield} onChange={e => setForm(f => ({ ...f, cost_per_yield: e.target.value }))} />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                  <textarea rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </div>
              </div>
              {/* Allergens */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Allergens</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS_LIST.map(a => (
                    <button key={a} type="button" onClick={() => toggleAllergen(a)}
                      className={`px-2 py-0.5 rounded text-xs font-medium border ${form.allergens.includes(a) ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-500 border-gray-300'}`}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* INGREDIENTS */}
          {activeSection === 'ingredients' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-gray-700">Ingredients</h3>
                <button type="button" onClick={addIngredient} className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
              {ingredients.length === 0 && <p className="text-xs text-gray-400 italic">No ingredients added yet.</p>}
              <div className="space-y-2">
                {ingredients.map((ing, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-gray-50 rounded-lg p-2">
                    <select className="text-xs border border-gray-200 rounded px-2 py-1" value={ing.type || 'stock'}
                      onChange={e => updateIngredient(idx, 'type', e.target.value)}>
                      <option value="stock">Stock</option>
                      <option value="recipe">Sub-Recipe</option>
                    </select>
                    {(!ing.type || ing.type === 'stock') ? (
                      <select className="flex-1 text-xs border border-gray-200 rounded px-2 py-1" value={ing.stock_id}
                        onChange={e => updateIngredient(idx, 'stock_id', e.target.value)}>
                        <option value="">- stock item -</option>
                        {stockItems.map(s => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
                      </select>
                    ) : (
                      <select className="flex-1 text-xs border border-gray-200 rounded px-2 py-1" value={ing.sub_recipe_id}
                        onChange={e => updateIngredient(idx, 'sub_recipe_id', e.target.value)}>
                        <option value="">- recipe -</option>
                        {allRecipes.filter(r => r.id !== recipe?.id).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    )}
                    <input type="number" min="0.001" step="0.001" placeholder="Qty" className="w-20 text-xs border border-gray-200 rounded px-2 py-1"
                      value={ing.quantity} onChange={e => updateIngredient(idx, 'quantity', e.target.value)} />
                    <input placeholder="unit" className="w-14 text-xs border border-gray-200 rounded px-2 py-1"
                      value={ing.unit} onChange={e => updateIngredient(idx, 'unit', e.target.value)} />
                    <button type="button" onClick={() => removeIngredient(idx)} className="text-red-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEPS */}
          {activeSection === 'steps' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-gray-700">Method / Instructions</h3>
                <button type="button" onClick={addStep} className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Add step
                </button>
              </div>
              {instructions.length === 0 && <p className="text-xs text-gray-400 italic">No steps yet. Add steps for a complete recipe card.</p>}
              <div className="space-y-3">
                {instructions.map((step, idx) => (
                  <div key={idx} className="flex gap-2 bg-gray-50 rounded-lg p-3">
                    <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </div>
                    <div className="flex-1 space-y-1">
                      <textarea rows={2} className="w-full text-sm border border-gray-200 rounded px-2 py-1" placeholder="Describe this step..."
                        value={step.text} onChange={e => updateStep(idx, 'text', e.target.value)} />
                      <div className="flex items-center gap-2">
                        <Clock className="w-3 h-3 text-gray-400" />
                        <input type="number" min="0" placeholder="mins" className="w-16 text-xs border border-gray-200 rounded px-2 py-0.5"
                          value={step.time_mins || ''} onChange={e => updateStep(idx, 'time_mins', e.target.value ? parseInt(e.target.value) : '')} />
                        <span className="text-xs text-gray-400">minutes</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => removeStep(idx)} className="text-gray-400 hover:text-red-600 mt-0.5"><X className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* KITCHEN */}
          {activeSection === 'kitchen' && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kitchen Station</label>
                <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.station_id}
                  onChange={e => setForm(f => ({ ...f, station_id: e.target.value }))}>
                  <option value="">- no station -</option>
                  {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Shelf Life (hours)</label>
                  <input type="number" min="0" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    value={form.shelf_life_hours} onChange={e => setForm(f => ({ ...f, shelf_life_hours: e.target.value }))} placeholder="e.g. 48" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Par Level</label>
                  <div className="flex gap-2">
                    <input type="number" min="0" step="0.1" className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      value={form.par_level} onChange={e => setForm(f => ({ ...f, par_level: e.target.value }))} placeholder="e.g. 30" />
                    <input className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-sm" value={form.par_unit}
                      onChange={e => setForm(f => ({ ...f, par_unit: e.target.value }))} placeholder="unit" />
                  </div>
                  <p className="text-xs text-gray-400 mt-1">Minimum prep target — system uses max of par or sales forecast</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Chef's Notes</label>
                <textarea rows={3} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={form.chef_notes} onChange={e => setForm(f => ({ ...f, chef_notes: e.target.value }))}
                  placeholder="Tips, variations, plating notes..." />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 mt-3 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : (isEdit ? 'Save Changes' : 'Create Recipe')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function RecipeManagement() {
  const navigate = useNavigate();
  const [recipes, setRecipes] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stationFilter, setStationFilter] = useState('');
  const [editingRecipe, setEditingRecipe] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [costDetail, setCostDetail] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [recipesRes, stockRes, stationsRes] = await Promise.all([
        recipesAPI.getAll({ active: 'true' }),
        api.get('/stock'),
        kitchenStationsAPI.getAll(),
      ]);
      setRecipes(recipesRes.data || []);
      setStockItems(Array.isArray(stockRes.data) ? stockRes.data : stockRes.data?.items || []);
      setStations(stationsRes.data || []);
    } catch { toast.error('Failed to load recipes'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (recipe) => {
    if (!window.confirm(`Archive "${recipe.name}"?`)) return;
    try { await recipesAPI.remove(recipe.id); toast.success('Recipe archived'); load(); }
    catch { toast.error('Failed to archive'); }
  };

  const handleDuplicate = async (recipe) => {
    try { await recipesAPI.duplicate(recipe.id); toast.success(`Duplicated "${recipe.name}"`); load(); }
    catch { toast.error('Failed to duplicate'); }
  };

  const handleCostBreakdown = async (recipe) => {
    try { const res = await recipesAPI.costBreakdown(recipe.id); setCostDetail({ ...res.data, recipe_name: recipe.name }); }
    catch { toast.error('Failed to load cost breakdown'); }
  };

  const openEditor = async (recipe = null) => {
    if (recipe) {
      try { const res = await recipesAPI.getById(recipe.id); setEditingRecipe(res.data); }
      catch { setEditingRecipe(recipe); }
    } else { setEditingRecipe(null); }
    setShowEditor(true);
  };

  const filtered = recipes.filter(r => {
    const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = !categoryFilter || r.category === categoryFilter;
    const matchStation = !stationFilter || String(r.station_id) === stationFilter;
    return matchSearch && matchCat && matchStation;
  });

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <ChefHat className="w-7 h-7 text-orange-500" />
          <h1 className="text-2xl font-bold text-gray-900">Recipes</h1>
          <span className="text-sm text-gray-400">{recipes.length} recipes</span>
        </div>
        <Button onClick={() => openEditor()} className="flex items-center gap-2">
          <Plus className="w-4 h-4" /> New Recipe
        </Button>
      </div>

      {/* Station filter tabs */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
        <button onClick={() => setStationFilter('')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${!stationFilter ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300'}`}>
          All Stations
        </button>
        {stations.map(s => {
          const Icon = STATION_ICONS[s.code] || ChefHat;
          return (
            <button key={s.id} onClick={() => setStationFilter(String(s.id))}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap flex items-center gap-1.5 ${stationFilter === String(s.id) ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-300'}`}
              style={stationFilter === String(s.id) ? { backgroundColor: s.color } : {}}>
              <Icon className="w-3.5 h-3.5" /> {s.name}
              <span className="opacity-70">({recipes.filter(r => r.station_id === s.id).length})</span>
            </button>
          );
        })}
      </div>

      {/* Search + category */}
      <div className="flex gap-3 mb-4">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input className="w-full border border-gray-200 rounded-lg pl-9 pr-3 py-2 text-sm" placeholder="Search recipes..."
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="border border-gray-200 rounded-lg px-3 py-2 text-sm" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40 text-gray-400">Loading...</div>
      ) : filtered.length === 0 ? (
        <Card><div className="text-center py-12 text-gray-400">
          <ChefHat className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">{search || categoryFilter || stationFilter ? 'No recipes match your filter' : 'No recipes yet'}</p>
          {!search && !categoryFilter && !stationFilter && (
            <button onClick={() => openEditor()} className="mt-3 text-sm text-blue-600">Create your first recipe</button>
          )}
        </div></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(recipe => (
            <Card key={recipe.id} className="hover:shadow-md transition-shadow group">
              {/* Hero image */}
              {recipe.image_url ? (
                <div className="h-32 -mx-4 -mt-4 mb-3 rounded-t-lg bg-cover bg-center" style={{ backgroundImage: `url(${recipe.image_url})` }} />
              ) : (
                <div className="h-20 -mx-4 -mt-4 mb-3 rounded-t-lg bg-gradient-to-r from-orange-100 to-amber-50 flex items-center justify-center">
                  <ChefHat className="w-8 h-8 text-orange-300" />
                </div>
              )}
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-gray-900 truncate">{recipe.name}</h3>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    {recipe.category && <span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">{recipe.category}</span>}
                    {recipe.station_name && (
                      <span className="text-xs px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: recipe.station_color || '#6b7280' }}>
                        {recipe.station_name}
                      </span>
                    )}
                    {recipe.difficulty && recipe.difficulty !== 'medium' && (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${recipe.difficulty === 'easy' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {recipe.difficulty}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-0.5 ml-2 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => openEditor(recipe)} className="p-1 text-gray-400 hover:text-blue-600 rounded"><Edit2 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleDuplicate(recipe)} className="p-1 text-gray-400 hover:text-green-600 rounded"><Copy className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleCostBreakdown(recipe)} className="p-1 text-gray-400 hover:text-amber-600 rounded"><DollarSign className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleDelete(recipe)} className="p-1 text-gray-400 hover:text-red-600 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              {recipe.description && <p className="text-xs text-gray-500 mb-2 line-clamp-2">{recipe.description}</p>}
              <div className="flex items-center gap-3 text-xs text-gray-500">
                <span>{recipe.yield_quantity} {recipe.yield_unit}</span>
                {recipe.prep_time_mins && <span className="flex items-center gap-0.5"><Clock className="w-3 h-3" /> {recipe.prep_time_mins}m</span>}
                <span>{recipe.ingredient_count || 0} ing.</span>
              </div>
              {recipe.menu_item_count > 0 && (
                <div className="mt-2"><span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">Used in {recipe.menu_item_count} dish{recipe.menu_item_count !== 1 ? 'es' : ''}</span></div>
              )}
              {(recipe.calculated_cost_per_yield || recipe.cost_per_yield) && (
                <div className="mt-2 text-xs font-medium text-gray-700">
                  Cost: ${parseFloat(recipe.calculated_cost_per_yield || recipe.cost_per_yield).toFixed(2)} / {recipe.yield_unit}
                </div>
              )}
              {recipe.par_level && (
                <div className="mt-1 text-xs text-indigo-600">Par: {recipe.par_level} {recipe.par_unit || recipe.yield_unit}</div>
              )}
            </Card>
          ))}
        </div>
      )}

      {showEditor && (
        <RecipeEditor recipe={editingRecipe} stockItems={stockItems} allRecipes={recipes} stations={stations}
          onSave={() => { setShowEditor(false); setEditingRecipe(null); load(); }}
          onClose={() => { setShowEditor(false); setEditingRecipe(null); }} />
      )}

      {/* Cost Breakdown Modal */}
      {costDetail && (
        <Modal isOpen onClose={() => setCostDetail(null)} title={`Cost: ${costDetail.recipe_name}`} size="md">
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-gray-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-gray-900">${costDetail.total_cost.toFixed(2)}</div>
                <div className="text-xs text-gray-500">Total Recipe Cost</div>
              </div>
              <div className="bg-blue-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-blue-700">${costDetail.cost_per_yield.toFixed(2)}</div>
                <div className="text-xs text-gray-500">Per {costDetail.yield_unit}</div>
              </div>
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-green-700">{costDetail.yield_quantity}</div>
                <div className="text-xs text-gray-500">Yields ({costDetail.yield_unit})</div>
              </div>
            </div>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-100">
                <th className="text-left pb-2 text-xs text-gray-500">Ingredient</th>
                <th className="text-right pb-2 text-xs text-gray-500">Qty</th>
                <th className="text-right pb-2 text-xs text-gray-500">Unit Cost</th>
                <th className="text-right pb-2 text-xs text-gray-500">Line Cost</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-50">
                {(costDetail.ingredient_lines || []).map((line, i) => (
                  <tr key={i}><td className="py-1.5">{line.stock_name}</td>
                    <td className="py-1.5 text-right">{line.quantity} {line.unit}</td>
                    <td className="py-1.5 text-right">${(line.cost_per_unit || 0).toFixed(2)}</td>
                    <td className="py-1.5 text-right font-medium">${(line.line_cost || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {costDetail.margins?.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-2">Menu Item Margins</h3>
                {costDetail.margins.map((m, i) => (
                  <div key={i} className="flex items-center justify-between py-1 text-sm">
                    <span>{m.menu_item}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-gray-500">Sells: ${m.selling_price?.toFixed(2)}</span>
                      <span className="text-gray-500">Cost: ${m.recipe_cost_in_dish?.toFixed(2)}</span>
                      <span className={`font-semibold ${m.margin_pct >= 65 ? 'text-green-600' : m.margin_pct >= 50 ? 'text-amber-600' : 'text-red-600'}`}>
                        {m.margin_pct}% margin
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
