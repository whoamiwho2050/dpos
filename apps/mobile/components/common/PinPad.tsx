import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';

interface PinPadProps {
  onPress: (digit: string) => void;
  onDelete: () => void;
  onBiometric?: () => void;
  showBiometric?: boolean;
}

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
];

export function PinPad({ onPress, onDelete, onBiometric, showBiometric = false }: PinPadProps) {
  return (
    <View style={styles.container}>
      {KEYS.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((key) => {
            if (key === 'bio') {
              if (!showBiometric) {
                return <View key={key} style={styles.key} />;
              }
              return (
                <Pressable
                  key={key}
                  style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                  onPress={onBiometric}
                >
                  <Text style={styles.keyIcon}>Face ID</Text>
                </Pressable>
              );
            }

            if (key === 'del') {
              return (
                <Pressable
                  key={key}
                  style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                  onPress={onDelete}
                >
                  <Text style={styles.keyIcon}>Del</Text>
                </Pressable>
              );
            }

            return (
              <Pressable
                key={key}
                style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                onPress={() => onPress(key)}
              >
                <Text style={styles.keyText}>{key}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingHorizontal: 40,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  key: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#16213e',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2d2d44',
  },
  keyPressed: {
    backgroundColor: '#6c63ff',
    borderColor: '#6c63ff',
  },
  keyText: {
    color: '#fff',
    fontSize: 28,
    fontWeight: '500',
  },
  keyIcon: {
    color: '#8888aa',
    fontSize: 12,
    fontWeight: '600',
  },
});
