# طيبات الدار (Tayebat Al Dar) — online store

Whole-grain bread, avocado and fresh fruit, delivered in 6th of October City.
Static site on GitHub Pages; data on Firebase (Firestore + Auth). Everything is free tier.

- Store: https://alsultannabeel.github.io/tayebat-aldar/
- Admin: https://alsultannabeel.github.io/tayebat-aldar/admin.html (same admin account as the Ezoo store)

## How it works

- **Live:** the store reads products, offers and settings from Firestore, so anything saved in the admin panel shows up immediately.
- **Build (SEO):** `.github/workflows/prerender.yml` runs `scripts/prerender.mjs` every hour. It writes a real page per product under `p/<slug>/`, JPG images under `assets/products/`, the product cards inside `index.html` (between the `BUILD:PRODUCTS` markers), and `sitemap.xml`. Run it right away from Actions → *Build product pages* → Run workflow.
- **New product, page not built yet:** `404.html` renders it straight from Firestore.

## Data (collections in the shared `sultana-d9299` project)

| Collection | What |
|---|---|
| `elite_products` | name, price, unit (كيلو/رغيف…), minQty, compareAt (discount), note, emoji, category, qty (optional stock), published, thumb + `assets` subcollection with full images |
| `elite_offers` | title, badge, price, items `[{id, qty}]`, compareAt, startsAt/endsAt (optional), maxQty, published |
| `elite_settings/store` | all site texts, WhatsApp, payment, delivery areas (`shippingRates` text + `shippingMap`), free-delivery threshold, daily strip `tips [{date, text}]`, `faq [{q, a}]` |
| `elite_orders` | items `[{type p/o, id, name, price, qty, unit}]`, totals, area, address, payment (cod/vodafone), status, tracking (note to the customer) |

Order statuses: new → confirmed → shipped → delivered (or cancelled). Stock goes down on confirm (offers are expanded into their products) and comes back on cancel.

## Firestore rules

`firestore.rules` holds the rules for **all three stores** on this Firebase project (Ezoo, سَكَن, طيبات الدار). Firebase keeps one rules file per project, so always publish this copy: Firebase Console → Firestore Database → Rules → paste → Publish. Publishing the older copy from the Ezoo or sakan repo removes طيبات الدار's rules.

The rules check every order: each line's price matches the database, offers are live and within maxQty, products respect minQty and aren't out of stock, the delivery fee matches the area, and the totals add up.

## Files

- `site-config.js` — identity, collection names, shared helpers (also used by the build)
- `assets/render.js` — product/offer card markup, shared by the browser and the build
- `assets/common.js` — settings, WhatsApp links, daily strip, FAQ, delivery areas
- `assets/cart.js`, `checkout.js`, `store.js`, `product.js` — store
- `assets/admin.js`, `offers-admin.js`, `orders.js` — admin panel
- `scripts/brand-assets.py` — rebuilds `logo.png`, `favicon.png`, `og-cover.jpg` from `assets/brand/logo-source.jpg`
