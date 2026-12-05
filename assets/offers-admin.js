/* Admin: offers (fixed price for one or more products, optional time window) */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var A = window.ADMIN;
  var db = A.db;
  var COL = db.collection(SITE.col.offers);
  var TS = firebase.firestore.Timestamp;
  var setMsg = A.setMsgOf("offMsg");

  var offers = [];
  var editingId = null;
  var parts = [];      // [{ id, qty }]
  var shot = "";       // data URL

  function ms(t) { return t && t.toMillis ? t.toMillis() : null; }

  function normalize(doc) {
    var d = doc.data() || {};
    return {
      id: doc.id,
      title: d.title || "",
      badge: d.badge || "",
      desc: d.desc || "",
      price: Number(d.price) || 0,
      compareAt: Number(d.compareAt) || 0,
      items: Array.isArray(d.items) ? d.items : [],
      thumb: d.thumb || "",
      emoji: d.emoji || "",
      maxQty: typeof d.maxQty === "number" ? d.maxQty : null,
      startsAt: ms(d.startsAt),
      endsAt: ms(d.endsAt),
      published: d.published !== false,
      order: typeof d.order === "number" ? d.order : 9999
    };
  }

  function state(o) {
    var now = Date.now();
    if (!o.published) return "hidden";
    if (o.startsAt && now < o.startsAt) return "soon";
    if (o.endsAt && now >= o.endsAt) return "ended";
    return "live";
  }
  var STATE = {
    live: ['<span class="badge badge--live">شغال</span>'],
    soon: ['<span class="badge badge--ship">لسه ما بدأش</span>'],
    ended: ['<span class="badge badge--out">انتهى</span>'],
    hidden: ['<span class="badge badge--hidden">مخفي</span>']
  };

  function product(id) { return A.products().find(function (p) { return p.id === id; }); }

  function partsText(items) {
    return items.map(function (it) {
      var p = product(it.id);
      return p ? it.qty + " " + p.unit + " " + p.name : "(منتج اتحذف)";
    }).join(" + ");
  }

  function when(t) {
    return new Date(t).toLocaleString("ar-EG-u-nu-latn", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }

  function renderList() {
    var f = $("offFilter").value;
    var list = offers.filter(function (o) { return !f || state(o) === f; })
      .sort(function (a, b) { return a.order - b.order; });
    if (!list.length) {
      $("offList").innerHTML = '<div class="empty">' + (offers.length ? "مفيش عروض هنا." : "لسه مفيش عروض — اضغط «+ عرض جديد».") + "</div>";
      return;
    }
    $("offList").innerHTML = '<div class="rows">' + list.map(function (o) {
      var sub = STATE[state(o)][0];
      if (o.items.length) sub += ' <span class="badge">' + esc(partsText(o.items)) + "</span>";
      if (o.endsAt) sub += ' <span class="row__time">لحد ' + esc(when(o.endsAt)) + "</span>";
      if (o.startsAt && state(o) === "soon") sub += ' <span class="row__time">يبدأ ' + esc(when(o.startsAt)) + "</span>";
      var thumb = o.thumb ? '<img class="row__thumb" src="' + esc(o.thumb) + '" alt="">' : '<div class="row__thumb">' + esc(o.emoji || "🎁") + "</div>";
      return '<div class="row">' + thumb +
        '<div class="row__main"><div class="row__name">' + esc(o.title) + '</div><div class="row__sub">' + sub + "</div></div>" +
        '<div class="row__price">' + esc(formatPrice(o.price)) + "</div>" +
        '<div class="row__acts">' +
          '<button class="abtn abtn--quiet" data-otoggle="' + o.id + '">' + (o.published ? "إخفاء" : "إظهار") + "</button>" +
          '<button class="abtn abtn--quiet" data-ocopy="' + o.id + '">نسخة</button>' +
          '<button class="abtn abtn--quiet" data-oedit="' + o.id + '">تعديل</button>' +
          '<button class="abtn abtn--danger" data-odel="' + o.id + '">حذف</button>' +
        "</div></div>";
    }).join("") + "</div>";
  }

  $("offFilter").addEventListener("input", renderList);
  document.addEventListener("admin:products", function () { renderList(); fillProducts(); });

  var on = false;
  firebase.auth().onAuthStateChanged(function (user) {
    if (!user || on) return;
    on = true;
    COL.onSnapshot(function (snap) {
      offers = snap.docs.map(normalize);
      window.ADMIN.offers = offers;
      renderList();
      document.dispatchEvent(new CustomEvent("admin:offers"));
    }, function (err) {
      $("offList").innerHTML = '<div class="empty">تعذّر تحميل العروض: ' + esc(err.message) + "</div>";
    });
    setInterval(renderList, 60 * 1000);
  });

  $("offList").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var d = b.dataset;
    if (d.oedit) openSheet(d.oedit, false);
    else if (d.ocopy) openSheet(d.ocopy, true);
    else if (d.otoggle) {
      var o = offers.find(function (x) { return x.id === d.otoggle; });
      if (o) COL.doc(o.id).update({ published: !o.published, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    } else if (d.odel) {
      var t = offers.find(function (x) { return x.id === d.odel; });
      if (confirm("حذف العرض «" + (t ? t.title : "") + "»؟")) COL.doc(d.odel).delete().catch(function (err) { alert(err.message); });
    }
  });

  /* ---------------- form ---------------- */

  function fillProducts() {
    $("oProduct").innerHTML = '<option value="">— اختار منتج —</option>' + A.products().map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.name) + " — " + esc(formatPrice(p.price)) + " / " + esc(p.unit) + "</option>";
    }).join("");
  }

  function worth() {
    return parts.reduce(function (t, it) {
      var p = product(it.id);
      return t + (p ? (p.compareAt > p.price ? p.compareAt : p.price) * it.qty : 0);
    }, 0);
  }

  function renderParts() {
    $("oItems").innerHTML = parts.length ? parts.map(function (it, i) {
      var p = product(it.id);
      return '<div class="mitem"><span>' + esc(p ? p.name : "منتج اتحذف") + " × " + it.qty + " " + esc(p ? p.unit : "") + "</span>" +
        "<b>" + esc(formatPrice(p ? p.price * it.qty : 0)) + "</b>" +
        '<button type="button" data-prm="' + i + '" aria-label="حذف">✕</button></div>';
    }).join("") : '<div class="mitems__empty">مفيش منتجات في العرض.</div>';
    var w = worth();
    var price = Number($("oPrice").value) || 0;
    $("oWorth").textContent = w
      ? "سعرهم من غير العرض " + formatPrice(w) + (price && price < w ? " — الزبون بيوفّر " + formatPrice(w - price) : "")
      : "";
  }

  $("oItems").addEventListener("click", function (e) {
    var b = e.target.closest("[data-prm]");
    if (b) { parts.splice(Number(b.dataset.prm), 1); renderParts(); }
  });
  $("oPrice").addEventListener("input", renderParts);

  $("oAdd").addEventListener("click", function () {
    var id = $("oProduct").value;
    if (!id) return;
    var qty = Math.max(1, Math.round(Number($("oQty").value)) || 1);
    var found = parts.find(function (x) { return x.id === id; });
    if (found) found.qty += qty; else parts.push({ id: id, qty: qty });
    $("oQty").value = 1;
    // Suggest a title the first time
    if (!$("oTitle").value && parts.length === 1) {
      var p = product(id);
      if (p) $("oTitle").value = qty + " " + p.unit + " " + p.name;
    }
    renderParts();
  });

  function renderShot() {
    $("oShots").innerHTML = shot ? '<div class="shot"><img src="' + esc(shot) + '" alt=""><button type="button" data-srm aria-label="حذف">✕</button></div>' : "";
    $("oDrop").style.display = shot ? "none" : "block";
  }
  $("oShots").addEventListener("click", function (e) { if (e.target.closest("[data-srm]")) { shot = ""; renderShot(); } });
  $("oDrop").addEventListener("click", function () { $("oFile").click(); });
  $("oFile").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    A.readFile(f).then(function (src) { return A.compress(src, 520, 0.65); })
      .then(function (d) { shot = d; renderShot(); })
      .catch(function (err) { setMsg(err.message, "err"); });
  });

  function toLocal(t) {
    if (!t) return "";
    var d = new Date(t - new Date(t).getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }
  function fromLocal(v) { return v ? new Date(v).getTime() : null; }

  function openSheet(id, copy) {
    var o = id ? offers.find(function (x) { return x.id === id; }) : null;
    editingId = o && !copy ? o.id : null;
    fillProducts();
    $("offTitle").textContent = editingId ? "تعديل العرض" : "عرض جديد";
    $("oTitle").value = o ? o.title : "";
    $("oBadge").value = o ? o.badge : "";
    $("oDesc").value = o ? o.desc : "";
    $("oPrice").value = o ? o.price : "";
    $("oMax").value = o && o.maxQty ? o.maxQty : "";
    $("oStart").value = o && !copy ? toLocal(o.startsAt) : "";
    $("oEnd").value = o && !copy ? toLocal(o.endsAt) : "";
    $("oEmoji").value = o ? o.emoji : "";
    $("oOrder").value = o && o.order !== 9999 ? o.order : "";
    $("oPublished").checked = o ? o.published : true;
    parts = o ? o.items.map(function (x) { return { id: x.id, qty: x.qty }; }) : [];
    shot = o ? o.thumb : "";
    renderParts();
    renderShot();
    setMsg("");
    $("offSheet").classList.add("open");
  }

  function closeSheet() { $("offSheet").classList.remove("open"); editingId = null; }
  $("addOfferBtn").addEventListener("click", function () { openSheet(null); });
  $("offCancel").addEventListener("click", closeSheet);
  $("offSheet").addEventListener("click", function (e) { if (e.target === $("offSheet")) closeSheet(); });

  $("offForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    var title = $("oTitle").value.trim();
    var price = Math.round(Number($("oPrice").value));
    if (!title || !(price > 0)) { setMsg("لازم اسم العرض وسعره.", "err"); return; }
    var start = fromLocal($("oStart").value);
    var end = fromLocal($("oEnd").value);
    if (start && end && end <= start) { setMsg("ميعاد النهاية لازم يكون بعد البداية.", "err"); return; }

    var w = worth();
    var data = {
      title: title,
      badge: $("oBadge").value.trim(),
      desc: $("oDesc").value.trim(),
      price: price,
      compareAt: w > price ? w : null,
      items: parts,
      thumb: shot,
      emoji: $("oEmoji").value.trim(),
      maxQty: Math.round(Number($("oMax").value)) > 0 ? Math.round(Number($("oMax").value)) : null,
      startsAt: start ? TS.fromMillis(start) : null,
      endsAt: end ? TS.fromMillis(end) : null,
      published: $("oPublished").checked,
      order: $("oOrder").value === "" ? 0 : Number($("oOrder").value) || 0,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    $("offSave").disabled = true;
    setMsg("جاري الحفظ…", "busy");
    try {
      if (editingId) await COL.doc(editingId).update(data);
      else { data.createdAt = firebase.firestore.FieldValue.serverTimestamp(); await COL.add(data); }
      setMsg("اتحفظ ✓", "ok");
      setTimeout(closeSheet, 500);
    } catch (err) {
      setMsg("خطأ: " + err.message, "err");
    } finally {
      $("offSave").disabled = false;
    }
  });
})();
