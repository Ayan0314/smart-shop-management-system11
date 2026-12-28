import java.util.*;

// Upgraded from original ProductDSA.java
// Contains ALL basic DSA concepts in one short, easy-to-read Java file.
public class ProductDSA {

    // 1. ARRAYS — like a numbered row of lockers (fast access by index, O(1))
    Product[] products = new Product[100];
    int count = 0;

    // 5. HASH MAP & HASH SET — like a contact list (ID -> Product, plus unique SKUs)
    HashMap<Integer, Product> byId = new HashMap<>();
    HashSet<String> usedSkus = new HashSet<>();

    // 3. STACK (LIFO) — like a stack of plates (used to Undo last admin change)
    static class UndoAction {
        String type;      // "ADD", "UPDATE", "DELETE"
        String label;
        Product snapshot;
        UndoAction(String type, String label, Product snapshot) {
            this.type = type; this.label = label; this.snapshot = snapshot;
        }
    }
    UndoAction[] undoStack = new UndoAction[50];
    int top = -1;

    // 4. QUEUE (FIFO) — like a ticket counter line (process orders in order)
    String[] queue = new String[100];
    int front = 0, rear = -1, qCount = 0;

    // ---- ARRAY + HASH MAP HELPERS ----
    public boolean addProduct(Product p) {
        if (count >= products.length) return false;
        products[count++] = p;
        rebuildMap();
        return true;
    }

    public boolean updateProduct(int id, String name, String cat, double price, int qty, String exp) {
        Product p = byId.get(id); // O(1) lookup
        if (p == null) return false;
        p.name = name; p.category = cat; p.price = price; p.quantity = qty; p.expiryDate = exp;
        return true;
    }

    public Product deleteProduct(int id) {
        int idx = -1;
        for (int i = 0; i < count; i++) {
            if (products[i].id == id) { idx = i; break; }
        }
        if (idx == -1) return null;
        Product removed = products[idx];
        for (int i = idx; i < count - 1; i++) products[i] = products[i + 1]; // Shift left
        products[--count] = null;
        rebuildMap();
        return removed;
    }

    public Product[] getAll() {
        return Arrays.copyOf(products, count);
    }

    public void rebuildMap() {
        byId.clear();
        usedSkus.clear();
        for (int i = 0; i < count; i++) {
            byId.put(products[i].id, products[i]);
            usedSkus.add(products[i].sku.toLowerCase());
        }
    }

    public Product findById(int id) { return byId.get(id); }
    public boolean hasSku(String sku) { return usedSkus.contains(sku.trim().toLowerCase()); }

    // ---- 2. STRINGS (character arrays: reverse, palindrome, compare) ----
    public static String reverse(String text) {
        char[] c = text.toCharArray();
        for (int l = 0, r = c.length - 1; l < r; l++, r--) {
            char tmp = c[l]; c[l] = c[r]; c[r] = tmp;
        }
        return new String(c);
    }

    public static boolean isPalindrome(String text) {
        String s = text.toLowerCase().replace(" ", "");
        for (int l = 0, r = s.length() - 1; l < r; l++, r--) {
            if (s.charAt(l) != s.charAt(r)) return false;
        }
        return true;
    }

    // ---- 3. STACK METHODS (LIFO) ----
    public void pushUndo(String type, String label, Product snapshot) {
        if (top + 1 < undoStack.length) undoStack[++top] = new UndoAction(type, label, snapshot);
    }

    public UndoAction popUndo() {
        if (top == -1) return null;
        UndoAction a = undoStack[top];
        undoStack[top--] = null;
        return a;
    }

    public List<String> getUndoLabels() {
        List<String> list = new ArrayList<>();
        for (int i = top; i >= 0; i--) list.add(undoStack[i].label);
        return list;
    }

    // ---- 4. QUEUE METHODS (FIFO) ----
    public void enqueue(String orderRef) {
        if (qCount >= queue.length) return;
        rear = (rear + 1) % queue.length;
        queue[rear] = orderRef;
        qCount++;
    }

    public String dequeue() {
        if (qCount == 0) return null;
        String ref = queue[front];
        queue[front] = null;
        front = (front + 1) % queue.length;
        qCount--;
        return ref;
    }

    public List<String> getQueue() {
        List<String> list = new ArrayList<>();
        for (int i = 0; i < qCount; i++) list.add(queue[(front + i) % queue.length]);
        return list;
    }

    // ---- 6. LINEAR SEARCH — check one by one from start to end, O(n) ----
    public List<Product> linearSearch(String keyword) {
        List<Product> out = new ArrayList<>();
        String q = keyword.toLowerCase().trim();
        for (int i = 0; i < count; i++) {
            Product p = products[i];
            if (q.isEmpty() || p.name.toLowerCase().contains(q)
                    || p.sku.toLowerCase().contains(q)
                    || p.category.toLowerCase().contains(q)
                    || String.valueOf(p.id).equals(q)) {
                out.add(p);
            }
        }
        return out;
    }

    // ---- 7. BINARY SEARCH — cut range in half (array MUST be sorted first), O(log n) ----
    public Product binarySearchById(int targetId, List<String> steps) {
        Product[] arr = getAll();
        Arrays.sort(arr, Comparator.comparingInt(p -> p.id)); // Sort by ID first
        int low = 0, high = arr.length - 1, step = 0;
        while (low <= high) {
            int mid = (low + high) / 2;
            step++;
            if (arr[mid].id == targetId) {
                steps.add("Step " + step + ": mid=" + mid + " -> FOUND ID " + targetId);
                return arr[mid];
            } else if (arr[mid].id < targetId) {
                steps.add("Step " + step + ": mid=" + mid + " (" + arr[mid].id + " < " + targetId + ", go RIGHT)");
                low = mid + 1;
            } else {
                steps.add("Step " + step + ": mid=" + mid + " (" + arr[mid].id + " > " + targetId + ", go LEFT)");
                high = mid - 1;
            }
        }
        steps.add("Not found in " + step + " step(s).");
        return null;
    }

    // ---- 8. FREQUENCY COUNTING — tally using HashMap + anagram array ----
    public HashMap<String, Integer> countCategories() {
        HashMap<String, Integer> map = new HashMap<>();
        for (int i = 0; i < count; i++) {
            String cat = products[i].category;
            map.put(cat, map.getOrDefault(cat, 0) + 1);
        }
        return map;
    }

    public static boolean areAnagrams(String w1, String w2) {
        String a = w1.toLowerCase().replace(" ", "");
        String b = w2.toLowerCase().replace(" ", "");
        if (a.length() != b.length()) return false;
        int[] letters = new int[26];
        for (int i = 0; i < a.length(); i++) {
            if (a.charAt(i) >= 'a' && a.charAt(i) <= 'z') letters[a.charAt(i) - 'a']++;
            if (b.charAt(i) >= 'a' && b.charAt(i) <= 'z') letters[b.charAt(i) - 'a']--;
        }
        for (int n : letters) if (n != 0) return false;
        return true;
    }

    // ---- 9. BASIC SORTING: BUBBLE SORT & SELECTION SORT, O(n^2) ----
    // stats[0] = comparisons, stats[1] = swaps
    public Product[] bubbleSort(String by, boolean desc, int[] stats) {
        Product[] arr = getAll();
        for (int i = 0; i < arr.length - 1; i++) {
            for (int j = 0; j < arr.length - i - 1; j++) {
                stats[0]++;
                int cmp = compare(arr[j], arr[j + 1], by);
                if (desc ? cmp < 0 : cmp > 0) {
                    Product t = arr[j]; arr[j] = arr[j + 1]; arr[j + 1] = t;
                    stats[1]++;
                }
            }
        }
        return arr;
    }

    public Product[] selectionSort(String by, boolean desc, int[] stats) {
        Product[] arr = getAll();
        for (int i = 0; i < arr.length - 1; i++) {
            int pick = i;
            for (int j = i + 1; j < arr.length; j++) {
                stats[0]++;
                int cmp = compare(arr[j], arr[pick], by);
                if (desc ? cmp > 0 : cmp < 0) pick = j;
            }
            if (pick != i) {
                Product t = arr[i]; arr[i] = arr[pick]; arr[pick] = t;
                stats[1]++;
            }
        }
        return arr;
    }

    private int compare(Product a, Product b, String by) {
        if ("name".equals(by)) return a.name.compareToIgnoreCase(b.name);
        return Double.compare(a.price, b.price);
    }
}
