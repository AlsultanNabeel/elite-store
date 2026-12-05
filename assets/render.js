/* Card templates shared by the browser (store.js) and the build (prerender.mjs),
   so the live page and the pre-built page are always identical. */
(function (W) {
  "use strict";

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) { return Number(n || 0).toLocaleString("en-US") + " جنيه"; }
  // One digit style everywhere: 50 → 50 (English digits, even if typed in Arabic)
  function ad(v) { return String(v == null ? "" : v).replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x660); }); }
  function t(v) { return esc(ad(v)); }
  function num(n) { return Number(n || 0).toLocaleString("en-US"); }

  function productUrl(p, prefix) {
    return (prefix || "") + "p/" + encodeURIComponent(p.slug || W.slugify(p.name, p.id)) + "/";
  }

  // Quantity stepper + add button. min = minimum qty, max = stock (null = untracked)
  function buyBox(o) {
    var min = Math.max(1, Number(o.min) || 1);
    var max = typeof o.max === "number" ? o.max : null;
    if (o.out || (max !== null && max < min)) {
      return '<div class="card__actions"><button type="button" class="add" disabled>خلصت الكمية</button></div>';
    }
    return '<div class="card__actions" data-buy data-min="' + min + '" data-max="' + (max === null ? "" : max) + '">' +
      '<span class="stepper">' +
        '<button type="button" data-step="1" aria-label="زيادة"' + (max !== null && min >= max ? " disabled" : "") + ">+</button>" +
        '<span data-q="' + min + '">' + num(min) + "</span>" +
        '<button type="button" data-step="-1" aria-label="تقليل" disabled>−</button>' +
      "</span>" +
      '<button type="button" class="add" data-add="' + esc(o.id) + '" data-type="' + (o.type || "p") + '"' +
        ' data-name="' + esc(o.name) + '" data-price="' + (Number(o.price) || 0) + '"' +
        ' data-unit="' + esc(o.unit || "") + '" data-thumb="' + esc(o.thumb || "") + '"' +
        ' data-emoji="' + esc(o.emoji || "") + '" data-slug="' + esc(o.slug || "") + '"' +
        (o.schedule ? ' data-schedule="' + esc(ad(o.schedule)) + '"' : "") + '>أضف</button>' +
    "</div>";
  }

  /* p.cover = image path relative to the site root (build) or a data URL (live) */
  function cardHtml(p, i, prefix) {
    prefix = prefix || "";
    var url = productUrl(p, prefix);
    var src = p.cover ? (/^data:|^https?:/.test(p.cover) ? p.cover : prefix + p.cover) : "";
    var media = src
      ? '<img src="' + esc(src) + '" alt="' + esc(p.name) + '" width="600" height="600" loading="' + (i < 4 ? "eager" : "lazy") + '" decoding="async">'
      : '<span class="card__empty">' + esc(p.emoji || W.SITE.brand || "") + "</span>";

    var tag = p.stock === "out"
      ? '<span class="card__tag card__tag--out">خلصت الكمية</span>'
      : (p.category ? '<span class="card__tag">' + esc(p.category) + "</span>" : "");
    var sale = Number(p.compareAt) > Number(p.price) && p.stock !== "out"
      ? '<span class="card__tag card__tag--sale">وفّر ' + money(p.compareAt - p.price) + "</span>"
      : "";

    var price = '<span class="price__now">' + money(p.price) + "</span>" +
      (Number(p.compareAt) > Number(p.price) ? '<del class="price__was">' + money(p.compareAt) + "</del>" : "") +
      (p.unit ? '<span class="price__unit">لكل ' + t(p.unit) + "</span>" : "");

    return '<article class="card reveal" data-delay="' + (i % 4) * 60 + '">' +
      '<a class="card__media" href="' + url + '" aria-label="' + esc(p.name) + '">' + media + tag + sale + "</a>" +
      '<div class="card__body">' +
        '<h3 class="card__name"><a href="' + url + '">' + t(p.name) + "</a></h3>" +
        (p.note ? '<div class="card__note">' + t(p.note) + "</div>" : "") +
        (p.schedule ? '<div class="card__sched">🗓 ' + t(p.schedule) + "</div>" : "") +
        (Number(p.minQty) > 1 ? '<div class="card__note">أقل طلب ' + num(p.minQty) + " " + t(p.unit || "") + "</div>" : "") +
        '<div class="card__price">' + price + "</div>" +
        buyBox({ id: p.id, type: "p", name: p.name, price: p.price, unit: p.unit, min: p.minQty,
                 max: typeof p.qty === "number" ? p.qty : null, out: p.stock === "out",
                 thumb: src, emoji: p.emoji, slug: p.slug, schedule: p.schedule }) +
      "</div>" +
    "</article>";
  }

  /* An offer: a set price for one or more products. byId maps product id → product */
  function offerHtml(o, byId, i, prefix) {
    prefix = prefix || "";
    var parts = (o.items || []).map(function (it) {
      var p = byId[it.id];
      return p ? num(it.qty) + " " + ad(p.unit || "") + " " + ad(p.name) : "";
    }).filter(Boolean);
    // Don't repeat what the title already says ("2 كيلو رمان" twice)
    var partsText = parts.join(" + ");
    var titleN = ad(o.title).replace(/\s+/g, " ").trim();
    var showParts = parts.length && partsText.replace(/\s+/g, " ").trim() !== titleN;
    // "Before" = the products' original prices (before their own discount) × quantities
    var worth = (o.items || []).reduce(function (sum, it) {
      var p = byId[it.id];
      if (!p) return sum;
      var base = Number(p.compareAt) > Number(p.price) ? Number(p.compareAt) : Number(p.price);
      return sum + base * (Number(it.qty) || 0);
    }, 0);
    var was = Math.max(worth, Number(o.compareAt) || 0);
    var save = was > Number(o.price) ? was - Number(o.price) : 0;
    var src = o.cover ? (/^data:|^https?:/.test(o.cover) ? o.cover : prefix + o.cover) : "";
    var media = src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : esc(o.emoji || "🎁");
    var ends = o.endsAt
      ? '<div class="offer__ends" data-ends="' + o.endsAt + '">العرض لحد ' +
          new Date(o.endsAt).toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }) + "</div>"
      : "";
    return '<article class="offer reveal" data-delay="' + (i % 3) * 60 + '">' +
      '<div class="offer__media">' + media + (o.badge ? '<span class="offer__badge">' + t(o.badge) + "</span>" : "") + "</div>" +
      '<div class="offer__body">' +
        '<h3 class="offer__title">' + t(o.title) + "</h3>" +
        (showParts ? '<div class="offer__parts">' + esc(partsText) + "</div>" : "") +
        (o.desc && !save ? '<p class="offer__desc">' + t(o.desc) + "</p>" : "") +
        '<div class="offer__price"><span class="price__now">' + money(o.price) + "</span>" +
          "</div>" +
        ends +
        buyBox({ id: o.id, type: "o", name: o.title, price: o.price, unit: "", min: 1,
                 max: typeof o.maxQty === "number" && o.maxQty > 0 ? o.maxQty : null,
                 thumb: src, emoji: o.emoji || "🎁" }) +
      "</div>" +
    "</article>";
  }

  /* Hero mosaic: products marked "featured" (admin), in their order; one big + up to 4 small */
  function heroPick(products) {
    var withImg = products.filter(function (p) { return p.cover && p.stock !== "out"; });
    var feat = withImg.filter(function (p) { return p.featured; });
    return (feat.length ? feat : withImg).slice(0, 5);
  }
  // Background collage behind the hero text: 9 tiles (phone shows 3×3 small, laptop 3×2 big), cycling through the picked products
  function heroHtml(products, prefix) {
    prefix = prefix || "";
    var list = heroPick(products);
    if (!list.length) return "";
    var out = "";
    for (var i = 0; i < 9; i++) {
      var p = list[i % list.length];
      var src = /^data:|^https?:/.test(p.cover) ? p.cover : prefix + p.cover;
      out += '<div class="hero__tile"><img src="' + esc(src) + '" alt=""' + (i < 3 ? "" : ' loading="lazy"') + "></div>";
    }
    return out;
  }

  W.render = { heroHtml: heroHtml, esc: esc, ad: ad, t: t, money: money, num: num, productUrl: productUrl, buyBox: buyBox, cardHtml: cardHtml, offerHtml: offerHtml };
})(typeof window !== "undefined" ? window : globalThis);
