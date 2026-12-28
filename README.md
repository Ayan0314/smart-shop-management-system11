# Smart Shop Management System

Simple, clean Shop Management System with **Admin** and **Customer** accounts only (no employee role).

## Folder Structure

```text
├── backend/                  # Simple Java backend (single copy of each file)
│   ├── Main.java             # Java HttpServer, Auth (Admin key check), JSON persistence
│   ├── Product.java          # Product model (upgraded from original Product.java)
│   ├── Sale.java             # Sale/Order model (upgraded from original sales.java)
│   ├── User.java             # Admin & Customer account model
│   └── ProductDSA.java       # All 9 DSA concepts in one easy file
├── frontend/                 # Simple HTML/CSS/JS UI served by Java (port 8080)
│   ├── index.html
│   ├── style.css
│   └── app.js
└── src/                      # React components & assets (live preview on port 3000)
```

## Run the Java Website (from repo root)

```bash
javac -d out backend/*.java
java -cp out Main
```

Open **http://localhost:8080**.
- Default local admin key: `dsa` (override with `ADMIN_AUTH_KEY` environment variable).
- Java saves its JSON files inside `backend/data/`.

## DSA Concepts (all inside `backend/ProductDSA.java`)

| Concept | Method / Field | Where Used |
| --- | --- | --- |
| Arrays | `products[]` | Stores products side-by-side (`O(1)` access) |
| Strings | `reverse()`, `isPalindrome()` | Character-array two-pointer loops |
| Stack (LIFO) | `undoStack[]`, `pushUndo()`, `popUndo()` | Undo admin add/edit/delete |
| Queue (FIFO) | `queue[]`, `enqueue()`, `dequeue()` | Process customer orders in order |
| HashMap & HashSet | `byId`, `usedSkus` | Fast ID lookup + block duplicate SKUs |
| Linear Search | `linearSearch()` | Keyword search across products (`O(n)`) |
| Binary Search | `binarySearchById()` | Sorted ID lookup cutting range in half (`O(log n)`) |
| Frequency Counting | `countCategories()`, `areAnagrams()` | Category counts + anagram check |
| Bubble & Selection Sort | `bubbleSort()`, `selectionSort()` | Sort products by price or name (`O(n²)`) |

## Live Preview Server (optional, port 3000)

```bash
npm install
npm run dev
```
