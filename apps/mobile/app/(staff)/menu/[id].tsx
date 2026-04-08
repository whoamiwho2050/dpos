import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TextInput,
  Pressable,
  Switch,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
  FlatList,
  Image,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Category {
  id: number;
  name: string;
}

interface ModifierGroup {
  id: number;
  name: string;
  type?: string;
}

interface DietaryTag {
  id: number;
  name: string;
  icon?: string;
  color?: string;
}

interface StockItem {
  id: number;
  name: string;
  unit: string;
}

interface Ingredient {
  stock_id: number | string;
  quantity_required: number;
  name?: string;
}

interface FormState {
  name: string;
  description: string;
  price: string;
  category: string;
  category_id: string;
  image_url: string;
  is_available: boolean;
  preparation_time: string;
  cost_price: string;
  barcode: string;
  calories: string;
  tax_rate: string;
  display_order: string;
  is_featured: boolean;
  serving_size: string;
  course_type: string;
  spice_level: string;
  tag_ids: number[];
  modifier_group_ids: number[];
  ingredients: Ingredient[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const DIETARY_PRESETS = [
  'Vegetarian',
  'Vegan',
  'Gluten-Free',
  'Dairy-Free',
  'Nut-Free',
  'Halal',
  'Kosher',
  'Keto',
  'Low-Carb',
  'Organic',
];

const COURSE_TYPES = [
  'appetizer',
  'soup',
  'salad',
  'first_course',
  'main',
  'dessert',
  'beverage',
  'side',
];

function emptyForm(): FormState {
  return {
    name: '',
    description: '',
    price: '',
    category: '',
    category_id: '',
    image_url: '',
    is_available: true,
    preparation_time: '',
    cost_price: '',
    barcode: '',
    calories: '',
    tax_rate: '0',
    display_order: '0',
    is_featured: false,
    serving_size: '',
    course_type: '',
    spice_level: '0',
    tag_ids: [],
    modifier_group_ids: [],
    ingredients: [],
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function MenuItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const router = useRouter();
  const api = useApi();
  const theme = useTheme();
  const s = createStyles(theme);

  const [form, setForm] = useState<FormState>(emptyForm());
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([]);
  const [dietaryTags, setDietaryTags] = useState<DietaryTag[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ---- Load reference data ----
  useEffect(() => {
    (async () => {
      try {
        const [catRes, mgRes, tagRes, stockRes] = await Promise.all([
          api.get('/menu-categories').catch(() => ({ data: { categories: [] } })),
          api.get('/modifier-groups').catch(() => ({ data: [] })),
          api.get('/dietary-tags').catch(() => ({ data: [] })),
          api.get('/stock').catch(() => ({ data: [] })),
        ]);
        const cats = catRes.data?.categories ?? catRes.data ?? [];
        setCategories(Array.isArray(cats) ? cats : []);
        setModifierGroups(Array.isArray(mgRes.data) ? mgRes.data : []);
        setDietaryTags(Array.isArray(tagRes.data) ? tagRes.data : []);
        setStockItems(Array.isArray(stockRes.data) ? stockRes.data : []);
      } catch {
        // non-blocking
      }
    })();
  }, [api]);

  // ---- Load existing item ----
  useEffect(() => {
    if (isNew) return;
    (async () => {
      try {
        const res = await api.get(`/menu-items/${id}`);
        const d = res.data;
        setForm({
          name: d.name || '',
          description: d.description || '',
          price: d.price != null ? String(d.price) : '',
          category: d.category || '',
          category_id: d.category_id != null ? String(d.category_id) : '',
          image_url: d.image_url || '',
          is_available: d.is_available !== 0 && d.is_available !== false,
          preparation_time: d.preparation_time != null ? String(d.preparation_time) : '',
          cost_price: d.cost_price != null ? String(d.cost_price) : '',
          barcode: d.barcode || '',
          calories: d.calories != null ? String(d.calories) : '',
          tax_rate: d.tax_rate != null ? String(d.tax_rate) : '0',
          display_order: d.display_order != null ? String(d.display_order) : '0',
          is_featured: !!d.is_featured,
          serving_size: d.serving_size || '',
          course_type: d.course_type || '',
          spice_level: d.spice_level != null ? String(d.spice_level) : '0',
          tag_ids: d.tag_ids || [],
          modifier_group_ids: d.modifier_group_ids || [],
          ingredients: d.ingredients
            ? d.ingredients.map((i: any) => ({
                stock_id: i.id || i.stock_id,
                quantity_required: i.quantity_required || 1,
                name: i.name,
              }))
            : [],
        });
      } catch (e: any) {
        Alert.alert('Error', e.response?.data?.error || 'Failed to load item');
        router.back();
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew, api]);

  // ---- Form helpers ----
  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const toggleArrayItem = (field: 'tag_ids' | 'modifier_group_ids', val: number) => {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].includes(val)
        ? prev[field].filter((v) => v !== val)
        : [...prev[field], val],
    }));
  };

  const addIngredient = () => {
    setForm((prev) => ({
      ...prev,
      ingredients: [...prev.ingredients, { stock_id: '', quantity_required: 1 }],
    }));
  };

  const removeIngredient = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== idx),
    }));
  };

  const updateIngredient = (idx: number, field: keyof Ingredient, val: any) => {
    setForm((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((ing, i) =>
        i === idx ? { ...ing, [field]: val } : ing,
      ),
    }));
  };

  // ---- Validation ----
  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Name is required';
    if (!form.price || parseFloat(form.price) <= 0) errs.price = 'Price must be greater than 0';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ---- Save ----
  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const data = {
        ...form,
        price: parseFloat(form.price),
        tax_rate: parseFloat(form.tax_rate || '0'),
        display_order: parseInt(form.display_order || '0', 10),
        spice_level: parseInt(form.spice_level || '0', 10),
        preparation_time: form.preparation_time ? parseInt(form.preparation_time, 10) : null,
        calories: form.calories ? parseInt(form.calories, 10) : null,
        cost_price: form.cost_price ? parseFloat(form.cost_price) : null,
        category_id: form.category_id || null,
      };

      if (isNew) {
        await api.post('/menu-items', data);
      } else {
        await api.put(`/menu-items/${id}`, data);
      }
      router.back();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // ---- Delete ----
  const handleDelete = () => {
    Alert.alert('Delete Item', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/menu-items/${id}`);
            router.back();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // ---- Image placeholder ----
  const pickImage = () => {
    Alert.alert(
      'Select Image',
      'Choose a source',
      [
        { text: 'Camera', onPress: () => Alert.alert('Camera', 'expo-image-picker integration required') },
        { text: 'Gallery', onPress: () => Alert.alert('Gallery', 'expo-image-picker integration required') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  // ---- Margin calc ----
  const margin =
    form.price && form.cost_price
      ? (((parseFloat(form.price) - parseFloat(form.cost_price)) / parseFloat(form.price)) * 100).toFixed(1)
      : null;

  // ---- Loading ----
  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const selectedCategory = categories.find((c) => String(c.id) === form.category_id);

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
      >
        {/* Header */}
        <View style={s.header}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: theme.accent, fontSize: 16 }}>← Back</Text>
          </Pressable>
          <Text style={s.headerTitle}>{isNew ? 'New Item' : 'Edit Item'}</Text>
          <View style={{ width: 60 }} />
        </View>

        <ScrollView
          contentContainerStyle={s.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Image */}
          <Pressable style={s.imagePicker} onPress={pickImage}>
            {form.image_url ? (
              <Image source={{ uri: form.image_url }} style={s.imagePreview} />
            ) : (
              <View style={s.imagePlaceholder}>
                <Text style={{ fontSize: 32 }}>📷</Text>
                <Text style={s.imagePlaceholderText}>Tap to add photo</Text>
              </View>
            )}
          </Pressable>

          {/* Name */}
          <Text style={s.label}>Name *</Text>
          <TextInput
            style={[s.input, errors.name ? s.inputError : null]}
            value={form.name}
            onChangeText={(v) => updateField('name', v)}
            placeholder="Menu item name"
            placeholderTextColor={theme.textSecondary}
          />
          {errors.name ? <Text style={s.errorText}>{errors.name}</Text> : null}

          {/* Description */}
          <Text style={s.label}>Description</Text>
          <TextInput
            style={[s.input, { height: 80, textAlignVertical: 'top' }]}
            value={form.description}
            onChangeText={(v) => updateField('description', v)}
            placeholder="Item description"
            placeholderTextColor={theme.textSecondary}
            multiline
          />

          {/* Price & Cost row */}
          <View style={s.row}>
            <View style={s.halfField}>
              <Text style={s.label}>Price ($) *</Text>
              <TextInput
                style={[s.input, errors.price ? s.inputError : null]}
                value={form.price}
                onChangeText={(v) => updateField('price', v)}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={theme.textSecondary}
              />
              {errors.price ? <Text style={s.errorText}>{errors.price}</Text> : null}
            </View>
            <View style={s.halfField}>
              <Text style={s.label}>Cost Price ($)</Text>
              <TextInput
                style={s.input}
                value={form.cost_price}
                onChangeText={(v) => updateField('cost_price', v)}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={theme.textSecondary}
              />
              {margin ? (
                <Text style={[s.marginText, parseFloat(margin) < 30 ? { color: theme.warning } : null]}>
                  Margin: {margin}%
                </Text>
              ) : null}
            </View>
          </View>

          {/* Category picker */}
          <Text style={s.label}>Category</Text>
          <Pressable style={s.pickerBtn} onPress={() => setShowCategoryPicker(true)}>
            <Text style={selectedCategory ? s.pickerText : s.pickerPlaceholder}>
              {selectedCategory?.name || 'Select category'}
            </Text>
            <Text style={{ color: theme.textSecondary }}>▾</Text>
          </Pressable>

          {/* Prep time & Calories */}
          <View style={s.row}>
            <View style={s.halfField}>
              <Text style={s.label}>Prep Time (min)</Text>
              <TextInput
                style={s.input}
                value={form.preparation_time}
                onChangeText={(v) => updateField('preparation_time', v)}
                keyboardType="number-pad"
                placeholder="15"
                placeholderTextColor={theme.textSecondary}
              />
            </View>
            <View style={s.halfField}>
              <Text style={s.label}>Calories</Text>
              <TextInput
                style={s.input}
                value={form.calories}
                onChangeText={(v) => updateField('calories', v)}
                keyboardType="number-pad"
                placeholder="--"
                placeholderTextColor={theme.textSecondary}
              />
            </View>
          </View>

          {/* Barcode */}
          <Text style={s.label}>Barcode / SKU</Text>
          <TextInput
            style={s.input}
            value={form.barcode}
            onChangeText={(v) => updateField('barcode', v)}
            placeholder="Scan or enter barcode"
            placeholderTextColor={theme.textSecondary}
          />

          {/* Course type */}
          <Text style={s.label}>Course Type</Text>
          <Pressable style={s.pickerBtn} onPress={() => setShowCoursePicker(true)}>
            <Text style={form.course_type ? s.pickerText : s.pickerPlaceholder}>
              {form.course_type || 'Select course type'}
            </Text>
            <Text style={{ color: theme.textSecondary }}>▾</Text>
          </Pressable>

          {/* Serving size */}
          <Text style={s.label}>Serving Size</Text>
          <TextInput
            style={s.input}
            value={form.serving_size}
            onChangeText={(v) => updateField('serving_size', v)}
            placeholder='e.g., "1 plate", "250ml"'
            placeholderTextColor={theme.textSecondary}
          />

          {/* Toggles */}
          <View style={s.toggleRow}>
            <Text style={s.toggleLabel}>Available</Text>
            <Switch
              value={form.is_available}
              onValueChange={(v) => updateField('is_available', v)}
              trackColor={{ false: theme.border, true: theme.success + '66' }}
              thumbColor={form.is_available ? theme.success : theme.textMuted}
            />
          </View>
          <View style={s.toggleRow}>
            <Text style={s.toggleLabel}>Featured</Text>
            <Switch
              value={form.is_featured}
              onValueChange={(v) => updateField('is_featured', v)}
              trackColor={{ false: theme.border, true: theme.warning + '66' }}
              thumbColor={form.is_featured ? theme.warning : theme.textMuted}
            />
          </View>

          {/* Dietary Tags */}
          <Text style={s.sectionTitle}>Dietary Tags</Text>
          <View style={s.chipContainer}>
            {(dietaryTags.length > 0 ? dietaryTags : DIETARY_PRESETS.map((n, i) => ({ id: i + 1, name: n, icon: '', color: '' }))).map(
              (tag) => {
                const active = form.tag_ids.includes(tag.id);
                return (
                  <Pressable
                    key={tag.id}
                    style={[s.chip, active && s.chipActive]}
                    onPress={() => toggleArrayItem('tag_ids', tag.id)}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>
                      {tag.icon ? `${tag.icon} ` : ''}{tag.name}
                    </Text>
                  </Pressable>
                );
              },
            )}
          </View>

          {/* Modifier Groups */}
          <Text style={s.sectionTitle}>Linked Modifier Groups</Text>
          {modifierGroups.length > 0 ? (
            <View style={s.chipContainer}>
              {modifierGroups.map((mg) => {
                const active = form.modifier_group_ids.includes(mg.id);
                return (
                  <Pressable
                    key={mg.id}
                    style={[s.chip, active && s.chipActive]}
                    onPress={() => toggleArrayItem('modifier_group_ids', mg.id)}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>
                      {mg.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={s.helperText}>No modifier groups available</Text>
          )}

          {/* Ingredients / Recipe */}
          <Text style={s.sectionTitle}>Ingredients (Recipe Link)</Text>
          {form.ingredients.map((ing, idx) => (
            <View key={idx} style={s.ingredientRow}>
              <Pressable
                style={[s.input, { flex: 2, justifyContent: 'center' }]}
                onPress={() => {
                  // Simple picker via Alert for demo; a real app would use a proper modal
                  if (stockItems.length === 0) {
                    Alert.alert('No stock items', 'Add stock items first');
                    return;
                  }
                }}
              >
                <Text style={ing.stock_id ? s.pickerText : s.pickerPlaceholder}>
                  {ing.name || stockItems.find((si) => String(si.id) === String(ing.stock_id))?.name || 'Select item'}
                </Text>
              </Pressable>
              <TextInput
                style={[s.input, { flex: 1, marginLeft: 8 }]}
                value={String(ing.quantity_required)}
                onChangeText={(v) => updateIngredient(idx, 'quantity_required', parseFloat(v) || 0)}
                keyboardType="decimal-pad"
                placeholder="Qty"
                placeholderTextColor={theme.textSecondary}
              />
              <Pressable style={s.removeBtn} onPress={() => removeIngredient(idx)}>
                <Text style={{ color: theme.error, fontSize: 18, fontWeight: 'bold' }}>×</Text>
              </Pressable>
            </View>
          ))}
          <Pressable style={s.addInlineBtn} onPress={addIngredient}>
            <Text style={s.addInlineBtnText}>+ Add Ingredient</Text>
          </Pressable>

          {/* Tax Rate */}
          <Text style={s.label}>Tax Rate (%)</Text>
          <TextInput
            style={s.input}
            value={form.tax_rate}
            onChangeText={(v) => updateField('tax_rate', v)}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={theme.textSecondary}
          />

          {/* Actions */}
          <Pressable
            style={[s.saveBtn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={theme.text} />
            ) : (
              <Text style={s.saveBtnText}>{isNew ? 'Create Item' : 'Save Changes'}</Text>
            )}
          </Pressable>

          {!isNew && (
            <Pressable style={s.deleteBtn} onPress={handleDelete}>
              <Text style={s.deleteBtnText}>Delete Item</Text>
            </Pressable>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Category Picker Modal */}
      <Modal visible={showCategoryPicker} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Select Category</Text>
              <Pressable onPress={() => setShowCategoryPicker(false)}>
                <Text style={{ color: theme.accent, fontSize: 16 }}>Done</Text>
              </Pressable>
            </View>
            <Pressable
              style={s.modalOption}
              onPress={() => {
                updateField('category_id', '');
                setShowCategoryPicker(false);
              }}
            >
              <Text style={s.modalOptionText}>None</Text>
            </Pressable>
            <FlatList
              data={categories}
              keyExtractor={(item) => String(item.id)}
              renderItem={({ item }) => (
                <Pressable
                  style={[
                    s.modalOption,
                    String(item.id) === form.category_id && s.modalOptionActive,
                  ]}
                  onPress={() => {
                    updateField('category_id', String(item.id));
                    updateField('category', item.name);
                    setShowCategoryPicker(false);
                  }}
                >
                  <Text
                    style={[
                      s.modalOptionText,
                      String(item.id) === form.category_id && { color: theme.accent },
                    ]}
                  >
                    {item.name}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>

      {/* Course Type Picker Modal */}
      <Modal visible={showCoursePicker} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Select Course Type</Text>
              <Pressable onPress={() => setShowCoursePicker(false)}>
                <Text style={{ color: theme.accent, fontSize: 16 }}>Done</Text>
              </Pressable>
            </View>
            <Pressable
              style={s.modalOption}
              onPress={() => {
                updateField('course_type', '');
                setShowCoursePicker(false);
              }}
            >
              <Text style={s.modalOptionText}>None</Text>
            </Pressable>
            {COURSE_TYPES.map((ct) => (
              <Pressable
                key={ct}
                style={[s.modalOption, form.course_type === ct && s.modalOptionActive]}
                onPress={() => {
                  updateField('course_type', ct);
                  setShowCoursePicker(false);
                }}
              >
                <Text
                  style={[
                    s.modalOptionText,
                    form.course_type === ct && { color: theme.accent },
                  ]}
                >
                  {ct.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  headerTitle: { color: theme.text, fontSize: 18, fontWeight: '700' },
  scrollContent: { padding: 16 },

  // Image
  imagePicker: { marginBottom: 16 },
  imagePreview: { width: '100%', height: 180, borderRadius: 12 },
  imagePlaceholder: {
    width: '100%',
    height: 140,
    backgroundColor: theme.surface,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.border,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagePlaceholderText: { color: theme.textSecondary, fontSize: 13, marginTop: 6 },

  // Fields
  label: { color: theme.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    color: theme.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.border,
  },
  inputError: { borderColor: theme.error },
  errorText: { color: theme.error, fontSize: 12, marginTop: 4 },
  helperText: { color: theme.textSecondary, fontSize: 13, marginTop: 4 },
  marginText: { color: theme.success, fontSize: 12, marginTop: 4, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 12 },
  halfField: { flex: 1 },

  // Picker
  pickerBtn: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickerText: { color: theme.text, fontSize: 15 },
  pickerPlaceholder: { color: theme.textSecondary, fontSize: 15 },

  // Toggles
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.border,
  },
  toggleLabel: { color: theme.text, fontSize: 15, fontWeight: '500' },

  // Section
  sectionTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 20,
    marginBottom: 10,
  },

  // Chips
  chipContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  chipActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  chipText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  chipTextActive: { color: theme.accent },

  // Ingredients
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  removeBtn: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  addInlineBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.accent,
    borderStyle: 'dashed',
    alignItems: 'center',
    marginTop: 4,
  },
  addInlineBtnText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  // Buttons
  saveBtn: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 24,
  },
  saveBtnText: { color: theme.text, fontSize: 16, fontWeight: '700' },
  deleteBtn: {
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.error,
  },
  deleteBtnText: { color: theme.error, fontSize: 15, fontWeight: '600' },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '60%',
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  modalTitle: { color: theme.text, fontSize: 17, fontWeight: '700' },
  modalOption: {
    padding: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  modalOptionActive: { backgroundColor: theme.accent + '15' },
  modalOptionText: { color: theme.text, fontSize: 15 },
});
