import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AdminRecord,
  Category,
  CustomerRecord,
  InventoryHistoryEntry,
  NotificationItem,
  Order,
  OrderHistoryEntry,
  PaymentRecord,
  Product,
  SaleRecord,
  Supplier,
} from '../src/types.ts';
import { OrderQueue, ProductHashMap, UndoStack, UniqueHashSet } from './dsa.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Safe atomic JSON write: write to temp file first, then rename so existing data is never lost
export function readJsonFile<T>(filename: string, fallback: T): T {
  ensureDirs();
  const filePath = path.resolve(DATA_DIR, filename);
  if (!filePath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data file path');
  }
  if (!fs.existsSync(filePath)) {
    writeJsonFile(filename, fallback);
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonFile<T>(filename: string, data: T): void {
  ensureDirs();
  const filePath = path.resolve(DATA_DIR, filename);
  if (!filePath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data file path');
  }
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

// Password hashing with Node crypto scrypt + per-user random salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoHoursAgo(hours: number): string {
  const d = new Date();
  d.setHours(d.getHours() - hours);
  return d.toISOString();
}

export class ShopStore {
  admins: AdminRecord[] = [];
  customers: CustomerRecord[] = [];
  categories: Category[] = [];
  suppliers: Supplier[] = [];
  products: Product[] = [];
  inventoryHistory: InventoryHistoryEntry[] = [];
  orders: Order[] = [];
  orderHistory: OrderHistoryEntry[] = [];
  payments: PaymentRecord[] = [];
  sales: SaleRecord[] = [];
  notifications: NotificationItem[] = [];

  // Live DSA instances
  undoStack = new UndoStack(50);
  orderQueue = new OrderQueue(500);
  productMap = new ProductHashMap(31);
  skuSet = new UniqueHashSet(31);

  constructor() {
    this.loadAll();
    this.seedDefaultsIfEmpty();
    this.ensureProductImages();
    this.rebuildStructures();
    this.refreshInventoryAlerts();
  }

  private ensureProductImages(): void {
    const skuImages: Record<string, string> = {
      'DRY-1001': '/src/assets/images/product_dairy_milk_1798467527051.jpg',
      'BKR-1002': '/src/assets/images/product_bakery_bread_1798467528429.jpg',
      'PNT-1003': '/src/assets/images/product_pantry_rice_1798467528089.jpg',
      'BEV-1004': '/src/assets/images/product_beverage_juice_1798467527004.jpg',
      'CFE-1005': '/src/assets/images/product_coffee_tea_1798467527131.jpg',
      'DRY-1006': '/src/assets/images/product_brown_eggs_1798467964248.jpg',
      'PNT-1007': '/src/assets/images/product_olive_oil_1798467964276.jpg',
      'HSH-1008': '/src/assets/images/product_dish_liquid_1798467964343.jpg',
      'DRY-1009': '/src/assets/images/product_salted_butter_1798467964423.jpg',
      'BKR-1010': '/src/assets/images/product_greek_yogurt_1798467964643.jpg',
      'PNT-1011': '/src/assets/images/product_wheat_flour_1798467966166.jpg',
      'BEV-1012': '/src/assets/images/product_sparkling_water.svg',
    };
    let changed = false;
    for (let i = 0; i < this.products.length; i++) {
      const p = this.products[i];
      if (!p.imageUrl && skuImages[p.sku]) {
        p.imageUrl = skuImages[p.sku];
        changed = true;
      }
    }
    if (changed) {
      this.saveProducts();
    }
  }

  private loadAll(): void {
    this.admins = readJsonFile<AdminRecord[]>('admins.json', []);
    this.customers = readJsonFile<CustomerRecord[]>('customers.json', []);
    this.categories = readJsonFile<Category[]>('categories.json', []);
    this.suppliers = readJsonFile<Supplier[]>('suppliers.json', []);
    this.products = readJsonFile<Product[]>('products.json', []);
    this.inventoryHistory = readJsonFile<InventoryHistoryEntry[]>('inventory_history.json', []);
    this.orders = readJsonFile<Order[]>('orders.json', []);
    this.orderHistory = readJsonFile<OrderHistoryEntry[]>('order_history.json', []);
    this.payments = readJsonFile<PaymentRecord[]>('payments.json', []);
    this.sales = readJsonFile<SaleRecord[]>('sales.json', []);
    this.notifications = readJsonFile<NotificationItem[]>('notifications.json', []);
  }

  saveAdmins() { writeJsonFile('admins.json', this.admins); }
  saveCustomers() { writeJsonFile('customers.json', this.customers); }
  saveCategories() { writeJsonFile('categories.json', this.categories); }
  saveSuppliers() { writeJsonFile('suppliers.json', this.suppliers); }
  saveProducts() {
    writeJsonFile('products.json', this.products);
    this.productMap.rebuild(this.products);
    this.skuSet.rebuild(this.products.map((p) => p.sku));
  }
  saveInventoryHistory() { writeJsonFile('inventory_history.json', this.inventoryHistory); }
  saveOrders() { writeJsonFile('orders.json', this.orders); }
  saveOrderHistory() { writeJsonFile('order_history.json', this.orderHistory); }
  savePayments() { writeJsonFile('payments.json', this.payments); }
  saveSales() { writeJsonFile('sales.json', this.sales); }
  saveNotifications() { writeJsonFile('notifications.json', this.notifications); }

  rebuildStructures(): void {
    this.productMap.rebuild(this.products);
    this.skuSet.rebuild(this.products.map((p) => p.sku));
    // Re-enqueue pending/confirmed orders in chronological order
    this.orderQueue = new OrderQueue(500);
    for (let i = 0; i < this.orders.length; i++) {
      const o = this.orders[i];
      if (o.status === 'Pending' || o.status === 'Confirmed') {
        this.orderQueue.enqueue(o.orderRef);
      }
    }
  }

  nextId(list: Array<{ id: number }>): number {
    let max = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id > max) max = list[i].id;
    }
    return max + 1;
  }

  nextInvoiceNo(): number {
    let max = 1000;
    for (let i = 0; i < this.sales.length; i++) {
      if (this.sales[i].invoiceNo > max) max = this.sales[i].invoiceNo;
    }
    return max + 1;
  }

  addNotification(
    type: NotificationItem['type'],
    title: string,
    message: string,
    dedupeWindowMinutes = 0
  ): void {
    if (dedupeWindowMinutes > 0) {
      const cutoff = Date.now() - dedupeWindowMinutes * 60 * 1000;
      for (let i = this.notifications.length - 1; i >= Math.max(0, this.notifications.length - 40); i--) {
        const n = this.notifications[i];
        if (n.type === type && n.title === title && new Date(n.createdAt).getTime() >= cutoff) {
          return;
        }
      }
    }
    this.notifications.push({
      id: this.nextId(this.notifications),
      type,
      title,
      message,
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (this.notifications.length > 200) {
      this.notifications = this.notifications.slice(this.notifications.length - 200);
    }
    this.saveNotifications();
  }

  logInventory(
    product: Product,
    change: number,
    previousQty: number,
    reason: string,
    actor: string
  ): void {
    this.inventoryHistory.push({
      id: this.nextId(this.inventoryHistory),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      change,
      previousQty,
      newQty: product.quantity,
      reason,
      actor,
      createdAt: new Date().toISOString(),
    });
    this.saveInventoryHistory();
  }

  isExpired(p: Product): boolean {
    if (!p.expiryDate) return false;
    const today = new Date().toISOString().slice(0, 10);
    return p.expiryDate < today;
  }

  isExpiringSoon(p: Product): boolean {
    if (!p.expiryDate || this.isExpired(p)) return false;
    const today = new Date();
    const expiry = new Date(p.expiryDate + 'T00:00:00');
    const diffDays = (expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays >= 0 && diffDays <= 14;
  }

  isLowStock(p: Product): boolean {
    return p.quantity > 0 && p.quantity <= p.lowStockThreshold;
  }

  refreshInventoryAlerts(): void {
    for (let i = 0; i < this.products.length; i++) {
      const p = this.products[i];
      if (this.isExpired(p)) {
        this.addNotification('expired', `Expired: ${p.name}`, `Batch ${p.batchNo} expired on ${p.expiryDate}. Removed from sale.`, 720);
      } else if (this.isExpiringSoon(p)) {
        this.addNotification('expiring', `Expiring soon: ${p.name}`, `Batch ${p.batchNo} expires on ${p.expiryDate}.`, 720);
      }
      if (p.quantity === 0) {
        this.addNotification('out_of_stock', `Out of stock: ${p.name}`, `SKU ${p.sku} has 0 units left.`, 720);
      } else if (this.isLowStock(p)) {
        this.addNotification('low_stock', `Low stock: ${p.name}`, `${p.quantity} units remaining (threshold ${p.lowStockThreshold}).`, 720);
      }
    }
  }

  private seedDefaultsIfEmpty(): void {
    if (this.categories.length === 0) {
      this.categories = [
        { id: 1, name: 'Dairy & Eggs', description: 'Fresh farm milk, butter, eggs, and yogurt.' },
        { id: 2, name: 'Bakery', description: 'Daily baked breads, sourdough loaves, and rusks.' },
        { id: 3, name: 'Pantry Staples', description: 'Rice, flour, sugar, oils, and everyday grains.' },
        { id: 4, name: 'Beverages', description: 'Cold-pressed juices, mineral water, and soft drinks.' },
        { id: 5, name: 'Coffee & Tea', description: 'Whole bean coffee, loose leaf teas, and blends.' },
        { id: 6, name: 'Household', description: 'Cleaning essentials, paper goods, and home care.' },
      ];
      this.saveCategories();
    }

    if (this.suppliers.length === 0) {
      this.suppliers = [
        { id: 1, name: 'Valley Fresh Dairy', contact: '+92 300 4112201', email: 'orders@valleyfresh.example', address: 'Plot 14, Canal Road, Lahore' },
        { id: 2, name: 'Hearthstone Mills', contact: '+92 321 5509123', email: 'supply@hearthstone.example', address: 'Industrial Area B, Faisalabad' },
        { id: 3, name: 'Orchard Gate Foods', contact: '+92 333 7788010', email: 'sales@orchardgate.example', address: 'Sector I-9, Islamabad' },
        { id: 4, name: 'Metro Home Care', contact: '+92 312 9001122', email: 'dispatch@metrocare.example', address: 'SITE Industrial Zone, Karachi' },
      ];
      this.saveSuppliers();
    }

    if (this.products.length === 0) {
      const now = new Date().toISOString();
      this.products = [
        {
          id: 1,
          sku: 'DRY-1001',
          name: 'Organic Whole Milk (1L)',
          category: 'Dairy & Eggs',
          description: 'Pasteurized grass-fed whole milk bottled fresh in recyclable glass every morning.',
          purchasePrice: 145,
          price: 210,
          quantity: 28,
          lowStockThreshold: 8,
          supplierId: 1,
          supplierName: 'Valley Fresh Dairy',
          batchNo: 'MLK-26A',
          mfgDate: isoDaysFromNow(-2),
          expiryDate: isoDaysFromNow(9),
          imageUrl: '/src/assets/images/product_dairy_milk_1798467527051.jpg',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 2,
          sku: 'BKR-1002',
          name: 'Artisan Sourdough Loaf',
          category: 'Bakery',
          description: 'Naturally leavened 24-hour fermented sourdough with a crisp golden crust and open crumb.',
          purchasePrice: 180,
          price: 320,
          quantity: 14,
          lowStockThreshold: 6,
          supplierId: 2,
          supplierName: 'Hearthstone Mills',
          batchNo: 'SRD-41B',
          mfgDate: isoDaysFromNow(-1),
          expiryDate: isoDaysFromNow(4),
          imageUrl: '/src/assets/images/product_bakery_bread_1798467528429.jpg',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 3,
          sku: 'PNT-1003',
          name: 'Aged Basmati Rice (5kg)',
          category: 'Pantry Staples',
          description: 'Extra-long grain Himalayan basmati rice aged for twelve months for delicate aroma and fluffy texture.',
          purchasePrice: 1450,
          price: 1890,
          quantity: 22,
          lowStockThreshold: 6,
          supplierId: 2,
          supplierName: 'Hearthstone Mills',
          batchNo: 'RCE-88C',
          mfgDate: isoDaysFromNow(-40),
          expiryDate: isoDaysFromNow(320),
          imageUrl: '/src/assets/images/product_pantry_rice_1798467528089.jpg',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 4,
          sku: 'BEV-1004',
          name: 'Cold-Pressed Orange Juice (750ml)',
          category: 'Beverages',
          description: 'Single-origin squeezed Valencia oranges with no added sugar or preservatives.',
          purchasePrice: 220,
          price: 360,
          quantity: 5,
          lowStockThreshold: 8,
          supplierId: 3,
          supplierName: 'Orchard Gate Foods',
          batchNo: 'OJC-12D',
          mfgDate: isoDaysFromNow(-3),
          expiryDate: isoDaysFromNow(6),
          imageUrl: '/src/assets/images/product_beverage_juice_1798467527004.jpg',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 5,
          sku: 'CFE-1005',
          name: 'House Roast Coffee & Green Tea Set',
          category: 'Coffee & Tea',
          description: 'Balanced medium-dark Arabica beans paired with whole-leaf jasmine green tea.',
          purchasePrice: 820,
          price: 1290,
          quantity: 16,
          lowStockThreshold: 5,
          supplierId: 3,
          supplierName: 'Orchard Gate Foods',
          batchNo: 'CFT-09E',
          mfgDate: isoDaysFromNow(-20),
          expiryDate: isoDaysFromNow(240),
          imageUrl: '/src/assets/images/product_coffee_tea_1798467527131.jpg',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 6,
          sku: 'DRY-1006',
          name: 'Free-Range Brown Eggs (12 pcs)',
          category: 'Dairy & Eggs',
          description: 'Farm-collected brown eggs from pasture-raised hens, packed securely in recyclable cartons.',
          purchasePrice: 290,
          price: 420,
          quantity: 3,
          lowStockThreshold: 10,
          supplierId: 1,
          supplierName: 'Valley Fresh Dairy',
          batchNo: 'EGG-53F',
          mfgDate: isoDaysFromNow(-3),
          expiryDate: isoDaysFromNow(18),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 7,
          sku: 'PNT-1007',
          name: 'Extra Virgin Olive Oil (500ml)',
          category: 'Pantry Staples',
          description: 'First cold-pressed olive oil suitable for dressings, roasting, and finishing dishes.',
          purchasePrice: 1280,
          price: 1750,
          quantity: 19,
          lowStockThreshold: 5,
          supplierId: 3,
          supplierName: 'Orchard Gate Foods',
          batchNo: 'OLV-21G',
          mfgDate: isoDaysFromNow(-60),
          expiryDate: isoDaysFromNow(400),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 8,
          sku: 'HSH-1008',
          name: 'Botanical Dishwashing Liquid (1L)',
          category: 'Household',
          description: 'Plant-derived grease-cutting dish liquid scented lightly with lemon peel.',
          purchasePrice: 310,
          price: 490,
          quantity: 35,
          lowStockThreshold: 10,
          supplierId: 4,
          supplierName: 'Metro Home Care',
          batchNo: 'DSH-74H',
          mfgDate: isoDaysFromNow(-45),
          expiryDate: isoDaysFromNow(600),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 9,
          sku: 'DRY-1009',
          name: 'Cultured Salted Butter (250g)',
          category: 'Dairy & Eggs',
          description: 'Rich slow-churned dairy butter with a clean pinch of sea salt.',
          purchasePrice: 410,
          price: 580,
          quantity: 0,
          lowStockThreshold: 6,
          supplierId: 1,
          supplierName: 'Valley Fresh Dairy',
          batchNo: 'BTR-19K',
          mfgDate: isoDaysFromNow(-20),
          expiryDate: isoDaysFromNow(30),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 10,
          sku: 'BKR-1010',
          name: 'Greek Style Plain Yogurt (500g)',
          category: 'Dairy & Eggs',
          description: 'Thick strained natural yogurt. Kept strictly flagged once past expiry date.',
          purchasePrice: 190,
          price: 295,
          quantity: 7,
          lowStockThreshold: 5,
          supplierId: 1,
          supplierName: 'Valley Fresh Dairy',
          batchNo: 'YGT-04Z',
          mfgDate: isoDaysFromNow(-18),
          expiryDate: isoDaysFromNow(-2),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 11,
          sku: 'PNT-1011',
          name: 'Stone-Ground Whole Wheat Flour (5kg)',
          category: 'Pantry Staples',
          description: 'Unbleached whole-grain wheat flour milled slowly to retain natural fiber.',
          purchasePrice: 680,
          price: 920,
          quantity: 26,
          lowStockThreshold: 8,
          supplierId: 2,
          supplierName: 'Hearthstone Mills',
          batchNo: 'FLR-31M',
          mfgDate: isoDaysFromNow(-15),
          expiryDate: isoDaysFromNow(150),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 12,
          sku: 'BEV-1012',
          name: 'Sparkling Mineral Water (6-Pack)',
          category: 'Beverages',
          description: 'Crisp naturally carbonated spring water in glass bottles.',
          purchasePrice: 540,
          price: 780,
          quantity: 18,
          lowStockThreshold: 6,
          supplierId: 3,
          supplierName: 'Orchard Gate Foods',
          batchNo: 'WTR-62P',
          mfgDate: isoDaysFromNow(-25),
          expiryDate: isoDaysFromNow(365),
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        },
      ];
      this.saveProducts();

      this.inventoryHistory = this.products.map((p, idx) => ({
        id: idx + 1,
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        change: p.quantity,
        previousQty: 0,
        newQty: p.quantity,
        reason: 'Initial opening stock',
        actor: 'System Seed',
        createdAt: isoHoursAgo(96 - idx * 3),
      }));
      this.saveInventoryHistory();
    }

    if (this.sales.length === 0) {
      this.sales = [
        {
          id: 1,
          invoiceNo: 1001,
          source: 'pos',
          orderRef: 'POS-1001',
          items: [
            { productId: 1, sku: 'DRY-1001', name: 'Organic Whole Milk (1L)', unitPrice: 210, quantity: 3, lineTotal: 630 },
            { productId: 2, sku: 'BKR-1002', name: 'Artisan Sourdough Loaf', unitPrice: 320, quantity: 2, lineTotal: 640 },
          ],
          subtotal: 1270,
          discount: 0,
          tax: 63.5,
          total: 1333.5,
          paymentMethod: 'Card',
          customerName: 'Walk-in Customer',
          dateTime: isoHoursAgo(120),
        },
        {
          id: 2,
          invoiceNo: 1002,
          source: 'online',
          orderRef: 'ORD-2001',
          items: [
            { productId: 3, sku: 'PNT-1003', name: 'Aged Basmati Rice (5kg)', unitPrice: 1890, quantity: 1, lineTotal: 1890 },
            { productId: 5, sku: 'CFE-1005', name: 'House Roast Coffee & Green Tea Set', unitPrice: 1290, quantity: 1, lineTotal: 1290 },
          ],
          subtotal: 3180,
          discount: 0,
          tax: 159,
          total: 3339,
          paymentMethod: 'Cash on Delivery',
          customerName: 'Amina Tariq',
          dateTime: isoHoursAgo(72),
        },
        {
          id: 3,
          invoiceNo: 1003,
          source: 'pos',
          orderRef: 'POS-1003',
          items: [
            { productId: 7, sku: 'PNT-1007', name: 'Extra Virgin Olive Oil (500ml)', unitPrice: 1750, quantity: 1, lineTotal: 1750 },
            { productId: 4, sku: 'BEV-1004', name: 'Cold-Pressed Orange Juice (750ml)', unitPrice: 360, quantity: 2, lineTotal: 720 },
          ],
          subtotal: 2470,
          discount: 100,
          tax: 118.5,
          total: 2488.5,
          paymentMethod: 'Cash',
          customerName: 'Walk-in Customer',
          dateTime: isoHoursAgo(24),
        },
      ];
      this.saveSales();
    }

    if (this.payments.length === 0) {
      this.payments = this.sales.map((s, idx) => ({
        id: idx + 1,
        source: s.source,
        reference: s.orderRef,
        method: s.paymentMethod,
        amount: s.total,
        status: 'Paid',
        timestamp: s.dateTime,
      }));
      this.savePayments();
    }
  }
}
