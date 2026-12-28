import React from 'react';
import { NavigationContainer, RouteProp } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { AppHeader, LoadingView } from '../components';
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
import { RegisterScreen } from '../screens/RegisterScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { StockInScreen } from '../screens/StockInScreen';
import { TransactionDetailScreen } from '../screens/TransactionDetailScreen';
import { UsersScreen } from '../screens/UsersScreen';
import { colors } from '../theme/tokens';
import { MainTabParamList, RootStackParamList } from './types';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const TAB_ICONS: Record<keyof MainTabParamList, MaterialIconName> = {
  Dashboard: 'dashboard',
  Barang: 'inventory-2',
  Kasir: 'point-of-sale',
  Riwayat: 'history',
  Laporan: 'analytics',
  Profil: 'person',
};

function MainTabNavigator() {
  const { isOwner } = useAuth();

  return (
    <Tab.Navigator
      screenOptions={({
        route,
      }: {
        route: RouteProp<MainTabParamList, keyof MainTabParamList>;
      }) => ({
        header: () => <AppHeader />,
        tabBarActiveTintColor: colors.primaryIndigo,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
          backgroundColor: colors.surface,
          borderTopColor: colors.borderSubtle,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
        },
        tabBarIcon: ({ color, size }: { color: string; size: number }) => (
          <MaterialIcons
            name={TAB_ICONS[route.name]}
            size={size}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{ title: 'Dashboard' }}
      />
      <Tab.Screen
        name="Barang"
        component={ProductsScreen}
        options={{ title: 'Barang' }}
      />
      <Tab.Screen
        name="Kasir"
        component={CashierScreen}
        options={{ title: 'Transaksi' }}
      />
      <Tab.Screen
        name="Riwayat"
        component={HistoryScreen}
        options={{ title: 'Riwayat' }}
      />
      {isOwner ? (
        <Tab.Screen
          name="Laporan"
          component={ReportsScreen}
          options={{ title: 'Laporan' }}
        />
      ) : (
        <Tab.Screen
          name="Profil"
          component={ProfileScreen}
          options={{ title: 'Profil' }}
        />
      )}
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
          headerTintColor: colors.primaryIndigo,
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
            <RootStack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ title: 'Profil & Pengaturan' }}
            />
          </>
        ) : (
          <>
            <RootStack.Screen
              name="Login"
              component={LoginScreen}
              options={{ headerShown: false }}
            />
            <RootStack.Screen
              name="Register"
              component={RegisterScreen}
              options={{ headerShown: false }}
            />
          </>
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}
