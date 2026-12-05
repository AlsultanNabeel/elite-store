/* Home page catalog + offers — live from Firestore, on top of the pre-built copy */
(function () {
  "use strict";

  var grid = document.getElementById("grid");
  var filtersEl = document.getElementById("filters");
  var offersSec = document.getElementById("offers");
  var offersGrid = document.getElementById("offersGrid");
  var salesGrid = document.getElementById("salesGrid");
  if (!grid) return;

  var R = window.render;
  var ALL = "الكل";
  var products = [];
  var offers = [];
  var active = ALL;
  var gotProducts = false, gotOffers = false;
  var lastKey = "", offersRev = 0;

  function ms(t) { return t && t.toMillis ? t.toMillis() : (typeof t === "number" ? t : 0); }

  function normProduct(doc) {
    var d = doc.data() || {};
    return {
      id: doc.id,
      name: d.name || "",
      price: Number(d.price) || 0,
      compareAt: Number(d.compareAt) || 0,
      unit: d.unit || "",
      minQty: Math.max(1, Number(d.minQty) || 1),
      note: d.note || "",
      schedule: d.schedule || "",
      emoji: d.emoji || "",
      category: (d.category || "").trim(),
      stock: d.stock === "out" ? "out" : "in",
      qty: typeof d.qty === "number" ? d.qty : null,
      cover: d.thumb || "",
      slug: (d.slug || "").trim(),
      order: typeof d.order === "number" ? d.order : 9999,
      featured: d.featured === true,
      createdAt: ms(d.createdAt),
      updatedAt: ms(d.updatedAt)
    };
  }

  function normOffer(doc) {
    var d = doc.data() || {};
    return {
      id: doc.id,
      title: d.title || "",
      desc: d.desc || "",
      badge: d.badge || "",
      price: Number(d.price) || 0,
      compareAt: Number(d.compareAt) || 0,
      items: Array.isArray(d.items) ? d.items : [],
      cover: d.thumb || "",
      emoji: d.emoji || "",
      maxQty: typeof d.maxQty === "number" ? d.maxQty : null,
      startsAt: ms(d.startsAt) || null,
      endsAt: ms(d.endsAt) || null,
      published: d.published !== false,
      order: typeof d.order === "number" ? d.order : 9999
    };
  }

  function byOrder(a, b) { return a.order !== b.order ? a.order - b.order : (b.createdAt || 0) - (a.createdAt || 0); }

  function signature(list) {
    return list.map(function (p) { return p.id + ":" + (p.updatedAt || p.createdAt); }).join(",");
  }

  /* ---------- hero mosaic ---------- */

  var heroEl = document.getElementById("heroGrid");
  var heroKey = "";
  function renderHero() {
    if (!heroEl) return;
    var html = R.heroHtml(products, "");
    if (!html || html === heroKey) return;
    heroKey = html;
    heroEl.innerHTML = '<div class="hero__grid">' + html + "</div>";
  }

  /* ---------- catalog ---------- */

  function visible() {
    return products.filter(function (p) { return active === ALL || p.category === active; });
  }

  function renderGrid() {
    var list = visible();
    grid.innerHTML = list.length
      ? list.map(function (p, i) { return R.cardHtml(p, i, ""); }).join("")
      : '<p class="state">' + (products.length ? "مفيش منتجات في القسم ده حاليًا." : "المنتجات جاية قريب.") + "</p>";
    observeReveal(grid);
  }

  function renderFilters() {
    if (!filtersEl) return;
    var cats = [];
    products.forEach(function (p) { if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category); });
    if (cats.length < 2) { filtersEl.innerHTML = ""; return; }
    filtersEl.innerHTML = [ALL].concat(cats).map(function (c) {
      return '<button type="button" aria-pressed="' + (c === active) + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>";
    }).join("");
  }

  if (filtersEl) {
    filtersEl.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-cat]");
      if (!btn) return;
      active = btn.dataset.cat;
      renderFilters();
      renderGrid();
    });
  }

  /* ---------- offers (time windows checked here; rules check them again) ---------- */

  function renderOffers() {
    if (!offersSec || !gotProducts || !gotOffers) return;
    var byId = {};
    products.forEach(function (p) { byId[p.id] = p; });
    var now = Date.now();
    var live = offers.filter(function (o) { return offerLive(o, now); }).sort(byOrder);
    var sales = products.filter(function (p) { return p.compareAt > p.price && p.stock !== "out"; });

    // The minute timer must not reset quantities the customer is choosing
    var key = live.map(function (o) { return o.id; }).join(",") + "|" + signature(products) + "|" + offersRev;
    if (key === lastKey) return;
    lastKey = key;

    offersGrid.innerHTML = live.map(function (o, i) { return R.offerHtml(o, byId, i, ""); }).join("");
    offersGrid.hidden = !live.length;
    if (salesGrid) {
      salesGrid.innerHTML = sales.map(function (p, i) { return R.cardHtml(p, i, ""); }).join("");
      salesGrid.hidden = !sales.length;
    }
    offersSec.hidden = !live.length && !sales.length;
    document.querySelectorAll("[data-offers-link]").forEach(function (a) { a.hidden = offersSec.hidden; });
    observeReveal(offersSec);
  }

  /* ---------- database ---------- */

  function fail(message) {
    if (grid.dataset.sig) return;
    grid.innerHTML = '<p class="state">تعذّر تحميل المنتجات — حدّث الصفحة.<br><small>' + esc(message || "") + "</small></p>";
  }

  try {
    firebase.initializeApp(window.firebaseConfig);
    var db = firebase.firestore();

    db.collection(SITE.col.products).where("published", "==", true).onSnapshot(function (snap) {
      products = snap.docs.map(normProduct).sort(byOrder);
      gotProducts = true;
      renderHero();
      renderFilters();
      if (!(grid.dataset.sig && grid.dataset.sig === signature(products) && active === ALL)) renderGrid();
      else observeReveal(grid);
      renderOffers();
    }, function (err) { fail(err && err.message); });

    db.collection(SITE.col.offers).where("published", "==", true).onSnapshot(function (snap) {
      offers = snap.docs.map(normOffer);
      offersRev++;
      gotOffers = true;
      renderOffers();
    }, function () { gotOffers = true; offers = []; renderOffers(); });

    // An offer may start or end while the page is open
    setInterval(renderOffers, 60 * 1000);
  } catch (err) {
    fail(err && err.message);
  }
})();
