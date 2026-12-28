import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.util.*;

// Upgraded from original Main.java
// Run from inside the folder:
//   javac -d out backend/*.java && java -cp out Main
// Open http://localhost:8080
public class Main {
    static final ProductDSA dsa = new ProductDSA();
    static final List<Sale> sales = new ArrayList<>();
    static final List<User> admins = new ArrayList<>();
    static final List<User> customers = new ArrayList<>();
    static final Map<String, User> sessions = new HashMap<>();

    static final Path DATA = Path.of("backend/data");
    static final Path WEB = Path.of("frontend").toAbsolutePath().normalize();
    static final SecureRandom RNG = new SecureRandom();
    static final String ADMIN_KEY = env("ADMIN_AUTH_KEY", "dsa");
    static final String DENIED = "You are not authorized as admin. Please sign in or sign up as a customer.";
    static int nextId = 1, nextOrder = 1001;

    public static void main(String[] args) throws Exception {
        loadData();
        HttpServer s = HttpServer.create(new InetSocketAddress(8080), 0);

        s.createContext("/api/auth/admin/verify-key", Main::verifyKey);
        s.createContext("/api/auth/admin/signup", ex -> signup(ex, "admin"));
        s.createContext("/api/auth/admin/login", ex -> login(ex, "admin"));
        s.createContext("/api/auth/customer/signup", ex -> signup(ex, "customer"));
        s.createContext("/api/auth/customer/login", ex -> login(ex, "customer"));
        s.createContext("/api/auth/logout", Main::logout);

        s.createContext("/api/products", Main::products);
        s.createContext("/api/sales", Main::salesRoute);
        s.createContext("/api/sales/mine", Main::mySales);
        s.createContext("/api/sales/track", Main::trackSale);
        s.createContext("/api/admin/summary", Main::summary);
        s.createContext("/api/admin/undo", Main::undo);
        s.createContext("/api/admin/queue/next", Main::nextOrderQueue);
        s.createContext("/api/dsa", Main::dsaRoute);
        s.createContext("/", Main::staticFiles);

        s.start();
        System.out.println("Smart Shop running at http://localhost:8080");
    }

    // ---- AUTH ----
    static void verifyKey(HttpExchange ex) throws IOException {
        Map<String, String> b = parseObj(body(ex));
        if (!same(ADMIN_KEY, b.getOrDefault("authKey", "").trim())) { err(ex, 403, DENIED); return; }
        json(ex, 200, "{\"ok\":true}");
    }

    static synchronized void signup(HttpExchange ex, String role) throws IOException {
        Map<String, String> b = parseObj(body(ex));
        if ("admin".equals(role) && !same(ADMIN_KEY, b.getOrDefault("authKey", "").trim())) {
            err(ex, 403, DENIED); return;
        }
        String name = b.getOrDefault("name", "").trim();
        String email = b.getOrDefault("email", "").trim().toLowerCase();
        String pw = b.getOrDefault("password", "");
        if (name.isEmpty() || !email.contains("@") || pw.length() < 4) {
            err(ex, 400, "Enter name, valid email, and password (4+ chars)."); return;
        }
        List<User> list = "admin".equals(role) ? admins : customers;
        for (User u : list) if (u.email.equals(email)) { err(ex, 409, "Email already exists."); return; }

        String salt = rand(12);
        User u = new User(name, email, role, salt, hash(pw, salt));
        list.add(u);
        saveUsers();
        String tok = rand(20);
        sessions.put(tok, u);
        json(ex, 201, "{\"token\":\"" + tok + "\",\"user\":" + u.toPublicJson() + "}");
    }

    static synchronized void login(HttpExchange ex, String role) throws IOException {
        Map<String, String> b = parseObj(body(ex));
        if ("admin".equals(role) && !same(ADMIN_KEY, b.getOrDefault("authKey", "").trim())) {
            err(ex, 403, DENIED); return;
        }
        String email = b.getOrDefault("email", "").trim().toLowerCase();
        String pw = b.getOrDefault("password", "");
        for (User u : "admin".equals(role) ? admins : customers) {
            if (u.email.equals(email) && same(u.hash, hash(pw, u.salt))) {
                String tok = rand(20);
                sessions.put(tok, u);
                json(ex, 200, "{\"token\":\"" + tok + "\",\"user\":" + u.toPublicJson() + "}");
                return;
            }
        }
        err(ex, 401, "Invalid email or password.");
    }

    static synchronized void logout(HttpExchange ex) throws IOException {
        sessions.remove(bearer(ex));
        json(ex, 200, "{\"ok\":true}");
    }

    // ---- PRODUCTS ----
    static synchronized void products(HttpExchange ex) throws IOException {
        String m = ex.getRequestMethod();
        if ("GET".equals(m)) { json(ex, 200, prodListJson(dsa.getAll())); return; }
        if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }

        Map<String, String> b = parseObj(body(ex));
        if ("POST".equals(m)) {
            String sku = b.getOrDefault("sku", "").trim().toUpperCase();
            String name = b.getOrDefault("name", "").trim();
            String cat = b.getOrDefault("category", "General").trim();
            double price = num(b.get("price"), -1);
            int qty = whole(b.get("quantity"), -1);
            String exp = b.getOrDefault("expiryDate", "").trim();
            if (sku.isEmpty() || name.isEmpty() || price < 0 || qty < 0) { err(ex, 400, "Invalid details."); return; }
            if (dsa.hasSku(sku)) { err(ex, 409, "SKU already exists."); return; }

            Product p = new Product(nextId++, sku, name, cat, price, qty, exp);
            if (!dsa.addProduct(p)) { err(ex, 400, "Array is full."); return; }
            dsa.pushUndo("ADD", "Added " + p.name, p.copy());
            saveProducts();
            json(ex, 201, p.toJson());
        } else if ("PUT".equals(m)) {
            int id = whole(b.get("id"), -1);
            Product old = dsa.findById(id);
            if (old == null) { err(ex, 404, "Product not found."); return; }
            Product copy = old.copy();
            dsa.updateProduct(id, b.getOrDefault("name", old.name).trim(),
                    b.getOrDefault("category", old.category).trim(),
                    num(b.get("price"), old.price), whole(b.get("quantity"), old.quantity),
                    b.getOrDefault("expiryDate", old.expiryDate).trim());
            dsa.pushUndo("UPDATE", "Updated " + copy.name, copy);
            saveProducts();
            json(ex, 200, old.toJson());
        } else if ("DELETE".equals(m)) {
            int id = whole(param(ex, "id"), -1);
            Product removed = dsa.deleteProduct(id);
            if (removed == null) { err(ex, 404, "Product not found."); return; }
            dsa.pushUndo("DELETE", "Deleted " + removed.name, removed.copy());
            saveProducts();
            json(ex, 200, "{\"deleted\":true}");
        }
    }

    static synchronized void undo(HttpExchange ex) throws IOException {
        if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }
        ProductDSA.UndoAction a = dsa.popUndo();
        if (a == null) { err(ex, 400, "Undo stack is empty."); return; }
        if ("ADD".equals(a.type)) dsa.deleteProduct(a.snapshot.id);
        else if ("DELETE".equals(a.type)) dsa.addProduct(a.snapshot.copy());
        else dsa.updateProduct(a.snapshot.id, a.snapshot.name, a.snapshot.category,
                a.snapshot.price, a.snapshot.quantity, a.snapshot.expiryDate);
        saveProducts();
        json(ex, 200, "{\"undone\":\"" + esc(a.label) + "\"}");
    }

    // ---- SALES / ORDERS ----
    static synchronized void salesRoute(HttpExchange ex) throws IOException {
        String m = ex.getRequestMethod();
        if ("GET".equals(m)) {
            if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }
            json(ex, 200, salesJson(sales, true));
        } else if ("POST".equals(m)) {
            Map<String, String> b = parseObj(body(ex));
            Product p = dsa.findById(whole(b.get("productId"), -1));
            int qty = whole(b.get("qty"), 0);
            if (p == null) { err(ex, 404, "Product not found."); return; }
            if (p.isExpired()) { err(ex, 400, "Expired products cannot be sold."); return; }
            if (qty <= 0 || qty > p.quantity) { err(ex, 400, "Not enough stock."); return; }

            User u = sessions.get(bearer(ex));
            String name = u != null ? u.name : b.getOrDefault("customerName", "Guest").trim();
            String email = u != null ? u.email : "";
            if (name.isEmpty()) name = "Guest";

            p.quantity -= qty;
            double total = Math.round(p.price * qty * 100.0) / 100.0;
            String ref = "ORD-" + (nextOrder++);
            Sale o = new Sale(ref, rand(8), email, name, p.id, p.name + " x" + qty, qty, total,
                    "Pending", false, LocalDate.now().toString());
            sales.add(0, o);
            dsa.enqueue(ref); // Queue FIFO
            saveProducts(); saveSales();
            json(ex, 201, o.toJson(true));
        } else if ("PUT".equals(m)) {
            if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }
            Map<String, String> b = parseObj(body(ex));
            Sale o = findSale(b.getOrDefault("ref", ""));
            if (o == null) { err(ex, 404, "Order not found."); return; }
            o.status = b.getOrDefault("status", o.status);
            if ("Cancelled".equals(o.status) && !o.stockRestored) {
                Product p = dsa.findById(o.productId);
                if (p != null) { p.quantity += o.qty; saveProducts(); }
                o.stockRestored = true;
            }
            saveSales();
            json(ex, 200, o.toJson(false));
        }
    }

    static synchronized void mySales(HttpExchange ex) throws IOException {
        User u = sessions.get(bearer(ex));
        if (u == null) { err(ex, 401, "Sign in to view your orders."); return; }
        List<Sale> mine = new ArrayList<>();
        for (Sale o : sales) if (u.email.equalsIgnoreCase(o.customerEmail)) mine.add(o);
        json(ex, 200, salesJson(mine, true));
    }

    static synchronized void trackSale(HttpExchange ex) throws IOException {
        Sale o = findSale(param(ex, "ref"));
        if (o == null || !same(o.token, param(ex, "token"))) { err(ex, 404, "Order not found."); return; }
        json(ex, 200, o.toJson(false));
    }

    static synchronized void nextOrderQueue(HttpExchange ex) throws IOException {
        if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }
        String ref = dsa.dequeue();
        if (ref == null) { err(ex, 400, "Queue is empty."); return; }
        Sale o = findSale(ref);
        if (o != null && "Pending".equals(o.status)) { o.status = "Processing"; saveSales(); }
        json(ex, 200, "{\"processed\":\"" + esc(ref) + "\"}");
    }

    static synchronized void summary(HttpExchange ex) throws IOException {
        if (!isAdmin(ex)) { err(ex, 403, "Admin login required."); return; }
        double val = 0, rev = 0; int low = 0, exp = 0, pend = 0;
        for (Product p : dsa.getAll()) {
            val += p.price * p.quantity;
            if (p.quantity > 0 && p.quantity <= 5) low++;
            if (p.isExpired()) exp++;
        }
        for (Sale o : sales) {
            if (!"Cancelled".equals(o.status)) rev += o.total;
            if ("Pending".equals(o.status)) pend++;
        }
        json(ex, 200, "{\"products\":" + dsa.count + ",\"value\":" + Math.round(val * 100.0) / 100.0
                + ",\"low\":" + low + ",\"expired\":" + exp + ",\"customers\":" + customers.size()
                + ",\"orders\":" + sales.size() + ",\"pending\":" + pend
                + ",\"revenue\":" + Math.round(rev * 100.0) / 100.0
                + ",\"undo\":" + strList(dsa.getUndoLabels())
                + ",\"queue\":" + strList(dsa.getQueue()) + "}");
    }

    // ---- DSA DEMO ROUTE ----
    static synchronized void dsaRoute(HttpExchange ex) throws IOException {
        String type = param(ex, "type");
        if ("linear".equals(type)) {
            List<Product> hits = dsa.linearSearch(param(ex, "q"));
            json(ex, 200, "{\"checked\":" + dsa.count + ",\"items\":" + prodListJson(hits.toArray(new Product[0])) + "}");
        } else if ("binary".equals(type)) {
            List<String> steps = new ArrayList<>();
            Product found = dsa.binarySearchById(whole(param(ex, "q"), -1), steps);
            json(ex, 200, "{\"found\":" + (found == null ? "null" : found.toJson()) + ",\"steps\":" + strList(steps) + "}");
        } else if ("bubble".equals(type) || "selection".equals(type)) {
            int[] stats = new int[2];
            boolean desc = "desc".equals(param(ex, "order"));
            Product[] sorted = "bubble".equals(type)
                    ? dsa.bubbleSort(param(ex, "by"), desc, stats)
                    : dsa.selectionSort(param(ex, "by"), desc, stats);
            json(ex, 200, "{\"comparisons\":" + stats[0] + ",\"swaps\":" + stats[1] + ",\"items\":" + prodListJson(sorted) + "}");
        } else if ("freq".equals(type)) {
            StringBuilder sb = new StringBuilder("{");
            int i = 0;
            for (Map.Entry<String, Integer> e : dsa.countCategories().entrySet()) {
                if (i++ > 0) sb.append(",");
                sb.append("\"").append(esc(e.getKey())).append("\":").append(e.getValue());
            }
            json(ex, 200, sb.append("}").toString());
        } else if ("anagram".equals(type)) {
            json(ex, 200, "{\"anagram\":" + ProductDSA.areAnagrams(param(ex, "w1"), param(ex, "w2")) + "}");
        } else if ("string".equals(type)) {
            String t = param(ex, "text");
            json(ex, 200, "{\"reversed\":\"" + esc(ProductDSA.reverse(t)) + "\",\"palindrome\":" + ProductDSA.isPalindrome(t) + "}");
        } else {
            err(ex, 400, "Unknown DSA demo type.");
        }
    }

    // ---- STATIC FILES ----
    static void staticFiles(HttpExchange ex) throws IOException {
        String p = ex.getRequestURI().getPath();
        if (p == null || p.equals("/")) p = "/index.html";
        Path f = WEB.resolve(p.substring(1)).normalize();
        if (!f.startsWith(WEB) || !Files.exists(f) || Files.isDirectory(f)) { err(ex, 404, "Not found"); return; }
        byte[] data = Files.readAllBytes(f);
        String type = p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "application/javascript" : "text/html";
        ex.getResponseHeaders().set("Content-Type", type + "; charset=UTF-8");
        ex.sendResponseHeaders(200, data.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(data); }
    }

    // ---- JSON FILE I/O ----
    static void loadData() throws IOException {
        Files.createDirectories(DATA);
        Path pf = DATA.resolve("products.json");
        if (Files.exists(pf)) {
            for (Map<String, String> m : parseArr(Files.readString(pf))) {
                Product p = new Product(whole(m.get("id"), nextId), m.getOrDefault("sku", "S" + nextId),
                        m.getOrDefault("name", "Item"), m.getOrDefault("category", "General"),
                        num(m.get("price"), 0), whole(m.get("quantity"), 0), m.getOrDefault("expiryDate", ""));
                dsa.addProduct(p);
                if (p.id >= nextId) nextId = p.id + 1;
            }
        } else {
            String soon = LocalDate.now().plusDays(15).toString();
            String later = LocalDate.now().plusDays(240).toString();
            dsa.addProduct(new Product(nextId++, "DRY-101", "Whole Milk 1L", "Dairy", 3.50, 20, soon));
            dsa.addProduct(new Product(nextId++, "BKR-102", "Sourdough Bread", "Bakery", 4.20, 4, soon));
            dsa.addProduct(new Product(nextId++, "PNT-103", "Basmati Rice 5kg", "Pantry", 14.99, 15, later));
            dsa.addProduct(new Product(nextId++, "BEV-104", "Orange Juice", "Beverages", 4.50, 12, soon));
            dsa.addProduct(new Product(nextId++, "DRY-105", "Greek Yogurt", "Dairy", 4.90, 8, soon));
            dsa.addProduct(new Product(nextId++, "PNT-106", "Olive Oil", "Pantry", 11.40, 10, later));
            saveProducts();
        }
        Path sf = DATA.resolve("sales.json");
        if (Files.exists(sf)) {
            for (Map<String, String> m : parseArr(Files.readString(sf))) {
                Sale o = new Sale(m.getOrDefault("ref", "ORD-1000"), m.getOrDefault("token", ""),
                        m.getOrDefault("customerEmail", ""), m.getOrDefault("customerName", "Guest"),
                        whole(m.get("productId"), 0), m.getOrDefault("itemName", ""),
                        whole(m.get("qty"), 1), num(m.get("total"), 0),
                        m.getOrDefault("status", "Pending"), "true".equals(m.get("stockRestored")),
                        m.getOrDefault("date", ""));
                sales.add(o);
                if (o.ref.startsWith("ORD-")) nextOrder = Math.max(nextOrder, whole(o.ref.substring(4), 1000) + 1);
            }
            for (int i = sales.size() - 1; i >= 0; i--)
                if ("Pending".equals(sales.get(i).status)) dsa.enqueue(sales.get(i).ref);
        }
        loadUsers(DATA.resolve("admins.json"), admins, "admin");
        loadUsers(DATA.resolve("customers.json"), customers, "customer");
    }

    static void loadUsers(Path f, List<User> out, String role) throws IOException {
        if (!Files.exists(f)) return;
        for (Map<String, String> m : parseArr(Files.readString(f)))
            out.add(new User(m.getOrDefault("name", ""), m.getOrDefault("email", ""), role,
                    m.getOrDefault("salt", ""), m.getOrDefault("hash", "")));
    }

    static void saveProducts() throws IOException { writeFile(DATA.resolve("products.json"), prodListJson(dsa.getAll())); }
    static void saveSales() throws IOException { writeFile(DATA.resolve("sales.json"), salesJson(sales, true)); }
    static void saveUsers() throws IOException {
        writeFile(DATA.resolve("admins.json"), usersJson(admins));
        writeFile(DATA.resolve("customers.json"), usersJson(customers));
    }

    static void writeFile(Path f, String text) throws IOException {
        Path tmp = f.resolveSibling(f.getFileName() + ".tmp");
        Files.writeString(tmp, text, StandardCharsets.UTF_8);
        Files.move(tmp, f, StandardCopyOption.REPLACE_EXISTING);
    }

    // ---- TINY HELPERS ----
    static boolean isAdmin(HttpExchange ex) { User u = sessions.get(bearer(ex)); return u != null && "admin".equals(u.role); }
    static Sale findSale(String ref) { for (Sale o : sales) if (o.ref.equalsIgnoreCase(ref)) return o; return null; }
    static String bearer(HttpExchange ex) { String h = ex.getRequestHeaders().getFirst("Authorization"); return h != null && h.startsWith("Bearer ") ? h.substring(7) : ""; }
    static String body(HttpExchange ex) throws IOException { return new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8); }
    static String env(String k, String d) { String v = System.getenv(k); return v == null || v.isBlank() ? d : v; }
    static boolean same(String a, String b) { return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }
    static String rand(int n) { byte[] b = new byte[n]; RNG.nextBytes(b); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
    static int whole(String s, int d) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return d; } }
    static double num(String s, double d) { try { return Double.parseDouble(s.trim()); } catch (Exception e) { return d; } }
    static String hash(String pw, String salt) {
        try { return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest((salt + ":" + pw).getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new RuntimeException(e); }
    }
    static String param(HttpExchange ex, String k) {
        String q = ex.getRequestURI().getRawQuery();
        if (q == null) return "";
        for (String pair : q.split("&")) {
            int i = pair.indexOf('=');
            if (i > 0 && pair.substring(0, i).equals(k)) return URLDecoder.decode(pair.substring(i + 1), StandardCharsets.UTF_8);
        }
        return "";
    }
    static String esc(String s) { return s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n"); }
    static String prodListJson(Product[] a) { StringBuilder sb = new StringBuilder("["); for (int i = 0; i < a.length; i++) sb.append(i > 0 ? "," : "").append(a[i].toJson()); return sb.append("]").toString(); }
    static String salesJson(List<Sale> a, boolean tok) { StringBuilder sb = new StringBuilder("["); for (int i = 0; i < a.size(); i++) sb.append(i > 0 ? "," : "").append(a.get(i).toJson(tok)); return sb.append("]").toString(); }
    static String usersJson(List<User> a) { StringBuilder sb = new StringBuilder("["); for (int i = 0; i < a.size(); i++) sb.append(i > 0 ? "," : "").append(a.get(i).toFileJson()); return sb.append("]").toString(); }
    static String strList(List<String> a) { StringBuilder sb = new StringBuilder("["); for (int i = 0; i < a.size(); i++) sb.append(i > 0 ? "," : "").append("\"").append(esc(a.get(i))).append("\""); return sb.append("]").toString(); }
    static void json(HttpExchange ex, int code, String text) throws IOException {
        byte[] b = text.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        ex.sendResponseHeaders(code, b.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(b); }
    }
    static void err(HttpExchange ex, int code, String msg) throws IOException { json(ex, code, "{\"error\":\"" + esc(msg) + "\"}"); }

    // Minimal quote-aware JSON parser for flat objects
    static Map<String, String> parseObj(String s) {
        Map<String, String> m = new LinkedHashMap<>();
        int i = 0, n = s.length();
        while (i < n) {
            while (i < n && s.charAt(i) != '"') i++;
            if (i >= n) break;
            String[] k = readStr(s, i); i = whole(k[1], n);
            while (i < n && s.charAt(i) != ':') i++;
            i++;
            while (i < n && s.charAt(i) <= ' ') i++;
            if (i < n && s.charAt(i) == '"') { String[] v = readStr(s, i); m.put(k[0], v[0]); i = whole(v[1], n); }
            else { int st = i; while (i < n && s.charAt(i) != ',' && s.charAt(i) != '}') i++; m.put(k[0], s.substring(st, i).trim()); }
        }
        return m;
    }
    static List<Map<String, String>> parseArr(String s) {
        List<Map<String, String>> list = new ArrayList<>();
        boolean inStr = false, esc = false; int st = -1;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (esc) { esc = false; continue; }
            if (c == '\\' && inStr) { esc = true; continue; }
            if (c == '"') { inStr = !inStr; continue; }
            if (!inStr && c == '{') st = i;
            if (!inStr && c == '}' && st != -1) { list.add(parseObj(s.substring(st, i + 1))); st = -1; }
        }
        return list;
    }
    static String[] readStr(String s, int q) {
        StringBuilder sb = new StringBuilder(); int i = q + 1;
        while (i < s.length()) {
            char c = s.charAt(i++);
            if (c == '\\' && i < s.length()) { char x = s.charAt(i++); sb.append(x == 'n' ? '\n' : x == 'r' ? '\r' : x == 't' ? '\t' : x); }
            else if (c == '"') break;
            else sb.append(c);
        }
        return new String[]{sb.toString(), String.valueOf(i)};
    }
}
