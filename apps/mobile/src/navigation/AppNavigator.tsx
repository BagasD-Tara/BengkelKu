import React from 'react';
import { NavigationContainer, RouteProp } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '../components';
import { useAuth } from '../context/AuthContext';
import { CashierScreen } from '../screens/CashierScreen';
import { CategoriesScreen } from '../screens/CategoriesScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ProductDetailScreen } from '../screens/ProductDetailScreen';
import { ProductFormScreen } from '../screens/ProductFormScreen';
import { ProductsScreen } from '../screens/ProductsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { StockInScreen } from '../screens/StockInScreen';
import { TransactionDetailScreen } from '../screens/TransactionDetailScreen';
import { UsersScreen } from '../screens/UsersScreen';
import { colors } from '../theme/tokens';
import { MainTabParamList, RootStackParamList } from './types';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const TAB_ICONS: Record<
  keyof MainTabParamList,
  { active: IoniconName; inactive: IoniconName }
> = {
  Dashboard: { active: 'home', inactive: 'home-outline' },
  Kasir: { active: 'cart', inactive: 'cart-outline' },
  Barang: { active: 'cube', inactive: 'cube-outline' },
  Riwayat: { active: 'receipt', inactive: 'receipt-outline' },
  Profil: { active: 'person', inactive: 'person-outline' },
};

function MainTabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={({
        route,
      }: {
        route: RouteProp<MainTabParamList, keyof MainTabParamList>;
      }) => ({
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontWeight: '700', color: colors.text },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarIcon: ({
          focused,
          color,
          size,
        }: {
          focused: boolean;
          color: string;
          size: number;
        }) => {
          const iconSet = TAB_ICONS[route.name];
          const iconName = focused ? iconSet.active : iconSet.inactive;
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ title: 'Dashboard' }}
      />
      <Tab.Screen
        name="Kasir"
        component={CashierScreen}
        options={{ title: 'Kasir' }}
      />
      <Tab.Screen
        name="Barang"
        component={ProductsScreen}
        options={{ title: 'Barang & Stok' }}
      />
      <Tab.Screen
        name="Riwayat"
        component={HistoryScreen}
        options={{ title: 'Riwayat' }}
      />
      <Tab.Screen
        name="Profil"
        component={ProfileScreen}
        options={{ title: 'Profil' }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const { isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return <LoadingView message="Memeriksa sesi login..." />;
  }

  return (
    <NavigationContainer>
      <RootStack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTitleStyle: { fontWeight: '700', color: colors.text },
          headerTintColor: colors.primary,
        }}
      >
        {isAuthenticated ? (
          <>
            <RootStack.Screen
              name="MainTabs"
              component={MainTabNavigator}
              options={{ headerShown: false }}
            />
            <RootStack.Screen
              name="ProductDetail"
              component={ProductDetailScreen}
              options={{ title: 'Detail Barang' }}
            />
            <RootStack.Screen
              name="ProductForm"
              component={ProductFormScreen}
              options={({ route }) => ({
                title: route.params?.productId ? 'Edit Barang' : 'Tambah Barang',
              })}
            />
            <RootStack.Screen
              name="StockIn"
              component={StockInScreen}
              options={{ title: 'Catat Barang Masuk' }}
            />
            <RootStack.Screen
              name="TransactionDetail"
              component={TransactionDetailScreen}
              options={{ title: 'Detail Transaksi' }}
            />
            <RootStack.Screen
              name="Reports"
              component={ReportsScreen}
              options={{ title: 'Laporan Dasar' }}
            />
            <RootStack.Screen
              name="Users"
              component={UsersScreen}
              options={{ title: 'Kelola Pegawai' }}
            />
            <RootStack.Screen
              name="Categories"
              component={CategoriesScreen}
              options={{ title: 'Kelola Kategori' }}
            />
          </>
        ) : (
          <RootStack.Screen
            name="Login"
            component={LoginScreen}
            options={{ headerShown: false }}
          />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}
