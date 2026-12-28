// Upgraded from original sales.java
// Stores one customer order / sale record.
public class Sale {
    public String ref;           // e.g. ORD-1001
    public String token;         // Secret guest tracking token
    public String customerEmail; // Empty string for guests
    public String customerName;
    public int productId;
    public String itemName;
    public int qty;
    public double total;
    public String status;        // Pending, Processing, Shipped, Delivered, Cancelled
    public boolean stockRestored;
    public String date;

    public Sale(String ref, String token, String customerEmail, String customerName,
                int productId, String itemName, int qty, double total,
                String status, boolean stockRestored, String date) {
        this.ref = ref;
        this.token = token;
        this.customerEmail = customerEmail;
        this.customerName = customerName;
        this.productId = productId;
        this.itemName = itemName;
        this.qty = qty;
        this.total = total;
        this.status = status;
        this.stockRestored = stockRestored;
        this.date = date;
    }

    public String toJson(boolean includeToken) {
        return "{\"ref\":\"" + Main.esc(ref) + "\""
                + (includeToken ? ",\"token\":\"" + Main.esc(token) + "\"" : "")
                + ",\"customerEmail\":\"" + Main.esc(customerEmail)
                + "\",\"customerName\":\"" + Main.esc(customerName)
                + "\",\"productId\":" + productId
                + ",\"itemName\":\"" + Main.esc(itemName)
                + "\",\"qty\":" + qty + ",\"total\":" + total
                + ",\"status\":\"" + Main.esc(status)
                + "\",\"stockRestored\":" + stockRestored
                + ",\"date\":\"" + Main.esc(date) + "\"}";
    }
}
