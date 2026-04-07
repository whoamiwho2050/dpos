import React, { useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet } from 'react-native';

interface Modifier {
  id: number;
  name: string;
  price: number;
}

interface ModifierGroup {
  id: number;
  name: string;
  required: boolean;
  max_selections: number;
  modifiers: Modifier[];
}

interface ModifierSelectorProps {
  visible: boolean;
  itemName: string;
  groups: ModifierGroup[];
  onConfirm: (selected: Modifier[]) => void;
  onClose: () => void;
}

export function ModifierSelector({
  visible,
  itemName,
  groups,
  onConfirm,
  onClose,
}: ModifierSelectorProps) {
  const [selected, setSelected] = useState<Map<number, Modifier[]>>(new Map());

  function toggleModifier(groupId: number, modifier: Modifier, maxSelections: number) {
    setSelected((prev) => {
      const next = new Map(prev);
      const groupSelection = next.get(groupId) || [];

      const exists = groupSelection.find((m) => m.id === modifier.id);
      if (exists) {
        next.set(
          groupId,
          groupSelection.filter((m) => m.id !== modifier.id)
        );
      } else if (groupSelection.length < maxSelections) {
        next.set(groupId, [...groupSelection, modifier]);
      }

      return next;
    });
  }

  function isSelected(groupId: number, modifierId: number): boolean {
    return (selected.get(groupId) || []).some((m) => m.id === modifierId);
  }

  function handleConfirm() {
    const allSelected = Array.from(selected.values()).flat();
    onConfirm(allSelected);
    setSelected(new Map());
  }

  const allRequiredMet = groups
    .filter((g) => g.required)
    .every((g) => (selected.get(g.id) || []).length > 0);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{itemName}</Text>
          <Pressable onPress={onClose}>
            <Text style={styles.closeText}>Cancel</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.groups} showsVerticalScrollIndicator={false}>
          {groups.map((group) => (
            <View key={group.id} style={styles.group}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupName}>{group.name}</Text>
                {group.required && (
                  <Text style={styles.required}>Required</Text>
                )}
                <Text style={styles.maxSelect}>
                  Select up to {group.max_selections}
                </Text>
              </View>

              {group.modifiers.map((modifier) => (
                <Pressable
                  key={modifier.id}
                  style={[
                    styles.modifierRow,
                    isSelected(group.id, modifier.id) && styles.modifierSelected,
                  ]}
                  onPress={() =>
                    toggleModifier(group.id, modifier, group.max_selections)
                  }
                >
                  <View
                    style={[
                      styles.checkbox,
                      isSelected(group.id, modifier.id) && styles.checkboxChecked,
                    ]}
                  >
                    {isSelected(group.id, modifier.id) && (
                      <Text style={styles.checkmark}>✓</Text>
                    )}
                  </View>
                  <Text style={styles.modifierName}>{modifier.name}</Text>
                  {modifier.price > 0 && (
                    <Text style={styles.modifierPrice}>
                      +${modifier.price.toFixed(2)}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>

        <Pressable
          style={[styles.confirmButton, !allRequiredMet && styles.confirmButtonDisabled]}
          onPress={handleConfirm}
          disabled={!allRequiredMet}
        >
          <Text style={styles.confirmText}>Add to Order</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  closeText: {
    color: '#ef5350',
    fontSize: 16,
    fontWeight: '600',
  },
  groups: {
    flex: 1,
  },
  group: {
    marginBottom: 24,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  groupName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  required: {
    color: '#ef5350',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: '#2d2d44',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  maxSelect: {
    color: '#8888aa',
    fontSize: 12,
    marginLeft: 'auto',
  },
  modifierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#16213e',
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#2d2d44',
    gap: 12,
  },
  modifierSelected: {
    borderColor: '#6c63ff',
    backgroundColor: '#1e2d4f',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#2d2d44',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#6c63ff',
    borderColor: '#6c63ff',
  },
  checkmark: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  modifierName: {
    color: '#fff',
    fontSize: 15,
    flex: 1,
  },
  modifierPrice: {
    color: '#6c63ff',
    fontSize: 14,
    fontWeight: '600',
  },
  confirmButton: {
    backgroundColor: '#6c63ff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  confirmButtonDisabled: {
    opacity: 0.5,
  },
  confirmText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
});
