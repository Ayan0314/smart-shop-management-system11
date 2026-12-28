export type UserRole = 'admin' | 'customer';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type PaymentMethod = 'Cash' | 'Card' | 'Bank Transfer' | 'Cash on Delivery' | 'Other';

export interface UserPublic {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  addresses?: SavedAddress[];
  createdAt: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  street: string;
  city: string;
  postalCode: string;
  phone: string;
}

export interface AdminRecord {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface CustomerRecord {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  phone: string;
  addresses: SavedAddress[];
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  description: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact: string;
  email: string;
  address: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  purchasePrice: number;
  price: number;
  quantity: number;
  lowStockThreshold: number;
  supplierId: number | null;
  supplierName: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryHistoryEntry {
  id: number;
  productId: number;
  productName: string;
  sku: string;
  change: number;
  previousQty: number;
  newQty: number;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface OrderItem {
  productId: number;
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  note: string;
  timestamp: string;
}

export interface Order {
  id: number;
  orderRef: string;
  trackingToken?: string; // omitted on public list responses unless authorized
  customerId: number | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  isGuest: boolean;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  stockDeducted: boolean;
  stockRestored: boolean;
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderHistoryEntry {
  id: number;
  orderId: number;
  orderRef: string;
  fromStatus: string;
  toStatus: OrderStatus;
  note: string;
  actor: string;
  timestamp: string;
}

export interface PaymentRecord {
  id: number;
  source: 'online' | 'pos';
  reference: string;
  method: PaymentMethod;
  amount: number;
  status: 'Paid' | 'Pending' | 'Refunded';
  timestamp: string;
}

export interface SaleRecord {
  id: number;
  invoiceNo: number;
  source: 'online' | 'pos';
  orderRef: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod;
  customerName: string;
  dateTime: string;
}

export interface NotificationItem {
  id: number;
  type: 'low_stock' | 'out_of_stock' | 'expiring' | 'expired' | 'new_order' | 'order_status' | 'sale';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface UndoAction {
  id: string;
  actionType: 'ADD_PRODUCT' | 'UPDATE_PRODUCT' | 'DELETE_PRODUCT';
  label: string;
  previousProduct: Product | null;
  createdProductId?: number;
  timestamp: string;
}

export interface DashboardSummary {
  totalProducts: number;
  totalStockUnits: number;
  totalInventoryValue: number;
  totalCustomers: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  onlineRevenue: number;
  posRevenue: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  unreadNotifications: number;
  salesChart: { date: string; online: number; pos: number; total: number }[];
  recentActivity: NotificationItem[];
}
