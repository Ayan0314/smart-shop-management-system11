// Stores one Admin or Customer account (NO employees).
public class User {
    public String name;
    public String email;
    public String role; // "admin" or "customer"
    public String salt;
    public String hash;

    public User(String name, String email, String role, String salt, String hash) {
        this.name = name;
        this.email = email;
        this.role = role;
        this.salt = salt;
        this.hash = hash;
    }

    public String toPublicJson() {
        return "{\"name\":\"" + Main.esc(name) + "\",\"email\":\"" + Main.esc(email)
                + "\",\"role\":\"" + Main.esc(role) + "\"}";
    }

    public String toFileJson() {
        return "{\"name\":\"" + Main.esc(name) + "\",\"email\":\"" + Main.esc(email)
                + "\",\"role\":\"" + Main.esc(role) + "\",\"salt\":\"" + Main.esc(salt)
                + "\",\"hash\":\"" + Main.esc(hash) + "\"}";
    }
}
