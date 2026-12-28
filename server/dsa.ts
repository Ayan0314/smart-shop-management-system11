import type { Product, UndoAction } from '../src/types.ts';

/**
 * Beginner-friendly manual Data Structures & Algorithms (mirrors Java OOP design).
 * Covers: Arrays, Strings, Stack (LIFO), Queue (FIFO), HashMap, HashSet,
 * Linear Search, Binary Search, Bubble Sort, Selection Sort, Insertion Sort.
 */

// 1. MANUAL STRING COMPARISON (case-insensitive)
export function compareStrings(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length) {
    let c1 = a.charCodeAt(i);
    let c2 = b.charCodeAt(i);
    if (c1 >= 65 && c1 <= 90) c1 += 32;
    if (c2 >= 65 && c2 <= 90) c2 += 32;
    if (c1 !== c2) return c1 - c2;
    i++;
  }
  return a.length - b.length;
}

// 2. STACK (LIFO) FOR ADMIN UNDO ACTIONS
export class UndoStack {
  private items: UndoAction[];
  private topIndex: number;
  private maxSize: number;

  constructor(maxSize = 50) {
    this.maxSize = maxSize;
    this.items = new Array<UndoAction>(maxSize);
    this.topIndex = -1;
  }

  push(action: UndoAction): void {
    if (this.topIndex + 1 >= this.maxSize) {
      // Shift left by one to drop the oldest entry
      for (let i = 0; i < this.maxSize - 1; i++) {
        this.items[i] = this.items[i + 1];
      }
      this.topIndex = this.maxSize - 2;
    }
    this.topIndex++;
    this.items[this.topIndex] = action;
  }

  pop(): UndoAction | null {
    if (this.topIndex < 0) return null;
    const item = this.items[this.topIndex];
    this.topIndex--;
    return item;
  }

  peek(): UndoAction | null {
    if (this.topIndex < 0) return null;
    return this.items[this.topIndex];
  }

  size(): number {
    return this.topIndex + 1;
  }

  toArray(): UndoAction[] {
    const out: UndoAction[] = [];
    for (let i = this.topIndex; i >= 0; i--) {
      out.push(this.items[i]);
    }
    return out;
  }
}

// 3. QUEUE (FIFO) FOR ORDER PROCESSING
export class OrderQueue {
  private items: string[];
  private front: number;
  private rear: number;
  private count: number;
  private capacity: number;

  constructor(capacity = 500) {
    this.capacity = capacity;
    this.items = new Array<string>(capacity);
    this.front = 0;
    this.rear = -1;
    this.count = 0;
  }

  enqueue(orderRef: string): boolean {
    if (this.count >= this.capacity) return false;
    // Prevent duplicate orderRef in queue
    for (let i = 0; i < this.count; i++) {
      const idx = (this.front + i) % this.capacity;
      if (this.items[idx] === orderRef) return false;
    }
    this.rear = (this.rear + 1) % this.capacity;
    this.items[this.rear] = orderRef;
    this.count++;
    return true;
  }

  dequeue(): string | null {
    if (this.count === 0) return null;
    const ref = this.items[this.front];
    this.front = (this.front + 1) % this.capacity;
    this.count--;
    return ref;
  }

  peek(): string | null {
    if (this.count === 0) return null;
    return this.items[this.front];
  }

  removeByRef(orderRef: string): boolean {
    if (this.count === 0) return false;
    const remaining: string[] = [];
    let removed = false;
    for (let i = 0; i < this.count; i++) {
      const idx = (this.front + i) % this.capacity;
      if (this.items[idx] === orderRef && !removed) {
        removed = true;
      } else {
        remaining.push(this.items[idx]);
      }
    }
    this.front = 0;
    this.rear = -1;
    this.count = 0;
    for (let i = 0; i < remaining.length; i++) {
      this.enqueue(remaining[i]);
    }
    return removed;
  }

  size(): number {
    return this.count;
  }

  toArray(): string[] {
    const out: string[] = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (this.front + i) % this.capacity;
      out.push(this.items[idx]);
    }
    return out;
  }
}

// 4. HASHMAP (productId -> Product) USING SIMPLE SEPARATE CHAINING
interface HashEntry<K, V> {
  key: K;
  value: V;
}

export class ProductHashMap {
  private buckets: Array<Array<HashEntry<number, Product>>>;
  private capacity: number;

  constructor(capacity = 31) {
    this.capacity = capacity;
    this.buckets = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.buckets[i] = [];
    }
  }

  private hash(key: number): number {
    const h = Math.abs(Math.floor(key));
    return h % this.capacity;
  }

  put(key: number, value: Product): void {
    const index = this.hash(key);
    const bucket = this.buckets[index];
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i].key === key) {
        bucket[i].value = value;
        return;
      }
    }
    bucket.push({ key, value });
  }

  get(key: number): Product | null {
    const index = this.hash(key);
    const bucket = this.buckets[index];
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i].key === key) return bucket[i].value;
    }
    return null;
  }

  containsKey(key: number): boolean {
    return this.get(key) !== null;
  }

  bucketOf(key: number): number {
    return this.hash(key);
  }

  rebuild(products: Product[]): void {
    for (let i = 0; i < this.capacity; i++) {
      this.buckets[i] = [];
    }
    for (let i = 0; i < products.length; i++) {
      this.put(products[i].id, products[i]);
    }
  }
}

// 5. HASHSET (Unique SKU / ID protection)
export class UniqueHashSet {
  private buckets: string[][];
  private capacity: number;
  private count: number;

  constructor(capacity = 31) {
    this.capacity = capacity;
    this.count = 0;
    this.buckets = new Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.buckets[i] = [];
    }
  }

  private hash(value: string): number {
    let sum = 0;
    for (let i = 0; i < value.length; i++) {
      sum = (sum * 31 + value.charCodeAt(i)) % this.capacity;
    }
    return Math.abs(sum);
  }

  add(raw: string): boolean {
    const value = raw.trim().toLowerCase();
    if (this.contains(value)) return false;
    this.buckets[this.hash(value)].push(value);
    this.count++;
    return true;
  }

  contains(raw: string): boolean {
    const value = raw.trim().toLowerCase();
    const bucket = this.buckets[this.hash(value)];
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i] === value) return true;
    }
    return false;
  }

  remove(raw: string): boolean {
    const value = raw.trim().toLowerCase();
    const bucket = this.buckets[this.hash(value)];
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i] === value) {
        bucket.splice(i, 1);
        this.count--;
        return true;
      }
    }
    return false;
  }

  size(): number {
    return this.count;
  }

  rebuild(values: string[]): void {
    this.count = 0;
    for (let i = 0; i < this.capacity; i++) {
      this.buckets[i] = [];
    }
    for (let i = 0; i < values.length; i++) {
      this.add(values[i]);
    }
  }
}

// 6. LINEAR SEARCH (by name, ID, or SKU)
export interface LinearSearchResult {
  matches: Product[];
  checkedCount: number;
  steps: { index: number; id: number; name: string; matched: boolean }[];
}

export function linearSearchProducts(products: Product[], keyword: string): LinearSearchResult {
  const q = keyword.trim().toLowerCase();
  const matches: Product[] = [];
  const steps: { index: number; id: number; name: string; matched: boolean }[] = [];
  let checkedCount = 0;

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    checkedCount++;
    const matched =
      q === '' ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      String(p.id) === q;

    if (i < 40 || matched) {
      steps.push({ index: i, id: p.id, name: p.name, matched });
    }
    if (matched) {
      matches.push(p);
    }
  }

  return { matches, checkedCount, steps };
}

// 7. BINARY SEARCH BY PRODUCT ID (sorts a copy first using Insertion Sort)
export interface BinarySearchStep {
  step: number;
  low: number;
  mid: number;
  high: number;
  midId: number;
  comparison: string;
}

export function binarySearchById(products: Product[], targetId: number): {
  found: Product | null;
  sortedIndex: number;
  steps: BinarySearchStep[];
  sortedLength: number;
} {
  // Copy array manually and sort by ID ascending using Insertion Sort
  const arr: Product[] = [];
  for (let i = 0; i < products.length; i++) {
    arr.push(products[i]);
  }
  for (let i = 1; i < arr.length; i++) {
    const key = arr[i];
    let j = i - 1;
    while (j >= 0 && arr[j].id > key.id) {
      arr[j + 1] = arr[j];
      j--;
    }
    arr[j + 1] = key;
  }

  let low = 0;
  let high = arr.length - 1;
  let stepNum = 0;
  const steps: BinarySearchStep[] = [];

  while (low <= high) {
    stepNum++;
    const mid = Math.floor((low + high) / 2);
    const midId = arr[mid].id;

    if (midId === targetId) {
      steps.push({ step: stepNum, low, mid, high, midId, comparison: `Match found at index ${mid}` });
      return { found: arr[mid], sortedIndex: mid, steps, sortedLength: arr.length };
    } else if (midId < targetId) {
      steps.push({ step: stepNum, low, mid, high, midId, comparison: `${midId} < ${targetId} (search right half)` });
      low = mid + 1;
    } else {
      steps.push({ step: stepNum, low, mid, high, midId, comparison: `${midId} > ${targetId} (search left half)` });
      high = mid - 1;
    }
  }

  return { found: null, sortedIndex: -1, steps, sortedLength: arr.length };
}

// Helper for sorting comparisons
export type SortField = 'name' | 'price' | 'quantity' | 'id';
export type SortOrder = 'asc' | 'desc';

function compareProducts(a: Product, b: Product, by: SortField): number {
  if (by === 'name') return compareStrings(a.name, b.name);
  if (by === 'price') return a.price - b.price;
  if (by === 'quantity') return a.quantity - b.quantity;
  return a.id - b.id;
}

function copyArray(products: Product[]): Product[] {
  const arr: Product[] = new Array<Product>(products.length);
  for (let i = 0; i < products.length; i++) {
    arr[i] = products[i];
  }
  return arr;
}

export interface SortResult {
  items: Product[];
  algorithm: 'bubble' | 'selection' | 'insertion';
  by: SortField;
  order: SortOrder;
  comparisons: number;
  swapsOrShifts: number;
}

// 8. BUBBLE SORT
export function bubbleSortProducts(products: Product[], by: SortField = 'price', order: SortOrder = 'asc'): SortResult {
  const arr = copyArray(products);
  let comparisons = 0;
  let swaps = 0;
  const desc = order === 'desc';

  for (let i = 0; i < arr.length - 1; i++) {
    for (let j = 0; j < arr.length - i - 1; j++) {
      comparisons++;
      const cmp = compareProducts(arr[j], arr[j + 1], by);
      const shouldSwap = desc ? cmp < 0 : cmp > 0;
      if (shouldSwap) {
        const temp = arr[j];
        arr[j] = arr[j + 1];
        arr[j + 1] = temp;
        swaps++;
      }
    }
  }

  return { items: arr, algorithm: 'bubble', by, order, comparisons, swapsOrShifts: swaps };
}

// 9. SELECTION SORT
export function selectionSortProducts(products: Product[], by: SortField = 'name', order: SortOrder = 'asc'): SortResult {
  const arr = copyArray(products);
  let comparisons = 0;
  let swaps = 0;
  const desc = order === 'desc';

  for (let i = 0; i < arr.length - 1; i++) {
    let selected = i;
    for (let j = i + 1; j < arr.length; j++) {
      comparisons++;
      const cmp = compareProducts(arr[j], arr[selected], by);
      const pick = desc ? cmp > 0 : cmp < 0;
      if (pick) selected = j;
    }
    if (selected !== i) {
      const temp = arr[i];
      arr[i] = arr[selected];
      arr[selected] = temp;
      swaps++;
    }
  }

  return { items: arr, algorithm: 'selection', by, order, comparisons, swapsOrShifts: swaps };
}

// 10. INSERTION SORT
export function insertionSortProducts(products: Product[], by: SortField = 'price', order: SortOrder = 'asc'): SortResult {
  const arr = copyArray(products);
  let comparisons = 0;
  let shifts = 0;
  const desc = order === 'desc';

  for (let i = 1; i < arr.length; i++) {
    const key = arr[i];
    let j = i - 1;
    while (j >= 0) {
      comparisons++;
      const cmp = compareProducts(arr[j], key, by);
      const shouldShift = desc ? cmp < 0 : cmp > 0;
      if (shouldShift) {
        arr[j + 1] = arr[j];
        shifts++;
        j--;
      } else {
        break;
      }
    }
    arr[j + 1] = key;
  }

  return { items: arr, algorithm: 'insertion', by, order, comparisons, swapsOrShifts: shifts };
}
