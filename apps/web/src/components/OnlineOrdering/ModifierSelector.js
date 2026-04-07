import React, { useState } from 'react';
import { Check, MessageSquare } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';

function ModifierSelector({ item, modifierGroups, modifiers, onConfirm, onClose, currencySymbol = '$' }) {
  const sym = currencySymbol;
  const [selectedModifiers, setSelectedModifiers] = useState([]);
  const [specialInstructions, setSpecialInstructions] = useState('');

  const itemModifierGroups = modifierGroups.filter(mg => mg.menu_item_id === item.id);

  const getModifiersForGroup = (groupId) => modifiers.filter(m => m.group_id === groupId);

  const isSelected = (modifierId) => selectedModifiers.includes(modifierId);

  const toggleModifier = (modifierId, groupId, isRequired, minSelections, maxSelections) => {
    setSelectedModifiers(prev => {
      const groupModifiers = prev.filter(mid => {
        const mod = modifiers.find(m => m.id === mid);
        return mod && mod.group_id === groupId;
      });

      const isCurrentlySelected = prev.includes(modifierId);

      if (isRequired && groupModifiers.length === 1 && isCurrentlySelected) return prev;
      if (maxSelections > 0 && groupModifiers.length >= maxSelections && !isCurrentlySelected) return prev;

      if (isCurrentlySelected) {
        return prev.filter(id => id !== modifierId);
      } else {
        return [...prev, modifierId];
      }
    });
  };

  const calculatePriceAdjustment = () => {
    return selectedModifiers.reduce((total, modifierId) => {
      const modifier = modifiers.find(m => m.id === modifierId);
      return total + (modifier?.price_adjustment || 0);
    }, 0);
  };

  const validateSelections = () => {
    for (const group of itemModifierGroups) {
      const groupModifiers = selectedModifiers.filter(mid => {
        const mod = modifiers.find(m => m.id === mid);
        return mod && mod.group_id === group.id;
      });

      if (group.is_required && groupModifiers.length === 0) {
        return { valid: false, error: `${group.name} is required` };
      }
      if (group.min_selections > 0 && groupModifiers.length < group.min_selections) {
        return { valid: false, error: `Please select at least ${group.min_selections} from ${group.name}` };
      }
      if (group.max_selections > 0 && groupModifiers.length > group.max_selections) {
        return { valid: false, error: `Please select at most ${group.max_selections} from ${group.name}` };
      }
    }
    return { valid: true };
  };

  const handleConfirm = () => {
    const validation = validateSelections();
    if (!validation.valid) {
      alert(validation.error);
      return;
    }
    onConfirm({
      modifiers: selectedModifiers,
      specialInstructions,
      priceAdjustment: calculatePriceAdjustment()
    });
  };

  if (!item || itemModifierGroups.length === 0) return null;

  return (
    <BottomSheet isOpen={!!item} onClose={onClose} title={item?.name} maxHeight="85vh">
      <div className="px-5 pb-4">
        <p className="text-sm text-gray-500 mb-5">Customize your order</p>

        <div className="space-y-6">
          {itemModifierGroups.map(group => {
            const groupModifiers = getModifiersForGroup(group.id);
            const selectedInGroup = selectedModifiers.filter(mid => {
              const mod = modifiers.find(m => m.id === mid);
              return mod && mod.group_id === group.id;
            });

            return (
              <div key={group.id} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-900">
                    {group.name}
                    {group.is_required && <span className="text-red-500 ml-1">*</span>}
                  </label>
                  {group.max_selections > 0 && (
                    <span className="text-xs text-gray-400 font-medium">
                      {selectedInGroup.length}/{group.max_selections}
                    </span>
                  )}
                  {group.min_selections > 0 && group.max_selections === 0 && (
                    <span className="text-xs text-gray-400 font-medium">
                      Min {group.min_selections}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {groupModifiers.map(modifier => {
                    const isSelectedMod = isSelected(modifier.id);
                    return (
                      <button
                        key={modifier.id}
                        onClick={() => toggleModifier(
                          modifier.id,
                          group.id,
                          group.is_required,
                          group.min_selections,
                          group.max_selections
                        )}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${
                          isSelectedMod
                            ? 'border-primary-500 bg-primary-50 shadow-sm'
                            : 'border-gray-100 hover:border-gray-200 bg-gray-50'
                        }`}
                      >
                        <div className="font-semibold text-sm text-gray-900">{modifier.name}</div>
                        {modifier.price_adjustment !== 0 && (
                          <div className={`text-xs font-bold mt-0.5 ${
                            modifier.price_adjustment > 0 ? 'text-green-600' : 'text-red-600'
                          }`}>
                            {modifier.price_adjustment > 0 ? '+' : ''}{sym}{modifier.price_adjustment.toFixed(2)}
                          </div>
                        )}
                        {isSelectedMod && (
                          <Check className="w-4 h-4 text-primary-600 mt-1" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Special Instructions */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5" /> Special Instructions
            </label>
            <input
              type="text"
              value={specialInstructions}
              onChange={e => setSpecialInstructions(e.target.value)}
              placeholder="e.g. no onions, extra sauce..."
              className="input-premium"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-gray-100 pt-4 mt-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-gray-500">Price adjustment</span>
            <span className={`font-bold ${
              calculatePriceAdjustment() > 0 ? 'text-green-600' :
              calculatePriceAdjustment() < 0 ? 'text-red-600' :
              'text-gray-500'
            }`}>
              {calculatePriceAdjustment() > 0 ? '+' : ''}{sym}{calculatePriceAdjustment().toFixed(2)}
            </span>
          </div>
          <button onClick={handleConfirm} className="btn-primary">
            Add to Cart
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

export default ModifierSelector;
