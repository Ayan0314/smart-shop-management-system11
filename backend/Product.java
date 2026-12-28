import java.time.LocalDate;

// Upgraded from original Product.java
// Stores one shop product (OOP class).
public class Product {
    public int id;
    public String sku;
    public String name;
    public String category;
    public double price;
    public int quantity;
    public String expiryDate; // YYYY-MM-DD (can be empty)

    public Product(int id, String sku, String name, String category,
                   double price, int quantity, String expiryDate) {
        this.id = id;
        this.sku = sku;
        this.name = name;
        this.category = category;
        this.price = price;
        this.quantity = quantity;
        this.expiryDate = expiryDate == null ? "" : expiryDate;
    }

    // Makes a copy before edit/delete (used by Stack undo)
    public Product copy() {
        return new Product(id, sku, name, category, price, quantity, expiryDate);
    }

    // Checks if the product is past its expiry date
    public boolean isExpired() {
        if (expiryDate.isBlank()) return false;
        try { return LocalDate.parse(expiryDate).isBefore(LocalDate.now()); }
        catch (Exception e) { return false; }
    }

    public String toJson() {
        return "{\"id\":" + id + ",\"sku\":\"" + Main.esc(sku) + "\",\"name\":\"" + Main.esc(name)
                + "\",\"category\":\"" + Main.esc(category) + "\",\"price\":" + price
                + ",\"quantity\":" + quantity + ",\"expiryDate\":\"" + Main.esc(expiryDate)
                + "\",\"expired\":" + isExpired() + "}";
    }
}
