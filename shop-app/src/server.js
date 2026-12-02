// Mecenas Shop — servidor (app independiente de Mecenas)
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieSession = require("cookie-session");
const multer = require("multer");
const C = require("./config");
const shop = require("./shop");

const app = express();
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://www.paypal.com", "https://*.paypal.com", "https://*.paypalobjects.com"],
      frameSrc: ["https://*.paypal.com", "https://www.paypal.com"],
      connectSrc: ["'self'", "https://*.paypal.com", "https://*.paypalobjects.com"],
      imgSrc: ["'self'", "data:", "blob:", "https://*.paypal.com", "https://*.paypalobjects.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
    },
  },
}));
app.use(express.json({ limit: "200kb" }));
app.use(cookieSession({ name: "ms_sess", secret: C.SESSION_SECRET, sameSite: "lax", httpOnly: true, secure: C.NODE_ENV === "production", maxAge: 7 * 24 * 3600 * 1000 }));

const fail = (res, code, status = 400) => res.status(status).json({ error: code });
const isAdmin = (req) => !!(req.session?.admin && C.ADMIN_EMAIL && req.session.admin === C.ADMIN_EMAIL);
const admin = (req, res, next) => (isAdmin(req) ? next() : fail(res, "forbidden", 403));
const upload = multer({
  storage: multer.diskStorage({
    destination: path.join(C.DATA_DIR, "uploads"),
    filename: (req, f, cb) => cb(null, crypto.randomUUID() + (path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "") || "")),
  }),
  limits: { fileSize: C.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, f, cb) => cb(null, ["image/jpeg", "image/png", "image/webp"].includes(f.mimetype)),
});

// ---------- administrador (correo y contraseña definidos en Render)
const same = (a, b) => { const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const loginLimit = rateLimit({ windowMs: 15 * 60000, limit: 10, standardHeaders: true, legacyHeaders: false });
app.post("/api/admin/login", loginLimit, (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase(), pass = String(req.body?.password || "");
  if (!C.ADMIN_EMAIL || C.ADMIN_PASSWORD.length < 10) return fail(res, "admin_not_configured", 503);
  if (!same(email, C.ADMIN_EMAIL) || !same(pass, C.ADMIN_PASSWORD)) return fail(res, "bad_login", 401);
  req.session.admin = C.ADMIN_EMAIL;
  res.json({ admin: true });
});
app.post("/api/admin/logout", (req, res) => { req.session = null; res.json({ ok: true }); });
app.get("/api/me", (req, res) => res.json({ admin: isAdmin(req) }));

// ---------- tienda
shop.seed();
shop.mount(app, { fail, isAdmin, admin, upload });

// ---------- páginas
const pageUrl = (req) => `${req.protocol}://${req.get("host")}`;
app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: ${pageUrl(req)}/sitemap.xml\n`));
app.get("/sitemap.xml", (req, res) => res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${pageUrl(req)}/</loc></url>${shop.slugs().map((s) => `<url><loc>${pageUrl(req)}/p/${s}</loc></url>`).join("")}<url><loc>${pageUrl(req)}/terms</loc></url></urlset>`));
app.get("/terms", (req, res) => {
  const op = C.OPERATOR_NAME.replace(/[<>&"]/g, ""), mail = C.CONTACT_EMAIL.replace(/[<>&"]/g, "");
  res.setHeader("Cache-Control", "no-cache");
  res.type("html").send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Terms, shipping and returns · Mecenas Shop</title><link rel="stylesheet" href="/base.css"></head>
<body><main style="max-width:760px;margin:0 auto;padding:24px 16px 60px"><p><a href="/">← Mecenas Shop</a></p><h1>Terms, shipping, returns and privacy</h1><p class="fine">Last updated: ${new Date().toISOString().slice(0, 10)} · Beta</p>
<h2>Who we are</h2><p>Mecenas Shop is operated by ${op}.${mail ? ` Contact: <a href="mailto:${mail}">${mail}</a>.` : ""}</p>
<h2>Orders and prices</h2><p>Prices are in US dollars. The total you see before paying includes shipping. We may cancel and fully refund an order if an item becomes unavailable.</p>
<h2>Shipping</h2><p>We ship to addresses in the United States and Puerto Rico. Shipping is a flat fee shown at checkout and free above the amount shown. We email tracking when your order ships.</p>
<h2>Returns</h2><p>You can return unopened items within 30 days of delivery for a refund of the item price. Food, drinks and personal care items can only be returned if unopened and sealed. Contact us with your order code to start a return.</p>
<h2>Privacy</h2><p>We store your name, email, phone (optional), shipping address and order details to deliver your order and provide support. Payments are processed by PayPal; we never see your card details. We do not sell your data.</p>
</main></body></html>`);
});
app.use(express.static(path.join(__dirname, "..", "public"), {
  setHeaders: (res, p) => res.setHeader("Cache-Control", /\.(html|js|css)$/.test(p) ? "no-cache" : "public, max-age=86400"),
  index: false,
}));
app.use("/api", (req, res) => fail(res, "not_found", 404));
app.use((req, res) => { res.setHeader("Cache-Control", "no-cache"); res.sendFile(path.join(__dirname, "..", "public", "index.html")); });

if (require.main === module) app.listen(C.PORT, () => console.log(`Mecenas Shop en http://localhost:${C.PORT} (PayPal: ${C.PAYPAL_MODE})`));
module.exports = app;
