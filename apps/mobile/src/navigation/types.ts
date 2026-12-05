export type RootStackParamList = {
  Login: undefined;
  MainTabs: undefined;
  ProductDetail: { productId: string };
  ProductForm: { productId?: string };
  StockIn: { productId?: string };
  TransactionDetail: { transactionId: string };
  Reports: undefined;
  Users: undefined;
  Categories: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  Kasir: undefined;
  Barang: undefined;
  Riwayat: undefined;
  Profil: undefined;
};
