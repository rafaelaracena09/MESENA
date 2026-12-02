// Mecenas Shop — catálogo, carrito, pago y panel de administración (inglés / español)
"use strict";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = (c) => "US$" + (c / 100).toFixed(2);
const usd0 = (c) => "US$" + Math.round(c / 100).toLocaleString("en-US");
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } },
};

const T = {
  en: {
    skip: "Skip to products", fundLink: "Mecenas Fund", myOrders: "My orders", admin: "Admin", cart: "Cart", terms: "Terms and privacy",
    eyebrow: "Everyday essentials · Shipped in the US", heroTitle: "Shop what you need. Help pay a real bill.",
    heroLead: "Pantry, home, personal care, pets and everyday gadgets. {pct}% of every order goes to the Mecenas Fund, which pays verified bills for people who need it.",
    fundNow: "Mecenas Fund this year", fundGoal: "of {goal} goal", fundFine: "Paid from our margin — your price doesn't change.",
    perkShip: "Free US shipping from {free}", perkFund: "{pct}% of every order to the Fund", perkPay: "Secure checkout with PayPal or card", perkReturn: "30-day returns on unopened items",
    all: "All", add: "Add to cart", added: "Added to cart", out: "Sold out", low: "Only a few left", save: "Save {pct}%",
    noProducts: "No products in this category yet.", back: "← All products",
    cartEmpty: "Your cart is empty.", keepShopping: "Keep shopping", remove: "Remove", subtotal: "Subtotal", shipping: "Shipping", free: "Free", total: "Total",
    toFund: "<b>{amt}</b> of this order goes to the Mecenas Fund.", freeLeft: "Add {amt} more for free shipping.", freeYes: "You get free shipping.",
    checkout: "Checkout", stepCart: "Cart", stepShip: "Shipping", stepPay: "Payment",
    fName: "Full name", fEmail: "Email", fPhone: "Phone (optional)", fAddr1: "Street address", fAddr2: "Apt, suite (optional)", fCity: "City", fState: "State", fZip: "ZIP code",
    fNotes: "Order notes (optional) — e.g. your phone model for screen protectors", shipUS: "We ship to US addresses only.", placeOrder: "Continue to payment",
    payTitle: "Pay for order {code}", payPaypal: "Pay securely with PayPal or a debit/credit card.", payMock: "Test mode: simulate a paid order",
    payLinkIntro: "Pay {amt} with PayPal or card using the button below.", payLinkNote: "In the PayPal note, write your order code {code}. We confirm your payment and email you when it ships.",
    payLinkBtn: "Pay {amt} with PayPal", payLinkDone: "I've paid — show my order",
    orderTitle: "Order {code}", status: { pending_payment: "Waiting for payment", paid: "Paid — preparing", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded" },
    shipTo: "Ship to", items: "Items", tracking: "Tracking", orderFund: "{amt} from this order goes to the Mecenas Fund.", thanks: "Thank you! Your order is confirmed.",
    saveLink: "Save this page to check your order later.", noOrders: "No orders on this device yet.", ordersTitle: "My orders", signInHint: "Signed-in Mecenas users also see orders placed with their email.",
    err: { invalid_fields: "Please check the highlighted fields.", out_of_stock: "One item just sold out. We updated your cart.", product_unavailable: "One item is no longer available. We updated your cart.", qty_limit: "Max {max} of each item per order.", empty_cart: "Your cart is empty.", paypal_error: "PayPal is not responding. Try again in a minute.", generic: "Something went wrong. Please try again.", not_found: "We couldn't find that order." },
    footer: "Mecenas Shop is operated by {op}. Every order adds to the Mecenas Fund. Mecenas is not a registered charity; purchases are not tax-deductible.",
    // admin
    aTitle: "Shop admin", aOrders: "Orders", aProducts: "Products", aNew: "New product", aSold: "Paid orders", aRevenue: "Paid revenue", aFund: "To the Fund", aPending: "Waiting for payment", aLow: "Low stock",
    aAll: "All statuses", aSearch: "Search code, email or name", aRef: "Payment reference (PayPal transaction ID)", aTrack: "Tracking number / link", aNotes: "Internal notes",
    aMarkPaid: "Mark paid", aShip: "Mark shipped", aDeliver: "Mark delivered", aCancel: "Cancel", aRefund: "Refund", aSaved: "Saved", aNone: "No orders here.",
    aImg: "Photo", aName: "Product", aPrice: "Price US$", aCost: "Cost US$", aStock: "Stock", aActive: "Active", aEdit: "Edit", aSave: "Save", aUpload: "Upload photo",
    aCat: "Category", aIcon: "Icon", aSlug: "Short URL name", aCompare: "Compare-at price US$", aSupplier: "Supplier link (https)", aSort: "Order",
    aNameEn: "Name (English)", aUnitEn: "Size / pack (English)", aDescEn: "Description (English)", aNameEs: "Name (Spanish)", aUnitEs: "Size / pack (Spanish)", aDescEs: "Description (Spanish)",
    aRefData: "Why it's in the catalog", aCreate: "Create product", aMargin: "Margin", aNeedLogin: "Sign in with your admin account on the Mecenas home page, then come back.", aSignIn: "Go to sign in",
    confirmAgain: "Tap again to confirm",
  },
  es: {
    skip: "Ir a los productos", fundLink: "Fondo Mecenas", myOrders: "Mis pedidos", admin: "Administrar", cart: "Carrito", terms: "Términos y privacidad",
    eyebrow: "Productos de todos los días · Envío en EE. UU.", heroTitle: "Compra lo que necesitas. Ayuda a pagar una factura real.",
    heroLead: "Despensa, hogar, cuidado personal, mascotas y accesorios. El {pct} % de cada pedido va al Fondo Mecenas, que paga facturas verificadas de personas que lo necesitan.",
    fundNow: "Fondo Mecenas este año", fundGoal: "de la meta de {goal}", fundFine: "Sale de nuestro margen: tu precio no cambia.",
    perkShip: "Envío gratis en EE. UU. desde {free}", perkFund: "{pct} % de cada pedido al Fondo", perkPay: "Pago seguro con PayPal o tarjeta", perkReturn: "Devoluciones en 30 días si no está abierto",
    all: "Todo", add: "Agregar al carrito", added: "Agregado al carrito", out: "Agotado", low: "Quedan pocos", save: "Ahorra {pct} %",
    noProducts: "Aún no hay productos en esta categoría.", back: "← Todos los productos",
    cartEmpty: "Tu carrito está vacío.", keepShopping: "Seguir comprando", remove: "Quitar", subtotal: "Subtotal", shipping: "Envío", free: "Gratis", total: "Total",
    toFund: "<b>{amt}</b> de este pedido va al Fondo Mecenas.", freeLeft: "Agrega {amt} más y el envío es gratis.", freeYes: "Tu envío es gratis.",
    checkout: "Pagar", stepCart: "Carrito", stepShip: "Envío", stepPay: "Pago",
    fName: "Nombre completo", fEmail: "Correo", fPhone: "Teléfono (opcional)", fAddr1: "Dirección", fAddr2: "Apto., suite (opcional)", fCity: "Ciudad", fState: "Estado", fZip: "Código postal (ZIP)",
    fNotes: "Notas del pedido (opcional), por ejemplo el modelo de tu teléfono para los protectores", shipUS: "Solo enviamos a direcciones en EE. UU.", placeOrder: "Continuar al pago",
    payTitle: "Pagar el pedido {code}", payPaypal: "Paga de forma segura con PayPal o tarjeta de débito o crédito.", payMock: "Modo de prueba: simular un pedido pagado",
    payLinkIntro: "Paga {amt} con PayPal o tarjeta con el botón de abajo.", payLinkNote: "En la nota de PayPal escribe tu código de pedido {code}. Confirmamos el pago y te avisamos por correo cuando se envíe.",
    payLinkBtn: "Pagar {amt} con PayPal", payLinkDone: "Ya pagué: ver mi pedido",
    orderTitle: "Pedido {code}", status: { pending_payment: "Esperando el pago", paid: "Pagado: en preparación", shipped: "Enviado", delivered: "Entregado", cancelled: "Cancelado", refunded: "Reembolsado" },
    shipTo: "Enviar a", items: "Productos", tracking: "Rastreo", orderFund: "{amt} de este pedido va al Fondo Mecenas.", thanks: "¡Gracias! Tu pedido está confirmado.",
    saveLink: "Guarda esta página para revisar tu pedido después.", noOrders: "Aún no hay pedidos en este dispositivo.", ordersTitle: "Mis pedidos", signInHint: "Si inicias sesión en Mecenas también ves los pedidos hechos con tu correo.",
    err: { invalid_fields: "Revisa los campos marcados.", out_of_stock: "Un producto se acaba de agotar. Actualizamos tu carrito.", product_unavailable: "Un producto ya no está disponible. Actualizamos tu carrito.", qty_limit: "Máximo {max} de cada producto por pedido.", empty_cart: "Tu carrito está vacío.", paypal_error: "PayPal no responde. Intenta de nuevo en un minuto.", generic: "Algo salió mal. Intenta de nuevo.", not_found: "No encontramos ese pedido." },
    footer: "Mecenas Shop es operada por {op}. Cada pedido aporta al Fondo Mecenas. Mecenas no es una organización benéfica registrada; las compras no son deducibles de impuestos.",
    aTitle: "Administrar la tienda", aOrders: "Pedidos", aProducts: "Productos", aNew: "Producto nuevo", aSold: "Pedidos pagados", aRevenue: "Ventas pagadas", aFund: "Al Fondo", aPending: "Esperando pago", aLow: "Poco inventario",
    aAll: "Todos los estados", aSearch: "Buscar código, correo o nombre", aRef: "Referencia del pago (ID de transacción de PayPal)", aTrack: "Número o enlace de rastreo", aNotes: "Notas internas",
    aMarkPaid: "Marcar pagado", aShip: "Marcar enviado", aDeliver: "Marcar entregado", aCancel: "Cancelar", aRefund: "Reembolsar", aSaved: "Guardado", aNone: "No hay pedidos aquí.",
    aImg: "Foto", aName: "Producto", aPrice: "Precio US$", aCost: "Costo US$", aStock: "Inventario", aActive: "Activo", aEdit: "Editar", aSave: "Guardar", aUpload: "Subir foto",
    aCat: "Categoría", aIcon: "Ícono", aSlug: "Nombre corto para la URL", aCompare: "Precio anterior US$", aSupplier: "Enlace del proveedor (https)", aSort: "Orden",
    aNameEn: "Nombre (inglés)", aUnitEn: "Tamaño / paquete (inglés)", aDescEn: "Descripción (inglés)", aNameEs: "Nombre (español)", aUnitEs: "Tamaño / paquete (español)", aDescEs: "Descripción (español)",
    aRefData: "Por qué está en el catálogo", aCreate: "Crear producto", aMargin: "Margen", aNeedLogin: "Inicia sesión con tu cuenta de administrador en la portada de Mecenas y vuelve aquí.", aSignIn: "Ir a iniciar sesión",
    confirmAgain: "Toca otra vez para confirmar",
  },
};

const S = { lang: store.get("ms_lang", (navigator.language || "en").startsWith("es") ? "es" : "en"), cfg: null, products: [], cat: "all", cart: store.get("ms_cart", []), me: null, order: null, pp: null };
const t = (k, vars) => {
  let v = k.split(".").reduce((o, p) => (o == null ? o : o[p]), T[S.lang]);
  if (v == null) v = k.split(".").reduce((o, p) => (o == null ? o : o[p]), T.en);
  if (typeof v !== "string") return k;
  return vars ? v.replace(/\{(\w+)\}/g, (_, n) => (vars[n] ?? "")) : v;
};
const L = (p) => p[S.lang] || p.en;
const pct = () => Math.round((S.cfg?.fundRate || 0) * 100);

async function api(path, opts = {}) {
  const o = { credentials: "same-origin", ...opts };
  if (o.json) { o.body = JSON.stringify(o.json); o.headers = { "Content-Type": "application/json" }; o.method = o.method || "POST"; delete o.json; }
  const r = await fetch(path, o);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "generic"); e.code = d.error || "generic"; e.data = d; throw e; }
  return d;
}
const errText = (e) => { const m = t("err." + e.code, { max: S.cfg?.maxQty }); return m === "err." + e.code ? t("err.generic") : m; };
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 3000); }
function arm(btn, fn) {
  btn.onclick = async () => {
    if (!btn.dataset.armed) { btn.dataset.armed = "1"; btn.dataset.label = btn.textContent; btn.textContent = t("confirmAgain"); setTimeout(() => { if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 5000); return; }
    delete btn.dataset.armed; btn.disabled = true;
    try { await fn(); } catch (e) { toast(errText(e)); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.label; } }
  };
}

// ---------- ilustraciones de producto (sin fotos de marcas ajenas)
const CAT_COLOR = () => Object.fromEntries((S.cfg?.categories || []).map((c) => [c.id, c.color]));
const ICONS = {
  pod: '<rect x="70" y="78" width="60" height="60" rx="10" fill="#111"/><rect x="62" y="70" width="76" height="14" rx="7" fill="#ffe600" stroke="#111" stroke-width="4"/><path d="M90 104c8 4 12 12 8 22" stroke="#ffe600" stroke-width="5" fill="none" stroke-linecap="round"/>',
  can: '<rect x="72" y="52" width="56" height="100" rx="12" fill="#111"/><rect x="78" y="46" width="44" height="10" rx="5" fill="#9a9a95"/><path d="M84 96l18-26-6 22h14l-18 28 6-24z" fill="#ffe600"/>',
  cookie: '<circle cx="100" cy="100" r="46" fill="#c98b45" stroke="#111" stroke-width="5"/><g fill="#3a2414"><circle cx="84" cy="86" r="6"/><circle cx="112" cy="80" r="5"/><circle cx="118" cy="108" r="6"/><circle cx="92" cy="114" r="5"/><circle cx="104" cy="98" r="4"/></g>',
  jar: '<rect x="74" y="64" width="52" height="16" rx="5" fill="#111"/><rect x="70" y="80" width="60" height="70" rx="12" fill="#a05a2c" stroke="#111" stroke-width="5"/><rect x="80" y="100" width="40" height="22" rx="4" fill="#ffe600"/>',
  wipes: '<rect x="50" y="78" width="100" height="62" rx="16" fill="#fff" stroke="#111" stroke-width="5"/><rect x="78" y="70" width="44" height="22" rx="8" fill="#ffe600" stroke="#111" stroke-width="5"/><path d="M90 76c6-12 14-12 20 0" stroke="#111" stroke-width="4" fill="none"/>',
  roll: '<rect x="60" y="62" width="60" height="84" rx="10" fill="#fff" stroke="#111" stroke-width="5"/><ellipse cx="90" cy="62" rx="30" ry="9" fill="#fff" stroke="#111" stroke-width="5"/><ellipse cx="90" cy="62" rx="9" ry="3" fill="#111"/><path d="M120 92h20v54h-20" fill="#fff" stroke="#111" stroke-width="5" stroke-linejoin="round"/><path d="M68 92h44M68 116h44" stroke="#ffe600" stroke-width="5"/>',
  fryer: '<rect x="62" y="54" width="76" height="96" rx="18" fill="#111"/><rect x="74" y="66" width="52" height="22" rx="6" fill="#3a3a37"/><circle cx="100" cy="77" r="5" fill="#ffe600"/><rect x="70" y="100" width="60" height="40" rx="10" fill="#2b2b29" stroke="#ffe600" stroke-width="3"/><rect x="90" y="114" width="20" height="8" rx="4" fill="#ffe600"/>',
  lamp: '<path d="M70 70h60l-12 28H82z" fill="#ffe600" stroke="#111" stroke-width="5" stroke-linejoin="round"/><path d="M100 98v26" stroke="#111" stroke-width="6"/><rect x="82" y="124" width="36" height="22" rx="6" fill="#fff" stroke="#111" stroke-width="5"/><path d="M100 128c-4 6 4 8 0 14" stroke="#e66b2c" stroke-width="3" fill="none"/><rect x="72" y="146" width="56" height="8" rx="4" fill="#111"/>',
  tumbler: '<path d="M74 70h52l-6 80H80z" fill="#111"/><rect x="70" y="60" width="60" height="14" rx="6" fill="#ffe600" stroke="#111" stroke-width="4"/><path d="M110 60l8-24" stroke="#111" stroke-width="5" stroke-linecap="round"/><path d="M126 88h10a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8h-12" stroke="#111" stroke-width="6" fill="none"/>',
  patch: '<rect x="54" y="60" width="92" height="80" rx="14" fill="#fff" stroke="#111" stroke-width="5"/><g fill="#f1d9b8" stroke="#111" stroke-width="3"><circle cx="78" cy="84" r="10"/><circle cx="100" cy="84" r="10"/><circle cx="122" cy="84" r="10"/><circle cx="78" cy="114" r="7"/><circle cx="100" cy="114" r="7"/><circle cx="122" cy="114" r="7"/></g>',
  cream: '<rect x="60" y="80" width="80" height="62" rx="14" fill="#fff" stroke="#111" stroke-width="5"/><rect x="56" y="66" width="88" height="20" rx="8" fill="#111"/><rect x="72" y="100" width="56" height="20" rx="4" fill="#ffe600"/>',
  bottle: '<rect x="88" y="48" width="24" height="18" rx="4" fill="#111"/><path d="M84 66h32l6 14v66a8 8 0 0 1-8 8H86a8 8 0 0 1-8-8V80z" fill="#c9e6f5" stroke="#111" stroke-width="5"/><rect x="84" y="100" width="32" height="26" rx="4" fill="#ffe600"/>',
  lip: '<rect x="70" y="74" width="60" height="18" rx="7" fill="#111"/><rect x="66" y="90" width="68" height="52" rx="14" fill="#f4a3b4" stroke="#111" stroke-width="5"/><path d="M84 114c8-8 12 0 16 0s8-8 16 0c-6 10-26 10-32 0z" fill="#b3261e"/>',
  tube: '<g transform="rotate(-20 100 100)"><rect x="88" y="44" width="24" height="112" rx="8" fill="#fff" stroke="#111" stroke-width="5"/><rect x="88" y="44" width="24" height="18" rx="4" fill="#ffe600" stroke="#111" stroke-width="5"/></g><path d="M128 118l14 10-14 10" fill="#111"/><circle cx="66" cy="138" r="10" fill="#111"/><path d="M58 132l-4-10 10 4M74 132l4-10-10 4" fill="#111"/>',
  bags: '<rect x="66" y="66" width="68" height="76" rx="34" fill="#111"/><circle cx="100" cy="104" r="20" fill="#7fd9a5" stroke="#ffe600" stroke-width="4"/><path d="M100 66V50h22" stroke="#111" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M118 132l18 14" stroke="#7fd9a5" stroke-width="10" stroke-linecap="round"/>',
  pad: '<rect x="50" y="60" width="100" height="80" rx="8" fill="#fff" stroke="#111" stroke-width="5"/><rect x="62" y="72" width="76" height="56" rx="6" fill="#c9e6f5"/><g fill="#111"><circle cx="90" cy="96" r="5"/><circle cx="104" cy="92" r="5"/><circle cx="114" cy="102" r="5"/><ellipse cx="100" cy="110" rx="9" ry="7"/></g>',
  screen: '<rect x="70" y="46" width="60" height="108" rx="12" fill="#111"/><rect x="76" y="56" width="48" height="88" rx="6" fill="#c9e6f5"/><path d="M80 70l34 50M86 62l30 44" stroke="#fff" stroke-width="4" opacity=".8"/><rect x="62" y="40" width="76" height="120" rx="16" fill="none" stroke="#ffe600" stroke-width="5" stroke-dasharray="10 8"/>',
  tracker: '<circle cx="100" cy="104" r="34" fill="#fff" stroke="#111" stroke-width="6"/><circle cx="100" cy="104" r="10" fill="#111"/><path d="M80 74a34 34 0 0 1 40 0M70 64a48 48 0 0 1 60 0" stroke="#ffe600" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="100" cy="148" r="8" fill="none" stroke="#111" stroke-width="4"/>',
  box: '<path d="M60 80l40-20 40 20v48l-40 20-40-20z" fill="#d9a35b" stroke="#111" stroke-width="5" stroke-linejoin="round"/><path d="M60 80l40 20 40-20M100 100v48" stroke="#111" stroke-width="5" fill="none"/>',
};
function art(p) {
  if (p.image) return `<img src="${esc(p.image)}" alt="${esc(L(p).name)}" loading="lazy">`;
  const bg = CAT_COLOR()[p.category] || "#eeeeea";
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(L(p).name)}"><rect width="200" height="200" fill="${bg}"/>${ICONS[p.icon] || ICONS.box}</svg>`;
}

// ---------- carrito
const byId = (id) => S.products.find((p) => p.id === id);
const saveCart = () => { S.cart = S.cart.filter((l) => byId(l.id) && l.qty > 0); store.set("ms_cart", S.cart); $("cartCount").textContent = S.cart.reduce((n, l) => n + l.qty, 0); };
function addToCart(id, qty = 1) {
  const p = byId(id); if (!p || !p.in_stock) return;
  const l = S.cart.find((x) => x.id === id);
  const max = S.cfg?.maxQty || 10;
  if (l) l.qty = Math.min(max, l.qty + qty); else S.cart.push({ id, qty: Math.min(max, qty) });
  saveCart(); toast(t("added"));
  $("cartBtn").classList.remove("bump"); void $("cartBtn").offsetWidth; $("cartBtn").classList.add("bump");
}
function localTotals() {
  const sub = S.cart.reduce((s, l) => s + (byId(l.id)?.price_cents || 0) * l.qty, 0);
  const ship = !sub || sub >= S.cfg.freeShipCents ? 0 : S.cfg.shippingCents;
  return { sub, ship, total: sub + ship, fund: Math.round(sub * S.cfg.fundRate) };
}

// ---------- vistas
const VIEWS = ["vShop", "vProduct", "vOrder", "vOrders", "vAdmin"];
function show(v) { VIEWS.forEach((x) => ($(x).hidden = x !== v)); window.scrollTo(0, 0); }
function go(url, replace) { if (replace) history.replaceState({}, "", url); else history.pushState({}, "", url); route(); }
function route() {
  const p = location.pathname.replace(/\/+$/, "");
  let m;
  if ((m = p.match(/^\/shop\/p\/([a-z0-9-]+)$/))) return renderProduct(m[1]);
  if ((m = p.match(/^\/shop\/order\/([0-9a-f-]{36})$/))) return renderOrder(m[1], new URLSearchParams(location.search).get("t") || "");
  if (p === "/shop/orders") return renderOrders();
  if (p === "/shop/admin") return renderAdmin();
  renderShop();
}

function applyStatic() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  $("langBtn").textContent = S.lang === "en" ? "ES" : "EN";
  if (!S.cfg) return;
  $("heroLead").textContent = t("heroLead", { pct: pct() });
  $("perks").innerHTML = [t("perkShip", { free: usd0(S.cfg.freeShipCents) }), t("perkFund", { pct: pct() }), t("perkPay"), t("perkReturn")].map((x) => `<span>${esc(x)}</span>`).join("");
  $("footText").textContent = t("footer", { op: S.cfg.operator });
}

function renderShop() {
  show("vShop");
  document.title = "Mecenas Shop — Everyday essentials that help pay real bills";
  const cats = [{ id: "all", en: T.en.all, es: T.es.all }, ...(S.cfg?.categories || [])];
  $("chips").innerHTML = cats.map((c) => `<button class="shchip" role="tab" aria-selected="${S.cat === c.id}" data-cat="${esc(c.id)}">${esc(c[S.lang] || c.en)}</button>`).join("");
  const list = S.products.filter((p) => S.cat === "all" || p.category === S.cat);
  $("gridEmpty").hidden = list.length > 0;
  $("grid").innerHTML = list.map(card).join("");
}
function card(p) {
  const l = L(p), save = p.compare_cents ? Math.round((1 - p.price_cents / p.compare_cents) * 100) : 0;
  const badge = !p.in_stock ? `<span class="shbadge out">${esc(t("out"))}</span>` : save >= 5 ? `<span class="shbadge">${esc(t("save", { pct: save }))}</span>` : p.low_stock ? `<span class="shbadge">${esc(t("low"))}</span>` : "";
  return `<article class="pcard"><a class="pimg" href="/shop/p/${esc(p.slug)}" data-nav>${art(p)}${badge}</a>
    <div class="pinfo"><h3><a href="/shop/p/${esc(p.slug)}" data-nav>${esc(l.name)}</a></h3><p class="punit">${esc(l.unit)}</p>
    <div class="pprice"><b>${usd(p.price_cents)}</b>${p.compare_cents ? `<s>${usd(p.compare_cents)}</s>` : ""}</div>
    <button class="btn yel" data-add="${esc(p.id)}" ${p.in_stock ? "" : "disabled"}>${esc(p.in_stock ? t("add") : t("out"))}</button></div></article>`;
}

function renderProduct(slug) {
  const p = S.products.find((x) => x.slug === slug);
  show("vProduct");
  if (!p) { $("vProduct").innerHTML = `<a href="/shop" class="lnk back" data-nav>${esc(t("back"))}</a><p class="shempty">${esc(t("err.not_found"))}</p>`; return; }
  const l = L(p); let qty = 1;
  document.title = `${l.name} · Mecenas Shop`;
  $("vProduct").innerHTML = `<a href="/shop" class="lnk back" data-nav>${esc(t("back"))}</a>
    <div class="pdetail"><div class="pimg">${art(p)}</div><div>
      <p class="sheyebrow">${esc((S.cfg.categories.find((c) => c.id === p.category) || {})[S.lang] || "")}</p>
      <h1>${esc(l.name)}</h1><p class="punit">${esc(l.unit)}</p>
      <div class="pprice"><b>${usd(p.price_cents)}</b>${p.compare_cents ? `<s>${usd(p.compare_cents)}</s>` : ""}</div>
      <p class="desc">${esc(l.desc)}</p>
      <div class="buyrow"><div class="qty"><button type="button" id="qMinus" aria-label="−">−</button><span id="qVal">1</span><button type="button" id="qPlus" aria-label="+">+</button></div>
        <button class="btn yel" id="pAdd" style="width:auto;padding:0 26px" ${p.in_stock ? "" : "disabled"}>${esc(p.in_stock ? t("add") : t("out"))}</button></div>
      <p class="note">${t("toFund", { amt: esc(usd(Math.round(p.price_cents * S.cfg.fundRate))) })}</p>
      <p class="fine">${esc(t("perkShip", { free: usd0(S.cfg.freeShipCents) }))} · ${esc(t("perkReturn"))}</p>
    </div></div>`;
  const max = S.cfg.maxQty;
  $("qMinus").onclick = () => { qty = Math.max(1, qty - 1); $("qVal").textContent = qty; };
  $("qPlus").onclick = () => { qty = Math.min(max, qty + 1); $("qVal").textContent = qty; };
  $("pAdd").onclick = () => addToCart(p.id, qty);
}

// ---------- cajón: carrito → envío → pago
function openDrawer(step = "cart") { $("scrim").hidden = false; $("drawer").hidden = false; document.body.style.overflow = "hidden"; drawStep(step); $("drClose").focus(); }
function closeDrawer() { $("scrim").hidden = true; $("drawer").hidden = true; document.body.style.overflow = ""; }
const stepsBar = (cur) => `<div class="shsteps">${["stepCart", "stepShip", "stepPay"].map((k) => (k === cur ? `<b>${esc(t(k))}</b>` : esc(t(k)))).join(" · ")}</div>`;
function totalsHtml(q) {
  return `<div class="totals"><div><span>${esc(t("subtotal"))}</span><span>${usd(q.sub)}</span></div>
    <div><span>${esc(t("shipping"))}</span><span>${q.ship ? usd(q.ship) : esc(t("free"))}</span></div>
    <div class="grand"><span>${esc(t("total"))}</span><span>${usd(q.total)}</span></div></div>
    <p class="fundline">${t("toFund", { amt: esc(usd(q.fund)) })}</p>`;
}
function drawStep(step) {
  const b = $("drBody");
  $("drTitle").textContent = step === "cart" ? t("cart") : step === "ship" ? t("stepShip") : t("stepPay");
  if (step === "cart") {
    if (!S.cart.length) { b.innerHTML = `<p>${esc(t("cartEmpty"))}</p><button class="btn ghost" id="kShop">${esc(t("keepShopping"))}</button>`; $("kShop").onclick = closeDrawer; return; }
    const q = localTotals();
    const left = S.cfg.freeShipCents - q.sub;
    b.innerHTML = stepsBar("stepCart") + S.cart.map((l) => { const p = byId(l.id), x = L(p); return `<div class="cline"><div class="thumb">${art(p)}</div>
      <div><b>${esc(x.name)}</b><small>${esc(x.unit)}</small><div style="display:flex;gap:10px;align-items:center;margin-top:6px"><div class="qty"><button data-dec="${esc(p.id)}" aria-label="−">−</button><span>${l.qty}</span><button data-inc="${esc(p.id)}" aria-label="+">+</button></div><button class="rm" data-rm="${esc(p.id)}">${esc(t("remove"))}</button></div></div>
      <b>${usd(p.price_cents * l.qty)}</b></div>`; }).join("") +
      `<p class="freeship">${esc(left > 0 ? t("freeLeft", { amt: usd(left) }) : t("freeYes"))}</p>` + totalsHtml(q) +
      `<button class="btn yel" id="toShip">${esc(t("checkout"))}</button>`;
    b.querySelectorAll("[data-inc]").forEach((x) => (x.onclick = () => { const l = S.cart.find((y) => y.id === x.dataset.inc); l.qty = Math.min(S.cfg.maxQty, l.qty + 1); saveCart(); drawStep("cart"); }));
    b.querySelectorAll("[data-dec]").forEach((x) => (x.onclick = () => { const l = S.cart.find((y) => y.id === x.dataset.dec); l.qty -= 1; saveCart(); drawStep("cart"); }));
    b.querySelectorAll("[data-rm]").forEach((x) => (x.onclick = () => { S.cart = S.cart.filter((y) => y.id !== x.dataset.rm); saveCart(); drawStep("cart"); }));
    $("toShip").onclick = () => drawStep("ship");
    return;
  }
  if (step === "ship") {
    const prev = store.get("ms_ship", {});
    if (S.me && !prev.email) { prev.email = S.me.email; prev.name = S.me.name; }
    const f = (id, label, type = "text", extra = "") => `<label class="fld"><span>${esc(t(label))}</span><input id="${id}" type="${type}" value="${esc(prev[id.slice(1)] || "")}" ${extra}></label>`;
    b.innerHTML = stepsBar("stepShip") + `<form id="shipForm" novalidate>
      ${f("sname", "fName", "text", 'autocomplete="name" required maxlength="100"')}
      ${f("semail", "fEmail", "email", 'autocomplete="email" required')}
      ${f("sphone", "fPhone", "tel", 'autocomplete="tel"')}
      ${f("saddress1", "fAddr1", "text", 'autocomplete="address-line1" required')}
      ${f("saddress2", "fAddr2", "text", 'autocomplete="address-line2"')}
      ${f("scity", "fCity", "text", 'autocomplete="address-level2" required')}
      <div class="two"><label class="fld"><span>${esc(t("fState"))}</span><select id="sstate" autocomplete="address-level1" required><option value=""></option>${S.cfg.states.map((s) => `<option ${prev.state === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      ${f("szip", "fZip", "text", 'autocomplete="postal-code" inputmode="numeric" required pattern="[0-9]{5}(-[0-9]{4})?"')}</div>
      <label class="fld"><span>${esc(t("fNotes"))}</span><textarea id="snotes" rows="2" maxlength="300">${esc(prev.notes || "")}</textarea></label>
      <p class="fine">${esc(t("shipUS"))}</p>${totalsHtml(localTotals())}
      <p class="err" id="shipErr" hidden></p>
      <button class="btn yel" id="placeBtn">${esc(t("placeOrder"))}</button>
      <button type="button" class="btn ghost" id="backCart">← ${esc(t("cart"))}</button></form>`;
    $("backCart").onclick = () => drawStep("cart");
    $("shipForm").onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(["name", "email", "phone", "address1", "address2", "city", "state", "zip", "notes"].map((k) => [k, $("s" + k).value.trim()]));
      store.set("ms_ship", { ...v, notes: "" });
      const bad = [["sname", !v.name], ["semail", !/^\S+@\S+\.\S+$/.test(v.email)], ["saddress1", !v.address1], ["scity", !v.city], ["sstate", !v.state], ["szip", !/^\d{5}(-\d{4})?$/.test(v.zip)]];
      bad.forEach(([id, isBad]) => $(id).setAttribute("aria-invalid", isBad ? "true" : "false"));
      if (bad.some(([, x]) => x)) { $("shipErr").textContent = t("err.invalid_fields"); $("shipErr").hidden = false; bad.find(([, x]) => x) && $(bad.find(([, x]) => x)[0]).focus(); return; }
      $("placeBtn").disabled = true;
      try {
        const d = await api("/api/shop/orders", { json: { ...v, items: S.cart, lang: S.lang } });
        S.order = { ...d.order, token: d.token };
        const mine = store.get("ms_orders", []).filter((o) => o.id !== d.order.id);
        mine.unshift({ id: d.order.id, token: d.token, code: d.order.code, at: d.order.created_at });
        store.set("ms_orders", mine.slice(0, 30));
        drawStep("pay");
      } catch (err) {
        if (err.code === "out_of_stock" || err.code === "product_unavailable") { await loadProducts(); saveCart(); }
        $("shipErr").textContent = errText(err); $("shipErr").hidden = false; $("placeBtn").disabled = false;
      }
    };
    return;
  }
  // pago
  const o = S.order;
  const done = () => { S.cart = []; saveCart(); closeDrawer(); go(`/shop/order/${o.id}?t=${o.token}`); };
  b.innerHTML = stepsBar("stepPay") + `<div class="paybox"><h3 style="margin:0">${esc(t("payTitle", { code: o.code }))}</h3>
    <div class="totals"><div class="grand"><span>${esc(t("total"))}</span><span>${usd(o.total_cents)}</span></div></div>
    <p class="fundline">${t("toFund", { amt: esc(usd(o.fund_cents)) })}</p><div id="payArea"></div><p class="err" id="payErr" hidden></p></div>`;
  const area = $("payArea"), perr = (e) => { $("payErr").textContent = errText(e); $("payErr").hidden = false; };
  if (o.pay_mode === "link") {
    area.innerHTML = `<p>${esc(t("payLinkIntro", { amt: usd(o.total_cents) }))}</p><p>${t("payLinkNote", { code: `<span class="code">${esc(o.code)}</span>` })}</p>
      <a class="btn yel" style="display:grid;place-items:center;text-decoration:none" href="${esc(o.pay_link)}" target="_blank" rel="noopener">${esc(t("payLinkBtn", { amt: usd(o.total_cents) }))}</a>
      <button class="btn ghost" id="paidBtn">${esc(t("payLinkDone"))}</button>`;
    $("paidBtn").onclick = done;
  } else if (o.pay_mode === "mock") {
    area.innerHTML = `<p class="fine">${esc(t("payPaypal"))}</p><button class="btn yel" id="mockPay">${esc(t("payMock"))}</button>`;
    $("mockPay").onclick = async () => {
      $("mockPay").disabled = true;
      try { await api(`/api/shop/orders/${o.id}/paypal`, { json: { token: o.token } }); await api(`/api/shop/orders/${o.id}/capture`, { json: { token: o.token } }); done(); }
      catch (e) { perr(e); $("mockPay").disabled = false; }
    };
  } else {
    area.innerHTML = `<p class="fine">${esc(t("payPaypal"))}</p><div id="ppButtons"></div>`;
    loadPaypal().then((paypal) => paypal.Buttons({
      style: { layout: "vertical", shape: "pill", label: "pay" },
      createOrder: async () => (await api(`/api/shop/orders/${o.id}/paypal`, { json: { token: o.token } })).paypalOrderId,
      onApprove: async () => { await api(`/api/shop/orders/${o.id}/capture`, { json: { token: o.token } }); done(); },
      onError: (e) => perr({ code: "paypal_error" }),
    }).render("#ppButtons")).catch(() => perr({ code: "paypal_error" }));
  }
}
function loadPaypal() {
  if (window.paypal) return Promise.resolve(window.paypal);
  if (S.pp) return S.pp;
  S.pp = new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(S.cfg.paypalClientId)}&currency=USD&intent=capture&components=buttons`;
    s.onload = () => ok(window.paypal); s.onerror = ko; document.head.appendChild(s);
  });
  return S.pp;
}

// ---------- pedido y mis pedidos
async function renderOrder(id, token) {
  show("vOrder");
  const v = $("vOrder");
  v.innerHTML = "";
  let o;
  try { o = (await api(`/api/shop/orders/${id}?t=${encodeURIComponent(token)}`)).order; }
  catch (e) { v.innerHTML = `<a href="/shop" class="lnk back" data-nav>${esc(t("back"))}</a><p class="shempty">${esc(t("err.not_found"))}</p>`; return; }
  document.title = `${t("orderTitle", { code: o.code })} · Mecenas Shop`;
  const fresh = new URLSearchParams(location.search).has("t") && o.status !== "pending_payment";
  v.innerHTML = `<a href="/shop" class="lnk back" data-nav>${esc(t("back"))}</a>
    <h1 style="margin:4px 0 8px;letter-spacing:-.02em">${esc(t("orderTitle", { code: o.code }))}</h1>
    <span class="ostatus ${esc(o.status)}">${esc(t("status." + o.status))}</span>
    ${fresh && o.status === "paid" ? `<p style="font-size:18px">${esc(t("thanks"))}</p>` : ""}
    ${o.status === "pending_payment" && o.pay_link ? `<div class="paybox" style="margin-top:14px"><p style="margin:0">${esc(t("payLinkIntro", { amt: usd(o.total_cents) }))}</p><p style="margin:0">${t("payLinkNote", { code: `<span class="code">${esc(o.code)}</span>` })}</p><a class="btn yel" style="display:grid;place-items:center;text-decoration:none" href="${esc(o.pay_link)}" target="_blank" rel="noopener">${esc(t("payLinkBtn", { amt: usd(o.total_cents) }))}</a></div>` : ""}
    <div class="ocard"><h2>${esc(t("items"))}</h2>${o.items.map((i) => `<div class="oline"><span>${i.qty} × ${esc(S.lang === "es" && i.name_es ? i.name_es : i.name)}</span><span>${usd(i.line_cents)}</span></div>`).join("")}
      <div class="totals"><div><span>${esc(t("subtotal"))}</span><span>${usd(o.subtotal_cents)}</span></div><div><span>${esc(t("shipping"))}</span><span>${o.shipping_cents ? usd(o.shipping_cents) : esc(t("free"))}</span></div><div class="grand"><span>${esc(t("total"))}</span><span>${usd(o.total_cents)}</span></div></div>
      <p class="fundline">${esc(t("orderFund", { amt: usd(o.fund_cents) }))}</p></div>
    <div class="ocard"><h2>${esc(t("shipTo"))}</h2><p style="margin:0">${esc(o.name)}<br>${esc(o.address1)}${o.address2 ? "<br>" + esc(o.address2) : ""}<br>${esc(o.city)}, ${esc(o.state)} ${esc(o.zip)}</p>
      ${o.tracking ? `<p style="margin:0"><b>${esc(t("tracking"))}:</b> ${/^https:\/\//.test(o.tracking) ? `<a href="${esc(o.tracking)}" target="_blank" rel="noopener">${esc(o.tracking)}</a>` : esc(o.tracking)}</p>` : ""}</div>
    <p class="fine">${esc(t("saveLink"))}</p>`;
}
async function renderOrders() {
  show("vOrders");
  const v = $("vOrders");
  const mine = store.get("ms_orders", []);
  let list = [];
  if (S.me) { try { list = (await api("/api/shop/my-orders")).orders.map((o) => ({ id: o.id, code: o.code, status: o.status, total: o.total_cents, at: o.created_at })); } catch (e) { /* sin sesión */ } }
  for (const m of mine) if (!list.some((x) => x.id === m.id)) list.push({ id: m.id, code: m.code, token: m.token, at: m.at });
  v.innerHTML = `<h1 style="letter-spacing:-.02em">${esc(t("ordersTitle"))}</h1>` + (list.length
    ? list.map((o) => `<a class="ocard" style="text-decoration:none;color:inherit" href="/shop/order/${esc(o.id)}${o.token ? "?t=" + esc(o.token) : ""}" data-nav>
        <div class="oline"><b>${esc(o.code)}</b>${o.status ? `<span class="ostatus ${esc(o.status)}">${esc(t("status." + o.status))}</span>` : ""}</div>
        <div class="oline fine"><span>${esc(new Date(o.at).toLocaleDateString(S.lang))}</span>${o.total ? `<span>${usd(o.total)}</span>` : ""}</div></a>`).join("")
    : `<p class="shempty">${esc(t("noOrders"))}</p>`) + `<p class="fine">${esc(t("signInHint"))}</p>`;
}

// ---------- administración
const A = { tab: "orders", status: "", q: "", editing: null };
async function renderAdmin() {
  show("vAdmin");
  const v = $("vAdmin");
  if (!S.me?.is_admin) { v.innerHTML = `<h1>${esc(t("aTitle"))}</h1><p>${esc(t("aNeedLogin"))}</p><a class="btn sm" href="/">${esc(t("aSignIn"))}</a>`; return; }
  let sum = null;
  try { sum = await api("/api/admin/shop/summary"); } catch (e) { /* sigue */ }
  const k = (label, val) => `<div class="shkpi"><b>${esc(val)}</b><span>${esc(label)}</span></div>`;
  v.innerHTML = `<h1 style="letter-spacing:-.02em;margin-top:0">${esc(t("aTitle"))}</h1>
    ${sum ? `<div class="shkpis">${k(t("aSold"), sum.sold.n)}${k(t("aRevenue"), usd(sum.sold.total))}${k(t("aFund"), usd(sum.sold.fund))}${k(t("aPending"), sum.byStatus.pending_payment?.n || 0)}${k(t("aLow"), sum.products.low || 0)}</div>` : ""}
    <div class="atabs" role="tablist"><button class="shchip" role="tab" aria-selected="${A.tab === "orders"}" data-atab="orders">${esc(t("aOrders"))}</button><button class="shchip" role="tab" aria-selected="${A.tab === "products"}" data-atab="products">${esc(t("aProducts"))}</button><button class="shchip" role="tab" aria-selected="${A.tab === "new"}" data-atab="new">${esc(t("aNew"))}</button></div>
    <div id="aBody"></div>`;
  v.querySelectorAll("[data-atab]").forEach((b) => (b.onclick = () => { A.tab = b.dataset.atab; renderAdmin(); }));
  if (A.tab === "orders") return adminOrders();
  if (A.tab === "products") return adminProducts();
  return adminProductForm(null);
}
async function adminOrders() {
  const b = $("aBody");
  b.innerHTML = `<div class="afilters"><label class="fld"><span class="sr">${esc(t("aAll"))}</span><select id="aSt"><option value="">${esc(t("aAll"))}</option>${Object.keys(T.en.status).map((s) => `<option value="${s}" ${A.status === s ? "selected" : ""}>${esc(t("status." + s))}</option>`).join("")}</select></label>
    <label class="fld" style="flex:1"><span class="sr">${esc(t("aSearch"))}</span><input id="aQ" placeholder="${esc(t("aSearch"))}" value="${esc(A.q)}"></label></div><div id="aList"></div>`;
  $("aSt").onchange = () => { A.status = $("aSt").value; adminOrders(); };
  $("aQ").onchange = () => { A.q = $("aQ").value; adminOrders(); };
  const d = await api(`/api/admin/shop/orders?status=${encodeURIComponent(A.status)}&q=${encodeURIComponent(A.q)}`);
  const NEXT = { pending_payment: ["paid", "cancelled"], paid: ["shipped", "refunded"], shipped: ["delivered", "refunded"], delivered: ["refunded"] };
  const lbl = { paid: "aMarkPaid", shipped: "aShip", delivered: "aDeliver", cancelled: "aCancel", refunded: "aRefund" };
  $("aList").innerHTML = d.orders.length ? d.orders.map((o) => `<div class="arow" data-oid="${esc(o.id)}">
    <div class="atop"><b>${esc(o.code)} · ${usd(o.total_cents)}</b><span class="ostatus ${esc(o.status)}">${esc(t("status." + o.status))}</span></div>
    <div class="fine" style="margin:0">${esc(new Date(o.created_at).toLocaleString(S.lang))} · ${esc(o.name)} · <a href="mailto:${esc(o.email)}">${esc(o.email)}</a>${o.phone ? " · " + esc(o.phone) : ""} · ${esc(o.pay_mode)}${o.payment_ref ? " · " + esc(o.payment_ref) : ""}</div>
    <div>${o.items.map((i) => `${i.qty} × ${esc(i.name)}`).join(" · ")}</div>
    <div class="fine" style="margin:0">${esc(o.address1)}${o.address2 ? ", " + esc(o.address2) : ""}, ${esc(o.city)}, ${esc(o.state)} ${esc(o.zip)}${o.notes ? " — " + esc(o.notes) : ""}</div>
    ${NEXT[o.status] ? `<div class="aacts">
      ${o.status === "pending_payment" ? `<label class="fld"><span>${esc(t("aRef"))}</span><input class="aRef"></label>` : ""}
      ${o.status === "paid" ? `<label class="fld"><span>${esc(t("aTrack"))}</span><input class="aTrk" value="${esc(o.tracking)}"></label>` : ""}
      ${NEXT[o.status].map((s) => `<button class="btn sm ${s === "cancelled" || s === "refunded" ? "ghost" : ""}" data-to="${s}">${esc(t(lbl[s]))}</button>`).join("")}</div>` : (o.tracking ? `<div class="fine">${esc(t("tracking"))}: ${esc(o.tracking)}</div>` : "")}
  </div>`).join("") : `<p class="shempty">${esc(t("aNone"))}</p>`;
  $("aList").querySelectorAll("[data-to]").forEach((btn) => {
    const row = btn.closest(".arow");
    const run = async () => {
      await api(`/api/admin/shop/orders/${row.dataset.oid}/status`, { json: { status: btn.dataset.to, reference: row.querySelector(".aRef")?.value || "", tracking: row.querySelector(".aTrk")?.value || "" } });
      toast(t("aSaved")); renderAdmin();
    };
    if (btn.dataset.to === "cancelled" || btn.dataset.to === "refunded") arm(btn, run);
    else btn.onclick = async () => { btn.disabled = true; try { await run(); } catch (e) { toast(errText(e)); btn.disabled = false; } };
  });
}
async function adminProducts() {
  const b = $("aBody");
  const d = await api("/api/admin/shop/products");
  A.list = d.products;
  b.innerHTML = `<div class="tablewrap"><table class="ptable"><thead><tr><th>${esc(t("aImg"))}</th><th>${esc(t("aName"))}</th><th>${esc(t("aPrice"))}</th><th>${esc(t("aCost"))}</th><th>${esc(t("aMargin"))}</th><th>${esc(t("aStock"))}</th><th>${esc(t("aActive"))}</th><th></th></tr></thead><tbody>
    ${d.products.map((p) => `<tr data-pid="${esc(p.id)}"><td><div class="thumb">${art(p)}</div></td><td><b>${esc(p.en.name)}</b><br><span class="fine">${esc(p.en.unit)}</span></td>
      <td><input type="number" min="0.01" step="0.01" class="eP" value="${(p.price_cents / 100).toFixed(2)}" aria-label="${esc(t("aPrice"))}"></td>
      <td><input type="number" min="0" step="0.01" class="eC" value="${(p.cost_cents / 100).toFixed(2)}" aria-label="${esc(t("aCost"))}"></td>
      <td class="mg">${p.cost_cents ? Math.round((1 - p.cost_cents / p.price_cents) * 100) + " %" : "—"}</td>
      <td><input type="number" min="0" step="1" class="eS" value="${p.stock}" aria-label="${esc(t("aStock"))}"></td>
      <td><input type="checkbox" class="eA" ${p.active ? "checked" : ""} aria-label="${esc(t("aActive"))}"></td>
      <td style="white-space:nowrap"><button class="btn sm eSave">${esc(t("aSave"))}</button> <button class="btn sm ghost eEdit">${esc(t("aEdit"))}</button></td></tr>
      <tr class="editrow" data-for="${esc(p.id)}" hidden><td colspan="8"></td></tr>`).join("")}
    </tbody></table></div>`;
  b.querySelectorAll("tr[data-pid]").forEach((tr) => {
    const id = tr.dataset.pid;
    tr.querySelector(".eSave").onclick = async (e) => {
      e.target.disabled = true;
      try {
        await api(`/api/admin/shop/products/${id}`, { method: "PUT", json: { price_cents: Math.round(tr.querySelector(".eP").value * 100), cost_cents: Math.round(tr.querySelector(".eC").value * 100), stock: tr.querySelector(".eS").value, active: tr.querySelector(".eA").checked } });
        toast(t("aSaved")); await loadProducts(); adminProducts();
      } catch (err) { toast(errText(err)); e.target.disabled = false; }
    };
    tr.querySelector(".eEdit").onclick = () => {
      const er = b.querySelector(`tr[data-for="${CSS.escape(id)}"]`);
      er.hidden = !er.hidden;
      if (!er.hidden) adminProductForm(A.list.find((x) => x.id === id), er.firstElementChild);
    };
  });
}
function adminProductForm(p, host) {
  host = host || $("aBody");
  const v = (x) => esc(x ?? "");
  const cats = S.cfg.categories.map((c) => `<option value="${esc(c.id)}" ${p?.category === c.id ? "selected" : ""}>${esc(c[S.lang] || c.en)}</option>`).join("");
  const icons = Object.keys(ICONS).map((i) => `<option ${p?.icon === i ? "selected" : ""}>${i}</option>`).join("");
  host.innerHTML = `<form class="pedit">
    <div class="two"><label class="fld"><span>${esc(t("aNameEn"))}</span><input name="name_en" required value="${v(p?.en.name)}"></label><label class="fld"><span>${esc(t("aNameEs"))}</span><input name="name_es" value="${v(p?.es.name)}"></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aUnitEn"))}</span><input name="unit_en" value="${v(p?.en.unit)}"></label><label class="fld"><span>${esc(t("aUnitEs"))}</span><input name="unit_es" value="${v(p?.es.unit)}"></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aDescEn"))}</span><textarea name="desc_en" rows="3">${v(p?.en.desc)}</textarea></label><label class="fld"><span>${esc(t("aDescEs"))}</span><textarea name="desc_es" rows="3">${v(p?.es.desc)}</textarea></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aCat"))}</span><select name="category">${cats}</select></label><label class="fld"><span>${esc(t("aIcon"))}</span><select name="icon">${icons}</select></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aPrice"))}</span><input name="price" type="number" min="0.01" step="0.01" required value="${p ? (p.price_cents / 100).toFixed(2) : ""}"></label><label class="fld"><span>${esc(t("aCompare"))}</span><input name="compare" type="number" min="0" step="0.01" value="${p?.compare_cents ? (p.compare_cents / 100).toFixed(2) : ""}"></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aStock"))}</span><input name="stock" type="number" min="0" step="1" value="${p ? p.stock : 100}"></label><label class="fld"><span>${esc(t("aSort"))}</span><input name="sort" type="number" step="1" value="${p ? p.sort : 500}"></label></div>
    <div class="two"><label class="fld"><span>${esc(t("aSlug"))}</span><input name="slug" required value="${v(p?.slug)}" pattern="[a-z0-9-]+"></label><label class="fld"><span>${esc(t("aSupplier"))}</span><input name="supplier_url" type="url" value="${v(p?.supplier_url)}"></label></div>
    ${p ? `<label class="fld"><span>${esc(t("aUpload"))}</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp"></label>` : ""}
    ${p?.ref?.metric ? `<p class="fine">${esc(t("aRefData"))}: ${esc(p.ref.metric)} — <a href="${esc(p.ref.url)}" target="_blank" rel="noopener">${esc(p.ref.source)}</a></p>` : ""}
    <p class="err" hidden></p><button class="btn yel">${esc(p ? t("aSave") : t("aCreate"))}</button></form>`;
  const form = host.querySelector("form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form), g = (k) => fd.get(k);
    const body = { name_en: g("name_en"), name_es: g("name_es"), unit_en: g("unit_en"), unit_es: g("unit_es"), desc_en: g("desc_en"), desc_es: g("desc_es"), category: g("category"), icon: g("icon"),
      price_cents: Math.round(Number(g("price")) * 100), compare_cents: Math.round(Number(g("compare") || 0) * 100), stock: g("stock"), sort: g("sort"), slug: g("slug"), supplier_url: g("supplier_url") };
    const btn = form.querySelector("button"); btn.disabled = true;
    try {
      const id = p ? (await api(`/api/admin/shop/products/${p.id}`, { method: "PUT", json: body }), p.id) : (await api("/api/admin/shop/products", { json: body })).id;
      const file = fd.get("file");
      if (file && file.size) { const up = new FormData(); up.append("file", file); await api(`/api/admin/shop/products/${id}/image`, { method: "POST", body: up }); }
      toast(t("aSaved")); await loadProducts(); A.tab = "products"; renderAdmin();
    } catch (err) { const el = form.querySelector(".err"); el.textContent = errText(err); el.hidden = false; btn.disabled = false; }
  };
}

// ---------- fondo
async function loadFund() {
  try {
    const s = await api("/api/stats");
    if (!s.pool_goal_cents) return;
    $("fundCard").hidden = false;
    $("fcAmt").textContent = usd0(s.pool_cents);
    $("fcGoal").textContent = t("fundGoal", { goal: usd0(s.pool_goal_cents) });
    $("fcBar").style.width = Math.min(100, Math.max(s.pool_cents > 0 ? 2 : 0, (s.pool_cents / s.pool_goal_cents) * 100)) + "%";
    $("fcFine").textContent = t("fundFine");
  } catch (e) { /* opcional */ }
}
async function loadProducts() { S.products = (await api("/api/shop/products")).products; }

// ---------- arranque
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nav]");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin) { e.preventDefault(); go(a.getAttribute("href")); return; }
  const add = e.target.closest("[data-add]");
  if (add) { addToCart(add.dataset.add); return; }
  const chip = e.target.closest("[data-cat]");
  if (chip) { S.cat = chip.dataset.cat; renderShop(); }
});
$("cartBtn").onclick = () => openDrawer("cart");
$("drClose").onclick = closeDrawer;
$("scrim").onclick = closeDrawer;
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("drawer").hidden) closeDrawer(); });
$("langBtn").onclick = () => { S.lang = S.lang === "en" ? "es" : "en"; store.set("ms_lang", S.lang); applyStatic(); loadFund(); route(); if (!$("drawer").hidden) drawStep("cart"); };
window.addEventListener("popstate", route);

(async function start() {
  applyStatic();
  try {
    const [cfg, prods, me] = await Promise.all([api("/api/shop/config"), api("/api/shop/products"), api("/api/me").catch(() => ({ user: null }))]);
    S.cfg = cfg; S.products = prods.products; S.me = me.user;
  } catch (e) { $("grid").innerHTML = `<p class="shempty">${esc(t("err.generic"))}</p>`; return; }
  $("adminLink").hidden = !S.me?.is_admin;
  saveCart(); applyStatic(); loadFund(); route();
})();
