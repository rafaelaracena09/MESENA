{
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = {
  lang: "en", user: null, cfg: null, stats: null, view: "feed", feed: [], skipped: [], method: "usd", paying: null, intent: null,
  adminTab: "bills", adminBillStatus: "pending_review", adminDonStatus: "pending_confirmation", adminQ: "", meTab: "payments",
};
const LANGS = { en: "English", ar: "العربية", pt: "Português", fr: "Français" };
const LOCALES = { en: "en-US", ar: "ar-SA-u-nu-latn", pt: "pt-BR", fr: "fr-FR" };
const PP_LOCALES = { en: "en_US", ar: "ar_SA", pt: "pt_BR", fr: "fr_FR" };

// ---------- idioma
try {
  const nav = (navigator.language || "en").slice(0, 2);
  S.lang = localStorage.getItem("lang") || (LANGS[nav] ? nav : "en");
  if (!LANGS[S.lang]) S.lang = "en";
} catch (e) {}
const L = () => window.I18N[S.lang];
const get = (o, k) => k.split(".").reduce((x, p) => (x ? x[p] : undefined), o);
const t = (k, vars) => {
  let s = get(L(), k) ?? get(window.I18N.en, k) ?? k;
  if (vars && typeof s === "string") for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, b);
  return s;
};
const loc = () => LOCALES[S.lang];
const usd = (c) => "US$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = (c) => "US$" + Math.round(c / 100).toLocaleString("en-US");
const sar = (c) => t("approxSar", { v: ((c / 100) * (S.cfg?.usdToSar || 3.75)).toLocaleString("en-US", { maximumFractionDigits: 0 }) });
const fdate = (s, long) => new Date(String(s).slice(0, 10) + "T12:00:00").toLocaleDateString(loc(), long ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" });
const typeName = (k) => { const v = t("types." + k); return v === "types." + k ? k : v; };
const pct = (r) => Math.round(r * 100) + (S.lang === "fr" ? "\u202f%" : "%");
const initials = (n) => String(n || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function applyLang() {
  document.documentElement.lang = S.lang;
  document.documentElement.dir = L().dir;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  $("langSel").innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}"${k === S.lang ? " selected" : ""}>${v}</option>`).join("");
  fillTypes();
  renderAuthMode();
  if (!$("landing").hidden) renderLanding();
  if (S.user && !$("appView").hidden) { renderNav(); renderView(); }
  if (S.paying && $("sheet").classList.contains("on") && !S.paying.payment) drawSheet();
}
$("langSel").onchange = (e) => {
  S.lang = e.target.value;
  try { localStorage.setItem("lang", S.lang); } catch (er) {}
  applyLang();
  if (S.user) api("/api/profile", { method: "PUT", json: { ...S.user, lang: S.lang } }).then((d) => (S.user = d.user)).catch(() => {});
};
function fillTypes() {
  const types = S.cfg?.billTypes || [];
  const cur = $("pType").value;
  $("pType").innerHTML = types.map((k) => `<option value="${k}">${esc(typeName(k))}</option>`).join("");
  if (cur) $("pType").value = cur;
}

// ---------- API
async function api(path, opts = {}) {
  const o = { credentials: "same-origin", ...opts };
  if (o.json) { o.body = JSON.stringify(o.json); o.headers = { "Content-Type": "application/json" }; o.method = o.method || "POST"; delete o.json; }
  const r = await fetch(path, o);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "generic"); e.code = d.error || "generic"; throw e; }
  return d;
}
const errText = (e) => t("err." + e.code) !== "err." + e.code ? t("err." + e.code) : t("err.generic");
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 3400); }
// botón que pide un segundo clic para confirmar (sin diálogos del navegador)
function arm(btn, fn) {
  btn.onclick = async () => {
    if (!btn.dataset.armed) { btn.dataset.armed = "1"; btn.dataset.label = btn.textContent; btn.textContent = t("confirmAgain"); setTimeout(() => { if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 5000); return; }
    delete btn.dataset.armed; btn.disabled = true;
    try { await fn(); } catch (e) { toast(errText(e)); btn.disabled = false; btn.textContent = btn.dataset.label; }
  };
}

// ---------- pantallas
function screen(which) {
  $("landing").hidden = which !== "landing";
  $("authView").hidden = which !== "auth";
  $("appView").hidden = which !== "app";
  $("shell").classList.toggle("wide", which === "landing");
  $("signInBtn").hidden = !!S.user || which === "auth";
  $("logoutBtn").hidden = !S.user;
  window.scrollTo(0, 0);
}
function showLanding() { screen("landing"); renderLanding(); }
function showAuth(register, role) {
  regMode = !!register;
  $("authForm").reset(); $("aErr").hidden = true;
  if (role) document.querySelector(`input[name=role][value=${role}]`).checked = true;
  renderAuthMode(); screen("auth");
}
function enterApp(view) { screen("app"); renderNav(); go(view || S.intent || "feed"); S.intent = null; }
$("homeBtn").onclick = showLanding;
$("signInBtn").onclick = () => showAuth(false);
document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => {
  const view = { patron: "feed", requester: "post", donate: "fund" }[b.dataset.go];
  if (S.user) return enterApp(view);
  S.intent = view;
  showAuth(true, b.dataset.go === "requester" ? "requester" : "patron");
}));

// ---------- portada
async function renderLanding() {
  try { S.stats = await api("/api/stats"); } catch (e) { S.stats = S.stats || null; }
  const s = S.stats;
  $("lStats").innerHTML = s ? [[t("land.statPaid"), String(s.bills_paid)], [t("land.statAmount"), usd0(s.paid_cents)], [t("land.statLive"), String(s.live_bills)], [t("land.statFund"), usd0(s.pool_cents)]]
    .map(([k, v]) => `<div><strong>${esc(v)}</strong><span>${esc(k)}</span></div>`).join("") : "";
  if (s) {
    $("lFund").innerHTML = fundKpis(s.pool_cents, s.pool_donors, s.next_distribution);
    goalBar($("lGoal"), s.pool_cents, s.pool_goal_cents);
    const link = Object.entries(S.cfg?.donationLinks || {}).find(([, u]) => /^https:/.test(u));
    const now = $("lDonateNow");
    now.hidden = !link;
    if (link) { now.href = link[1]; now.textContent = t("fund.donateNow"); }
    $("lFundFine").textContent = t("fund.fine", { fee: pct(s.pool_fee_rate) });
  }
  $("lTypes").innerHTML = (S.cfg?.billTypes || []).map((k) => `<span class="chip">${esc(typeName(k))}</span>`).join("");
  $("lFooter").textContent = t("land.footer", { op: S.cfg?.operator || "Luxeloot" });
  $("lFaq").innerHTML = (t("faq") || []).map(([q, a]) => `<details><summary>${esc(q.replace("{fee}", pct(S.cfg?.poolFeeRate || 0.1)))}</summary><p>${esc(a.replace("{fee}", pct(S.cfg?.poolFeeRate || 0.1)))}</p></details>`).join("");
}
function goalBar(el, cents, goal) {
  if (!el || !goal) { if (el) el.hidden = true; return; }
  const p = Math.min(100, Math.round((cents / goal) * 100));
  el.hidden = false;
  el.innerHTML = `<div class="goaltop"><strong>${esc(usd0(cents))}</strong><span>${esc(t("fund.goalOf", { goal: usd0(goal) }))}</span><b>${p}%</b></div>
    <div class="goaltrack" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i style="width:${Math.max(p, cents > 0 ? 2 : 0)}%"></i></div>`;
}
function fundKpis(cents, donors, next) {
  return `<div><strong>${esc(usd0(cents))}</strong><span>${esc(t("fund.balance"))}</span></div>
    <div><strong>${esc(String(donors))}</strong><span>${esc(t("fund.donors"))}</span></div>
    <div><strong>${esc(fdate(next.date, true))}</strong><span>${esc(t("fund.nextDate"))}</span></div>`;
}

// ---------- acceso
let regMode = false;
function renderAuthMode() {
  document.querySelectorAll(".reg").forEach((el) => (el.hidden = !regMode));
  $("aTitle").textContent = t(regMode ? "authJoin" : "authWelcome");
  $("aSubmit").textContent = t(regMode ? "register" : "login");
  $("aSwitchTxt").textContent = t(regMode ? "haveAccount" : "noAccount");
  $("aSwitch").textContent = t(regMode ? "login" : "register");
  $("aPass").autocomplete = regMode ? "new-password" : "current-password";
}
$("aSwitch").onclick = () => { regMode = !regMode; $("aErr").hidden = true; renderAuthMode(); };
$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = { email: $("aEmail").value, password: $("aPass").value };
  if (regMode) Object.assign(body, { name: $("aName").value, city: $("aCity").value, country: $("aCountry").value, role: document.querySelector("input[name=role]:checked").value, lang: S.lang });
  try {
    const d = await api(regMode ? "/api/auth/register" : "/api/auth/login", { json: body });
    S.user = d.user;
    if (S.user.lang && LANGS[S.user.lang] && S.user.lang !== S.lang) { S.lang = S.user.lang; try { localStorage.setItem("lang", S.lang); } catch (er) {} applyLang(); }
    enterApp(S.intent || (S.user.role === "requester" ? "post" : "feed"));
  } catch (err) { $("aErr").hidden = false; $("aErr").textContent = errText(err); }
});
$("logoutBtn").onclick = async () => { await api("/api/auth/logout", { json: {} }).catch(() => {}); S.user = null; showLanding(); };

// ---------- navegación
function renderNav() {
  const items = [["feed", "navFeed"], ["fund", "navFund"], ["post", "navPost"], ["me", "navMe"]];
  if (S.user?.is_admin) items.push(["admin", "navAdmin"]);
  $("nav").innerHTML = items.map(([v, k]) => `<button data-v="${v}" aria-selected="${S.view === v}">${esc(t(k))}</button>`).join("");
  $("nav").querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.v)));
}
function go(v) { S.view = v; renderNav(); renderView(); }
function renderView() {
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("on", el.id === "v-" + S.view));
  $("vtitle").textContent = t({ feed: "feedTitle", fund: "fund.title", post: "postTitle", me: "navMe", admin: "navAdmin" }[S.view]);
  $("left").hidden = S.view !== "feed";
  const fn = { feed: loadFeed, fund: loadFund, post: loadMine, me: loadMe, admin: loadAdmin }[S.view];
  Promise.resolve(fn()).catch((e) => { if (e.code === "auth_required") { S.user = null; showAuth(false); } else toast(errText(e)); });
}

// ---------- feed deslizable
const tick = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>';
function invoiceSVG(b) {
  const ini = b.issuer.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  let bars = "", x = 196;
  for (let i = 0; i < 17; i++) { const w = (i * 7) % 3 + 1; bars += `<rect x="${x}" y="104" width="${w}" height="24" fill="#111"/>`; x += w + 2; }
  return `<svg viewBox="0 0 300 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true" direction="ltr">
    <rect x="22" y="10" width="256" height="130" rx="6" fill="#fff" stroke="#bdbdb8"/><rect x="22" y="10" width="256" height="28" rx="6" fill="#111"/>
    <text x="34" y="29" fill="#ffe600" font-weight="800" font-size="13" font-family="sans-serif">${esc(ini)}</text>
    <text x="68" y="29" fill="#fff" font-size="10" font-family="sans-serif">${esc(b.issuer)}</text>
    <rect x="34" y="50" width="120" height="6" rx="3" fill="#d8d8d4"/><rect x="34" y="62" width="90" height="6" rx="3" fill="#d8d8d4"/><rect x="34" y="74" width="105" height="6" rx="3" fill="#d8d8d4"/>
    <text x="34" y="98" font-size="9" fill="#5d5d58" font-family="sans-serif">${esc(b.account)}</text>
    <rect x="180" y="48" width="86" height="44" rx="4" fill="#f1f1ee"/><text x="223" y="78" text-anchor="middle" font-size="14" font-weight="800" fill="#111" font-family="sans-serif">${esc(usd(b.amount_cents))}</text>${bars}</svg>`;
}
function cardHTML(b) {
  const sample = b.has_sample ? `<img src="/api/bills/${encodeURIComponent(b.id)}/sample" alt="" draggable="false">` : invoiceSVG(b);
  const badges = [b.need_level >= 4 ? `<span class="badge hot">${esc(t("urgent"))}</span>` : "", b.household_size > 0 ? `<span class="badge">${esc(t("householdOf", { n: b.household_size }))}</span>` : ""].join("");
  return `<div class="inv">${sample}${badges ? `<div class="badges">${badges}</div>` : ""}</div>
    <div class="who"><div><h2><bdi>${esc(b.name)}</bdi></h2><p><bdi>${esc(b.city)}</bdi> · ${esc(typeName(b.type))} · <bdi>${esc(b.issuer)}</bdi></p></div>
    <div class="amt">${esc(usd(b.amount_cents))}<small>${esc(t("dueOn", { d: fdate(b.due_date) }))}</small></div></div>
    ${b.message ? `<p class="msg" dir="auto">${esc(b.message)}</p>` : ""}
    <ul class="checks"><li>${tick}${esc(t("chkIssuer"))}</li><li>${tick}${esc(t("chkHolder"))}</li><li>${tick}${esc(t("chkAmount"))}</li><li>${tick}${esc(t("chkDirect"))}</li></ul>
    <span class="stamp pay">${esc(t("pay"))}</span><span class="stamp skip">${esc(t("skip"))}</span>`;
}
async function loadFeed() {
  try { S.feed = (await api("/api/feed")).bills; } catch (e) { if (e.code === "auth_required") throw e; S.feed = []; }
  S.feed = S.feed.filter((b) => !S.skipped.includes(b.id)).concat(S.feed.filter((b) => S.skipped.includes(b.id)));
  renderDeck();
}
function renderDeck() {
  const deck = $("deck"), top2 = S.feed.slice(0, 2);
  $("left").textContent = t("pending", { n: S.feed.length });
  if (!top2.length) {
    deck.innerHTML = `<div class="empty"><b>${esc(t("emptyFeed"))}</b><span>${esc(t("emptyFeedSub"))}</span><button class="btn yel sm" id="emptyFund">${esc(t("fund.cta"))}</button></div>`;
    $("emptyFund").onclick = () => go("fund");
    return;
  }
  deck.innerHTML = top2.slice().reverse().map((b, i) => `<article class="card${i === 0 && top2.length > 1 ? " back" : ""}" data-id="${esc(b.id)}">${cardHTML(b)}</article>`).join("");
  bindDrag(deck.lastElementChild);
}
const topCard = () => $("deck").querySelector(".card:last-child");
function bindDrag(card) {
  let x0 = 0, dx = 0, on = false;
  const pay = card.querySelector(".stamp.pay"), skip = card.querySelector(".stamp.skip");
  const set = () => { card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`; pay.style.opacity = Math.max(0, Math.min(1, dx / 110)); skip.style.opacity = Math.max(0, Math.min(1, -dx / 110)); };
  card.addEventListener("pointerdown", (e) => { on = true; x0 = e.clientX; dx = 0; card.classList.add("drag"); card.setPointerCapture(e.pointerId); });
  card.addEventListener("pointermove", (e) => { if (on) { dx = e.clientX - x0; set(); } });
  const end = () => {
    if (!on) return; on = false; card.classList.remove("drag");
    if (dx > 110) openPay(); else if (dx < -110) skipTop();
    else { dx = 0; card.style.transform = ""; pay.style.opacity = 0; skip.style.opacity = 0; }
  };
  card.addEventListener("pointerup", end); card.addEventListener("pointercancel", end);
}
function fly(dir, after) {
  const c = topCard(); if (c) c.style.transform = `translateX(${dir * 560}px) rotate(${dir * 24}deg)`;
  setTimeout(() => { renderDeck(); after && after(); }, 280);
}
function skipTop() {
  const b = S.feed.shift(); if (!b) return;
  if (!S.skipped.includes(b.id)) S.skipped.push(b.id);
  S.feed.push(b); fly(-1);
}
$("bSkip").onclick = skipTop;
$("bPay").onclick = () => openPay();
document.addEventListener("keydown", (e) => {
  if ($("sheet").classList.contains("on")) { if (e.key === "Escape") closeSheet(); return; }
  if (S.view !== "feed" || $("appView").hidden || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === "ArrowRight") openPay(); if (e.key === "ArrowLeft") skipTop();
});

// ---------- hoja de pago
let quotes = null;
async function openPay() {
  const b = S.feed[0]; if (!b) return;
  const c = topCard(); if (c) { c.style.transform = "translateX(140px) rotate(6deg)"; c.querySelector(".stamp.pay").style.opacity = 1; }
  try { quotes = await api("/api/quote/" + encodeURIComponent(b.id)); } catch (e) { toast(errText(e)); closeSheet(); return loadFeed(); }
  if (!S.cfg.methods[S.method]) S.method = "usd";
  S.paying = { bill: b, payment: null };
  drawSheet();
  $("sheet").classList.add("on");
}
function closeSheet() {
  const p = S.paying?.payment;
  if (p && !p.done) api(`/api/payments/${encodeURIComponent(p.paymentId)}/cancel`, { json: {} }).catch(() => {});
  S.paying = null;
  $("sheet").classList.remove("on");
  const c = topCard(); if (c) { c.style.transform = ""; c.querySelectorAll(".stamp").forEach((s) => (s.style.opacity = 0)); }
}
$("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });

function drawSheet() {
  const b = S.paying.bill, q = quotes[S.method], first = b.name.split(" ")[0];
  const methods = Object.keys(S.cfg.methods);
  $("sPanel").innerHTML = `<h3>${t("sheetTitle", { name: "<bdi>" + esc(first) + "</bdi>" }).split(/(<bdi>.*?<\/bdi>)/).map((x) => x.startsWith("<bdi>") ? x : esc(x)).join("")}</h3>
    <p class="fine" style="margin:0">${esc(b.issuer)} · ${esc(b.account)} · ${esc(t("dueOn", { d: fdate(b.due_date) }))}</p>
    ${methods.length > 1 ? `<div class="seg">${methods.map((m) => `<label><input type="radio" name="m" value="${m}"${m === S.method ? " checked" : ""}><b>${esc(t(m === "usd" ? "methodUsd" : "methodCrypto"))}</b><br><span class="fine" style="margin:0">${esc(t(m === "usd" ? "methodUsdSub" : "methodCryptoSub"))}</span></label>`).join("")}</div>` : ""}
    <table class="rows"><tr><td>${esc(t("rowBill"))}</td><td>${usd(q.bill_cents)}</td></tr>
    <tr><td>${esc(t("rowService"))}</td><td>${usd(q.service_cents)}</td></tr>
    <tr class="tot"><td>${esc(t("rowTotal"))}</td><td>${usd(q.total_cents)}<span class="sar">${esc(sar(q.total_cents))}</span></td></tr></table>
    <div id="payArea"></div>
    <button class="btn ghost" id="sBack" style="margin-top:8px">${esc(t("back"))}</button>`;
  $("sPanel").querySelectorAll("input[name=m]").forEach((r) => (r.onchange = () => { S.method = r.value; drawSheet(); }));
  $("sBack").onclick = closeSheet;
  if (S.method === "usd") drawPayPal(); else drawCrypto();
}

let sdkPromise = null;
function loadSdk() {
  if (sdkPromise) return sdkPromise;
  const extra = S.cfg.paypalSdkParams ? "&" + S.cfg.paypalSdkParams : "";
  sdkPromise = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(S.cfg.paypalClientId)}&currency=USD&intent=capture&locale=${PP_LOCALES[S.lang]}${extra}`;
    s.onload = () => res(window.paypal); s.onerror = rej;
    document.head.appendChild(s);
  });
  return sdkPromise;
}
async function createOrder() {
  const d = await api("/api/orders", { json: { billId: S.paying.bill.id, method: "usd" } });
  S.paying.payment = { paymentId: d.paymentId, orderId: d.orderId };
  return d.orderId;
}
async function capture(orderId) {
  await api(`/api/orders/${encodeURIComponent(orderId)}/capture`, { json: {} });
  S.paying.payment.done = true;
  paidDone();
}
function paidDone() {
  const b = S.paying.bill;
  $("sheet").classList.remove("on");
  S.paying = null;
  S.feed.shift();
  fly(1, () => toast(t("paidToast", { v: usd(b.amount_cents), issuer: b.issuer, name: b.name.split(" ")[0] })));
}
function drawPayPal() {
  const area = $("payArea"), q = quotes.usd;
  if (S.cfg.paypalMode === "mock") {
    area.innerHTML = `<button class="btn yel" id="mockPay">${esc(t("payTest", { v: usd(q.total_cents) }))}</button><p class="fine">${esc(t("testNote"))}</p><p class="err" id="payErr" hidden></p>`;
    $("mockPay").onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = t("processing");
      try { await capture(await createOrder()); }
      catch (err) { $("payErr").hidden = false; $("payErr").textContent = errText(err); e.target.disabled = false; e.target.textContent = t("payTest", { v: usd(q.total_cents) }); }
    };
    return;
  }
  area.innerHTML = `<div class="ppbox" id="ppbox"></div><p class="err" id="payErr" hidden></p>`;
  loadSdk().then((paypal) => {
    paypal.Buttons({
      style: { layout: "vertical", shape: "pill", label: "pay" },
      createOrder: () => createOrder(),
      onApprove: (data) => capture(data.orderID).catch((err) => { $("payErr").hidden = false; $("payErr").textContent = errText(err); }),
      onCancel: () => { const p = S.paying?.payment; if (p) { api(`/api/payments/${encodeURIComponent(p.paymentId)}/cancel`, { json: {} }).catch(() => {}); S.paying.payment = null; } },
      onError: () => { $("payErr").hidden = false; $("payErr").textContent = t("err.paypal_error"); },
    }).render("#ppbox");
  }).catch(() => { $("payErr").hidden = false; $("payErr").textContent = t("err.paypal_error"); });
}
function drawCrypto() {
  const nets = S.cfg.cryptoNetworks, area = $("payArea");
  area.innerHTML = `<label class="fld"><span>${esc(t("network"))}</span><select id="cNet">${nets.map((n) => `<option>${esc(n)}</option>`).join("")}</select></label>
    <button class="btn yel" id="cGo" style="margin-top:10px">${esc(t("getAddress"))}</button><p class="err" id="payErr" hidden></p>`;
  $("cGo").onclick = async (e) => {
    e.target.disabled = true;
    try {
      const d = await api("/api/orders", { json: { billId: S.paying.bill.id, method: "crypto", network: $("cNet").value } });
      S.paying.payment = { paymentId: d.paymentId };
      const coin = /USDC/i.test(d.network) ? "USDC" : "USDT";
      area.innerHTML = `<p style="margin:8px 0 0">${esc(t("sendExact", { v: (d.quote.total_cents / 100).toFixed(2), coin }))}</p>
        <div class="addr"><code dir="ltr">${esc(d.address)}</code><button class="btn sm ghost" id="cCopy">${esc(t("copy"))}</button></div>
        <p class="fine">${esc(d.network)}</p>
        <form id="cTx"><label class="fld"><span>${esc(t("txHash"))}</span><input id="cHash" dir="ltr" autocomplete="off"></label>
        <button class="btn" type="submit">${esc(t("submitTx"))}</button></form><p class="fine">${esc(t("cryptoNote"))}</p><p class="err" id="payErr" hidden></p>`;
      $("cCopy").onclick = () => navigator.clipboard?.writeText(d.address).then(() => ($("cCopy").textContent = t("copied"))).catch(() => {});
      $("cTx").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try {
          await api(`/api/payments/${encodeURIComponent(d.paymentId)}/crypto-tx`, { json: { txHash: $("cHash").value } });
          S.paying.payment.done = true;
          $("sheet").classList.remove("on"); S.paying = null; S.feed.shift();
          fly(1, () => toast(t("cryptoToast")));
        } catch (err) { $("payErr").hidden = false; $("payErr").textContent = errText(err); }
      });
    } catch (err) { $("payErr").hidden = false; $("payErr").textContent = errText(err); e.target.disabled = false; }
  };
}

// ---------- fondo anual (donaciones en cripto)
const coinOf = (net) => (/USDC/i.test(net) ? "USDC" : /USDT/i.test(net) ? "USDT" : "");
async function loadFund() {
  const s = (S.stats = await api("/api/stats"));
  const fee = pct(s.pool_fee_rate);
  $("fBox").innerHTML = fundKpis(s.pool_cents, s.pool_donors, s.next_distribution);
  goalBar($("fGoal"), s.pool_cents, s.pool_goal_cents);
  $("fExplain").textContent = t("fund.explain", { fee, date: fdate(s.next_distribution.date, true) });
  $("dAgreeTxt").textContent = t("fund.agree", { fee });
  const links = Object.entries(S.cfg.donationLinks || {});
  const useLinks = links.length > 0;
  const nets = useLinks ? links.map(([n]) => n) : Object.keys(S.cfg.donationWallets || {});
  const cryptoAddr = (u) => (/^(bitcoin|ethereum):/.test(u) ? u.replace(/^\w+:/, "") : "");
  $("dLinks").innerHTML = links.map(([n, u]) => cryptoAddr(u)
    ? `<div class="btcbox"><a class="btn" href="${esc(u)}">${esc(t("fund.donateWith", { m: n }))}</a>
        <p class="fine" style="margin:0">${esc(t(u.startsWith("ethereum:") ? "fund.ethNote" : "fund.btcNote"))}</p>
        <div class="addr"><code dir="ltr">${esc(cryptoAddr(u))}</code><button class="btn sm ghost" type="button" data-copy="${esc(cryptoAddr(u))}">${esc(t("copy"))}</button></div></div>`
    : `<a class="btn yel" href="${esc(u)}" target="_blank" rel="noopener">${esc(t("fund.donateWith", { m: n }))}</a>`).join("");
  $("dLinks").querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => navigator.clipboard?.writeText(b.dataset.copy).then(() => (b.textContent = t("copied"))).catch(() => {})));
  const syncUnit = () => { const v = $("dNet").value, c = /bitcoin|btc/i.test(v) ? "BTC" : /ethereum|eth/i.test(v) ? "ETH" : ""; $("dUnit").innerHTML = `<option>USD</option>${c ? `<option>${c}</option>` : ""}`; $("dUnit").value = c || "USD"; $("dUnit").hidden = !c; };
  $("dNet").addEventListener("change", syncUnit);
  $("dRegTitle").hidden = $("dRegNote").hidden = !useLinks;
  $("dAddrBox").hidden = useLinks;
  $("dHashLbl").textContent = t(useLinks ? "fund.reference" : "txHash");
  $("dNetLbl").textContent = t(useLinks ? "fund.paidWith" : "network");
  $("fDonate").hidden = !nets.length; $("dNoWallet").hidden = !!nets.length;
  if (nets.length) {
    const cur = $("dNet").value;
    $("dNet").innerHTML = nets.map((n) => `<option>${esc(n)}</option>`).join("");
    if (nets.includes(cur)) $("dNet").value = cur;
    if (!useLinks) showAddr();
    syncUnit();
  }
  if (S.user?.anon_default) $("dAnon").checked = true;
  const { donations } = await api("/api/donations/mine");
  $("dMine").innerHTML = donations.length ? donations.map(donItem).join("") : `<p class="fine">${esc(t("fund.none"))}</p>`;
}
const donItem = (d) => `<div class="item"><b>${d.amount_btc ? esc(/[A-Z]/.test(d.amount_btc) ? d.amount_btc : d.amount_btc + " BTC") : esc(usd(d.amount_cents)) + " " + esc(coinOf(d.network))}</b><span class="r">${stTag(d.status)}</span>
  <span class="full fine" dir="ltr" style="overflow-wrap:anywhere">${esc(d.network)} · ${esc(String(d.tx_hash).slice(0, 20))}</span>
  <span class="full fine">${esc(fdate(d.created_at, true))}${d.distribution_year ? " · " + esc(t("fund.sharedIn", { y: d.distribution_year })) : ""}${d.review_notes ? " · " + esc(d.review_notes) : ""}</span></div>`;
function showAddr() { const a = (S.cfg.donationWallets || {})[$("dNet").value] || ""; $("dAddr").textContent = a; $("dCopy").textContent = t("copy"); }
$("dNet").onchange = () => { if (!Object.keys(S.cfg.donationLinks || {}).length) showAddr(); };
$("dCopy").onclick = () => navigator.clipboard?.writeText($("dAddr").textContent).then(() => ($("dCopy").textContent = t("copied"))).catch(() => {});
$("fDonate").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!$("dAgree").checked) { $("dErr").hidden = false; $("dErr").textContent = t("err.must_agree"); return; }
  try {
    await api("/api/donations", { json: { network: $("dNet").value, amount: $("dAmt").value, unit: $("dUnit").value, txHash: $("dHash").value.trim(), message: $("dMsg").value, anonymous: $("dAnon").checked } });
    e.target.reset(); $("dErr").hidden = true; if (!Object.keys(S.cfg.donationLinks || {}).length) showAddr();
    toast(t("fund.thanks")); loadFund();
  } catch (err) { $("dErr").hidden = false; $("dErr").textContent = errText(err); }
});

// ---------- publicar factura
$("pFile").onchange = (e) => {
  const f = e.target.files[0], p = $("pPrev");
  if (!f) { p.textContent = t("samplePreview"); return; }
  if (f.type.startsWith("image/")) { const img = new Image(); img.alt = ""; img.src = URL.createObjectURL(f); p.replaceChildren(img); }
  else p.textContent = "PDF: " + f.name;
};
$("pDue").min = new Date().toISOString().slice(0, 10);
$("fPost").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData();
  fd.append("bill_type", $("pType").value); fd.append("amount", $("pAmt").value); fd.append("issuer", $("pIss").value.trim());
  fd.append("due_date", $("pDue").value); fd.append("account_ref", $("pAcc").value.trim()); fd.append("message", $("pMsg").value.trim());
  fd.append("household_size", $("pHouse").value);
  if ($("pFile").files[0]) fd.append("file", $("pFile").files[0]);
  try {
    await api("/api/bills", { method: "POST", body: fd });
    e.target.reset(); $("pPrev").textContent = t("samplePreview"); $("pErr").hidden = true;
    toast(t("billSent")); loadMine();
  } catch (err) { $("pErr").hidden = false; $("pErr").textContent = errText(err); }
});
const stTag = (s) => `<span class="tag${["verified", "paid_to_issuer", "captured", "funded", "confirmed", "sent"].includes(s) ? " ok" : ["rejected", "failed"].includes(s) ? " bad" : ""}">${esc(t("st." + s) !== "st." + s ? t("st." + s) : s)}</span>`;
async function loadMine() {
  const { bills } = await api("/api/bills/mine");
  $("mine").innerHTML = bills.length ? bills.map((b) => `<div class="item"><b>${esc(b.issuer)} · ${esc(typeName(b.bill_type))}</b><b class="r">${esc(usd(b.amount_cents))}</b>
    <span dir="ltr">${esc(b.account_ref)}</span><span class="r">${stTag(b.status)}</span>
    ${b.paid_via === "pool" ? `<span class="full fine">${esc(t("paidByFund"))}</span>` : ""}
    ${b.review_notes ? `<span class="full fine">${esc(b.review_notes)}</span>` : ""}${b.issuer_payment_ref ? `<span class="full fine">${esc(t("ref"))} ${esc(b.issuer_payment_ref)}</span>` : ""}</div>`).join("")
    : `<p class="fine">${esc(t("noBills"))}</p>`;
}

// ---------- perfil
const ME_TABS = [["payments", "me.payments"], ["donations", "me.donations"], ["edit", "me.edit"], ["security", "me.security"]];
async function loadMe() {
  const { user, stats } = await api("/api/profile");
  S.user = user;
  $("meHead").innerHTML = `<div class="avatar" aria-hidden="true">${esc(initials(user.name))}</div>
    <div><h2><bdi>${esc(user.name)}</bdi></h2><p class="fine" style="margin:0"><bdi>${esc([user.city, user.country].filter(Boolean).join(", "))}</bdi></p>
    <p style="margin:6px 0 0"><span class="tag">${esc(t("role." + user.role))}</span>${user.is_admin ? ` <span class="tag ok">${esc(t("navAdmin"))}</span>` : ""}
    <span class="fine">· ${esc(t("me.since", { d: fdate(user.created_at, true) }))}</span></p>${user.bio ? `<p class="msg" dir="auto" style="margin-top:8px">${esc(user.bio)}</p>` : ""}</div>`;
  $("meKpis").innerHTML = [["me.paid", usd(stats.paid_cents)], ["me.donated", usd(stats.donated_cents)], ["me.received", usd(stats.received_cents)], ["me.billsPosted", String(stats.bills_posted)]]
    .map(([k, v]) => `<div class="kpi"><span>${esc(t(k))}</span><strong>${esc(v)}</strong></div>`).join("");
  $("meTabs").innerHTML = ME_TABS.map(([k, l]) => `<button data-k="${k}" aria-selected="${S.meTab === k}">${esc(t(l))}</button>`).join("");
  $("meTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { S.meTab = b.dataset.k; loadMe(); }));
  const body = $("meBody");
  if (S.meTab === "payments") {
    const { payments } = await api("/api/payments/mine");
    body.innerHTML = payments.length ? payments.map((p) => `<div class="item"><b>${esc(p.owner_name)} · ${esc(p.issuer)}</b><b class="r">${esc(usd(p.total_cents))}</b>
      <span>${esc(typeName(p.bill_type))} · ${esc(t(p.method === "usd" ? "methodUsd" : "methodCrypto"))}</span><span class="r">${stTag(p.status === "captured" ? p.bill_status : p.status)}</span>
      <span class="fine" style="margin:0">${esc(t("rowBill"))}: ${esc(usd(p.bill_cents))} · ${esc(t("rowService"))}: ${esc(usd(p.service_cents))}</span></div>`).join("")
      : `<p class="fine">${esc(t("noPayments"))}</p>`;
  } else if (S.meTab === "donations") {
    const { donations } = await api("/api/donations/mine");
    body.innerHTML = donations.length ? donations.map(donItem).join("") : `<p class="fine">${esc(t("fund.none"))}</p>`;
  } else if (S.meTab === "edit") {
    body.innerHTML = `<form id="meForm" class="item formcard">
      <label class="fld full"><span>${esc(t("name"))}</span><input name="name" value="${esc(user.name)}" autocomplete="name"></label>
      <div class="two full"><label class="fld"><span>${esc(t("cityOnly"))}</span><input name="city" value="${esc(user.city)}"></label>
      <label class="fld"><span>${esc(t("country"))}</span><input name="country" value="${esc(user.country)}"></label></div>
      <div class="two full"><label class="fld"><span>${esc(t("phone"))}</span><input name="phone" value="${esc(user.phone)}" dir="ltr" autocomplete="tel"></label>
      <label class="fld"><span>${esc(t("language"))}</span><select name="lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}"${k === (user.lang || S.lang) ? " selected" : ""}>${v}</option>`).join("")}</select></label></div>
      <label class="fld full"><span>${esc(t("iam"))}</span><select name="role">${["patron", "requester", "both"].map((r) => `<option value="${r}"${r === user.role ? " selected" : ""}>${esc(t("role." + r))}</option>`).join("")}</select></label>
      <label class="fld full"><span>${esc(t("me.bio"))}</span><textarea name="bio" rows="3" maxlength="400">${esc(user.bio)}</textarea></label>
      <label class="tog full"><input type="checkbox" name="anon_default"${user.anon_default ? " checked" : ""}> ${esc(t("me.anonDefault"))}</label>
      <p class="fine full" style="margin:0">${esc(user.email)}</p>
      <button class="btn full" type="submit">${esc(t("me.save"))}</button></form>`;
    $("meForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)); f.anon_default = !!f.anon_default;
      try {
        const d = await api("/api/profile", { method: "PUT", json: f });
        S.user = d.user; toast(t("me.saved"));
        if (d.user.lang && d.user.lang !== S.lang) { S.lang = d.user.lang; try { localStorage.setItem("lang", S.lang); } catch (er) {} applyLang(); } else loadMe();
      } catch (err) { toast(errText(err)); }
    });
  } else {
    body.innerHTML = `<form id="pwForm" class="item formcard">
      <label class="fld full"><span>${esc(t("me.current"))}</span><input type="password" name="current" autocomplete="current-password" dir="ltr"></label>
      <label class="fld full"><span>${esc(t("me.newPass"))}</span><input type="password" name="next" autocomplete="new-password" dir="ltr"></label>
      <button class="btn full" type="submit">${esc(t("me.changePass"))}</button></form>`;
    $("pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await api("/api/profile/password", { json: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); toast(t("me.passChanged")); }
      catch (err) { toast(errText(err)); }
    });
  }
}

// ---------- administración
const ATABS = [["bills", "admin.bills"], ["donations", "admin.donations"], ["fund", "admin.fund"], ["crypto", "admin.crypto"], ["users", "admin.users"], ["summary", "admin.summary"]];
const BILL_ST = ["pending_review", "verified", "funded", "paid_to_issuer", "rejected", "all"];
const DON_ST = ["pending_confirmation", "confirmed", "rejected", "all"];
const needSelect = (v, cls) => `<select class="${cls}" aria-label="${esc(t("admin.need"))}">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}"${n === v ? " selected" : ""}>${n} · ${esc(t("need." + n))}</option>`).join("")}</select>`;
const chips = (list, cur, attr) => `<div class="tabs small">${list.map((k) => `<button ${attr}="${k}" aria-selected="${k === cur}">${esc(k === "all" ? t("admin.all") : t("st." + k))}</button>`).join("")}</div>`;
async function loadAdmin() {
  $("aTabs").innerHTML = ATABS.map(([k, l]) => `<button data-k="${k}" aria-selected="${S.adminTab === k}">${esc(t(l))}</button>`).join("");
  $("aTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { S.adminTab = b.dataset.k; S.adminQ = ""; loadAdmin(); }));
  const body = $("aBody");
  const fn = { bills: adminBills, donations: adminDonations, fund: adminFund, crypto: adminCrypto, users: adminUsers, summary: adminSummary }[S.adminTab];
  await fn(body);
}
function searchBox(body, reload) {
  body.insertAdjacentHTML("afterbegin", `<input class="search" id="aQ" type="search" placeholder="${esc(t("admin.search"))}" value="${esc(S.adminQ)}">`);
  let h; $("aQ").oninput = (e) => { clearTimeout(h); h = setTimeout(() => { S.adminQ = e.target.value; reload().then(() => { const q = $("aQ"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 300); };
}
async function adminBills(body) {
  const st = S.adminBillStatus;
  const { bills } = await api(`/api/admin/bills?status=${st}&q=${encodeURIComponent(S.adminQ)}`);
  const rows = bills.map((b) => {
    const head = `<b>${esc(b.owner_name)} · ${esc(b.issuer)}</b><b class="r">${esc(usd(b.amount_cents))}</b>
      <span>${esc(typeName(b.bill_type))} · <span dir="ltr">${esc(b.account_ref)}</span></span><span class="r">${esc(b.due_date)}</span>
      <span class="full fine">${esc(b.owner_email)}${b.owner_phone ? " · " + esc(b.owner_phone) : ""} · ${esc([b.owner_city, b.owner_country].filter(Boolean).join(", "))}${b.household_size ? " · " + esc(t("householdOf", { n: b.household_size })) : ""}</span>
      ${b.message ? `<span class="full">${esc(b.message)}</span>` : ""}
      ${st === "all" ? `<span class="full">${stTag(b.status)}</span>` : ""}
      ${b.paid_via ? `<span class="full fine">${esc(b.paid_via === "pool" ? t("paidByFund") : t(b.paid_via === "usd" ? "methodUsd" : "methodCrypto"))}</span>` : ""}
      <div class="acts2"><a class="btn sm ghost" href="/api/bills/${encodeURIComponent(b.id)}/file" target="_blank" rel="noopener">${esc(t("admin.viewFile"))}</a></div>`;
    let acts = "";
    if (b.status === "pending_review" || b.status === "rejected") acts = `<label class="full tog"><input type="checkbox" class="useS" checked> ${esc(t("admin.useSample"))}</label>
      <label class="full fld"><span>${esc(t("admin.uploadSample"))}</span><input type="file" class="sFile" accept="image/*"></label>
      <label class="full fld"><span>${esc(t("admin.need"))}</span>${needSelect(b.need_level, "needSel")}</label>
      <div class="acts2"><input type="text" class="notes" placeholder="${esc(t("admin.notes"))}"><button class="btn sm" data-act="ok">${esc(t("admin.approve"))}</button>${b.status === "pending_review" ? `<button class="btn sm ghost" data-act="no">${esc(t("admin.reject"))}</button>` : ""}</div>`;
    else if (b.status === "verified") acts = `<div class="acts2"><span class="fine">${esc(t("admin.need"))}</span>${needSelect(b.need_level, "needLive")}<button class="btn sm ghost" data-act="unpub">${esc(t("admin.unpublish"))}</button></div>`;
    else if (b.status === "funded") acts = `<div class="acts2"><input type="text" class="ref" placeholder="${esc(t("admin.issuerRef"))}"><button class="btn sm" data-act="paid">${esc(t("admin.markPaid"))}</button></div>`;
    else if (b.issuer_payment_ref) acts = `<span class="full fine">${esc(t("ref"))} ${esc(b.issuer_payment_ref)}</span>`;
    return `<div class="item" data-id="${esc(b.id)}">${head}${acts}</div>`;
  }).join("");
  body.innerHTML = chips(BILL_ST, st, "data-bs") + (rows || `<p class="fine">${esc(t("admin.empty"))}</p>`);
  searchBox(body, () => adminBills(body));
  body.querySelectorAll("[data-bs]").forEach((b) => (b.onclick = () => { S.adminBillStatus = b.dataset.bs; adminBills(body); }));
  body.querySelectorAll(".item[data-id]").forEach((row) => {
    const id = encodeURIComponent(row.dataset.id);
    const live = row.querySelector(".needLive");
    if (live) live.onchange = () => api(`/api/admin/bills/${id}/need`, { json: { needLevel: live.value } }).then(() => toast(t("me.saved"))).catch((e) => toast(errText(e)));
    row.querySelectorAll("[data-act]").forEach((btn) => {
      const run = async () => {
        const act = btn.dataset.act;
        if (act === "paid") await api(`/api/admin/bills/${id}/paid`, { json: { reference: row.querySelector(".ref").value } });
        else if (act === "unpub") await api(`/api/admin/bills/${id}/unpublish`, { json: {} });
        else {
          const f = row.querySelector(".sFile").files[0];
          if (f && act === "ok") { const fd = new FormData(); fd.append("file", f); await api(`/api/admin/bills/${id}/sample`, { method: "POST", body: fd }); }
          await api(`/api/admin/bills/${id}/review`, { json: { approve: act === "ok", notes: row.querySelector(".notes").value, needLevel: row.querySelector(".needSel").value, useOriginalAsSample: !f && row.querySelector(".useS").checked } });
        }
        adminBills(body);
      };
      if (btn.dataset.act === "unpub" || btn.dataset.act === "no") arm(btn, run);
      else btn.onclick = () => run().catch((e) => toast(errText(e)));
    });
  });
}
async function adminDonations(body) {
  const st = S.adminDonStatus;
  const { donations } = await api("/api/admin/donations?status=" + st);
  body.innerHTML = chips(DON_ST, st, "data-ds") + (donations.length ? donations.map((d) => `<div class="item" data-id="${esc(d.id)}">
    <b>${esc(d.donor_name)}${d.anonymous ? ` <span class="tag">${esc(t("admin.anon"))}</span>` : ""}</b><b class="r">${d.amount_btc ? esc(/[A-Z]/.test(d.amount_btc) ? d.amount_btc : d.amount_btc + " BTC") : esc(usd(d.amount_cents)) + " " + esc(coinOf(d.network))}</b>
    <span class="full fine">${esc(d.donor_email)} · ${esc(fdate(d.created_at, true))}</span>
    <span class="full fine" dir="ltr" style="overflow-wrap:anywhere">${esc(d.network)} → ${esc(d.address)}</span>
    <span class="full" dir="ltr" style="overflow-wrap:anywhere">TX ${esc(d.tx_hash)}</span>
    ${d.message ? `<span class="full">${esc(d.message)}</span>` : ""}
    ${st === "all" ? `<span class="full">${stTag(d.status)}</span>` : ""}
    ${d.distribution_year ? `<span class="full fine">${esc(t("fund.sharedIn", { y: d.distribution_year }))}</span>` : ""}
    ${d.status === "pending_confirmation" ? `<div class="acts2"><label class="fld" style="flex:1"><span>${esc(t("admin.received"))}</span><input type="number" step="0.01" class="amt" value="${d.amount_btc ? "" : (d.amount_cents / 100).toFixed(2)}" placeholder="USD" dir="ltr"></label></div>
      <div class="acts2"><input type="text" class="notes" placeholder="${esc(t("admin.notes"))}"><button class="btn sm" data-ok="1">${esc(t("admin.confirm"))}</button><button class="btn sm ghost" data-ok="">${esc(t("admin.decline"))}</button></div>` : ""}
    </div>`).join("") : `<p class="fine">${esc(t("admin.empty"))}</p>`);
  body.querySelectorAll("[data-ds]").forEach((b) => (b.onclick = () => { S.adminDonStatus = b.dataset.ds; adminDonations(body); }));
  body.querySelectorAll(".item[data-id]").forEach((row) => row.querySelectorAll("[data-ok]").forEach((btn) => {
    const run = async () => { await api(`/api/admin/donations/${encodeURIComponent(row.dataset.id)}`, { json: { confirm: !!btn.dataset.ok, amount: row.querySelector(".amt").value, notes: row.querySelector(".notes").value } }); adminDonations(body); };
    if (btn.dataset.ok) btn.onclick = () => run().catch((e) => toast(errText(e))); else arm(btn, run);
  }));
}
async function adminFund(body) {
  const p = await api("/api/admin/pool"), c = p.cycle;
  const kp = [["admin.fDonations", usd(c.donations_cents)], ["admin.fFee", usd(c.fee_cents)], ["admin.fCarry", usd(c.carry_in_cents)], ["admin.fAvailable", usd(c.available_cents)], ["admin.fPending", `${c.pending_count} · ${usd(c.pending_cents)}`]];
  body.innerHTML = `<div class="kpis">${kp.map(([k, v]) => `<div class="kpi"><span>${esc(t(k, { fee: pct(c.fee_rate) }))}</span><strong>${esc(v)}</strong></div>`).join("")}</div>
    <p class="fine">${esc(t("admin.fNext", { y: c.next.year, d: fdate(c.next.date, true) }))}</p>
    <p class="fine">${p.feePaypal ? esc(t("admin.fFeeTo", { fee: pct(c.fee_rate), who: p.feePaypal })) : `<b>${esc(t("admin.fFeeMissing"))}</b>`}</p>
    <h3 class="sub">${esc(t("admin.fPreview", { n: p.preview.bills.length, c: p.candidates }))}</h3>
    ${p.preview.bills.map((b) => `<div class="item"><b>${esc(b.owner_name)} · ${esc(b.issuer)}</b><b class="r">${esc(usd(b.amount_cents))}</b>
      <span>${esc(typeName(b.bill_type))} · ${esc(b.need_level)} ${esc(t("need." + b.need_level))}</span><span class="r">${esc(b.due_date)}</span></div>`).join("") || `<p class="fine">${esc(t("admin.empty"))}</p>`}
    <div class="kpis"><div class="kpi"><span>${esc(t("admin.fAllocated"))}</span><strong>${esc(usd(p.preview.allocated_cents))}</strong></div><div class="kpi"><span>${esc(t("admin.fCarryOut"))}</span><strong>${esc(usd(p.preview.carry_out_cents))}</strong></div></div>
    ${c.next.due ? "" : `<p class="fine">${esc(t("admin.fEarly"))}</p>`}
    <button class="btn yel" id="distBtn"${c.available_cents > 0 ? "" : " disabled"}>${esc(t("admin.fRun", { y: c.next.year }))}</button>
    <h3 class="sub">${esc(t("admin.fHistory"))}</h3>
    ${p.history.map((h) => `<div class="item" data-id="${esc(h.id)}"><b>${esc(h.year)}</b><b class="r">${esc(usd(h.allocated_cents))}</b>
      <span>${esc(t("admin.fBills", { n: h.bills_count }))} · ${esc(t("admin.fDonations"))} ${esc(usd(h.donations_cents))}</span><span class="r">${stTag(h.fee_status)}</span>
      <span class="full fine">${esc(t("admin.fFee", { fee: pct(c.fee_rate) }))}: ${esc(usd(h.fee_cents))} · ${esc(t("admin.fCarryOut"))}: ${esc(usd(h.carry_out_cents))}${h.fee_reference ? " · " + esc(t("ref")) + " " + esc(h.fee_reference) : ""}</span>
      ${h.fee_status === "pending" ? `<div class="acts2"><input type="text" class="ref" placeholder="${esc(t("admin.fFeeRef"))}"><button class="btn sm" data-fee="1">${esc(t("admin.fFeeSent"))}</button></div>` : ""}</div>`).join("") || `<p class="fine">${esc(t("admin.empty"))}</p>`}`;
  arm($("distBtn"), async () => { const d = await api("/api/admin/pool/distribute", { json: { year: c.next.year, early: !c.next.due } }); toast(t("admin.fDone", { n: d.distribution.bills_count })); adminFund(body); });
  body.querySelectorAll("[data-fee]").forEach((btn) => (btn.onclick = async () => {
    const row = btn.closest(".item");
    try { await api(`/api/admin/distributions/${encodeURIComponent(row.dataset.id)}/fee`, { json: { reference: row.querySelector(".ref").value } }); adminFund(body); } catch (e) { toast(errText(e)); }
  }));
}
async function adminCrypto(body) {
  const { payments } = await api("/api/admin/crypto");
  body.innerHTML = payments.length ? payments.map((p) => `<div class="item"><b>${esc(p.issuer)}</b><b class="r">${esc((p.total_cents / 100).toFixed(2))}</b>
    <span class="full fine" dir="ltr">${esc(p.funding_source)} → ${esc(p.address)}</span><span class="full" dir="ltr" style="overflow-wrap:anywhere">TX ${esc(p.paypal_capture_id)}</span>
    <span class="full fine">${esc(p.payer_email)}</span>
    <div class="acts2"><button class="btn sm" data-c="${esc(p.id)}" data-ok="1">${esc(t("admin.confirm"))}</button><button class="btn sm ghost" data-c="${esc(p.id)}" data-ok="">${esc(t("admin.decline"))}</button></div></div>`).join("")
    : `<p class="fine">${esc(t("admin.empty"))}</p>`;
  body.querySelectorAll("[data-c]").forEach((b) => (b.onclick = async () => { await api(`/api/admin/payments/${encodeURIComponent(b.dataset.c)}/crypto`, { json: { confirm: !!b.dataset.ok } }); adminCrypto(body); }));
}
async function adminUsers(body) {
  const { users } = await api("/api/admin/users?q=" + encodeURIComponent(S.adminQ));
  body.innerHTML = users.length ? users.map((u) => `<div class="item"><b>${esc(u.name)}${u.is_admin ? ` <span class="tag ok">${esc(t("navAdmin"))}</span>` : ""}</b><span class="r tag">${esc(t("role." + u.role))}</span>
    <span class="full fine">${esc(u.email)}${u.phone ? " · " + esc(u.phone) : ""} · ${esc([u.city, u.country].filter(Boolean).join(", "))}</span>
    <span class="full fine">${esc(t("admin.uStats", { b: u.bills, p: usd(u.paid_cents), d: usd(u.donated_cents) }))} · ${esc(fdate(u.created_at, true))}</span></div>`).join("")
    : `<p class="fine">${esc(t("admin.empty"))}</p>`;
  searchBox(body, () => adminUsers(body));
}
async function adminSummary(body) {
  const s = await api("/api/admin/summary");
  const k = [["admin.users", String(s.users)], ["admin.payments", String(s.payments.n)], ["admin.volume", usd(s.payments.total)], ["admin.revenue", usd(s.payments.fees)], ["admin.processing", usd(s.payments.proc)],
    ["admin.fFeesTotal", usd(s.pool.fees_total_cents)], ["admin.fFeesSent", usd(s.pool.fees_sent_cents)], ["admin.fAvailable", usd(s.pool.available_cents)]];
  body.innerHTML = `<div class="kpis">${k.map(([a, v]) => `<div class="kpi"><span>${esc(t(a, { fee: pct(s.pool.fee_rate) }))}</span><strong>${esc(v)}</strong></div>`).join("")}</div>
    <h3 class="sub">${esc(t("admin.goalTitle"))} · ${esc(t("admin.income"))}: ${esc(usd(s.income_cents))}</h3>
    ${(s.milestones || []).map((m) => `<div class="item goal${m.reached ? " done" : ""}"><b>${esc(usd(m.cents))}</b><span class="r tag${m.reached ? " ok" : ""}">${esc(m.reached ? t("admin.goalReached") : t("admin.goalLeft", { v: usd(m.cents - s.income_cents) }))}</span>
      <span class="full">${esc(t("admin.goal_" + m.key))}</span><span class="full bar"><i style="width:${Math.min(100, Math.round((s.income_cents / m.cents) * 100))}%"></i></span></div>`).join("")}
    <div class="list">${Object.entries(s.bills).map(([a, n]) => `<div class="item"><span>${stTag(a)}</span><b class="r">${n}</b></div>`).join("")}</div>`;
}

// ---------- inicio
(async () => {
  try { S.cfg = await api("/api/config"); } catch (e) { S.cfg = { methods: { usd: "PayPal" }, cryptoNetworks: [], donationWallets: {}, billTypes: [], paypalMode: "mock", poolFeeRate: 0.1 }; }
  try { S.user = (await api("/api/me")).user; } catch (e) {}
  if (S.user?.lang && LANGS[S.user.lang]) S.lang = S.user.lang;
  applyLang();
  if (S.user) enterApp(); else showLanding();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
}
