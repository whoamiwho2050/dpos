import React, { useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet } from 'react-native';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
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
  const theme = useTheme();
  const styles = createStyles(theme);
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

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    color: theme.text,
    fontSize: 22,
    fontWeight: 'bold',
  },
  closeText: {
    color: theme.error,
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
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  required: {
    color: theme.error,
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: theme.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  maxSelect: {
    color: theme.textSecondary,
    fontSize: 12,
    marginLeft: 'auto',
  },
  modifierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: theme.surface,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 12,
  },
  modifierSelected: {
    borderColor: theme.accent,
    backgroundColor: theme.surfaceLight,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  checkmark: {
    color: theme.text,
    fontSize: 14,
    fontWeight: 'bold',
  },
  modifierName: {
    color: theme.text,
    fontSize: 15,
    flex: 1,
  },
  modifierPrice: {
    color: theme.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  confirmButton: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  confirmButtonDisabled: {
    opacity: 0.5,
  },
  confirmText: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
});
