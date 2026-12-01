{
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { lang: "en", user: null, cfg: null, view: "feed", feed: [], skipped: [], adminTab: "pending_review", method: "usd", paying: null };
const TYPES = ["Electricity", "Water", "Internet", "Tuition", "Rent", "Health"];

// ---------- idioma
try { S.lang = localStorage.getItem("lang") || ((navigator.language || "").startsWith("ar") ? "ar" : "en"); } catch (e) {}
const L = () => window.I18N[S.lang];
const t = (k, vars) => {
  let s = k.split(".").reduce((o, p) => (o ? o[p] : undefined), L()) ?? k;
  if (vars) for (const [a, b] of Object.entries(vars)) s = s.replaceAll(`{${a}}`, b);
  return s;
};
const loc = () => (S.lang === "ar" ? "ar-SA-u-nu-latn" : "en-US");
const usd = (c) => "US$" + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sar = (c) => t("approxSar", { v: ((c / 100) * (S.cfg?.usdToSar || 3.75)).toLocaleString("en-US", { maximumFractionDigits: 0 }) });
const fdate = (s) => new Date(s + "T12:00:00").toLocaleDateString(loc(), { day: "numeric", month: "short" });
const typeName = (k) => L().types[k] || k;

function applyLang() {
  document.documentElement.lang = S.lang;
  document.documentElement.dir = L().dir;
  document.title = t("appName");
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  $("langBtn").textContent = t("langSwitch");
  $("pType").innerHTML = TYPES.map((k) => `<option value="${k}">${esc(typeName(k))}</option>`).join("");
  renderAuthMode();
  if (S.user) { renderNav(); renderView(); }
  if (S.paying && $("sheet").classList.contains("on") && !S.paying.payment) drawSheet();
}
$("langBtn").onclick = () => { S.lang = S.lang === "en" ? "ar" : "en"; try { localStorage.setItem("lang", S.lang); } catch (e) {} applyLang(); };

// ---------- API
async function api(path, opts = {}) {
  const o = { credentials: "same-origin", ...opts };
  if (o.json) { o.body = JSON.stringify(o.json); o.headers = { "Content-Type": "application/json" }; o.method = o.method || "POST"; delete o.json; }
  const r = await fetch(path, o);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "generic"); e.code = d.error || "generic"; throw e; }
  return d;
}
const errText = (e) => L().err[e.code] || L().err.generic;
function toast(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 3200); }

// ---------- acceso
let regMode = false;
function renderAuthMode() {
  document.querySelectorAll(".reg").forEach((el) => (el.hidden = !regMode));
  $("aSubmit").textContent = t(regMode ? "register" : "login");
  $("aSwitchTxt").textContent = t(regMode ? "haveAccount" : "noAccount");
  $("aSwitch").textContent = t(regMode ? "login" : "register");
  $("aPass").autocomplete = regMode ? "new-password" : "current-password";
}
$("aSwitch").onclick = () => { regMode = !regMode; $("aErr").hidden = true; renderAuthMode(); };
$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = { email: $("aEmail").value, password: $("aPass").value };
  if (regMode) Object.assign(body, { name: $("aName").value, city: $("aCity").value });
  try {
    const d = await api(regMode ? "/api/auth/register" : "/api/auth/login", { json: body });
    S.user = d.user; enterApp();
  } catch (err) { $("aErr").hidden = false; $("aErr").textContent = errText(err); }
});
$("logoutBtn").onclick = async () => { await api("/api/auth/logout", { json: {} }).catch(() => {}); S.user = null; showAuth(); };

function showAuth() { $("authForm").reset(); $("aErr").hidden = true; $("authView").hidden = false; $("appView").hidden = true; $("logoutBtn").hidden = true; }
function enterApp() { $("authView").hidden = true; $("appView").hidden = false; $("logoutBtn").hidden = false; renderNav(); go("feed"); }

// ---------- navegación
function renderNav() {
  const items = [["feed", "navFeed"], ["post", "navPost"], ["pay", "navPayments"]];
  if (S.user?.is_admin) items.push(["admin", "navAdmin"]);
  $("nav").innerHTML = items.map(([v, k]) => `<button data-v="${v}" aria-selected="${S.view === v}">${esc(t(k))}</button>`).join("");
  $("nav").querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.v)));
}
function go(v) { S.view = v; renderNav(); renderView(); }
function renderView() {
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("on", el.id === "v-" + S.view));
  $("vtitle").textContent = t({ feed: "feedTitle", post: "postTitle", pay: "myPayments", admin: "navAdmin" }[S.view]);
  $("left").hidden = S.view !== "feed";
  if (S.view === "feed") loadFeed();
  if (S.view === "post") loadMine();
  if (S.view === "pay") loadPayments();
  if (S.view === "admin") loadAdmin();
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
  return `<div class="inv">${sample}</div>
    <div class="who"><div><h2><bdi>${esc(b.name)}</bdi></h2><p><bdi>${esc(b.city)}</bdi> · ${esc(typeName(b.type))} · <bdi>${esc(b.issuer)}</bdi></p></div>
    <div class="amt">${esc(usd(b.amount_cents))}<small>${esc(t("dueOn", { d: fdate(b.due_date) }))}</small></div></div>
    ${b.message ? `<p class="msg" dir="auto">${esc(b.message)}</p>` : ""}
    <ul class="checks"><li>${tick}${esc(t("chkIssuer"))}</li><li>${tick}${esc(t("chkHolder"))}</li><li>${tick}${esc(t("chkAmount"))}</li><li>${tick}${esc(t("chkDirect"))}</li></ul>
    <span class="stamp pay">${esc(t("pay"))}</span><span class="stamp skip">${esc(t("skip"))}</span>`;
}
async function loadFeed() {
  try { S.feed = (await api("/api/feed")).bills; } catch (e) { if (e.code === "auth_required") return showAuth(); S.feed = []; }
  S.feed = S.feed.filter((b) => !S.skipped.includes(b.id)).concat(S.feed.filter((b) => S.skipped.includes(b.id)));
  renderDeck();
}
function renderDeck() {
  const deck = $("deck"), top2 = S.feed.slice(0, 2);
  $("left").textContent = t("pending", { n: S.feed.length });
  if (!top2.length) {
    deck.innerHTML = `<div class="empty"><b>${esc(t("emptyFeed"))}</b><span>${esc(t("emptyFeedSub"))}</span></div>`;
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

// PayPal: modo simulado o botones reales del SDK
let sdkPromise = null;
function loadSdk() {
  if (sdkPromise) return sdkPromise;
  const locale = S.lang === "ar" ? "ar_SA" : "en_US";
  const extra = S.cfg.paypalSdkParams ? "&" + S.cfg.paypalSdkParams : "";
  sdkPromise = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(S.cfg.paypalClientId)}&currency=USD&intent=capture&locale=${locale}${extra}`;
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
      onError: () => { $("payErr").hidden = false; $("payErr").textContent = L().err.paypal_error; },
    }).render("#ppbox");
  }).catch(() => { $("payErr").hidden = false; $("payErr").textContent = L().err.paypal_error; });
}

// Cripto: transferencia directa a la billetera de la plataforma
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
  if ($("pFile").files[0]) fd.append("file", $("pFile").files[0]);
  try {
    await api("/api/bills", { method: "POST", body: fd });
    e.target.reset(); $("pPrev").textContent = t("samplePreview"); $("pErr").hidden = true;
    toast(t("billSent")); loadMine();
  } catch (err) { $("pErr").hidden = false; $("pErr").textContent = errText(err); }
});
const stTag = (s) => `<span class="tag${["verified", "paid_to_issuer", "captured", "funded"].includes(s) ? " ok" : s === "rejected" ? " bad" : ""}">${esc(L().st[s] || s)}</span>`;
async function loadMine() {
  const { bills } = await api("/api/bills/mine");
  $("mine").innerHTML = bills.length ? bills.map((b) => `<div class="item"><b>${esc(b.issuer)} · ${esc(typeName(b.bill_type))}</b><b class="r">${esc(usd(b.amount_cents))}</b>
    <span dir="ltr">${esc(b.account_ref)}</span><span class="r">${stTag(b.status)}</span>
    ${b.review_notes ? `<span class="full fine">${esc(b.review_notes)}</span>` : ""}${b.issuer_payment_ref ? `<span class="full fine">${esc(t("ref"))} ${esc(b.issuer_payment_ref)}</span>` : ""}</div>`).join("")
    : `<p class="fine">${esc(t("noBills"))}</p>`;
}

// ---------- mis pagos
async function loadPayments() {
  const { payments } = await api("/api/payments/mine");
  const done = payments.filter((p) => p.status === "captured");
  const sum = (k) => done.reduce((a, p) => a + p[k], 0);
  $("myKpis").innerHTML = [["billsPaid", String(done.length)], ["toIssuers", usd(sum("bill_cents"))], ["totalPaid", usd(sum("total_cents"))]]
    .map(([k, v]) => `<div class="kpi"><span>${esc(t(k))}</span><strong>${esc(v)}</strong></div>`).join("");
  $("hist").innerHTML = payments.length ? payments.map((p) => `<div class="item"><b>${esc(p.owner_name)} · ${esc(p.issuer)}</b><b class="r">${esc(usd(p.total_cents))}</b>
    <span>${esc(typeName(p.bill_type))} · ${esc(t(p.method === "usd" ? "methodUsd" : "methodCrypto"))}</span><span class="r">${stTag(p.status === "captured" ? p.bill_status : p.status)}</span>
    <span class="fine" style="margin:0">${esc(t("rowBill"))}: ${esc(usd(p.bill_cents))} · ${esc(t("rowService"))}: ${esc(usd(p.service_cents))}</span></div>`).join("")
    : `<p class="fine">${esc(t("noPayments"))}</p>`;
}

// ---------- administración
const ATABS = [["pending_review", "review"], ["crypto", "crypto"], ["funded", "funded"], ["summary", "summary"]];
async function loadAdmin() {
  $("aTabs").innerHTML = ATABS.map(([k, l]) => `<button data-k="${k}" aria-selected="${S.adminTab === k}">${esc(t("admin." + l))}</button>`).join("");
  $("aTabs").querySelectorAll("button").forEach((b) => (b.onclick = () => { S.adminTab = b.dataset.k; loadAdmin(); }));
  const body = $("aBody"), A = L().admin;
  if (S.adminTab === "summary") {
    const s = await api("/api/admin/summary");
    const net = s.payments.fees;
    body.innerHTML = `<div class="kpis">${[[A.payments, String(s.payments.n)], [A.volume, usd(s.payments.total)], [A.revenue, usd(s.payments.fees)], [A.processing, usd(s.payments.proc)], [A.net, usd(net)]]
      .map(([k, v]) => `<div class="kpi"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("")}</div>
      <div class="list">${Object.entries(s.bills).map(([k, n]) => `<div class="item"><span>${stTag(k)}</span><b class="r">${n}</b></div>`).join("")}</div>`;
    return;
  }
  if (S.adminTab === "crypto") {
    const { payments } = await api("/api/admin/crypto");
    body.innerHTML = payments.length ? payments.map((p) => `<div class="item"><b>${esc(p.issuer)}</b><b class="r">${esc((p.total_cents / 100).toFixed(2))}</b>
      <span class="full fine" dir="ltr">${esc(p.funding_source)} → ${esc(p.address)}</span><span class="full" dir="ltr" style="overflow-wrap:anywhere">TX ${esc(p.paypal_capture_id)}</span>
      <span class="full fine">${esc(p.payer_email)}</span>
      <div class="acts2"><button class="btn sm" data-c="${esc(p.id)}" data-ok="1">${esc(A.confirm)}</button><button class="btn sm ghost" data-c="${esc(p.id)}" data-ok="">${esc(A.decline)}</button></div></div>`).join("")
      : `<p class="fine">${esc(A.empty)}</p>`;
    body.querySelectorAll("[data-c]").forEach((b) => (b.onclick = async () => { await api(`/api/admin/payments/${encodeURIComponent(b.dataset.c)}/crypto`, { json: { confirm: !!b.dataset.ok } }); loadAdmin(); }));
    return;
  }
  const { bills } = await api("/api/admin/bills?status=" + S.adminTab);
  if (!bills.length) { body.innerHTML = `<p class="fine">${esc(A.empty)}</p>`; return; }
  body.innerHTML = bills.map((b) => `<div class="item" data-id="${esc(b.id)}"><b>${esc(b.owner_name)} · ${esc(b.issuer)}</b><b class="r">${esc(usd(b.amount_cents))}</b>
    <span>${esc(typeName(b.bill_type))} · <span dir="ltr">${esc(b.account_ref)}</span></span><span class="r">${esc(b.due_date)}</span>
    <span class="full fine">${esc(b.owner_email)} · ${esc(b.owner_city)}</span>${b.message ? `<span class="full">${esc(b.message)}</span>` : ""}
    <div class="acts2"><a class="btn sm ghost" href="/api/bills/${encodeURIComponent(b.id)}/file" target="_blank" rel="noopener">${esc(A.viewFile)}</a></div>
    ${S.adminTab === "pending_review" ? `<label class="full tog"><input type="checkbox" class="useS" checked> ${esc(A.useSample)}</label>
      <label class="full fld"><span>${esc(A.uploadSample)}</span><input type="file" class="sFile" accept="image/*"></label>
      <div class="acts2"><input type="text" class="notes" placeholder="${esc(A.notes)}"><button class="btn sm" data-act="ok">${esc(A.approve)}</button><button class="btn sm ghost" data-act="no">${esc(A.reject)}</button></div>`
    : `<div class="acts2"><input type="text" class="ref" placeholder="${esc(A.issuerRef)}"><button class="btn sm" data-act="paid">${esc(A.markPaid)}</button></div>`}</div>`).join("");
  body.querySelectorAll(".item").forEach((row) => {
    const id = encodeURIComponent(row.dataset.id);
    row.querySelectorAll("[data-act]").forEach((btn) => (btn.onclick = async () => {
      try {
        if (btn.dataset.act === "paid") await api(`/api/admin/bills/${id}/paid`, { json: { reference: row.querySelector(".ref").value } });
        else {
          const f = row.querySelector(".sFile").files[0];
          if (f && btn.dataset.act === "ok") { const fd = new FormData(); fd.append("file", f); await api(`/api/admin/bills/${id}/sample`, { method: "POST", body: fd }); }
          await api(`/api/admin/bills/${id}/review`, { json: { approve: btn.dataset.act === "ok", notes: row.querySelector(".notes").value, useOriginalAsSample: !f && row.querySelector(".useS").checked } });
        }
        loadAdmin();
      } catch (err) { toast(errText(err)); }
    }));
  });
}

// ---------- inicio
(async () => {
  applyLang();
  try { S.cfg = await api("/api/config"); S.user = (await api("/api/me")).user; } catch (e) { S.cfg = S.cfg || { methods: { usd: "PayPal" }, cryptoNetworks: [], paypalMode: "mock" }; }
  if (S.user) enterApp(); else showAuth();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
}
