export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  MainTabs: undefined;
  ProductDetail: { productId: string };
  ProductForm: { productId?: string };
  StockIn: { productId?: string };
  TransactionDetail: { transactionId: string };
  Reports: undefined;
  Users: undefined;
  Categories: undefined;
  Profile: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  Barang: undefined;
  Kasir: undefined;
  Riwayat: undefined;
  Laporan: undefined;
  Profil: undefined;
};
