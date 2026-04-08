# Adaptive Tablet Layout — Design Spec

## Overview

Add adaptive tablet/iPad layout to the tkawa-platform mobile app that gives a web-app-like experience on tablets while keeping the existing phone-optimized layout on smaller screens. On tablets, a collapsible sidebar replaces the floating bottom tab bar, and key screens use split-view layouts.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Breakpoint | 768px | Catches all iPads in landscape, iPad 10.9"+ in portrait |
| Tablet Navigation | Collapsible sidebar (68px/240px) | Maximizes POS screen space, pins open when needed |
| Phone Navigation | Existing FloatingTabBar | Already built and working |
| POS Split View | Always visible 60/40 split | No layout shifts, muscle memory for staff |
| Empty Cart | Always show cart panel | Consistent layout, ready for orders |
| Sidebar Content | All nav items grouped | No "More" screen needed on tablet |

## Breakpoint Strategy

```
Phone:  width < 768px  → FloatingTabBar + single-column screens
Tablet: width >= 768px → Collapsible sidebar + split-view screens
```

The hook `useDeviceType()` returns `'phone' | 'tablet'` and updates on orientation change via `useWindowDimensions()`. All layout decisions branch on this single value.

## File Structure

### New Files

```
apps/mobile/
├── lib/
│   └── useDeviceType.ts              — Breakpoint hook returning 'phone' | 'tablet'
├── components/
│   └── navigation/
│       ├── TabletSidebar.tsx          — Collapsible sidebar (68px/240px)
│       └── AdaptiveLayout.tsx         — Wrapper: sidebar on tablet, FloatingTabBar on phone
```

### Modified Files

```
apps/mobile/
├── app/(staff)/_layout.tsx            — Use AdaptiveLayout instead of raw Tabs+FloatingTabBar
├── app/(customer)/_layout.tsx         — Use AdaptiveLayout
├── app/(super-admin)/_layout.tsx      — Use AdaptiveLayout
├── app/(staff)/pos.tsx                — Split view on tablet (menu 60% + cart 40%)
├── app/(staff)/orders.tsx             — Master-detail on tablet (list 40% + detail 60%)
├── app/(staff)/dashboard.tsx          — Wider stat grid, side-by-side charts on tablet
├── app/(staff)/tables.tsx             — Larger grid on tablet (4-5 columns)
```

## Component Specifications

### `lib/useDeviceType.ts`

```typescript
export type DeviceType = 'phone' | 'tablet';

export function useDeviceType(): DeviceType;
export function useIsTablet(): boolean;

const TABLET_BREAKPOINT = 768;
```

Uses `useWindowDimensions()` from React Native. Returns based on `width >= TABLET_BREAKPOINT`. Automatically updates on rotation.

### `TabletSidebar`

**Collapsed state (68px):**
- Logo icon at top (the "T" brand mark)
- Icon-only nav items as 44x44 rounded squares
- Active item: accent background pill
- Divider between groups
- User avatar at bottom
- Expand arrow button

**Expanded state (240px):**
- Logo + "tkawa POS" text at top
- Icon + label nav items
- Grouped sections with section headers:
  - **Main**: POS, Orders, Tables, Dashboard
  - **Management**: Menu, Inventory, Kitchen, Staff
  - **CRM**: Customers, Loyalty, Gift Cards
  - **Finance**: Invoices, Reports
  - **System**: Settings, Printers, Terminals
- User profile card at bottom (name, role, logout)
- Collapse arrow button / pin toggle

**Behavior:**
- Collapsed by default on iPad Mini / smaller tablets
- Expanded by default on iPad Pro 12.9"+ (width >= 1200)
- Toggle expand/collapse with button
- Glassmorphic styling (same as FloatingTabBar — expo-blur on iOS, fallback on Android)
- Uses Lucide icons (same icon mapping as FloatingTabBar)

**Props:**
```typescript
interface TabletSidebarProps {
  activeRoute: string;
  onNavigate: (route: string) => void;
  userName?: string;
  userRole?: string;
  onLogout?: () => void;
  onLock?: () => void;
}
```

**Nav items configuration:**
```typescript
const SIDEBAR_SECTIONS = [
  {
    title: 'Main',
    items: [
      { route: 'pos', icon: 'Monitor', label: 'POS' },
      { route: 'orders', icon: 'ClipboardList', label: 'Orders' },
      { route: 'tables', icon: 'LayoutGrid', label: 'Tables' },
      { route: 'dashboard', icon: 'TrendingUp', label: 'Dashboard' },
    ],
  },
  {
    title: 'Management',
    items: [
      { route: 'menu', icon: 'UtensilsCrossed', label: 'Menu' },
      { route: 'inventory', icon: 'Package', label: 'Inventory' },
      { route: 'kitchen', icon: 'ChefHat', label: 'Kitchen' },
      { route: 'staff', icon: 'Users', label: 'Staff' },
    ],
  },
  {
    title: 'CRM',
    items: [
      { route: 'customers', icon: 'UserRound', label: 'Customers' },
      { route: 'loyalty', icon: 'Heart', label: 'Loyalty' },
      { route: 'gift-cards', icon: 'Gift', label: 'Gift Cards' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { route: 'invoices', icon: 'Receipt', label: 'Invoices' },
      { route: 'reports', icon: 'BarChart', label: 'Reports' },
    ],
  },
  {
    title: 'System',
    items: [
      { route: 'settings', icon: 'Settings', label: 'Settings' },
      { route: 'printers', icon: 'Printer', label: 'Printers' },
      { route: 'terminals', icon: 'Monitor', label: 'Terminals' },
    ],
  },
];
```

### `AdaptiveLayout`

Wrapper component used in each layout file. Detects device type and renders:

- **Phone**: Existing `<Tabs>` with `<FloatingTabBar>` (no change)
- **Tablet**: `<View style={{ flexDirection: 'row', flex: 1 }}>` with `<TabletSidebar>` on the left and screen content on the right

**Props:**
```typescript
interface AdaptiveLayoutProps {
  children: ReactNode;           // The Tabs component
  tabConfig: Record<string, TabConfig>;  // Reuse from FloatingTabBar
  sidebarSections?: SidebarSection[];    // Optional override for different layouts
  badgeCounts?: Record<string, number>;
}
```

**Implementation approach:**
The AdaptiveLayout wraps the Expo Router `<Tabs>` component. On tablet:
- Hides the tab bar completely (`tabBarStyle: { display: 'none' }`)
- Renders TabletSidebar alongside the tab content
- TabletSidebar calls `router.push()` to navigate between screens

On phone:
- Passes through to FloatingTabBar as before

## Screen-Level Adaptations

### POS Screen (Tablet)

```
┌─────────────────────────────────────────────┐
│ Sidebar │  Menu Area (60%)  │ Cart (40%)    │
│  68px   │                   │               │
│         │ [Order Type Bar]  │ [Order Header]│
│  POS ●  │ [Search]          │ [Cart Items]  │
│  Orders │ [Categories]      │               │
│  Tables │ [Menu Grid 3-col] │ [Totals]      │
│  Dash   │                   │ [Pay Button]  │
│         │                   │               │
│  ---    │                   │               │
│  Menu   │                   │               │
│  Inv    │                   │               │
└─────────────────────────────────────────────┘
```

- `flexDirection: 'row'` for the main content area
- Menu section: `flex: 0.6` — order type bar, search, categories, menu grid (3 columns)
- Cart section: `flex: 0.4` — always visible, glass card styling, scrollable items, totals, pay button
- Cart panel is NOT a bottom sheet — it's a permanent side panel
- Menu grid uses 3 columns on tablet (vs 2 on phone)

### Orders Screen (Tablet)

```
┌─────────────────────────────────────────────┐
│ Sidebar │ Order List (40%)  │ Detail (60%)  │
│  68px   │                   │               │
│         │ [Filter Tabs]     │ [Order #123]  │
│         │ [Order Card]  ●   │ [Items List]  │
│         │ [Order Card]      │ [Customer]    │
│         │ [Order Card]      │ [Actions]     │
│         │ [Order Card]      │ [Status]      │
└─────────────────────────────────────────────┘
```

- Master-detail split: order list (40%) + selected order detail (60%)
- Selecting an order in the list shows its detail on the right
- On phone: keep current full-screen list → tap → full-screen detail (modal)

### Dashboard Screen (Tablet)

- Stats grid: 4 columns instead of 2
- Revenue chart and hourly chart side by side (50/50)
- Top items and quick stats side by side
- Quick actions: 4 columns

### Tables Screen (Tablet)

- Grid: 4-5 columns instead of 2-3
- Larger table cards with more info (area name, current order total)
- Same tap interaction

## Responsive Utilities

The `useDeviceType()` hook is the primary branching mechanism. Screens use it like:

```typescript
const isTablet = useIsTablet();

// In JSX
<View style={{ flexDirection: isTablet ? 'row' : 'column' }}>
```

No responsive stylesheet library needed — simple conditional styles inline.

## Dependencies

No new dependencies. Uses:
- `useWindowDimensions` from `react-native` (built-in)
- Existing `expo-blur`, `lucide-react-native`, theme system

## Icon Additions

New Lucide icons needed for sidebar (add to `components/ui/Icon.tsx` ICON_MAP):
- `Package` (Inventory)
- `Users` (Staff)
- `UserRound` (Customers)
- `Heart` (Loyalty)
- `Gift` (Gift Cards)
- `Receipt` (Invoices)
- `BarChart3` (Reports)
- `Settings` (Settings)
- `Printer` (Printers)
- `ChevronLeft` / `ChevronRight` (Sidebar toggle)
- `LogOut` (Logout button)
- `Lock` (Lock screen)
- `PanelLeftClose` / `PanelLeftOpen` (Sidebar pin)

## Migration Strategy

1. Create `useDeviceType` hook
2. Add new icons to Icon.tsx ICON_MAP
3. Create `TabletSidebar` component
4. Create `AdaptiveLayout` wrapper
5. Update staff layout to use AdaptiveLayout
6. Update customer and super-admin layouts
7. Adapt POS screen with split view
8. Adapt Orders screen with master-detail
9. Adapt Dashboard with wider grid
10. Adapt Tables with larger grid

Each step is independently testable.
