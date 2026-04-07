import React from 'react';
import { View, Text, Pressable, FlatList, StyleSheet, type ListRenderItem } from 'react-native';

interface MenuItem {
  id: number;
  name: string;
  price: number;
  category?: string;
  image_url?: string;
  available?: boolean;
}

interface MenuGridProps {
  items: MenuItem[];
  onItemPress: (item: MenuItem) => void;
  numColumns?: number;
}

export function MenuGrid({ items, onItemPress, numColumns = 3 }: MenuGridProps) {
  const renderItem: ListRenderItem<MenuItem> = ({ item }) => (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        !item.available && styles.cardUnavailable,
        pressed && styles.cardPressed,
      ]}
      onPress={() => onItemPress(item)}
      disabled={!item.available}
    >
      <View style={styles.imagePlaceholder}>
        <Text style={styles.imageText}>
          {item.name.charAt(0).toUpperCase()}
        </Text>
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={styles.price}>${item.price.toFixed(2)}</Text>
      {!item.available && <Text style={styles.unavailable}>Unavailable</Text>}
    </Pressable>
  );

  return (
    <FlatList
      data={items}
      renderItem={renderItem}
      keyExtractor={(item) => String(item.id)}
      numColumns={numColumns}
      contentContainerStyle={styles.grid}
      columnWrapperStyle={styles.row}
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  grid: {
    padding: 8,
  },
  row: {
    gap: 8,
  },
  card: {
    flex: 1,
    backgroundColor: '#16213e',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2d2d44',
  },
  cardUnavailable: {
    opacity: 0.4,
  },
  cardPressed: {
    backgroundColor: '#1e2d4f',
    borderColor: '#6c63ff',
  },
  imagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#2d2d44',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  imageText: {
    color: '#6c63ff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  name: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 4,
  },
  price: {
    color: '#6c63ff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  unavailable: {
    color: '#ef5350',
    fontSize: 10,
    marginTop: 2,
  },
});
