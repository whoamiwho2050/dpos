import React, { useState, useRef, useEffect } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { Upload, Loader2, FileUp, CheckSquare, Square } from 'lucide-react';
import { menuItemsAPI, superAdminMenuImportAPI } from '../../api';
import toast from 'react-hot-toast';

const COURSE_TYPES = [
  '',
  'appetizer',
  'soup',
  'salad',
  'first_course',
  'second_course',
  'main',
  'dessert',
  'beverage',
  'side',
];

/**
 * @param {boolean} isOpen
 * @param {() => void} onClose
 * @param {'tenant' | 'superAdmin'} mode
 * @param {string|number} [tenantId] — required when mode is superAdmin
 * @param {() => void} [onSuccess] — called after successful import
 */
export default function MenuImportModal({ isOpen, onClose, mode, tenantId, onSuccess }) {
  const [step, setStep] = useState('upload');
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [rawTextLength, setRawTextLength] = useState(0);
  const [rows, setRows] = useState([]);
  const [categories, setCategories] = useState([]);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      setStep('upload');
      setLoading(false);
      setCommitting(false);
      setRawTextLength(0);
      setRows([]);
      setCategories([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [isOpen]);

  const mapPreviewToRows = (items) =>
    (items || []).map((row, idx) => ({
      key: `row-${idx}`,
      name: row.name,
      price: typeof row.price === 'number' ? row.price : parseFloat(row.price) || 0,
      description: row.description != null ? String(row.description) : '',
      course_type: row.course_type != null ? String(row.course_type) : '',
      category_id:
        row.category_id != null && row.category_id !== '' ? String(row.category_id) : '',
      category: row.category != null ? String(row.category) : '',
      categoryHint: row.categoryHint || null,
      suggestedMatch: row.suggestedMatch || null,
      selected: true,
    }));

  const runPreview = async (file) => {
    if (!file) return;
    if (mode === 'superAdmin' && (tenantId == null || tenantId === '')) {
      toast.error('Missing tenant');
      return;
    }
    const formData = new FormData();
    formData.append('menu', file);
    setLoading(true);
    try {
      const res =
        mode === 'tenant'
          ? await menuItemsAPI.importPreview(formData)
          : await superAdminMenuImportAPI.importPreview(tenantId, formData);
      setRawTextLength(res.data.rawTextLength || 0);
      setCategories(Array.isArray(res.data.categories) ? res.data.categories : []);
      setRows(mapPreviewToRows(res.data.items));
      if (!res.data.items || res.data.items.length === 0) {
        toast('No menu lines detected. Try a clearer image or text-based PDF.');
      }
      setStep('preview');
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Import failed';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) runPreview(f);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) runPreview(f);
  };

  const toggleRow = (idx) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, selected: !r.selected } : r)));
  };

  const toggleAll = (value) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: value })));
  };

  const updateRow = (idx, field, val) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const handleCommit = async () => {
    const selected = rows.filter((r) => r.selected);
    if (selected.length === 0) {
      toast.error('Select at least one row to import');
      return;
    }
    const items = [];
    for (const r of selected) {
      const name = (r.name || '').trim();
      const price = parseFloat(String(r.price).replace(',', '.'));
      if (!name || Number.isNaN(price)) {
        toast.error('Each selected row needs a name and valid price');
        return;
      }
      const payload = { name, price };
      const desc = (r.description || '').trim();
      if (desc) payload.description = desc;
      const ct = (r.course_type || '').trim();
      if (ct) payload.course_type = ct;
      const cid = r.category_id != null && r.category_id !== '' ? parseInt(String(r.category_id), 10) : null;
      if (cid != null && !Number.isNaN(cid)) payload.category_id = cid;
      const cat = (r.category || '').trim();
      if (cat) payload.category = cat;
      items.push(payload);
    }
    setCommitting(true);
    try {
      if (mode === 'tenant') {
        await menuItemsAPI.importCommit({ items });
      } else {
        await superAdminMenuImportAPI.importCommit(tenantId, { items });
      }
      toast.success(`Imported ${items.length} menu item(s)`);
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Import failed');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Import menu from file" size="xl" className="max-w-6xl">
      {step === 'upload' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Upload a <strong>JPEG, PNG, WebP, or PDF</strong> of your menu. We use OCR for images and text extraction for
            PDFs. Scanned PDFs with little text may fail—use an image export instead. Section headers and line layout are
            used to guess category, course type, and descriptions (you can edit before import).
          </p>
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="border-2 border-dashed border-gray-300 rounded-xl p-10 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50/30 transition-colors"
          >
            {loading ? (
              <div className="flex flex-col items-center gap-2 text-gray-600">
                <Loader2 className="w-10 h-10 animate-spin text-primary-600" />
                <span>Reading file…</span>
              </div>
            ) : (
              <>
                <FileUp className="w-12 h-12 mx-auto text-gray-400 mb-2" />
                <p className="font-medium text-gray-800">Drop a file here or click to browse</p>
                <p className="text-sm text-gray-500 mt-1">PDF, JPEG, PNG, WebP — max 10 MB</p>
              </>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      )}

      {step === 'preview' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between gap-2 text-sm text-gray-600">
            <span>
              Extracted <strong>{rows.length}</strong> line(s) · raw text length {rawTextLength}
            </span>
            <div className="flex gap-2">
              <button type="button" className="text-primary-600 hover:underline" onClick={() => toggleAll(true)}>
                Select all
              </button>
              <button type="button" className="text-primary-600 hover:underline" onClick={() => toggleAll(false)}>
                Deselect all
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-lg max-h-[50vh] overflow-y-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="p-2 w-10" />
                  <th className="text-left p-2 min-w-[140px]">Name</th>
                  <th className="text-left p-2 min-w-[160px]">Description</th>
                  <th className="text-left p-2 w-24">Price</th>
                  <th className="text-left p-2 min-w-[120px]">Course</th>
                  <th className="text-left p-2 min-w-[140px]">Category</th>
                  <th className="text-left p-2 min-w-[120px]">Match</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.key} className="border-t border-gray-100">
                    <td className="p-2 align-top">
                      <button type="button" onClick={() => toggleRow(idx)} className="text-gray-600 hover:text-gray-900">
                        {row.selected ? <CheckSquare className="w-5 h-5 text-primary-600" /> : <Square className="w-5 h-5" />}
                      </button>
                    </td>
                    <td className="p-2 align-top">
                      <input
                        className="w-full border border-gray-200 rounded px-2 py-1"
                        value={row.name}
                        onChange={(e) => updateRow(idx, 'name', e.target.value)}
                      />
                    </td>
                    <td className="p-2 align-top">
                      <textarea
                        rows={2}
                        className="w-full border border-gray-200 rounded px-2 py-1 text-xs resize-y min-h-[2.5rem]"
                        placeholder="Optional"
                        value={row.description}
                        onChange={(e) => updateRow(idx, 'description', e.target.value)}
                      />
                    </td>
                    <td className="p-2 align-top">
                      <input
                        type="text"
                        inputMode="decimal"
                        className="w-full border border-gray-200 rounded px-2 py-1"
                        value={row.price}
                        onChange={(e) => updateRow(idx, 'price', e.target.value)}
                      />
                    </td>
                    <td className="p-2 align-top">
                      <select
                        className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                        value={row.course_type}
                        onChange={(e) => updateRow(idx, 'course_type', e.target.value)}
                      >
                        {COURSE_TYPES.map((ct) => (
                          <option key={ct || 'none'} value={ct}>
                            {ct ? ct.replace(/_/g, ' ') : '—'}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 align-top">
                      <select
                        className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                        value={row.category_id}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (!v) {
                            updateRow(idx, 'category_id', '');
                            updateRow(idx, 'category', '');
                            return;
                          }
                          const cat = categories.find((c) => String(c.id) === v);
                          if (cat) {
                            updateRow(idx, 'category_id', String(cat.id));
                            updateRow(idx, 'category', cat.name);
                          }
                        }}
                      >
                        <option value="">—</option>
                        {categories.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 align-top text-gray-600 text-xs">
                      {row.suggestedMatch ? (
                        <span title="Existing item — review before importing duplicates">
                          #{row.suggestedMatch.id} {row.suggestedMatch.name}
                        </span>
                      ) : (
                        <span className="text-gray-400">New item</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-gray-500">
            Suggested matches help spot duplicates; importing still creates new rows unless you uncheck or edit them.
          </p>
        </div>
      )}

      <Modal.Footer>
        {step === 'preview' && (
          <Button
            variant="secondary"
            onClick={() => {
              setStep('upload');
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
          >
            <Upload className="w-4 h-4 mr-1 inline" />
            Other file
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {step === 'preview' && (
          <Button onClick={handleCommit} disabled={committing || rows.length === 0}>
            {committing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin inline" />
                Importing…
              </>
            ) : (
              <>Import selected</>
            )}
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
}
