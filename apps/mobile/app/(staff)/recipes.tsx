import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Ingredient {
  id?: number;
  stock_id: string;
  sub_recipe_id: string;
  quantity: string;
  unit: string;
  notes: string;
  type: 'stock' | 'recipe';
  stock_name?: string;
  line_cost?: number;
  cost_per_unit?: number;
}

interface Instruction {
  step: number;
  text: string;
  time_mins: string;
}

interface Recipe {
  id: number;
  name: string;
  description?: string;
  category?: string;
  yield_quantity: number;
  yield_unit: string;
  prep_time_mins?: number;
  cost_per_yield?: number;
  calculated_cost_per_yield?: number;
  station_id?: number;
  station_name?: string;
  station_color?: string;
  difficulty?: string;
  shelf_life_hours?: number;
  par_level?: number;
  par_unit?: string;
  chef_notes?: string;
  allergens?: string[];
  ingredient_count?: number;
  menu_item_count?: number;
  ingredients?: Ingredient[];
  instructions?: Instruction[];
}

interface StockItem {
  id: number;
  name: string;
  unit: string;
  cost_per_unit?: number;
}

interface Station {
  id: number;
  name: string;
  code?: string;
  color?: string;
}

interface CostBreakdown {
  recipe_name: string;
  total_cost: number;
  cost_per_yield: number;
  yield_quantity: number;
  yield_unit: string;
  ingredient_lines: { stock_name: string; quantity: number; unit: string; cost_per_unit: number; line_cost: number }[];
  margins?: { menu_item: string; selling_price: number; recipe_cost_in_dish: number; margin_pct: number }[];
}

interface MenuItem {
  id: number;
  name: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const CATEGORIES = ['sauce', 'base', 'protein', 'garnish', 'pastry', 'beverage', 'side', 'other'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function RecipesScreen() {
  const api = useApi();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandedDetail, setExpandedDetail] = useState<Recipe | null>(null);

  // Form state
  const [showEditor, setShowEditor] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [form, setForm] = useState({
    name: '', description: '', category: '', yield_quantity: '1', yield_unit: 'portion',
    prep_time_mins: '', cost_per_yield: '', station_id: '', difficulty: 'medium',
    shelf_life_hours: '', par_level: '', par_unit: '', chef_notes: '',
  });
  const [formIngredients, setFormIngredients] = useState<Ingredient[]>([]);
  const [formInstructions, setFormInstructions] = useState<Instruction[]>([]);
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState<'basics' | 'ingredients' | 'steps' | 'kitchen'>('basics');

  // Cost breakdown
  const [costDetail, setCostDetail] = useState<CostBreakdown | null>(null);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [recipesRes, stockRes, stationsRes] = await Promise.all([
        api.get('/recipes', { params: { active: 'true' } }),
        api.get('/stock'),
        api.get('/kitchen-stations').catch(() => ({ data: [] })),
      ]);
      setRecipes(recipesRes.data || []);
      const stock = stockRes.data;
      setStockItems(Array.isArray(stock) ? stock : stock?.items || []);
      setStations(stationsRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load recipes');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchData(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Filter
  // --------------------------------------------------
  const filtered = useMemo(() => {
    return recipes.filter(r => {
      const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase());
      const matchCat = !categoryFilter || r.category === categoryFilter;
      return matchSearch && matchCat;
    });
  }, [recipes, search, categoryFilter]);

  // --------------------------------------------------
  // Expand recipe
  // --------------------------------------------------
  const toggleExpand = useCallback(async (id: number) => {
    if (expandedId === id) { setExpandedId(null); setExpandedDetail(null); return; }
    setExpandedId(id);
    try {
      const res = await api.get(`/recipes/${id}`);
      setExpandedDetail(res.data);
    } catch { setExpandedDetail(null); }
  }, [api, expandedId]);

  // --------------------------------------------------
  // Editor
  // --------------------------------------------------
  const openEditor = useCallback(async (recipe: Recipe | null = null) => {
    if (recipe) {
      try {
        const res = await api.get(`/recipes/${recipe.id}`);
        const r = res.data;
        setEditingRecipe(r);
        setForm({
          name: r.name || '', description: r.description || '', category: r.category || '',
          yield_quantity: String(r.yield_quantity || 1), yield_unit: r.yield_unit || 'portion',
          prep_time_mins: r.prep_time_mins ? String(r.prep_time_mins) : '',
          cost_per_yield: r.cost_per_yield ? String(r.cost_per_yield) : '',
          station_id: r.station_id ? String(r.station_id) : '',
          difficulty: r.difficulty || 'medium',
          shelf_life_hours: r.shelf_life_hours ? String(r.shelf_life_hours) : '',
          par_level: r.par_level ? String(r.par_level) : '',
          par_unit: r.par_unit || '', chef_notes: r.chef_notes || '',
        });
        setFormIngredients((r.ingredients || []).map((ing: any) => ({
          stock_id: ing.stock_id ? String(ing.stock_id) : '',
          sub_recipe_id: ing.sub_recipe_id ? String(ing.sub_recipe_id) : '',
          quantity: ing.quantity ? String(ing.quantity) : '',
          unit: ing.unit || '', notes: ing.notes || '',
          type: ing.sub_recipe_id ? 'recipe' : 'stock',
        })));
        setFormInstructions((r.instructions || []).map((s: any, i: number) => ({
          step: i + 1, text: s.text || '', time_mins: s.time_mins ? String(s.time_mins) : '',
        })));
      } catch {
        setEditingRecipe(recipe);
        setForm({
          name: recipe.name || '', description: recipe.description || '', category: recipe.category || '',
          yield_quantity: String(recipe.yield_quantity || 1), yield_unit: recipe.yield_unit || 'portion',
          prep_time_mins: '', cost_per_yield: '', station_id: '', difficulty: 'medium',
          shelf_life_hours: '', par_level: '', par_unit: '', chef_notes: '',
        });
        setFormIngredients([]);
        setFormInstructions([]);
      }
    } else {
      setEditingRecipe(null);
      setForm({
        name: '', description: '', category: '', yield_quantity: '1', yield_unit: 'portion',
        prep_time_mins: '', cost_per_yield: '', station_id: '', difficulty: 'medium',
        shelf_life_hours: '', par_level: '', par_unit: '', chef_notes: '',
      });
      setFormIngredients([]);
      setFormInstructions([]);
    }
    setActiveSection('basics');
    setShowEditor(true);
  }, [api]);

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Name is required'); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name, description: form.description, category: form.category,
        yield_quantity: parseFloat(form.yield_quantity) || 1, yield_unit: form.yield_unit,
        prep_time_mins: form.prep_time_mins ? parseInt(form.prep_time_mins) : null,
        cost_per_yield: form.cost_per_yield ? parseFloat(form.cost_per_yield) : null,
        station_id: form.station_id ? parseInt(form.station_id) : null,
        difficulty: form.difficulty,
        shelf_life_hours: form.shelf_life_hours ? parseInt(form.shelf_life_hours) : null,
        par_level: form.par_level ? parseFloat(form.par_level) : null,
        par_unit: form.par_unit || null, chef_notes: form.chef_notes || null,
        allergens: [],
        instructions: formInstructions.filter(s => s.text.trim()),
        ingredients: formIngredients
          .filter(ing => (ing.type === 'stock' ? ing.stock_id : ing.sub_recipe_id) && ing.quantity)
          .map(ing => ({
            stock_id: ing.type === 'stock' ? (parseInt(ing.stock_id) || null) : null,
            sub_recipe_id: ing.type === 'recipe' ? (parseInt(ing.sub_recipe_id) || null) : null,
            quantity: parseFloat(ing.quantity), unit: ing.unit || null, notes: ing.notes || null,
          })),
      };
      if (editingRecipe?.id) {
        await api.put(`/recipes/${editingRecipe.id}`, payload);
      } else {
        await api.post('/recipes', payload);
      }
      setShowEditor(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save recipe');
    } finally {
      setSaving(false);
    }
  }, [api, form, formIngredients, formInstructions, editingRecipe, fetchData]);

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------
  const handleDelete = useCallback((recipe: Recipe) => {
    Alert.alert('Archive Recipe', `Archive "${recipe.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/recipes/${recipe.id}`);
            fetchData();
          } catch { Alert.alert('Error', 'Failed to archive recipe'); }
        },
      },
    ]);
  }, [api, fetchData]);

  const handleDuplicate = useCallback(async (recipe: Recipe) => {
    try {
      await api.post(`/recipes/${recipe.id}/duplicate`);
      fetchData();
    } catch { Alert.alert('Error', 'Failed to duplicate recipe'); }
  }, [api, fetchData]);

  const handleCostBreakdown = useCallback(async (recipe: Recipe) => {
    try {
      const res = await api.get(`/recipes/${recipe.id}/cost-breakdown`);
      setCostDetail({ ...res.data, recipe_name: recipe.name });
    } catch { Alert.alert('Error', 'Failed to load cost breakdown'); }
  }, [api]);

  // --------------------------------------------------
  // Ingredient / Step helpers
  // --------------------------------------------------
  const addIngredient = () => setFormIngredients(p => [...p, { stock_id: '', sub_recipe_id: '', quantity: '', unit: '', notes: '', type: 'stock' }]);
  const updateIngredient = (idx: number, field: string, value: string) =>
    setFormIngredients(p => p.map((ing, i) => i === idx ? { ...ing, [field]: value } : ing));
  const removeIngredient = (idx: number) => setFormIngredients(p => p.filter((_, i) => i !== idx));
  const addStep = () => setFormInstructions(p => [...p, { step: p.length + 1, text: '', time_mins: '' }]);
  const updateStep = (idx: number, field: string, value: string) =>
    setFormInstructions(p => p.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  const removeStep = (idx: number) => setFormInstructions(p => p.filter((_, i) => i !== idx).map((s, i) => ({ ...s, step: i + 1 })));

  // Estimated cost from ingredients
  const estimatedCost = useMemo(() => {
    let total = 0;
    formIngredients.forEach(ing => {
      if (ing.type === 'stock' && ing.stock_id && ing.quantity) {
        const item = stockItems.find(s => String(s.id) === ing.stock_id);
        if (item?.cost_per_unit) {
          total += (item.cost_per_unit * parseFloat(ing.quantity)) || 0;
        }
      }
    });
    return total;
  }, [formIngredients, stockItems]);

  // --------------------------------------------------
  // Render recipe card
  // --------------------------------------------------
  const renderRecipe = useCallback(({ item: recipe }: { item: Recipe }) => {
    const isExpanded = expandedId === recipe.id;
    const cost = recipe.calculated_cost_per_yield || recipe.cost_per_yield;

    return (
      <Pressable style={styles.recipeCard} onPress={() => toggleExpand(recipe.id)}>
        <View style={styles.recipeHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.recipeName}>{recipe.name}</Text>
            <View style={styles.tagRow}>
              {recipe.category ? (
                <View style={[styles.badge, { backgroundColor: COLORS.warning + '22' }]}>
                  <Text style={[styles.badgeText, { color: COLORS.warning }]}>{recipe.category}</Text>
                </View>
              ) : null}
              {recipe.station_name ? (
                <View style={[styles.badge, { backgroundColor: (recipe.station_color || COLORS.accent) + '22' }]}>
                  <Text style={[styles.badgeText, { color: recipe.station_color || COLORS.accent }]}>{recipe.station_name}</Text>
                </View>
              ) : null}
              {recipe.menu_item_count && recipe.menu_item_count > 0 ? (
                <View style={[styles.badge, { backgroundColor: COLORS.success + '22' }]}>
                  <Text style={[styles.badgeText, { color: COLORS.success }]}>{recipe.menu_item_count} dish{recipe.menu_item_count !== 1 ? 'es' : ''}</Text>
                </View>
              ) : null}
            </View>
          </View>
          {cost ? (
            <View style={styles.costBadge}>
              <Text style={styles.costText}>${parseFloat(String(cost)).toFixed(2)}</Text>
              <Text style={styles.costUnit}>/{recipe.yield_unit}</Text>
            </View>
          ) : null}
        </View>

        {recipe.description ? <Text style={styles.recipeDesc} numberOfLines={2}>{recipe.description}</Text> : null}

        <View style={styles.recipeStats}>
          <Text style={styles.statText}>{recipe.yield_quantity} {recipe.yield_unit}</Text>
          {recipe.prep_time_mins ? <Text style={styles.statText}>{recipe.prep_time_mins}m prep</Text> : null}
          <Text style={styles.statText}>{recipe.ingredient_count || 0} ingredients</Text>
        </View>

        {/* Expanded detail */}
        {isExpanded && expandedDetail && expandedDetail.id === recipe.id && (
          <View style={styles.expandedSection}>
            <View style={styles.divider} />

            {/* Ingredients */}
            {(expandedDetail.ingredients || []).length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionLabel}>Ingredients</Text>
                {(expandedDetail.ingredients || []).map((ing: any, idx: number) => (
                  <View key={idx} style={styles.ingredientRow}>
                    <Text style={styles.ingredientName}>{ing.stock_name || ing.sub_recipe_name || 'Item'}</Text>
                    <Text style={styles.ingredientQty}>{ing.quantity} {ing.unit}</Text>
                    {ing.line_cost ? <Text style={styles.ingredientCost}>${parseFloat(ing.line_cost).toFixed(2)}</Text> : null}
                  </View>
                ))}
              </View>
            )}

            {/* Instructions */}
            {(expandedDetail.instructions || []).length > 0 && (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.sectionLabel}>Method</Text>
                {(expandedDetail.instructions || []).map((step: any, idx: number) => (
                  <View key={idx} style={styles.stepRow}>
                    <View style={styles.stepNumber}>
                      <Text style={styles.stepNumberText}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stepText}>{step.text}</Text>
                      {step.time_mins ? <Text style={styles.stepTime}>{step.time_mins} min</Text> : null}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Action buttons */}
            <View style={styles.actionRow}>
              <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.accent }]} onPress={() => openEditor(recipe)}>
                <Text style={styles.actionBtnText}>Edit</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.success + '33', borderWidth: 1, borderColor: COLORS.success }]} onPress={() => handleDuplicate(recipe)}>
                <Text style={[styles.actionBtnText, { color: COLORS.success }]}>Duplicate</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.warning + '33', borderWidth: 1, borderColor: COLORS.warning }]} onPress={() => handleCostBreakdown(recipe)}>
                <Text style={[styles.actionBtnText, { color: COLORS.warning }]}>Cost</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.error + '22', borderWidth: 1, borderColor: COLORS.error }]} onPress={() => handleDelete(recipe)}>
                <Text style={[styles.actionBtnText, { color: COLORS.error }]}>Delete</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Pressable>
    );
  }, [expandedId, expandedDetail, toggleExpand, openEditor, handleDuplicate, handleCostBreakdown, handleDelete]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Recipes</Text>
          <Text style={styles.headerSub}>{recipes.length} recipes</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => openEditor()}>
          <Text style={styles.addBtnText}>+ New</Text>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search recipes..."
          placeholderTextColor={COLORS.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Category filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterContent}>
        <Pressable style={[styles.filterChip, !categoryFilter && styles.filterChipActive]} onPress={() => setCategoryFilter('')}>
          <Text style={[styles.filterChipText, !categoryFilter && styles.filterChipTextActive]}>All</Text>
        </Pressable>
        {CATEGORIES.map(c => (
          <Pressable key={c} style={[styles.filterChip, categoryFilter === c && styles.filterChipActive]} onPress={() => setCategoryFilter(categoryFilter === c ? '' : c)}>
            <Text style={[styles.filterChipText, categoryFilter === c && styles.filterChipTextActive]}>
              {c.charAt(0).toUpperCase() + c.slice(1)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Error */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchData}><Text style={styles.retryText}>Retry</Text></Pressable>
        </View>
      )}

      {/* Content */}
      {loading && recipes.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading recipes...</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => String(item.id)}
          renderItem={renderRecipe}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F468;&#x200D;&#x1F373;</Text>
              <Text style={styles.emptyTitle}>No recipes found</Text>
              <Text style={styles.emptySub}>{search || categoryFilter ? 'Try different filters' : 'Create your first recipe'}</Text>
            </View>
          }
        />
      )}

      {/* ============== EDITOR MODAL ============== */}
      <Modal visible={showEditor} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowEditor(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{editingRecipe ? 'Edit Recipe' : 'New Recipe'}</Text>
              <Pressable onPress={handleSave} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>
                  {saving ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            </View>

            {/* Section tabs */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sectionTabs} contentContainerStyle={styles.sectionTabsContent}>
              {(['basics', 'ingredients', 'steps', 'kitchen'] as const).map(s => (
                <Pressable key={s} style={[styles.sectionTab, activeSection === s && styles.sectionTabActive]} onPress={() => setActiveSection(s)}>
                  <Text style={[styles.sectionTabText, activeSection === s && styles.sectionTabTextActive]}>
                    {s === 'basics' ? 'Details' : s === 'ingredients' ? `Ingredients (${formIngredients.length})` : s === 'steps' ? `Steps (${formInstructions.length})` : 'Kitchen'}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <ScrollView style={styles.formScroll} contentContainerStyle={styles.formContent}>
              {/* BASICS */}
              {activeSection === 'basics' && (
                <View style={styles.formSection}>
                  <Text style={styles.fieldLabel}>Recipe Name *</Text>
                  <TextInput style={styles.input} value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} placeholder="e.g. Bechamel Sauce" placeholderTextColor={COLORS.textSecondary} />

                  <Text style={styles.fieldLabel}>Category</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {CATEGORIES.map(c => (
                        <Pressable key={c} style={[styles.chipBtn, form.category === c && styles.chipBtnActive]} onPress={() => setForm(f => ({ ...f, category: f.category === c ? '' : c }))}>
                          <Text style={[styles.chipBtnText, form.category === c && styles.chipBtnTextActive]}>{c.charAt(0).toUpperCase() + c.slice(1)}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>

                  <Text style={styles.fieldLabel}>Difficulty</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                    {DIFFICULTIES.map(d => (
                      <Pressable key={d} style={[styles.chipBtn, form.difficulty === d && styles.chipBtnActive]} onPress={() => setForm(f => ({ ...f, difficulty: d }))}>
                        <Text style={[styles.chipBtnText, form.difficulty === d && styles.chipBtnTextActive]}>{d.charAt(0).toUpperCase() + d.slice(1)}</Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Yield Qty</Text>
                      <TextInput style={styles.input} value={form.yield_quantity} onChangeText={v => setForm(f => ({ ...f, yield_quantity: v }))} keyboardType="decimal-pad" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Yield Unit</Text>
                      <TextInput style={styles.input} value={form.yield_unit} onChangeText={v => setForm(f => ({ ...f, yield_unit: v }))} placeholder="portion" placeholderTextColor={COLORS.textSecondary} />
                    </View>
                  </View>

                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Prep Time (mins)</Text>
                      <TextInput style={styles.input} value={form.prep_time_mins} onChangeText={v => setForm(f => ({ ...f, prep_time_mins: v }))} keyboardType="number-pad" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Cost / Yield ($)</Text>
                      <TextInput style={styles.input} value={form.cost_per_yield} onChangeText={v => setForm(f => ({ ...f, cost_per_yield: v }))} keyboardType="decimal-pad" />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Description</Text>
                  <TextInput style={[styles.input, { height: 80, textAlignVertical: 'top' }]} value={form.description} onChangeText={v => setForm(f => ({ ...f, description: v }))} multiline placeholder="Brief description..." placeholderTextColor={COLORS.textSecondary} />

                  {estimatedCost > 0 && (
                    <View style={styles.costEstimate}>
                      <Text style={styles.costEstimateLabel}>Estimated ingredient cost:</Text>
                      <Text style={styles.costEstimateValue}>${estimatedCost.toFixed(2)}</Text>
                    </View>
                  )}
                </View>
              )}

              {/* INGREDIENTS */}
              {activeSection === 'ingredients' && (
                <View style={styles.formSection}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionHeaderText}>Ingredients</Text>
                    <Pressable style={styles.addSmallBtn} onPress={addIngredient}>
                      <Text style={styles.addSmallBtnText}>+ Add</Text>
                    </Pressable>
                  </View>
                  {formIngredients.length === 0 && <Text style={styles.emptyHint}>No ingredients added yet.</Text>}
                  {formIngredients.map((ing, idx) => (
                    <View key={idx} style={styles.ingredientForm}>
                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                        <Pressable style={[styles.chipBtn, ing.type === 'stock' && styles.chipBtnActive]} onPress={() => updateIngredient(idx, 'type', 'stock')}>
                          <Text style={[styles.chipBtnText, ing.type === 'stock' && styles.chipBtnTextActive]}>Stock</Text>
                        </Pressable>
                        <Pressable style={[styles.chipBtn, ing.type === 'recipe' && styles.chipBtnActive]} onPress={() => updateIngredient(idx, 'type', 'recipe')}>
                          <Text style={[styles.chipBtnText, ing.type === 'recipe' && styles.chipBtnTextActive]}>Sub-Recipe</Text>
                        </Pressable>
                      </View>
                      {ing.type === 'stock' ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {stockItems.map(s => (
                              <Pressable key={s.id} style={[styles.itemChip, String(s.id) === ing.stock_id && styles.itemChipActive]}
                                onPress={() => updateIngredient(idx, 'stock_id', String(s.id))}>
                                <Text style={[styles.itemChipText, String(s.id) === ing.stock_id && styles.itemChipTextActive]} numberOfLines={1}>
                                  {s.name} ({s.unit})
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </ScrollView>
                      ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {recipes.filter(r => r.id !== editingRecipe?.id).map(r => (
                              <Pressable key={r.id} style={[styles.itemChip, String(r.id) === ing.sub_recipe_id && styles.itemChipActive]}
                                onPress={() => updateIngredient(idx, 'sub_recipe_id', String(r.id))}>
                                <Text style={[styles.itemChipText, String(r.id) === ing.sub_recipe_id && styles.itemChipTextActive]} numberOfLines={1}>
                                  {r.name}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </ScrollView>
                      )}
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TextInput style={[styles.input, { flex: 1 }]} value={ing.quantity} onChangeText={v => updateIngredient(idx, 'quantity', v)} placeholder="Qty" placeholderTextColor={COLORS.textSecondary} keyboardType="decimal-pad" />
                        <TextInput style={[styles.input, { flex: 1 }]} value={ing.unit} onChangeText={v => updateIngredient(idx, 'unit', v)} placeholder="Unit" placeholderTextColor={COLORS.textSecondary} />
                        <Pressable style={styles.removeBtn} onPress={() => removeIngredient(idx)}>
                          <Text style={styles.removeBtnText}>X</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                  {estimatedCost > 0 && (
                    <View style={styles.costEstimate}>
                      <Text style={styles.costEstimateLabel}>Estimated total:</Text>
                      <Text style={styles.costEstimateValue}>${estimatedCost.toFixed(2)}</Text>
                      {parseFloat(form.yield_quantity) > 0 && (
                        <Text style={styles.costEstimateLabel}> (${(estimatedCost / parseFloat(form.yield_quantity)).toFixed(2)} per {form.yield_unit})</Text>
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* STEPS */}
              {activeSection === 'steps' && (
                <View style={styles.formSection}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionHeaderText}>Method / Instructions</Text>
                    <Pressable style={styles.addSmallBtn} onPress={addStep}>
                      <Text style={styles.addSmallBtnText}>+ Add Step</Text>
                    </Pressable>
                  </View>
                  {formInstructions.length === 0 && <Text style={styles.emptyHint}>No steps yet.</Text>}
                  {formInstructions.map((step, idx) => (
                    <View key={idx} style={styles.stepForm}>
                      <View style={styles.stepFormNumber}>
                        <Text style={styles.stepFormNumberText}>{idx + 1}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <TextInput style={[styles.input, { height: 60, textAlignVertical: 'top' }]} value={step.text} onChangeText={v => updateStep(idx, 'text', v)} placeholder="Describe this step..." placeholderTextColor={COLORS.textSecondary} multiline />
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <TextInput style={[styles.input, { width: 60 }]} value={step.time_mins} onChangeText={v => updateStep(idx, 'time_mins', v)} placeholder="mins" placeholderTextColor={COLORS.textSecondary} keyboardType="number-pad" />
                          <Text style={styles.fieldHint}>minutes</Text>
                        </View>
                      </View>
                      <Pressable style={styles.removeBtn} onPress={() => removeStep(idx)}>
                        <Text style={styles.removeBtnText}>X</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              {/* KITCHEN */}
              {activeSection === 'kitchen' && (
                <View style={styles.formSection}>
                  <Text style={styles.fieldLabel}>Kitchen Station</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Pressable style={[styles.chipBtn, !form.station_id && styles.chipBtnActive]} onPress={() => setForm(f => ({ ...f, station_id: '' }))}>
                        <Text style={[styles.chipBtnText, !form.station_id && styles.chipBtnTextActive]}>None</Text>
                      </Pressable>
                      {stations.map(s => (
                        <Pressable key={s.id} style={[styles.chipBtn, form.station_id === String(s.id) && styles.chipBtnActive]} onPress={() => setForm(f => ({ ...f, station_id: String(s.id) }))}>
                          <Text style={[styles.chipBtnText, form.station_id === String(s.id) && styles.chipBtnTextActive]}>{s.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>

                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Shelf Life (hrs)</Text>
                      <TextInput style={styles.input} value={form.shelf_life_hours} onChangeText={v => setForm(f => ({ ...f, shelf_life_hours: v }))} keyboardType="number-pad" placeholder="e.g. 48" placeholderTextColor={COLORS.textSecondary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Par Level</Text>
                      <TextInput style={styles.input} value={form.par_level} onChangeText={v => setForm(f => ({ ...f, par_level: v }))} keyboardType="decimal-pad" placeholder="e.g. 30" placeholderTextColor={COLORS.textSecondary} />
                    </View>
                  </View>

                  <Text style={styles.fieldLabel}>Par Unit</Text>
                  <TextInput style={styles.input} value={form.par_unit} onChangeText={v => setForm(f => ({ ...f, par_unit: v }))} placeholder="e.g. portions" placeholderTextColor={COLORS.textSecondary} />

                  <Text style={styles.fieldLabel}>Chef's Notes</Text>
                  <TextInput style={[styles.input, { height: 80, textAlignVertical: 'top' }]} value={form.chef_notes} onChangeText={v => setForm(f => ({ ...f, chef_notes: v }))} multiline placeholder="Tips, variations, plating notes..." placeholderTextColor={COLORS.textSecondary} />
                </View>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* ============== COST BREAKDOWN MODAL ============== */}
      <Modal visible={!!costDetail} animationType="slide" presentationStyle="pageSheet" transparent>
        <View style={styles.costModalOverlay}>
          <View style={styles.costModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Cost: {costDetail?.recipe_name}</Text>
              <Pressable onPress={() => setCostDetail(null)}>
                <Text style={styles.modalCancel}>Close</Text>
              </Pressable>
            </View>
            {costDetail && (
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
                {/* Summary cards */}
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                  <View style={[styles.costCard, { flex: 1 }]}>
                    <Text style={styles.costCardValue}>${costDetail.total_cost.toFixed(2)}</Text>
                    <Text style={styles.costCardLabel}>Total Cost</Text>
                  </View>
                  <View style={[styles.costCard, { flex: 1 }]}>
                    <Text style={[styles.costCardValue, { color: COLORS.accent }]}>${costDetail.cost_per_yield.toFixed(2)}</Text>
                    <Text style={styles.costCardLabel}>Per {costDetail.yield_unit}</Text>
                  </View>
                  <View style={[styles.costCard, { flex: 1 }]}>
                    <Text style={[styles.costCardValue, { color: COLORS.success }]}>{costDetail.yield_quantity}</Text>
                    <Text style={styles.costCardLabel}>{costDetail.yield_unit}</Text>
                  </View>
                </View>

                {/* Ingredient lines */}
                <Text style={[styles.sectionLabel, { marginBottom: 8 }]}>Ingredient Costs</Text>
                {(costDetail.ingredient_lines || []).map((line, i) => (
                  <View key={i} style={styles.costLine}>
                    <Text style={styles.costLineName}>{line.stock_name}</Text>
                    <Text style={styles.costLineQty}>{line.quantity} {line.unit}</Text>
                    <Text style={styles.costLineValue}>${(line.line_cost || 0).toFixed(2)}</Text>
                  </View>
                ))}

                {/* Margins */}
                {costDetail.margins && costDetail.margins.length > 0 && (
                  <View style={{ marginTop: 16 }}>
                    <Text style={[styles.sectionLabel, { marginBottom: 8 }]}>Menu Item Margins</Text>
                    {costDetail.margins.map((m, i) => (
                      <View key={i} style={styles.marginRow}>
                        <Text style={styles.marginName}>{m.menu_item}</Text>
                        <Text style={[styles.marginPct, { color: m.margin_pct >= 65 ? COLORS.success : m.margin_pct >= 50 ? COLORS.warning : COLORS.error }]}>
                          {m.margin_pct}%
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  headerTitle: { color: COLORS.text, fontSize: 24, fontWeight: 'bold' },
  headerSub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  addBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  addBtnText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },

  searchRow: { paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { backgroundColor: COLORS.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border },

  filterScroll: { maxHeight: 40, marginBottom: 8 },
  filterContent: { paddingHorizontal: 12, gap: 6 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  filterChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  filterChipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: COLORS.text },

  errorBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.error + '22', marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  errorText: { color: COLORS.error, fontSize: 13, flex: 1 },
  retryText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },

  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: COLORS.textSecondary, fontSize: 14 },
  listContent: { padding: 12, gap: 10, paddingBottom: 32 },

  emptyState: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: COLORS.textSecondary, fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#555', fontSize: 13, marginTop: 4 },

  // Recipe card
  recipeCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  recipeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  recipeName: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  costBadge: { flexDirection: 'row', alignItems: 'baseline', backgroundColor: COLORS.accent + '22', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  costText: { color: COLORS.accent, fontSize: 16, fontWeight: 'bold' },
  costUnit: { color: COLORS.textSecondary, fontSize: 11 },
  recipeDesc: { color: COLORS.textSecondary, fontSize: 12, marginBottom: 8 },
  recipeStats: { flexDirection: 'row', gap: 12 },
  statText: { color: COLORS.textSecondary, fontSize: 12 },

  // Expanded
  expandedSection: { marginTop: 12 },
  divider: { height: 1, backgroundColor: COLORS.border, marginBottom: 12 },
  sectionLabel: { color: COLORS.text, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  ingredientRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  ingredientName: { color: '#ccc', fontSize: 13, flex: 1 },
  ingredientQty: { color: COLORS.textSecondary, fontSize: 12, marginRight: 8 },
  ingredientCost: { color: COLORS.warning, fontSize: 12, fontWeight: '600' },
  stepRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  stepNumber: { width: 24, height: 24, borderRadius: 12, backgroundColor: COLORS.accent + '33', justifyContent: 'center', alignItems: 'center' },
  stepNumberText: { color: COLORS.accent, fontSize: 12, fontWeight: 'bold' },
  stepText: { color: '#ccc', fontSize: 13 },
  stepTime: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: { flex: 1, borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  actionBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },

  sectionTabs: { maxHeight: 44, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  sectionTabsContent: { paddingHorizontal: 12, gap: 4 },
  sectionTab: { paddingHorizontal: 14, paddingVertical: 10 },
  sectionTabActive: { borderBottomWidth: 2, borderBottomColor: COLORS.accent },
  sectionTabText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  sectionTabTextActive: { color: COLORS.accent },

  formScroll: { flex: 1 },
  formContent: { padding: 16 },
  formSection: {},
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  fieldHint: { color: COLORS.textSecondary, fontSize: 11 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },

  chipBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  chipBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  chipBtnTextActive: { color: COLORS.text },

  itemChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, maxWidth: 160 },
  itemChipActive: { backgroundColor: COLORS.accent + '44', borderColor: COLORS.accent },
  itemChipText: { color: COLORS.textSecondary, fontSize: 11 },
  itemChipTextActive: { color: COLORS.text },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionHeaderText: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  addSmallBtn: { backgroundColor: COLORS.accent + '33', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  addSmallBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  emptyHint: { color: COLORS.textSecondary, fontSize: 13, fontStyle: 'italic', marginBottom: 12 },

  ingredientForm: { backgroundColor: COLORS.background, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  removeBtn: { width: 32, height: 32, borderRadius: 6, backgroundColor: COLORS.error + '22', justifyContent: 'center', alignItems: 'center' },
  removeBtnText: { color: COLORS.error, fontSize: 14, fontWeight: 'bold' },

  stepForm: { flexDirection: 'row', gap: 8, backgroundColor: COLORS.background, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  stepFormNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.accent + '33', justifyContent: 'center', alignItems: 'center' },
  stepFormNumberText: { color: COLORS.accent, fontSize: 13, fontWeight: 'bold' },

  costEstimate: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.success + '11', borderRadius: 8, padding: 10, marginTop: 4 },
  costEstimateLabel: { color: COLORS.textSecondary, fontSize: 12 },
  costEstimateValue: { color: COLORS.success, fontSize: 14, fontWeight: 'bold', marginLeft: 4 },

  // Cost modal
  costModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  costModalContent: { backgroundColor: COLORS.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '80%' },
  costCard: { backgroundColor: COLORS.card, borderRadius: 8, padding: 12, alignItems: 'center' },
  costCardValue: { color: COLORS.text, fontSize: 18, fontWeight: 'bold' },
  costCardLabel: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  costLine: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  costLineName: { color: '#ccc', fontSize: 13, flex: 1 },
  costLineQty: { color: COLORS.textSecondary, fontSize: 12, marginRight: 12 },
  costLineValue: { color: COLORS.warning, fontSize: 13, fontWeight: '600', width: 60, textAlign: 'right' },
  marginRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  marginName: { color: '#ccc', fontSize: 13 },
  marginPct: { fontSize: 14, fontWeight: 'bold' },
});
