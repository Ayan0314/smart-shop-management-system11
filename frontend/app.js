// Simple JavaScript connecting frontend/ to backend/Main.java
let token = "", user = null, role = "customer", mode = "login", adminKey = "", items = [], picked = null;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

function toast(m) { $("msg").textContent = m; $("msg").classList.remove("hidden"); setTimeout(() => $("msg").classList.add("hidden"), 2800); }

async function api(url, opt = {}) {
  const headers = { "Content-Type": "application/json", ...(opt.headers || {}) };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await fetch(url, { ...opt, headers });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Error");
  return d;
}

function show(v) {
  document.querySelectorAll(".view").forEach(e => e.classList.add("hidden"));
  $("v-" + v).classList.remove("hidden");
  if (v === "shop") loadShop();
  if (v === "mine") loadMine();
  if (v === "admin") loadAdmin();
  if (v === "dsa") runFreq();
}

function syncUser() {
  $("who").classList.toggle("hidden", !user);
  $("btn-in").classList.toggle("hidden", !!user);
  $("btn-out").classList.toggle("hidden", !user);
  $("btn-my").classList.toggle("hidden", !user || user.role !== "customer");
  $("btn-dash").classList.toggle("hidden", !user || user.role !== "admin");
  if (user) $("who").textContent = user.name + " (" + user.role + ")";
}

// ---- AUTH MODAL ----
function openAuth(r) { $("auth-modal").classList.remove("hidden"); setRole(r); }
function closeAuth() { $("auth-modal").classList.add("hidden"); $("auth-err").classList.add("hidden"); $("adm-key").value = ""; adminKey = ""; }
function setRole(r) {
  role = r; adminKey = "";
  $("auth-err").classList.add("hidden");
  $("r-cust").classList.toggle("primary", r === "customer");
  $("r-adm").classList.toggle("primary", r === "admin");
  $("key-gate").classList.toggle("hidden", r !== "admin");
  $("auth-form").classList.toggle("hidden", r === "admin");
}
function setMode(m) {
  mode = m;
  $("m-in").classList.toggle("primary", m === "login");
  $("m-up").classList.toggle("primary", m === "signup");
  $("a-name").classList.toggle("hidden", m === "login");
}
async function checkKey() {
  const k = $("adm-key").value.trim();
  try {
    await api("/api/auth/admin/verify-key", { method: "POST", body: JSON.stringify({ authKey: k }) });
    adminKey = k;
    $("auth-err").classList.add("hidden");
    $("key-gate").classList.add("hidden");
    $("auth-form").classList.remove("hidden");
  } catch (e) { $("auth-err").textContent = e.message; $("auth-err").classList.remove("hidden"); }
}
async function submitAuth(e) {
  e.preventDefault();
  const body = { name: $("a-name").value.trim(), email: $("a-email").value.trim(), password: $("a-pass").value };
  if (role === "admin") body.authKey = adminKey;
  try {
    const d = await api(`/api/auth/${role}/${mode}`, { method: "POST", body: JSON.stringify(body) });
    token = d.token; user = d.user; closeAuth(); syncUser();
    show(user.role === "admin" ? "admin" : "shop");
  } catch (err) { $("auth-err").textContent = err.message; $("auth-err").classList.remove("hidden"); }
}
async function logout() { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); token = ""; user = null; syncUser(); show("shop"); }

// ---- SHOP & ORDERS ----
async function loadShop() {
  const s = $("sort").value;
  if (s) {
    const [type, by, order] = s.split("|");
    const d = await api(`/api/dsa?type=${type}&by=${by}&order=${order}`);
    items = d.items;
    $("shop-info").textContent = `${type}: ${d.comparisons} comparisons, ${d.swaps} swaps`;
  } else {
    items = await api("/api/products");
    $("shop-info").textContent = items.length + " items";
  }
  drawShop(items);
}
async function searchShop() {
  const q = $("q").value.trim();
  if (!q) return loadShop();
  const d = await api(`/api/dsa?type=linear&q=${encodeURIComponent(q)}`);
  items = d.items;
  $("shop-info").textContent = `Checked ${d.checked}, found ${d.items.length}`;
  drawShop(d.items);
}
function drawShop(list) {
  $("grid").innerHTML = list.map(p => {
    const off = p.expired || p.quantity <= 0;
    return `<div class="card">
      <div class="muted">${esc(p.category)} &middot; #${p.id}</div>
      <strong>${esc(p.name)}</strong>
      <div class="muted">${p.expired ? "Expired" : "Stock: " + p.quantity}</div>
      <div><b>$${Number(p.price).toFixed(2)}</b></div>
      <button class="btn primary" ${off ? "disabled" : ""} onclick="openCo(${p.id})">${off ? "Unavailable" : "Order"}</button>
    </div>`;
  }).join("") || "<p class='muted'>No products found.</p>";
}
function openCo(id) {
  picked = items.find(x => x.id === id); if (!picked) return;
  $("co-label").textContent = `${picked.name} ($${picked.price}) — Stock: ${picked.quantity}`;
  $("co-qty").value = 1; $("co-name").classList.toggle("hidden", !!user);
  $("co-out").classList.add("hidden"); $("co-modal").classList.remove("hidden");
}
function closeCo() { $("co-modal").classList.add("hidden"); }
async function buy() {
  try {
    const o = await api("/api/sales", { method: "POST", body: JSON.stringify({ productId: picked.id, qty: +$("co-qty").value, customerName: $("co-name").value }) });
    $("co-out").innerHTML = `Ref: <b>${esc(o.ref)}</b><br>Token: <b>${esc(o.token)}</b><br>Total: $${o.total}`;
    $("co-out").classList.remove("hidden"); loadShop();
  } catch (e) { toast(e.message); }
}
async function track() {
  try {
    const o = await api(`/api/sales/track?ref=${encodeURIComponent($("t-ref").value)}&token=${encodeURIComponent($("t-tok").value)}`);
    $("t-out").innerHTML = `<b>${esc(o.ref)}</b> — ${esc(o.status)} (${esc(o.itemName)}, $${o.total})`;
    $("t-out").classList.remove("hidden");
  } catch (e) { $("t-out").textContent = e.message; $("t-out").classList.remove("hidden"); }
}
async function loadMine() {
  const list = await api("/api/sales/mine").catch(() => []);
  $("mine-list").innerHTML = list.length ? `<table><tr><th>Ref</th><th>Item</th><th>Total</th><th>Status</th></tr>` +
    list.map(o => `<tr><td>${esc(o.ref)}</td><td>${esc(o.itemName)}</td><td>$${o.total}</td><td>${esc(o.status)}</td></tr>`).join("") + `</table>` : "<p class='muted'>No orders yet.</p>";
}

// ---- DSA LAB ----
async function runSearch(type) {
  const d = await api(`/api/dsa?type=${type}&q=${encodeURIComponent($("dsa-q").value)}`);
  $("dsa-search-out").textContent = type === "binary"
    ? d.steps.join("\n") + (d.found ? "\nFound: " + d.found.name : "")
    : `Checked ${d.checked}: ` + (d.items.map(p => `#${p.id} ${p.name}`).join(", ") || "None");
}
async function runSort(type) {
  const d = await api(`/api/dsa?type=${type}&by=${$("dsa-by").value}&order=${$("dsa-ord").value}`);
  $("dsa-sort-out").textContent = `Comparisons: ${d.comparisons} | Swaps: ${d.swaps}\n` + d.items.map(p => `#${p.id} ${p.name} ($${p.price})`).join("\n");
}
async function runFreq() {
  const c = await api("/api/dsa?type=freq");
  $("freq-out").innerHTML = Object.entries(c).map(([k, v]) => `<span class="chip">${esc(k)}: ${v}</span>`).join("");
}
async function runAnagram() {
  const d = await api(`/api/dsa?type=anagram&w1=${encodeURIComponent($("w1").value)}&w2=${encodeURIComponent($("w2").value)}`);
  $("ana-out").textContent = d.anagram ? "YES — Anagrams!" : "NO — Not anagrams.";
}
async function runStr() {
  const d = await api(`/api/dsa?type=string&text=${encodeURIComponent($("s-in").value)}`);
  $("str-out").textContent = `Reversed: "${d.reversed}" | Palindrome: ${d.palindrome ? "YES" : "NO"}`;
}

// ---- ADMIN ----
async function loadAdmin() {
  try {
    const [sum, prods, ords] = await Promise.all([api("/api/admin/summary"), api("/api/products"), api("/api/sales")]);
    items = prods;
    $("stats").innerHTML = [["Products",sum.products],["Value","$"+sum.value],["Low",sum.low],["Expired",sum.expired],["Customers",sum.customers],["Orders",sum.orders],["Pending",sum.pending],["Revenue","$"+sum.revenue]]
      .map(([k,v]) => `<div class="card"><div class="muted">${k}</div><b>${v}</b></div>`).join("");
    $("undo-view").textContent = sum.undo.length ? sum.undo.join("  <-  ") : "Empty";
    $("queue-view").textContent = sum.queue.length ? sum.queue.join("  ->  ") : "Empty";
    $("inv-body").innerHTML = prods.map(p => `<tr><td>${p.id}</td><td>${esc(p.sku)}</td><td>${esc(p.name)}</td><td>${esc(p.category)}</td><td>$${p.price}</td><td>${p.quantity}</td>
      <td><button class="btn" onclick="editProd(${p.id})">Edit</button> <button class="btn" onclick="delProd(${p.id})">Del</button></td></tr>`).join("");
    const st = ["Pending","Processing","Shipped","Delivered","Cancelled"];
    $("ord-body").innerHTML = ords.map(o => `<tr><td>${esc(o.ref)}</td><td>${esc(o.customerName)}</td><td>${esc(o.itemName)}</td><td>$${o.total}</td><td>${esc(o.status)}</td>
      <td><select onchange="setStatus('${esc(o.ref)}',this.value)">${st.map(x => `<option ${x===o.status?"selected":""}>${x}</option>`).join("")}</select></td></tr>`).join("");
  } catch (e) { toast(e.message); }
}
function editProd(id) {
  const p = items.find(x => x.id === id); if (!p) return;
  $("p-id").value = p.id; $("p-sku").value = p.sku; $("p-sku").disabled = true;
  $("p-name").value = p.name; $("p-cat").value = p.category; $("p-price").value = p.price; $("p-qty").value = p.quantity; $("p-exp").value = p.expiryDate || "";
}
function clearForm() { $("p-id").value = ""; $("p-sku").disabled = false; $("p-sku").value = $("p-name").value = $("p-cat").value = $("p-price").value = $("p-qty").value = $("p-exp").value = ""; }
async function saveProd(e) {
  e.preventDefault();
  const id = $("p-id").value, body = { sku: $("p-sku").value, name: $("p-name").value, category: $("p-cat").value, price: +$("p-price").value, quantity: +$("p-qty").value, expiryDate: $("p-exp").value };
  try {
    if (id) await api("/api/products", { method: "PUT", body: JSON.stringify({ ...body, id: +id }) });
    else await api("/api/products", { method: "POST", body: JSON.stringify(body) });
    clearForm(); loadAdmin(); toast("Saved!");
  } catch (err) { toast(err.message); }
}
async function delProd(id) { try { await api("/api/products?id=" + id, { method: "DELETE" }); loadAdmin(); toast("Deleted (can undo)"); } catch (e) { toast(e.message); } }
async function doUndo() { try { const d = await api("/api/admin/undo", { method: "POST" }); loadAdmin(); toast("Undone: " + d.undone); } catch (e) { toast(e.message); } }
async function nextOrder() { try { const d = await api("/api/admin/queue/next", { method: "POST" }); loadAdmin(); toast("Processed " + d.processed); } catch (e) { toast(e.message); } }
async function setStatus(ref, status) { try { await api("/api/sales", { method: "PUT", body: JSON.stringify({ ref, status }) }); loadAdmin(); } catch (e) { toast(e.message); } }

syncUser();
loadShop();
