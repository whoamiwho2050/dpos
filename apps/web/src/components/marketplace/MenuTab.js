import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  X,
  Save,
} from 'lucide-react';

/* ─── Category Form Modal ─── */
function CategoryModal({ category, api, onClose, onSaved }) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">
            {category?.id ? 'Edit Category' : 'New Category'}
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={20} />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Category Name
            </label>
            <input
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Burgers, Drinks, Desserts"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <Save size={15} />
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Item Form Modal ─── */
function ItemModal({ item, categories, api, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: item?.name || '',
    description: item?.description || '',
    // Store as dollars in the form, convert to cents on submit
    price_dollars: item
      ? (((item.price_cents ?? item.priceCents) || 0) / 100).toFixed(2)
      : '',
    marketplace_price_dollars: item && (item.marketplace_price_cents ?? item.marketplacePriceCents)
      ? (((item.marketplace_price_cents ?? item.marketplacePriceCents)) / 100).toFixed(2)
      : '',
    category_id: item?.category_id ?? item?.categoryId ?? categories[0]?.id ?? '',
    is_available: item?.is_available ?? item?.isAvailable ?? true,
    show_on_marketplace: item?.is_visible_marketplace ?? item?.isVisibleMarketplace ?? true,
    dietary_tags: (item?.dietary_tags || item?.dietaryTags || []).join(', '),
    image_url: item?.image_url || item?.imageUrl || '',
  });
  const [saving, setSaving] = useState(false);

  const update = (key) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: form.name,
      description: form.description,
      price_cents: Math.round(parseFloat(form.price_dollars || '0') * 100),
      marketplace_price_cents: form.marketplace_price_dollars
        ? Math.round(parseFloat(form.marketplace_price_dollars) * 100)
        : null,
      category_id: form.category_id,
      is_available: form.is_available,
      is_visible_marketplace: form.show_on_marketplace,
      dietary_tags: form.dietary_tags
        ? form.dietary_tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      image_url: form.image_url || null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">
            {item?.id ? 'Edit Menu Item' : 'New Menu Item'}
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          {/* Name */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
            <input
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              value={form.name}
              onChange={update('name')}
              placeholder="Item name"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
            <textarea
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              rows={3}
              value={form.description}
              onChange={update('description')}
              placeholder="Short description (optional)"
            />
          </div>

          {/* Category */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Category</label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              value={form.category_id}
              onChange={update('category_id')}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Prices */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Price ($)</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 text-sm">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full rounded-md border border-slate-300 pl-7 pr-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.price_dollars}
                  onChange={update('price_dollars')}
                  placeholder="0.00"
                  required
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Marketplace Price ($)
                <span className="ml-1 text-xs font-normal text-slate-400">optional</span>
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 text-sm">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full rounded-md border border-slate-300 pl-7 pr-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  value={form.marketplace_price_dollars}
                  onChange={update('marketplace_price_dollars')}
                  placeholder="Same as price"
                />
              </div>
            </div>
          </div>

          {/* Dietary Tags */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Dietary Tags
              <span className="ml-1 text-xs font-normal text-slate-400">comma-separated</span>
            </label>
            <input
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              value={form.dietary_tags}
              onChange={update('dietary_tags')}
              placeholder="vegan, gluten-free, dairy-free"
            />
          </div>

          {/* Image URL */}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Image URL</label>
            <input
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              value={form.image_url}
              onChange={update('image_url')}
              placeholder="https://..."
            />
            {form.image_url && (
              <div className="mt-2">
                <img
                  src={form.image_url}
                  alt="Preview"
                  className="h-24 w-24 rounded-md border border-slate-200 object-cover"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              </div>
            )}
          </div>

          {/* Checkboxes */}
          <div className="flex flex-wrap gap-6 rounded-md border border-slate-100 bg-slate-50 px-4 py-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={update('is_available')}
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Available for ordering
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.show_on_marketplace}
                onChange={update('show_on_marketplace')}
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Show on Marketplace
            </label>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <Save size={15} />
              {saving ? 'Saving…' : 'Save Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── Main MenuTab ─── */
export default function MenuTab({ api }) {
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedCats, setExpandedCats] = useState({});
  const [catModal, setCatModal] = useState(null); // null | {} | { id, name }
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
      // Auto-expand all categories on first load
      setExpandedCats((prev) => {
        const next = { ...prev };
        cats.forEach((c) => { if (!(c.id in next)) next[c.id] = true; });
        return next;
      });
    } catch {
      // silently ignore
    } finally {
      setLoading(false);
    }
  }, [api]);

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

  const itemsByCategory = (catId) =>
    items.filter((i) => (i.category_id ?? i.categoryId) === catId);

  const uncategorized = items.filter(
    (i) => !categories.some((c) => c.id === (i.category_id ?? i.categoryId))
  );

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">Menu Items</h2>
          <p className="text-sm text-slate-500">
            Manage your categories and menu items for POS and marketplace.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setCatModal({})}
            className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus size={15} />
            Add Category
          </button>
          <button
            onClick={() => setItemModal({})}
            disabled={categories.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={15} />
            Add Item
          </button>
        </div>
      </div>

      {categories.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 py-16 text-center">
          <p className="text-slate-400">No categories yet.</p>
          <p className="mt-1 text-sm text-slate-400">
            Create a category first, then add menu items.
          </p>
          <button
            onClick={() => setCatModal({})}
            className="mt-4 flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Plus size={15} />
            Add First Category
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {categories.map((cat) => {
            const catItems = itemsByCategory(cat.id);
            const isExpanded = expandedCats[cat.id];

            return (
              <div
                key={cat.id}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                {/* Category header */}
                <div
                  className="flex cursor-pointer items-center justify-between bg-slate-50 px-4 py-3 hover:bg-slate-100"
                  onClick={() => toggleCat(cat.id)}
                >
                  <div className="flex items-center gap-3">
                    {isExpanded ? (
                      <ChevronDown size={17} className="text-slate-400" />
                    ) : (
                      <ChevronRight size={17} className="text-slate-400" />
                    )}
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">
                      {catItems.length} {catItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <div
                    className="flex gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => setCatModal(cat)}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
                      title="Edit category"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => deleteCategory(cat.id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600"
                      title="Delete category"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Items list */}
                {isExpanded && (
                  <div className="divide-y divide-slate-100">
                    {catItems.length === 0 ? (
                      <div className="px-5 py-8 text-center text-sm text-slate-400">
                        No items in this category.{' '}
                        <button
                          className="text-teal-600 hover:underline"
                          onClick={() => setItemModal({ category_id: cat.id })}
                        >
                          Add one?
                        </button>
                      </div>
                    ) : (
                      catItems.map((item) => {
                        const isVisible =
                          item.is_visible_marketplace ?? item.isVisibleMarketplace ?? true;
                        const isAvailable = item.is_available ?? item.isAvailable ?? true;
                        const imageUrl = item.image_url || item.imageUrl;
                        const priceCents = item.price_cents ?? item.priceCents ?? 0;
                        const mktplaceCents =
                          item.marketplace_price_cents ?? item.marketplacePriceCents;
                        const tags = item.dietary_tags || item.dietaryTags || [];

                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between px-4 py-3 hover:bg-slate-50/70"
                          >
                            <div className="flex items-center gap-3">
                              {imageUrl ? (
                                <img
                                  src={imageUrl}
                                  alt=""
                                  className="h-10 w-10 flex-shrink-0 rounded-md border border-slate-100 object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs text-slate-400">
                                  IMG
                                </div>
                              )}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-medium text-slate-800">
                                    {item.name}
                                  </span>
                                  {/* Marketplace visibility badge */}
                                  {isVisible ? (
                                    <span className="flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-700">
                                      <Eye size={10} />
                                      Marketplace
                                    </span>
                                  ) : (
                                    <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                                      <EyeOff size={10} />
                                      Hidden
                                    </span>
                                  )}
                                  {!isAvailable && (
                                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-600">
                                      Unavailable
                                    </span>
                                  )}
                                </div>
                                {tags.length > 0 && (
                                  <div className="mt-0.5 flex flex-wrap gap-1">
                                    {tags.map((t) => (
                                      <span
                                        key={t}
                                        className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500"
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-4">
                              <div className="text-right">
                                <div className="text-sm font-semibold text-slate-800">
                                  ${(priceCents / 100).toFixed(2)}
                                </div>
                                {mktplaceCents != null && mktplaceCents !== priceCents && (
                                  <div className="text-xs text-teal-600">
                                    Mktplace: ${(mktplaceCents / 100).toFixed(2)}
                                  </div>
                                )}
                              </div>
                              <div className="flex gap-1">
                                <button
                                  onClick={() => setItemModal(item)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                  title="Edit item"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  onClick={() => deleteItem(item.id)}
                                  className="rounded p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600"
                                  title="Delete item"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Uncategorized items */}
          {uncategorized.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-yellow-200 bg-white">
              <div className="bg-yellow-50 px-4 py-3 text-sm font-semibold text-yellow-800">
                Uncategorized ({uncategorized.length})
              </div>
              <div className="divide-y divide-slate-100">
                {uncategorized.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-4 py-3 hover:bg-slate-50"
                  >
                    <span className="text-sm text-slate-700">{item.name}</span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => setItemModal(item)}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => deleteItem(item.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600"
                      >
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
          api={api}
          onClose={() => setCatModal(null)}
          onSaved={() => { setCatModal(null); load(); }}
        />
      )}
      {itemModal !== null && (
        <ItemModal
          item={itemModal?.id ? itemModal : null}
          categories={categories}
          api={api}
          onClose={() => setItemModal(null)}
          onSaved={() => { setItemModal(null); load(); }}
        />
      )}
    </div>
  );
}
