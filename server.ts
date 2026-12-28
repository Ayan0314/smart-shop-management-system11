import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import type {
  AdminRecord,
  CustomerRecord,
  DashboardSummary,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  SaleRecord,
  UserPublic,
  UserRole,
} from './src/types.ts';
import {
  binarySearchById,
  bubbleSortProducts,
  insertionSortProducts,
  linearSearchProducts,
  selectionSortProducts,
  type SortField,
  type SortOrder,
} from './server/dsa.ts';
import {
  ShopStore,
  UPLOAD_DIR,
  hashPassword,
  safeEqualString,
  verifyPassword,
} from './server/store.ts';

interface SessionInfo {
  token: string;
  userId: number;
  role: UserRole;
  createdAt: number;
}

interface AuthRequest extends Request {
  session?: SessionInfo;
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

const VALID_PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'Bank Transfer',
  'Cash on Delivery',
  'Other',
];

const store = new ShopStore();
const sessions = new Map<string, SessionInfo>();

function getAdminAuthKey(): string {
  const configured = (process.env.ADMIN_AUTH_KEY || '').trim();
  return configured.length > 0 ? configured : 'dsa';
}

function createSession(userId: number, role: UserRole): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { token, userId, role, createdAt: Date.now() });
  return token;
}

function parseBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function getOptionalSession(req: Request): SessionInfo | undefined {
  const token = parseBearer(req);
  if (!token) return undefined;
  return sessions.get(token);
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = getOptionalSession(req);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = getOptionalSession(req);
  if (!session || session.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  req.session = session;
  next();
}

function requireCustomer(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = getOptionalSession(req);
  if (!session || session.role !== 'customer') {
    res.status(403).json({ error: 'Customer account sign-in required.' });
    return;
  }
  req.session = session;
  next();
}

function toAdminPublic(a: AdminRecord): UserPublic {
  return { id: a.id, name: a.name, email: a.email, role: 'admin', createdAt: a.createdAt };
}

function toCustomerPublic(c: CustomerRecord): UserPublic {
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    role: 'customer',
    phone: c.phone,
    addresses: c.addresses,
    createdAt: c.createdAt,
  };
}

function sanitizeOrder(o: Order, includeToken = false): Order {
  const copy: Order = { ...o };
  if (!includeToken) delete copy.trackingToken;
  return copy;
}

function findProductIndexById(id: number): number {
  for (let i = 0; i < store.products.length; i++) {
    if (store.products[i].id === id) return i;
  }
  return -1;
}

function isValidImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/') || url.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function csvCell(value: string | number): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function applySortAlgorithm(
  items: Product[],
  algorithm: string,
  by: SortField,
  order: SortOrder
) {
  if (algorithm === 'selection') return selectionSortProducts(items, by, order);
  if (algorithm === 'insertion') return insertionSortProducts(items, by, order);
  return bubbleSortProducts(items, by, order);
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function syncOrderSalesIfPaid(order: Order): void {
  const existing = store.sales.find((s) => s.orderRef === order.orderRef);
  if (existing) return;
  const invoiceNo = store.nextInvoiceNo();
  store.sales.push({
    id: store.nextId(store.sales),
    invoiceNo,
    source: 'online',
    orderRef: order.orderRef,
    items: order.items,
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    total: order.total,
    paymentMethod: order.paymentMethod,
    customerName: order.customerName,
    dateTime: new Date().toISOString(),
  });
  store.saveSales();
}

function computeDashboard(): DashboardSummary {
  let totalStockUnits = 0;
  let totalInventoryValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let expiredCount = 0;
  let expiringSoonCount = 0;

  for (let i = 0; i < store.products.length; i++) {
    const p = store.products[i];
    totalStockUnits += p.quantity;
    totalInventoryValue += p.quantity * p.price;
    if (p.quantity === 0) outOfStockCount++;
    else if (store.isLowStock(p)) lowStockCount++;
    if (store.isExpired(p)) expiredCount++;
    else if (store.isExpiringSoon(p)) expiringSoonCount++;
  }

  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  for (let i = 0; i < store.orders.length; i++) {
    const s = store.orders[i].status;
    if (s === 'Delivered') completedOrders++;
    else if (s === 'Cancelled') cancelledOrders++;
    else pendingOrders++;
  }

  let onlineRevenue = 0;
  let posRevenue = 0;
  const dailyMap = new Map<string, { online: number; pos: number }>();

  for (let d = 6; d >= 0; d--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - d);
    dailyMap.set(dt.toISOString().slice(0, 10), { online: 0, pos: 0 });
  }

  for (let i = 0; i < store.sales.length; i++) {
    const sale = store.sales[i];
    if (sale.source === 'online') onlineRevenue += sale.total;
    else posRevenue += sale.total;

    const dayKey = sale.dateTime.slice(0, 10);
    const entry = dailyMap.get(dayKey);
    if (entry) {
      if (sale.source === 'online') entry.online += sale.total;
      else entry.pos += sale.total;
    }
  }

  const salesChart = Array.from(dailyMap.entries()).map(([date, vals]) => ({
    date,
    online: roundMoney(vals.online),
    pos: roundMoney(vals.pos),
    total: roundMoney(vals.online + vals.pos),
  }));

  const unreadNotifications = store.notifications.filter((n) => !n.read).length;

  return {
    totalProducts: store.products.length,
    totalStockUnits,
    totalInventoryValue: roundMoney(totalInventoryValue),
    totalCustomers: store.customers.length,
    totalOrders: store.orders.length,
    pendingOrders,
    completedOrders,
    cancelledOrders,
    totalRevenue: roundMoney(onlineRevenue + posRevenue),
    onlineRevenue: roundMoney(onlineRevenue),
    posRevenue: roundMoney(posRevenue),
    lowStockCount,
    outOfStockCount,
    expiredCount,
    expiringSoonCount,
    unreadNotifications,
    salesChart,
    recentActivity: [...store.notifications].reverse().slice(0, 8),
  };
}

function buildSalesAnalytics(period: string, fromDate?: string, toDate?: string) {
  const now = new Date();
  let startIso = '';
  let endIso = '';

  if (period === 'daily') {
    startIso = now.toISOString().slice(0, 10);
    endIso = startIso;
  } else if (period === 'weekly') {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    startIso = d.toISOString().slice(0, 10);
    endIso = now.toISOString().slice(0, 10);
  } else if (period === 'monthly') {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    startIso = d.toISOString().slice(0, 10);
    endIso = now.toISOString().slice(0, 10);
  }

  if (fromDate) startIso = fromDate;
  if (toDate) endIso = toDate;

  const filtered: SaleRecord[] = [];
  for (let i = 0; i < store.sales.length; i++) {
    const s = store.sales[i];
    const day = s.dateTime.slice(0, 10);
    if (startIso && day < startIso) continue;
    if (endIso && day > endIso) continue;
    filtered.push(s);
  }

  let totalRevenue = 0;
  let onlineRevenue = 0;
  let posRevenue = 0;
  let onlineCount = 0;
  let posCount = 0;
  const productTotals = new Map<string, { name: string; sku: string; qty: number; revenue: number }>();
  const categoryTotals = new Map<string, number>();

  for (let i = 0; i < filtered.length; i++) {
    const s = filtered[i];
    totalRevenue += s.total;
    if (s.source === 'online') {
      onlineRevenue += s.total;
      onlineCount++;
    } else {
      posRevenue += s.total;
      posCount++;
    }

    for (let j = 0; j < s.items.length; j++) {
      const item = s.items[j];
      const existing = productTotals.get(item.sku) || {
        name: item.name,
        sku: item.sku,
        qty: 0,
        revenue: 0,
      };
      existing.qty += item.quantity;
      existing.revenue += item.lineTotal;
      productTotals.set(item.sku, existing);

      const prod = store.productMap.get(item.productId);
      const cat = prod?.category || 'General';
      categoryTotals.set(cat, (categoryTotals.get(cat) || 0) + item.lineTotal);
    }
  }

  const productStats = Array.from(productTotals.values());
  // Simple selection sort descending by qty
  for (let i = 0; i < productStats.length - 1; i++) {
    let best = i;
    for (let j = i + 1; j < productStats.length; j++) {
      if (productStats[j].qty > productStats[best].qty) best = j;
    }
    const tmp = productStats[i];
    productStats[i] = productStats[best];
    productStats[best] = tmp;
  }

  const bestSelling = productStats.slice(0, 5).map((p) => ({ ...p, revenue: roundMoney(p.revenue) }));
  const leastSelling = [...productStats]
    .reverse()
    .slice(0, 5)
    .map((p) => ({ ...p, revenue: roundMoney(p.revenue) }));

  const categoryBreakdown = Array.from(categoryTotals.entries()).map(([category, revenue]) => ({
    category,
    revenue: roundMoney(revenue),
  }));

  return {
    totalRevenue: roundMoney(totalRevenue),
    transactionCount: filtered.length,
    onlineRevenue: roundMoney(onlineRevenue),
    posRevenue: roundMoney(posRevenue),
    onlineCount,
    posCount,
    bestSelling,
    leastSelling,
    categoryBreakdown,
    sales: [...filtered].reverse(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Serve safely confined uploaded images
  app.get('/api/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    const filePath = path.resolve(UPLOAD_DIR, filename);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    res.sendFile(filePath);
  });

  // -------- AUTH ROUTES --------
  const UNAUTHORIZED_ADMIN_MSG = 'You are not authorized as admin. Please sign in or sign up as a customer.';

  app.post('/api/auth/admin/verify-key', (req, res) => {
    const authKey = String(req.body?.authKey ?? '').trim();
    if (!authKey || !safeEqualString(authKey, getAdminAuthKey())) {
      res.status(403).json({ error: UNAUTHORIZED_ADMIN_MSG });
      return;
    }
    res.json({ authorized: true });
  });

  app.post('/api/auth/admin/signup', (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const authKey = String(req.body?.authKey ?? '').trim();

    if (!authKey || !safeEqualString(authKey, getAdminAuthKey())) {
      res.status(403).json({ error: UNAUTHORIZED_ADMIN_MSG });
      return;
    }
    if (!name || !email || password.length < 6) {
      res.status(400).json({ error: 'Name, valid email, and password (min 6 characters) are required.' });
      return;
    }
    if (store.admins.some((a) => a.email === email)) {
      res.status(409).json({ error: 'An admin account with this email already exists.' });
      return;
    }

    const admin: AdminRecord = {
      id: store.nextId(store.admins),
      name,
      email,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.admins.push(admin);
    store.saveAdmins();

    const token = createSession(admin.id, 'admin');
    res.status(201).json({ token, user: toAdminPublic(admin) });
  });

  app.post('/api/auth/admin/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const authKey = String(req.body?.authKey ?? '').trim();

    if (!authKey || !safeEqualString(authKey, getAdminAuthKey())) {
      res.status(403).json({ error: UNAUTHORIZED_ADMIN_MSG });
      return;
    }
    const admin = store.admins.find((a) => a.email === email);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(admin.id, 'admin');
    res.json({ token, user: toAdminPublic(admin) });
  });

  app.post('/api/auth/customer/signup', (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const phone = String(req.body?.phone ?? '').trim();

    if (!name || !email || !email.includes('@') || password.length < 6) {
      res.status(400).json({ error: 'Name, valid email, and password (min 6 characters) are required.' });
      return;
    }
    if (store.customers.some((c) => c.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const customer: CustomerRecord = {
      id: store.nextId(store.customers),
      name,
      email,
      passwordHash: hashPassword(password),
      phone,
      addresses: [],
      createdAt: new Date().toISOString(),
    };
    store.customers.push(customer);
    store.saveCustomers();

    const token = createSession(customer.id, 'customer');
    res.status(201).json({ token, user: toCustomerPublic(customer) });
  });

  app.post('/api/auth/customer/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const customer = store.customers.find((c) => c.email === email);
    if (!customer || !verifyPassword(password, customer.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(customer.id, 'customer');
    res.json({ token, user: toCustomerPublic(customer) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const s = req.session!;
    if (s.role === 'admin') {
      const admin = store.admins.find((a) => a.id === s.userId);
      if (!admin) { res.status(401).json({ error: 'Session expired.' }); return; }
      res.json({ user: toAdminPublic(admin) });
      return;
    }
    const customer = store.customers.find((c) => c.id === s.userId);
    if (!customer) { res.status(401).json({ error: 'Session expired.' }); return; }
    res.json({ user: toCustomerPublic(customer) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = parseBearer(req);
    if (token) sessions.delete(token);
    res.json({ message: 'Signed out.' });
  });

  // -------- PUBLIC STOREFRONT ROUTES --------
  app.get('/api/categories', (_req, res) => {
    res.json(store.categories);
  });

  app.get('/api/products', (req, res) => {
    const search = String(req.query.search ?? '').trim();
    const category = String(req.query.category ?? '').trim();
    const sortByRaw = String(req.query.sortBy ?? 'name');
    const sortOrderRaw = String(req.query.sortOrder ?? 'asc');
    const algorithm = String(req.query.algorithm ?? 'bubble');

    const sortBy: SortField =
      sortByRaw === 'price' || sortByRaw === 'quantity' || sortByRaw === 'id' ? sortByRaw : 'name';
    const sortOrder: SortOrder = sortOrderRaw === 'desc' ? 'desc' : 'asc';

    // Use Linear Search when filtering by keyword
    let items = search ? linearSearchProducts(store.products, search).matches : [...store.products];

    if (category && category !== 'All') {
      const filtered: Product[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].category === category) filtered.push(items[i]);
      }
      items = filtered;
    }

    const sorted = applySortAlgorithm(items, algorithm, sortBy, sortOrder);
    const enriched = sorted.items.map((p) => ({
      ...p,
      isExpired: store.isExpired(p),
      isExpiringSoon: store.isExpiringSoon(p),
      isLowStock: store.isLowStock(p),
      sellable: !store.isExpired(p) && p.quantity > 0,
    }));

    res.json(enriched);
  });

  app.get('/api/products/:id', (req, res) => {
    const id = Number(req.params.id);
    const product = store.productMap.get(id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({
      ...product,
      isExpired: store.isExpired(product),
      isExpiringSoon: store.isExpiringSoon(product),
      isLowStock: store.isLowStock(product),
      sellable: !store.isExpired(product) && product.quantity > 0,
    });
  });

  // Order placement (supports both Guest and Logged-In Customer)
  app.post('/api/orders', (req, res) => {
    const session = getOptionalSession(req);
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const customerName = String(req.body?.customerName ?? '').trim();
    const customerEmail = String(req.body?.customerEmail ?? '').trim().toLowerCase();
    const customerPhone = String(req.body?.customerPhone ?? '').trim();
    const shippingAddress = String(req.body?.shippingAddress ?? '').trim();
    const paymentMethodRaw = String(req.body?.paymentMethod ?? 'Cash on Delivery');
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.includes(paymentMethodRaw as PaymentMethod)
      ? (paymentMethodRaw as PaymentMethod)
      : 'Cash on Delivery';

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Your bag is empty.' });
      return;
    }
    if (!customerName || !customerPhone || !shippingAddress) {
      res.status(400).json({ error: 'Name, phone number, and delivery address are required.' });
      return;
    }

    // Validate every item against current inventory BEFORE mutating anything
    const verifiedItems: OrderItem[] = [];
    const requestedByProduct = new Map<number, number>();
    for (let i = 0; i < rawItems.length; i++) {
      const pid = Number(rawItems[i]?.productId);
      const qty = Math.floor(Number(rawItems[i]?.quantity));
      if (!Number.isFinite(pid) || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: 'Invalid product or quantity in cart.' });
        return;
      }
      requestedByProduct.set(pid, (requestedByProduct.get(pid) || 0) + qty);
    }

    let subtotal = 0;
    for (const [pid, qty] of requestedByProduct.entries()) {
      const product = store.productMap.get(pid);
      if (!product) {
        res.status(404).json({ error: `Product #${pid} no longer exists.` });
        return;
      }
      if (store.isExpired(product)) {
        res.status(400).json({ error: `${product.name} is expired and cannot be purchased.` });
        return;
      }
      if (qty > product.quantity) {
        res.status(400).json({ error: `Only ${product.quantity} unit(s) of ${product.name} available.` });
        return;
      }
      const lineTotal = roundMoney(product.price * qty);
      subtotal += lineTotal;
      verifiedItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        unitPrice: product.price,
        quantity: qty,
        lineTotal,
      });
    }

    subtotal = roundMoney(subtotal);
    const tax = roundMoney(subtotal * 0.05);
    const total = roundMoney(subtotal + tax);
    const now = new Date().toISOString();
    const orderId = store.nextId(store.orders);
    const orderRef = `ORD-${2000 + orderId}`;
    const trackingToken = crypto.randomBytes(12).toString('hex');
    const isCustomer = session?.role === 'customer';

    // Deduct stock atomically once
    for (let i = 0; i < verifiedItems.length; i++) {
      const item = verifiedItems[i];
      const idx = findProductIndexById(item.productId);
      const product = store.products[idx];
      const prev = product.quantity;
      product.quantity -= item.quantity;
      product.updatedAt = now;
      store.logInventory(
        product,
        -item.quantity,
        prev,
        `Online Order ${orderRef}`,
        isCustomer ? customerName : 'Guest Checkout'
      );
    }
    store.saveProducts();

    const order: Order = {
      id: orderId,
      orderRef,
      trackingToken,
      customerId: isCustomer ? session!.userId : null,
      customerName,
      customerEmail: customerEmail || (isCustomer ? store.customers.find((c) => c.id === session!.userId)?.email || '' : ''),
      customerPhone,
      shippingAddress,
      isGuest: !isCustomer,
      items: verifiedItems,
      subtotal,
      tax,
      discount: 0,
      total,
      paymentMethod,
      status: 'Pending',
      stockDeducted: true,
      stockRestored: false,
      timeline: [{ status: 'Pending', note: 'Order placed and stock reserved.', timestamp: now }],
      createdAt: now,
      updatedAt: now,
    };

    store.orders.push(order);
    store.saveOrders();
    store.orderQueue.enqueue(order.orderRef);

    store.orderHistory.push({
      id: store.nextId(store.orderHistory),
      orderId: order.id,
      orderRef: order.orderRef,
      fromStatus: 'New',
      toStatus: 'Pending',
      note: 'Order placed online',
      actor: customerName,
      timestamp: now,
    });
    store.saveOrderHistory();

    store.payments.push({
      id: store.nextId(store.payments),
      source: 'online',
      reference: order.orderRef,
      method: paymentMethod,
      amount: total,
      status: paymentMethod === 'Cash on Delivery' ? 'Pending' : 'Paid',
      timestamp: now,
    });
    store.savePayments();

    store.addNotification(
      'new_order',
      `New order ${orderRef}`,
      `${customerName} placed an order worth Rs. ${total.toLocaleString('en-PK')}.`
    );
    store.refreshInventoryAlerts();

    res.status(201).json({
      order: sanitizeOrder(order, true),
      message: `Order ${orderRef} placed successfully.`,
    });
  });

  // Guest order tracking with secure token validation
  app.get('/api/orders/track', (req, res) => {
    const ref = String(req.query.ref ?? '').trim().toUpperCase();
    const token = String(req.query.token ?? '').trim();
    if (!ref || !token) {
      res.status(400).json({ error: 'Order reference and tracking token are required.' });
      return;
    }
    const order = store.orders.find((o) => o.orderRef.toUpperCase() === ref);
    if (!order || !order.trackingToken || !safeEqualString(token, order.trackingToken)) {
      res.status(404).json({ error: 'No matching order found for that reference and tracking token.' });
      return;
    }
    res.json({ order: sanitizeOrder(order, false) });
  });

  // -------- CUSTOMER-ONLY ROUTES --------
  app.put('/api/customer/profile', requireCustomer, (req: AuthRequest, res) => {
    const customer = store.customers.find((c) => c.id === req.session!.userId);
    if (!customer) { res.status(404).json({ error: 'Account not found.' }); return; }

    const name = String(req.body?.name ?? customer.name).trim();
    const phone = String(req.body?.phone ?? customer.phone).trim();
    if (!name) {
      res.status(400).json({ error: 'Name cannot be empty.' });
      return;
    }

    customer.name = name;
    customer.phone = phone;
    if (Array.isArray(req.body?.addresses)) {
      customer.addresses = req.body.addresses.slice(0, 10).map((addr: Record<string, unknown>, idx: number) => ({
        id: String(addr?.id || `addr-${Date.now()}-${idx}`),
        label: String(addr?.label || 'Address').trim().slice(0, 40),
        street: String(addr?.street || '').trim().slice(0, 200),
        city: String(addr?.city || '').trim().slice(0, 80),
        postalCode: String(addr?.postalCode || '').trim().slice(0, 20),
        phone: String(addr?.phone || phone).trim().slice(0, 30),
      }));
    }
    store.saveCustomers();
    res.json({ user: toCustomerPublic(customer), message: 'Profile updated.' });
  });

  app.get('/api/customer/orders', requireCustomer, (req: AuthRequest, res) => {
    const mine = store.orders
      .filter((o) => o.customerId === req.session!.userId)
      .map((o) => sanitizeOrder(o, true))
      .reverse();
    res.json(mine);
  });

  app.get('/api/customer/orders/:orderRef', requireCustomer, (req: AuthRequest, res) => {
    const ref = String(req.params.orderRef).trim().toUpperCase();
    const order = store.orders.find((o) => o.orderRef.toUpperCase() === ref);
    if (!order || order.customerId !== req.session!.userId) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order: sanitizeOrder(order, true) });
  });

  // -------- ADMIN-ONLY ROUTES --------
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    store.refreshInventoryAlerts();
    res.json(computeDashboard());
  });

  app.get('/api/admin/products', requireAdmin, (req, res) => {
    const tab = String(req.query.tab ?? 'all');
    const search = String(req.query.search ?? '').trim();
    const sortByRaw = String(req.query.sortBy ?? 'id');
    const sortOrderRaw = String(req.query.sortOrder ?? 'asc');
    const algorithm = String(req.query.algorithm ?? 'bubble');

    const sortBy: SortField =
      sortByRaw === 'name' || sortByRaw === 'price' || sortByRaw === 'quantity' ? sortByRaw : 'id';
    const sortOrder: SortOrder = sortOrderRaw === 'desc' ? 'desc' : 'asc';

    let items = search ? linearSearchProducts(store.products, search).matches : [...store.products];

    items = items.filter((p) => {
      if (tab === 'available') return p.quantity > 0 && !store.isExpired(p);
      if (tab === 'low_stock') return store.isLowStock(p);
      if (tab === 'out_of_stock') return p.quantity === 0;
      if (tab === 'expired') return store.isExpired(p);
      if (tab === 'expiring_soon') return store.isExpiringSoon(p);
      return true;
    });

    const sorted = applySortAlgorithm(items, algorithm, sortBy, sortOrder);
    res.json(
      sorted.items.map((p) => ({
        ...p,
        isExpired: store.isExpired(p),
        isExpiringSoon: store.isExpiringSoon(p),
        isLowStock: store.isLowStock(p),
      }))
    );
  });

  app.post('/api/admin/upload-image', requireAdmin, (req, res) => {
    const dataUrl = String(req.body?.dataUrl ?? '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPEG, or WebP images are supported.' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be smaller than 2 MB.' });
      return;
    }
    const filename = `product-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const dest = path.resolve(UPLOAD_DIR, filename);
    if (!dest.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    fs.writeFileSync(dest, buf);
    res.json({ url: `/api/uploads/${filename}` });
  });

  app.post('/api/admin/products', requireAdmin, (req: AuthRequest, res) => {
    const b = req.body ?? {};
    const name = String(b.name ?? '').trim();
    const sku = String(b.sku ?? '').trim().toUpperCase();
    const category = String(b.category ?? 'General').trim();
    const description = String(b.description ?? '').trim();
    const purchasePrice = Number(b.purchasePrice ?? 0);
    const price = Number(b.price ?? 0);
    const quantity = Math.floor(Number(b.quantity ?? 0));
    const lowStockThreshold = Math.max(0, Math.floor(Number(b.lowStockThreshold ?? 5)));
    const supplierId = b.supplierId ? Number(b.supplierId) : null;
    const supplierObj = supplierId ? store.suppliers.find((s) => s.id === supplierId) : undefined;
    const batchNo = String(b.batchNo ?? '').trim() || `B-${Date.now().toString().slice(-4)}`;
    const mfgDate = String(b.mfgDate ?? '').trim();
    const expiryDate = String(b.expiryDate ?? '').trim();
    const imageUrl = String(b.imageUrl ?? '').trim();

    if (!name || !sku) {
      res.status(400).json({ error: 'Product name and SKU are required.' });
      return;
    }
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(purchasePrice) || purchasePrice < 0) {
      res.status(400).json({ error: 'Prices must be zero or positive numbers.' });
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 0) {
      res.status(400).json({ error: 'Quantity must be zero or a positive integer.' });
      return;
    }
    if (!isValidImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Invalid image URL.' });
      return;
    }
    if (store.skuSet.contains(sku)) {
      res.status(409).json({ error: `Duplicate SKU "${sku}" detected by HashSet check.` });
      return;
    }

    const now = new Date().toISOString();
    const product: Product = {
      id: store.nextId(store.products),
      sku,
      name,
      category,
      description,
      purchasePrice: roundMoney(purchasePrice),
      price: roundMoney(price),
      quantity,
      lowStockThreshold,
      supplierId: supplierObj ? supplierObj.id : null,
      supplierName: supplierObj ? supplierObj.name : 'Direct',
      batchNo,
      mfgDate,
      expiryDate,
      imageUrl,
      createdAt: now,
      updatedAt: now,
    };

    store.products.push(product);
    store.saveProducts();

    const admin = store.admins.find((a) => a.id === req.session!.userId);
    store.logInventory(product, quantity, 0, 'Product added', admin?.name || 'Admin');
    store.undoStack.push({
      id: `undo-${Date.now()}`,
      actionType: 'ADD_PRODUCT',
      label: `Added ${product.name}`,
      previousProduct: null,
      createdProductId: product.id,
      timestamp: now,
    });
    store.refreshInventoryAlerts();

    res.status(201).json({ product, message: `${product.name} added to inventory.` });
  });

  app.put('/api/admin/products/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const idx = findProductIndexById(id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const existing = store.products[idx];
    const snapshot: Product = { ...existing };
    const b = req.body ?? {};
    const name = String(b.name ?? existing.name).trim();
    const sku = String(b.sku ?? existing.sku).trim().toUpperCase();
    const price = Number(b.price ?? existing.price);
    const purchasePrice = Number(b.purchasePrice ?? existing.purchasePrice);
    const quantity = Math.floor(Number(b.quantity ?? existing.quantity));
    const lowStockThreshold = Math.max(0, Math.floor(Number(b.lowStockThreshold ?? existing.lowStockThreshold)));
    const imageUrl = b.imageUrl !== undefined ? String(b.imageUrl).trim() : existing.imageUrl;

    if (!name || !sku || price < 0 || purchasePrice < 0 || quantity < 0) {
      res.status(400).json({ error: 'Enter valid product details, prices, and quantity.' });
      return;
    }
    if (!isValidImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Invalid image URL.' });
      return;
    }
    if (sku.toLowerCase() !== existing.sku.toLowerCase() && store.skuSet.contains(sku)) {
      res.status(409).json({ error: `Duplicate SKU "${sku}" detected by HashSet check.` });
      return;
    }

    const supplierId = b.supplierId !== undefined ? (b.supplierId ? Number(b.supplierId) : null) : existing.supplierId;
    const supplierObj = supplierId ? store.suppliers.find((s) => s.id === supplierId) : undefined;
    const now = new Date().toISOString();

    const updated: Product = {
      ...existing,
      name,
      sku,
      category: String(b.category ?? existing.category).trim(),
      description: String(b.description ?? existing.description).trim(),
      purchasePrice: roundMoney(purchasePrice),
      price: roundMoney(price),
      quantity,
      lowStockThreshold,
      supplierId: supplierObj ? supplierObj.id : null,
      supplierName: supplierObj ? supplierObj.name : existing.supplierName,
      batchNo: String(b.batchNo ?? existing.batchNo).trim(),
      mfgDate: String(b.mfgDate ?? existing.mfgDate).trim(),
      expiryDate: String(b.expiryDate ?? existing.expiryDate).trim(),
      imageUrl,
      updatedAt: now,
    };

    store.products[idx] = updated;
    store.saveProducts();

    const admin = store.admins.find((a) => a.id === req.session!.userId);
    if (quantity !== existing.quantity) {
      store.logInventory(
        updated,
        quantity - existing.quantity,
        existing.quantity,
        String(b.reason || 'Manual stock adjustment'),
        admin?.name || 'Admin'
      );
    }
    store.undoStack.push({
      id: `undo-${Date.now()}`,
      actionType: 'UPDATE_PRODUCT',
      label: `Updated ${existing.name}`,
      previousProduct: snapshot,
      timestamp: now,
    });
    store.refreshInventoryAlerts();

    res.json({ product: updated, message: `${updated.name} updated.` });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const idx = findProductIndexById(id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const removed = store.products[idx];
    // Array deletion: shift elements left manually
    for (let i = idx; i < store.products.length - 1; i++) {
      store.products[i] = store.products[i + 1];
    }
    store.products.length = store.products.length - 1;
    store.saveProducts();

    const admin = store.admins.find((a) => a.id === req.session!.userId);
    store.logInventory({ ...removed, quantity: 0 }, -removed.quantity, removed.quantity, 'Product deleted', admin?.name || 'Admin');
    store.undoStack.push({
      id: `undo-${Date.now()}`,
      actionType: 'DELETE_PRODUCT',
      label: `Deleted ${removed.name}`,
      previousProduct: removed,
      timestamp: new Date().toISOString(),
    });

    res.json({ message: `${removed.name} deleted.` });
  });

  // Undo last admin product action using LIFO Stack
  app.post('/api/admin/undo', requireAdmin, (req: AuthRequest, res) => {
    const action = store.undoStack.pop();
    if (!action) {
      res.status(400).json({ error: 'Undo stack is empty.' });
      return;
    }
    if (action.actionType === 'ADD_PRODUCT' && action.createdProductId !== undefined) {
      const idx = findProductIndexById(action.createdProductId);
      if (idx !== -1) {
        for (let i = idx; i < store.products.length - 1; i++) {
          store.products[i] = store.products[i + 1];
        }
        store.products.length -= 1;
        store.saveProducts();
      }
    } else if (action.actionType === 'UPDATE_PRODUCT' && action.previousProduct) {
      const idx = findProductIndexById(action.previousProduct.id);
      if (idx !== -1) {
        store.products[idx] = action.previousProduct;
        store.saveProducts();
      }
    } else if (action.actionType === 'DELETE_PRODUCT' && action.previousProduct) {
      if (!store.skuSet.contains(action.previousProduct.sku)) {
        store.products.push(action.previousProduct);
        store.saveProducts();
      }
    }
    res.json({ undone: action, remaining: store.undoStack.size(), message: `Undid: ${action.label}` });
  });

  app.get('/api/admin/inventory-history', requireAdmin, (_req, res) => {
    res.json([...store.inventoryHistory].reverse().slice(0, 150));
  });

  // Orders Management
  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const status = String(req.query.status ?? 'All');
    const search = String(req.query.search ?? '').trim().toLowerCase();
    const list = store.orders
      .filter((o) => {
        if (status !== 'All' && o.status !== status) return false;
        if (
          search &&
          !o.orderRef.toLowerCase().includes(search) &&
          !o.customerName.toLowerCase().includes(search) &&
          !o.customerPhone.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      })
      .map((o) => sanitizeOrder(o, false))
      .reverse();
    res.json({ orders: list, queue: store.orderQueue.toArray() });
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const nextStatus = String(req.body?.status ?? '') as OrderStatus;
    const note = String(req.body?.note ?? '').trim();

    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    const order = store.orders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const prevStatus = order.status;
    if (prevStatus === 'Cancelled' && nextStatus !== 'Cancelled') {
      res.status(400).json({ error: 'Cancelled orders cannot be reopened.' });
      return;
    }

    const now = new Date().toISOString();
    const admin = store.admins.find((a) => a.id === req.session!.userId);

    // Restore stock EXACTLY ONCE on cancellation
    if (nextStatus === 'Cancelled' && order.stockDeducted && !order.stockRestored) {
      for (let i = 0; i < order.items.length; i++) {
        const item = order.items[i];
        const pIdx = findProductIndexById(item.productId);
        if (pIdx !== -1) {
          const p = store.products[pIdx];
          const prevQty = p.quantity;
          p.quantity += item.quantity;
          p.updatedAt = now;
          store.logInventory(p, item.quantity, prevQty, `Order ${order.orderRef} cancelled (restored)`, admin?.name || 'Admin');
        }
      }
      store.saveProducts();
      order.stockRestored = true;
      const payment = store.payments.find((pm) => pm.reference === order.orderRef);
      if (payment) {
        payment.status = 'Refunded';
        store.savePayments();
      }
      // Remove from sales if previously recorded
      const saleIdx = store.sales.findIndex((s) => s.orderRef === order.orderRef);
      if (saleIdx !== -1) {
        store.sales.splice(saleIdx, 1);
        store.saveSales();
      }
    }

    order.status = nextStatus;
    order.updatedAt = now;
    order.timeline.push({
      status: nextStatus,
      note: note || `Status updated from ${prevStatus} to ${nextStatus}.`,
      timestamp: now,
    });
    store.saveOrders();

    store.orderHistory.push({
      id: store.nextId(store.orderHistory),
      orderId: order.id,
      orderRef: order.orderRef,
      fromStatus: prevStatus,
      toStatus: nextStatus,
      note: note || `Updated by ${admin?.name || 'Admin'}`,
      actor: admin?.name || 'Admin',
      timestamp: now,
    });
    store.saveOrderHistory();

    if (nextStatus !== 'Pending' && nextStatus !== 'Confirmed') {
      store.orderQueue.removeByRef(order.orderRef);
    }

    if (nextStatus === 'Delivered' || nextStatus === 'Confirmed') {
      syncOrderSalesIfPaid(order);
      if (nextStatus === 'Delivered') {
        const payment = store.payments.find((pm) => pm.reference === order.orderRef);
        if (payment) {
          payment.status = 'Paid';
          store.savePayments();
        }
      }
    }

    store.addNotification('order_status', `${order.orderRef} is ${nextStatus}`, `Updated from ${prevStatus} by ${admin?.name || 'Admin'}.`);
    res.json({ order: sanitizeOrder(order, false), queue: store.orderQueue.toArray(), message: `Order updated to ${nextStatus}.` });
  });

  // FIFO Queue Dequeue next order
  app.post('/api/admin/orders/dequeue', requireAdmin, (req: AuthRequest, res) => {
    const nextRef = store.orderQueue.dequeue();
    if (!nextRef) {
      res.status(400).json({ error: 'Order processing queue is empty.' });
      return;
    }
    const order = store.orders.find((o) => o.orderRef === nextRef);
    if (order && (order.status === 'Pending' || order.status === 'Confirmed')) {
      const now = new Date().toISOString();
      const admin = store.admins.find((a) => a.id === req.session!.userId);
      const prev = order.status;
      order.status = 'Processing';
      order.updatedAt = now;
      order.timeline.push({ status: 'Processing', note: 'Dequeued via FIFO processing queue.', timestamp: now });
      store.saveOrders();
      store.orderHistory.push({
        id: store.nextId(store.orderHistory),
        orderId: order.id,
        orderRef: order.orderRef,
        fromStatus: prev,
        toStatus: 'Processing',
        note: 'Dequeued from FIFO order queue',
        actor: admin?.name || 'Admin',
        timestamp: now,
      });
      store.saveOrderHistory();
      syncOrderSalesIfPaid(order);
      store.addNotification('order_status', `Processing ${order.orderRef}`, 'Dequeued from front of FIFO queue.');
    }
    res.json({ dequeuedRef: nextRef, queue: store.orderQueue.toArray(), message: `Dequeued ${nextRef} for processing.` });
  });

  // Point of Sale (POS)
  app.post('/api/admin/pos/checkout', requireAdmin, (req: AuthRequest, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const discountPercent = Math.min(100, Math.max(0, Number(req.body?.discountPercent ?? 0)));
    const taxPercent = Math.min(50, Math.max(0, Number(req.body?.taxPercent ?? 0)));
    const paymentMethodRaw = String(req.body?.paymentMethod ?? 'Cash');
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.includes(paymentMethodRaw as PaymentMethod)
      ? (paymentMethodRaw as PaymentMethod)
      : 'Cash';
    const customerName = String(req.body?.customerName ?? 'Walk-in Customer').trim() || 'Walk-in Customer';

    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Add at least one item to the POS cart.' });
      return;
    }

    const reqMap = new Map<number, number>();
    for (let i = 0; i < rawItems.length; i++) {
      const pid = Number(rawItems[i]?.productId);
      const qty = Math.floor(Number(rawItems[i]?.quantity));
      if (!Number.isFinite(pid) || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: 'Invalid POS item or quantity.' });
        return;
      }
      reqMap.set(pid, (reqMap.get(pid) || 0) + qty);
    }

    const verifiedItems: OrderItem[] = [];
    let subtotal = 0;
    for (const [pid, qty] of reqMap.entries()) {
      const p = store.productMap.get(pid);
      if (!p) { res.status(404).json({ error: `Product #${pid} not found.` }); return; }
      if (store.isExpired(p)) {
        res.status(400).json({ error: `${p.name} is expired and blocked from sale.` });
        return;
      }
      if (qty > p.quantity) {
        res.status(400).json({ error: `Only ${p.quantity} left for ${p.name}.` });
        return;
      }
      const lineTotal = roundMoney(p.price * qty);
      subtotal += lineTotal;
      verifiedItems.push({ productId: p.id, sku: p.sku, name: p.name, unitPrice: p.price, quantity: qty, lineTotal });
    }

    subtotal = roundMoney(subtotal);
    const discount = roundMoney((subtotal * discountPercent) / 100);
    const taxable = Math.max(0, subtotal - discount);
    const tax = roundMoney((taxable * taxPercent) / 100);
    const total = roundMoney(taxable + tax);
    const invoiceNo = store.nextInvoiceNo();
    const orderRef = `POS-${invoiceNo}`;
    const now = new Date().toISOString();
    const admin = store.admins.find((a) => a.id === req.session!.userId);

    for (let i = 0; i < verifiedItems.length; i++) {
      const item = verifiedItems[i];
      const idx = findProductIndexById(item.productId);
      const p = store.products[idx];
      const prev = p.quantity;
      p.quantity -= item.quantity;
      p.updatedAt = now;
      store.logInventory(p, -item.quantity, prev, `POS Sale ${orderRef}`, admin?.name || 'Admin');
    }
    store.saveProducts();

    const sale: SaleRecord = {
      id: store.nextId(store.sales),
      invoiceNo,
      source: 'pos',
      orderRef,
      items: verifiedItems,
      subtotal,
      discount,
      tax,
      total,
      paymentMethod,
      customerName,
      dateTime: now,
    };
    store.sales.push(sale);
    store.saveSales();

    store.payments.push({
      id: store.nextId(store.payments),
      source: 'pos',
      reference: orderRef,
      method: paymentMethod,
      amount: total,
      status: 'Paid',
      timestamp: now,
    });
    store.savePayments();

    store.addNotification('sale', `POS Sale #${invoiceNo}`, `Collected Rs. ${total.toLocaleString('en-PK')} (${paymentMethod}).`);
    store.refreshInventoryAlerts();

    res.status(201).json({ sale, message: `Sale #${invoiceNo} completed.` });
  });

  // Sales & Reports
  app.get('/api/admin/sales', requireAdmin, (req, res) => {
    const period = String(req.query.period ?? 'all');
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    res.json(buildSalesAnalytics(period, from || undefined, to || undefined));
  });

  app.get('/api/admin/sales/export-csv', requireAdmin, (req, res) => {
    const period = String(req.query.period ?? 'all');
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    const report = buildSalesAnalytics(period, from || undefined, to || undefined);
    const header = ['Invoice #', 'Reference', 'Source', 'Customer', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Total', 'Date'];
    const lines = [header.map(csvCell).join(',')];
    for (let i = 0; i < report.sales.length; i++) {
      const s = report.sales[i];
      lines.push(
        [
          s.invoiceNo,
          s.orderRef,
          s.source.toUpperCase(),
          s.customerName,
          s.paymentMethod,
          s.subtotal,
          s.discount,
          s.tax,
          s.total,
          s.dateTime,
        ]
          .map(csvCell)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smart-shop-sales.csv"');
    res.send(lines.join('\n'));
  });

  // Notifications
  app.get('/api/admin/notifications', requireAdmin, (_req, res) => {
    res.json([...store.notifications].reverse());
  });

  app.patch('/api/admin/notifications/read-all', requireAdmin, (_req, res) => {
    for (let i = 0; i < store.notifications.length; i++) store.notifications[i].read = true;
    store.saveNotifications();
    res.json({ message: 'All notifications marked as read.' });
  });

  app.patch('/api/admin/notifications/:id/read', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const n = store.notifications.find((x) => x.id === id);
    if (n) { n.read = true; store.saveNotifications(); }
    res.json({ message: 'Marked as read.' });
  });

  // Categories & Suppliers & Customers
  app.get('/api/admin/categories', requireAdmin, (_req, res) => res.json(store.categories));
  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    if (!name) { res.status(400).json({ error: 'Category name is required.' }); return; }
    if (store.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: 'Category already exists.' });
      return;
    }
    const category = { id: store.nextId(store.categories), name, description };
    store.categories.push(category);
    store.saveCategories();
    res.status(201).json(category);
  });
  app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    store.categories = store.categories.filter((c) => c.id !== id);
    store.saveCategories();
    res.json({ message: 'Category removed.' });
  });

  app.get('/api/admin/suppliers', requireAdmin, (_req, res) => res.json(store.suppliers));
  app.post('/api/admin/suppliers', requireAdmin, (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) { res.status(400).json({ error: 'Supplier name is required.' }); return; }
    const supplier = {
      id: store.nextId(store.suppliers),
      name,
      contact: String(req.body?.contact ?? '').trim(),
      email: String(req.body?.email ?? '').trim(),
      address: String(req.body?.address ?? '').trim(),
    };
    store.suppliers.push(supplier);
    store.saveSuppliers();
    res.status(201).json(supplier);
  });
  app.delete('/api/admin/suppliers/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    store.suppliers = store.suppliers.filter((s) => s.id !== id);
    store.saveSuppliers();
    res.json({ message: 'Supplier removed.' });
  });

  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    res.json(
      store.customers.map((c) => ({
        ...toCustomerPublic(c),
        orderCount: store.orders.filter((o) => o.customerId === c.id).length,
      }))
    );
  });

  // -------- DSA LAB ENDPOINTS (Viva-Ready Interactive Visualizers) --------
  app.get('/api/admin/dsa/status', requireAdmin, (_req, res) => {
    res.json({
      arrayLength: store.products.length,
      undoStack: store.undoStack.toArray(),
      undoPeek: store.undoStack.peek(),
      orderQueue: store.orderQueue.toArray(),
      orderQueuePeek: store.orderQueue.peek(),
      hashSetSize: store.skuSet.size(),
      sampleSkus: store.products.slice(0, 8).map((p) => p.sku),
    });
  });

  app.get('/api/admin/dsa/linear-search', requireAdmin, (req, res) => {
    const q = String(req.query.q ?? '');
    res.json(linearSearchProducts(store.products, q));
  });

  app.get('/api/admin/dsa/binary-search', requireAdmin, (req, res) => {
    const id = Number(req.query.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Enter a valid numeric product ID.' });
      return;
    }
    res.json(binarySearchById(store.products, id));
  });

  app.get('/api/admin/dsa/sort', requireAdmin, (req, res) => {
    const algorithm = String(req.query.algorithm ?? 'bubble');
    const byRaw = String(req.query.by ?? 'price');
    const orderRaw = String(req.query.order ?? 'asc');
    const by: SortField = byRaw === 'name' || byRaw === 'quantity' || byRaw === 'id' ? byRaw : 'price';
    const order: SortOrder = orderRaw === 'desc' ? 'desc' : 'asc';
    res.json(applySortAlgorithm(store.products, algorithm, by, order));
  });

  app.get('/api/admin/dsa/hashmap', requireAdmin, (req, res) => {
    const id = Number(req.query.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Enter a valid numeric product ID.' });
      return;
    }
    res.json({
      key: id,
      bucket: store.productMap.bucketOf(id),
      exists: store.productMap.containsKey(id),
      product: store.productMap.get(id),
    });
  });

  app.get('/api/admin/dsa/hashset', requireAdmin, (req, res) => {
    const sku = String(req.query.sku ?? '').trim();
    res.json({
      sku,
      exists: sku ? store.skuSet.contains(sku) : false,
      size: store.skuSet.size(),
    });
  });

  // Frontend serving (Vite middleware in dev, dist/ in prod)
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Smart Shop server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
