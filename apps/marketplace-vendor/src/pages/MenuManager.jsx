import { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  X,
  Save,
} from 'lucide-react';
import api from '../api';

/* ─── Category Form Modal ─── */
function CategoryModal({ category, onClose, onSaved }) {
  const [name, setName] = useState(category?.name || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (category?.id) {
        await api.put(`/api/vendor/menu/categories/${category.id}`, { name });
      } else {
        await api.post('/api/vendor/menu/categories', { name });
      }
      onSaved();
    } catch {
      alert('Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{category?.id ? 'Edit Category' : 'New Category'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Category Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save size={16} />
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Item Form Modal ─── */
function ItemModal({ item, categories, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: item?.name || '',
    description: item?.description || '',
    price_cents: item?.price_cents ?? item?.priceCents ?? '',
    marketplace_price_cents: item?.marketplace_price_cents ?? item?.marketplacePriceCents ?? '',
    category_id: item?.category_id ?? item?.categoryId ?? categories[0]?.id ?? '',
    is_available: item?.is_available ?? item?.isAvailable ?? true,
    is_visible_marketplace: item?.is_visible_marketplace ?? item?.isVisibleMarketplace ?? true,
    dietary_tags: (item?.dietary_tags || item?.dietaryTags || []).join(', '),
    image_url: item?.image_url || item?.imageUrl || '',
  });
  const [saving, setSaving] = useState(false);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [key]: val });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
      price_cents: parseInt(form.price_cents, 10) || 0,
      marketplace_price_cents: form.marketplace_price_cents ? parseInt(form.marketplace_price_cents, 10) : null,
      dietary_tags: form.dietary_tags ? form.dietary_tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    };
    try {
      if (item?.id) {
        await api.put(`/api/vendor/menu/items/${item.id}`, payload);
      } else {
        await api.post('/api/vendor/menu/items', payload);
      }
      onSaved();
    } catch {
      alert('Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{item?.id ? 'Edit Item' : 'New Menu Item'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Name</label>
            <input className="input" value={form.name} onChange={update('name')} required />
          </div>
          <div>
            <label className="label">Description</label>
            <textarea className="input min-h-[80px]" value={form.description} onChange={update('description')} />
          </div>
          <div>
            <label className="label">Category</label>
            <select className="input" value={form.category_id} onChange={update('category_id')}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Price (cents)</label>
              <input type="number" className="input" value={form.price_cents} onChange={update('price_cents')} required />
              <span className="text-xs text-gray-400">e.g. 1500 = $15.00</span>
            </div>
            <div>
              <label className="label">Marketplace Price (cents)</label>
              <input type="number" className="input" value={form.marketplace_price_cents} onChange={update('marketplace_price_cents')} placeholder="Optional override" />
            </div>
          </div>
          <div>
            <label className="label">Dietary Tags (comma-separated)</label>
            <input className="input" value={form.dietary_tags} onChange={update('dietary_tags')} placeholder="vegan, gf, halal" />
          </div>
          <div>
            <label className="label">Image URL</label>
            <input className="input" value={form.image_url} onChange={update('image_url')} placeholder="https://..." />
          </div>
          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_available} onChange={update('is_available')} className="h-4 w-4 rounded border-gray-300 text-brand focus:ring-brand" />
              Available
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_visible_marketplace} onChange={update('is_visible_marketplace')} className="h-4 w-4 rounded border-gray-300 text-brand focus:ring-brand" />
              Visible on Marketplace
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save size={16} />
              {saving ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Main MenuManager ─── */
export default function MenuManager() {
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedCats, setExpandedCats] = useState({});
  const [catModal, setCatModal] = useState(null); // null | {} | {id,name}
  const [itemModal, setItemModal] = useState(null);

  const load = useCallback(async () => {
    try {
      const [catRes, itemRes] = await Promise.all([
        api.get('/api/vendor/menu/categories'),
        api.get('/api/vendor/menu/items').catch(() => ({ data: { items: [] } })),
      ]);
      const cats = Array.isArray(catRes.data) ? catRes.data : catRes.data?.categories || [];
      const its = Array.isArray(itemRes.data) ? itemRes.data : itemRes.data?.items || [];
      setCategories(cats);
      setItems(its);
      // Auto-expand all categories
      const expanded = {};
      cats.forEach((c) => { expanded[c.id] = true; });
      setExpandedCats(expanded);
    } catch {
      // silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const deleteItem = async (id) => {
    if (!window.confirm('Delete this menu item?')) return;
    try {
      await api.delete(`/api/vendor/menu/items/${id}`);
      load();
    } catch {
      alert('Failed to delete item');
    }
  };

  const deleteCategory = async (id) => {
    if (!window.confirm('Delete this category? Items in it will need reassigning.')) return;
    try {
      await api.delete(`/api/vendor/menu/categories/${id}`);
      load();
    } catch {
      alert('Failed to delete category');
    }
  };

  const toggleCat = (id) => setExpandedCats((prev) => ({ ...prev, [id]: !prev[id] }));

  const itemsByCategory = (catId) => items.filter((i) => (i.category_id ?? i.categoryId) === catId);
  const uncategorized = items.filter((i) => !categories.some((c) => c.id === (i.category_id ?? i.categoryId)));

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Menu Manager</h1>
          <p className="mt-1 text-sm text-gray-500">Manage your categories and menu items</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setCatModal({})} className="btn-secondary">
            <Plus size={16} /> Add Category
          </button>
          <button onClick={() => setItemModal({})} className="btn-primary" disabled={categories.length === 0}>
            <Plus size={16} /> Add Item
          </button>
        </div>
      </div>

      {categories.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-gray-400">No categories yet. Create a category first, then add items.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {categories.map((cat) => (
            <div key={cat.id} className="card p-0 overflow-hidden">
              {/* Category header */}
              <div
                className="flex cursor-pointer items-center justify-between bg-gray-50 px-5 py-3"
                onClick={() => toggleCat(cat.id)}
              >
                <div className="flex items-center gap-3">
                  {expandedCats[cat.id] ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  <span className="font-semibold text-gray-900">{cat.name}</span>
                  <span className="badge bg-gray-200 text-gray-600">{itemsByCategory(cat.id).length} items</span>
                </div>
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => setCatModal(cat)} className="rounded p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-600">
                    <Pencil size={14} />
                  </button>
                  <button onClick={() => deleteCategory(cat.id)} className="rounded p-1.5 text-gray-400 hover:bg-red-100 hover:text-red-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Items */}
              {expandedCats[cat.id] && (
                <div className="divide-y divide-gray-100">
                  {itemsByCategory(cat.id).length === 0 ? (
                    <div className="px-5 py-6 text-center text-sm text-gray-400">No items in this category</div>
                  ) : (
                    itemsByCategory(cat.id).map((item) => (
                      <div key={item.id} className="flex items-center justify-between px-5 py-3 hover:bg-gray-50/50">
                        <div className="flex items-center gap-4">
                          <GripVertical size={16} className="text-gray-300" />
                          {item.image_url || item.imageUrl ? (
                            <img src={item.image_url || item.imageUrl} alt="" className="h-10 w-10 rounded-lg object-cover" />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-400">IMG</div>
                          )}
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-gray-900">{item.name}</span>
                              {!(item.is_visible_marketplace ?? item.isVisibleMarketplace ?? true) && (
                                <span className="badge bg-gray-100 text-gray-500"><EyeOff size={10} className="mr-1" />Hidden</span>
                              )}
                              {!(item.is_available ?? item.isAvailable ?? true) && (
                                <span className="badge bg-red-50 text-red-600">Unavailable</span>
                              )}
                            </div>
                            {(item.dietary_tags || item.dietaryTags || []).length > 0 && (
                              <div className="mt-0.5 flex gap-1">
                                {(item.dietary_tags || item.dietaryTags).map((t) => (
                                  <span key={t} className="text-xs text-gray-400">{t}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="text-sm font-semibold text-gray-900">
                              ${((item.price_cents ?? item.priceCents ?? 0) / 100).toFixed(2)}
                            </div>
                            {(item.marketplace_price_cents ?? item.marketplacePriceCents) && (
                              <div className="text-xs text-brand">
                                Mktplace: ${((item.marketplace_price_cents ?? item.marketplacePriceCents) / 100).toFixed(2)}
                              </div>
                            )}
                          </div>
                          <div className="flex gap-1">
                            <button onClick={() => setItemModal(item)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                              <Pencil size={14} />
                            </button>
                            <button onClick={() => deleteItem(item.id)} className="rounded p-1.5 text-gray-400 hover:bg-red-100 hover:text-red-600">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Uncategorized items */}
          {uncategorized.length > 0 && (
            <div className="card p-0 overflow-hidden">
              <div className="bg-yellow-50 px-5 py-3 font-semibold text-yellow-800">Uncategorized ({uncategorized.length})</div>
              <div className="divide-y divide-gray-100">
                {uncategorized.map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-5 py-3">
                    <span className="text-sm">{item.name}</span>
                    <div className="flex gap-1">
                      <button onClick={() => setItemModal(item)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => deleteItem(item.id)} className="rounded p-1.5 text-gray-400 hover:bg-red-100 hover:text-red-600">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {catModal !== null && (
        <CategoryModal
          category={catModal}
          onClose={() => setCatModal(null)}
          onSaved={() => { setCatModal(null); load(); }}
        />
      )}
      {itemModal !== null && (
        <ItemModal
          item={itemModal.id ? itemModal : null}
          categories={categories}
          onClose={() => setItemModal(null)}
          onSaved={() => { setItemModal(null); load(); }}
        />
      )}
    </div>
  );
}
