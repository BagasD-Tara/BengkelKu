// Shared types, enums, and constants for BengkelKu (apps/api & apps/mobile)

export enum Role {
  OWNER = 'OWNER',
  KASIR = 'KASIR',
}

export enum TransactionStatus {
  SELESAI = 'SELESAI',
  DIBATALKAN = 'DIBATALKAN',
}

export enum PaymentMethod {
  TUNAI = 'TUNAI',
  TRANSFER = 'TRANSFER',
  QRIS = 'QRIS',
}

export enum MovementType {
  MASUK = 'MASUK',
  JUAL = 'JUAL',
  BATAL = 'BATAL',
  PENYESUAIAN = 'PENYESUAIAN',
}

export enum StockStatusFilter {
  ALL = 'ALL',
  LOW = 'LOW',
  OUT = 'OUT',
  AVAILABLE = 'AVAILABLE',
}

export type ProductStockStatus = 'HABIS' | 'MENIPIS' | 'TERSEDIA';

export enum ReportPeriod {
  TODAY = 'TODAY',
  LAST_7_DAYS = 'LAST_7_DAYS',
  THIS_MONTH = 'THIS_MONTH',
  CUSTOM = 'CUSTOM',
}

export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  USER_INACTIVE: 'USER_INACTIVE',
  NOT_FOUND: 'NOT_FOUND',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  CODE_ALREADY_EXISTS: 'CODE_ALREADY_EXISTS',
  CATEGORY_NAME_EXISTS: 'CATEGORY_NAME_EXISTS',
  CATEGORY_IN_USE: 'CATEGORY_IN_USE',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  TRANSACTION_ALREADY_CANCELLED: 'TRANSACTION_ALREADY_CANCELLED',
  IDEMPOTENCY_KEY_CONFLICT: 'IDEMPOTENCY_KEY_CONFLICT',
  PRODUCT_INACTIVE: 'PRODUCT_INACTIVE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiErrorResponse {
  message: string;
  code: ErrorCodeType | string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  category?: Pick<Category, 'id' | 'name'>;
  brand: string | null;
  purchasePrice?: number;
  sellingPrice: number;
  stockQuantity: number;
  minimumStock: number;
  unit: string;
  isActive: boolean;
  stockStatus: ProductStockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  product?: Pick<Product, 'id' | 'code' | 'name' | 'unit'>;
  userId: string;
  user?: Pick<User, 'id' | 'name'>;
  movementType: MovementType;
  quantityChange: number;
  stockAfter: number;
  unitCost: number | null;
  referenceId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface TransactionItem {
  id?: string;
  productId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface Transaction {
  id: string;
  transactionNumber: string;
  transactionDate: string;
  status: TransactionStatus;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  cancelReason: string | null;
  cancelledBy: { id: string; name: string | null } | null;
  cancelledAt: string | null;
  items?: TransactionItem[];
  createdBy?: Pick<User, 'id' | 'name'>;
}

export interface DashboardSummary {
  todayRevenue: number;
  todayTransactionCount: number;
  activeProductCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  lowStockItems: Array<{
    id: string;
    code: string;
    name: string;
    stockQuantity: number;
    minimumStock: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    totalQuantity: number;
  }>;
  recentActivities: Array<{
    type: 'TRANSACTION' | 'STOCK_IN';
    label: string;
    at: string;
  }>;
}

export interface QueryProductsParams {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  stockStatus?: StockStatusFilter;
  isActive?: boolean;
}

export interface CreateProductRequest {
  code: string;
  name: string;
  categoryId: string;
  brand?: string;
  purchasePrice: number;
  sellingPrice: number;
  unit: string;
  minimumStock?: number;
  initialStock?: number;
}

export interface UpdateProductRequest {
  code?: string;
  name?: string;
  categoryId?: string;
  brand?: string;
  purchasePrice?: number;
  sellingPrice?: number;
  unit?: string;
  minimumStock?: number;
  isActive?: boolean;
}

export interface StockInRequest {
  productId: string;
  quantity: number;
  unitCost: number;
  notes?: string;
}

export interface QueryStockMovementsParams {
  page?: number;
  limit?: number;
  productId?: string;
  movementType?: MovementType;
  startDate?: string;
  endDate?: string;
}

export interface CreateTransactionItemRequest {
  productId: string;
  quantity: number;
}

export interface CreateTransactionRequest {
  items: CreateTransactionItemRequest[];
  discount?: number;
  paymentMethod: PaymentMethod;
}

export interface CancelTransactionRequest {
  reason: string;
}

export interface QueryTransactionsParams {
  page?: number;
  limit?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  status?: TransactionStatus;
  paymentMethod?: PaymentMethod;
}

export interface DateRangeQueryParams {
  period?: ReportPeriod;
  startDate?: string;
  endDate?: string;
}

export interface TopProductsReportQueryParams extends DateRangeQueryParams {
  limit?: number;
}

export interface SalesReport {
  summary: {
    transactionCount: number;
    totalSales: number;
    totalDiscount: number;
    cancelledCount: number;
    cancelledAmount: number;
  };
  byPaymentMethod: Array<{
    method: PaymentMethod;
    count: number;
    total: number;
  }>;
  daily: Array<{
    date: string;
    count: number;
    total: number;
  }>;
}

export interface TopProductReportItem {
  productId: string;
  code: string;
  name: string;
  totalQuantity: number;
  totalRevenue: number;
}

export interface StockReportItem {
  productId: string;
  code: string;
  name: string;
  unit: string;
  stockQuantity: number;
  minimumStock: number;
  status: ProductStockStatus;
  qtyIn: number;
  qtyOut: number;
}

export interface QueryUsersParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

export interface CreateUserRequest {
  name: string;
  email: string;
  password: string;
}

export interface UpdateUserRequest {
  name?: string;
  password?: string;
  isActive?: boolean;
}

export interface CreateCategoryRequest {
  name: string;
  description?: string;
}

export interface UpdateCategoryRequest {
  name?: string;
  description?: string;
}

export function computeStockStatus(
  stockQuantity: number,
  minimumStock: number,
): ProductStockStatus {
  if (stockQuantity <= 0) return 'HABIS';
  if (stockQuantity <= minimumStock) return 'MENIPIS';
  return 'TERSEDIA';
}
