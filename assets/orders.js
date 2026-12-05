/* Admin: orders, manual orders, stock, reports */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var db = firebase.firestore();
  var COL = db.collection(window.SITE.col.orders);
  var PRODUCTS = window.SITE.col.products;

  var orders = [];
  var openId = null;

  var STATUS = {
    new:       { label: "جديد",    cls: "new" },
    confirmed: { label: "مؤكد",    cls: "ok" },
    shipped:   { label: "في الطريق", cls: "ship" },
    delivered: { label: "اتسلّم",  cls: "done" },
    cancelled: { label: "ملغي",    cls: "bad" }
  };
  var COUNTED = ["confirmed", "shipped", "delivered"];

  var SOURCES = {
    site:      "الموقع",
    whatsapp:  "واتساب",
    phone:     "تليفون",
    facebook:  "فيسبوك",
    instagram: "إنستجرام",
    direct:    "وش لوش",
    other:     "مصدر تاني"
  };
  var PAY = { cod: "كاش عند الاستلام", vodafone: "محفظة إلكترونية", instapay: "إنستا باي" };

  /* ================================ القراءة ================================ */

  function normalize(doc) {
    var d = doc.data() || {};
    return {
      id: doc.id,
      num: orderNumber(doc.id),
      items: Array.isArray(d.items) ? d.items : [],
      subtotal: Number(d.subtotal || 0),
      shipping: Number(d.shipping || 0),
      total: Number(d.total || 0),
      name: d.name || "",
      phone: d.phone || "",
      phone2: d.phone2 || "",
      area: d.area || d.governorate || "",
      payment: PAY[d.payment] ? d.payment : "cod",
      address: d.address || "",
      notes: d.notes || "",
      status: STATUS[d.status] ? d.status : "new",
      source: SOURCES[d.source] ? d.source : "site",
      tracking: d.tracking || "",
      stockApplied: d.stockApplied === true,
      stockDelta: Array.isArray(d.stockDelta) ? d.stockDelta : null,
      createdAt: d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : 0
    };
  }

  // بنستنى الدخول — الاستعلام من غير مستخدم بيترفض والاشتراك ما بيرجعش لوحده
  var stop = null;
  firebase.auth().onAuthStateChanged(function (user) {
    if (stop) { stop(); stop = null; }
    if (!user) return;
    stop = COL.onSnapshot(function (snap) {
      orders = snap.docs.map(normalize).sort(function (a, b) { return b.createdAt - a.createdAt; });
      renderStats();
      renderList();
      renderReports();
      if (openId) renderSheet();
    }, function (err) {
      $("oList").innerHTML = '<div class="empty">تعذّر تحميل الطلبات: ' + esc(err.message) + "</div>";
    });
  });

  /* ================================ العرض ================================ */

  function money(n) { return formatPrice(n); }

  /* رابط واتساب للعميل نفسه — 01xxxxxxxxx بتبقى 201xxxxxxxxx */
  function customerWa(o) {
    var n = String(o.phone || "").replace(/\D/g, "");
    if (n.indexOf("0") === 0) n = "20" + n.slice(1);
    return "https://wa.me/" + n + "?text=" +
      encodeURIComponent("السلام عليكم " + (window.SITE.emoji || "") +
        " بخصوص طلبك رقم " + o.num + " من " + (window.SITE.name || ""));
  }

  function when(ms) {
    if (!ms) return "";
    var d = new Date(ms);
    return d.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" }) +
      " · " + d.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
  }

  function renderStats() {
    var n = function (s) { return orders.filter(function (o) { return o.status === s; }).length; };
    var revenue = orders
      .filter(function (o) { return COUNTED.indexOf(o.status) > -1; })
      .reduce(function (t, o) { return t + o.total; }, 0);

    $("oStats").innerHTML =
      "<div><b>" + n("new") + "</b><small>طلبات جديدة</small></div>" +
      "<div><b>" + n("confirmed") + "</b><small>مؤكدة</small></div>" +
      "<div><b>" + n("shipped") + "</b><small>في الشحن</small></div>" +
      "<div><b>" + money(revenue) + "</b><small>إجمالي المبيعات</small></div>";

    var badge = $("newCount");
    badge.textContent = n("new") || "";
    badge.hidden = !n("new");
  }

  function filtered() {
    var q = $("oSearch").value.trim().toLowerCase();
    var st = $("oStatus").value;
    return orders.filter(function (o) {
      if (st && o.status !== st) return false;
      if (!q) return true;
      return (o.num + " " + o.name + " " + o.phone).toLowerCase().indexOf(q) > -1;
    });
  }

  function renderList() {
    var list = filtered();
    if (!list.length) {
      $("oList").innerHTML = '<div class="empty">' +
        (orders.length ? "مفيش نتائج للبحث ده." : "لسه مفيش طلبات. أول طلب هيظهر هنا تلقائيًا.") + "</div>";
      return;
    }

    $("oList").innerHTML = '<div class="rows">' + list.map(function (o) {
      var s = STATUS[o.status];
      var count = o.items.length;
      return '<div class="row row--order" data-open="' + esc(o.id) + '">' +
        '<div class="row__main">' +
          '<div class="row__name"><bdi>' + esc(o.num) + "</bdi> · " + esc(o.name) + "</div>" +
          '<div class="row__sub">' +
            '<span class="badge badge--' + s.cls + '">' + s.label + "</span> " +
            '<span class="badge">' + count + " صنف</span> " +
            '<span class="badge badge--src">' + esc(SOURCES[o.source]) + "</span> " +
            (o.area ? '<span class="badge">' + esc(o.area) + "</span>" : "") +
            (o.payment !== "cod" ? '<span class="badge">' + esc(PAY[o.payment]) + "</span>" : "") +
            '<span class="row__time">' + esc(when(o.createdAt)) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="row__price">' + money(o.total) + "</div>" +
        '<div class="row__acts"><button class="abtn abtn--quiet">تفاصيل</button></div>' +
      "</div>";
    }).join("") + "</div>";
  }

  ["oSearch", "oStatus"].forEach(function (id) {
    $(id).addEventListener("input", renderList);
  });

  $("oList").addEventListener("click", function (e) {
    var row = e.target.closest("[data-open]");
    if (row) { openId = row.dataset.open; renderSheet(); $("ordSheet").classList.add("open"); }
  });

  /* ============================== تفاصيل الطلب ============================== */

  function current() {
    for (var i = 0; i < orders.length; i++) if (orders[i].id === openId) return orders[i];
    return null;
  }

  function renderSheet() {
    var o = current();
    if (!o) { closeSheet(); return; }

    $("ordTitle").innerHTML = "الطلب <bdi>" + esc(o.num) + "</bdi>";

    var lines = o.items.map(function (i) {
      return '<div class="ord__line"><span>' + esc(i.name) +
        (i.type === "o" ? ' <small class="badge badge--new">عرض</small>' : "") +
        " — " + esc(qtyLabel(i.qty, i.unit)) + "</span><b>" + money((i.price || 0) * (i.qty || 0)) + "</b></div>";
    }).join("");

    var steps = Object.keys(STATUS).map(function (k) {
      return '<button type="button" class="sbtn' + (k === o.status ? " on" : "") + '" data-status="' + k + '">' +
        STATUS[k].label + "</button>";
    }).join("");

    $("ordBody").innerHTML =
      '<div class="ord__meta">' +
        "<div><dt>المصدر</dt><dd>" + esc(SOURCES[o.source]) + "</dd></div>" +
        "<div><dt>الاسم</dt><dd>" + esc(o.name || "—") + "</dd></div>" +
        (o.phone ? '<div><dt>الموبايل</dt><dd><a href="tel:' + esc(o.phone) + '"><bdi>' + esc(o.phone) + "</bdi></a></dd></div>" : "") +
        (o.phone2 ? '<div><dt>رقم تاني</dt><dd><bdi>' + esc(o.phone2) + "</bdi></dd></div>" : "") +
        (o.area ? "<div><dt>المنطقة</dt><dd>" + esc(o.area) + "</dd></div>" : "") +
        (o.address ? "<div><dt>العنوان</dt><dd>" + esc(o.address) + "</dd></div>" : "") +
        (o.notes ? "<div><dt>ملاحظات</dt><dd>" + esc(o.notes) + "</dd></div>" : "") +
        "<div><dt>الدفع</dt><dd>" + esc(PAY[o.payment]) + "</dd></div>" +
        "<div><dt>التاريخ</dt><dd>" + esc(when(o.createdAt)) + "</dd></div>" +
      "</div>" +

      '<div class="ord__items">' + lines +
        '<div class="ord__line"><span>التوصيل</span><b>' + (o.shipping > 0 ? money(o.shipping) : "مجاني") + "</b></div>" +
        '<div class="ord__line ord__line--total"><span>الإجمالي</span><b>' + money(o.total) + "</b></div>" +
        (function () {
          var c = orderCost(o);
          if (!c.cost && !c.complete) return "";
          return '<div class="ord__line"><span>الربح' + (c.estimated ? " (تقريبي)" : "") + (c.complete ? "" : " — ناقص سعر شرا") +
            "</span><b>" + money(o.subtotal - c.cost) + "</b></div>";
        })() +
      "</div>" +

      '<div class="field"><label>حالة الطلب</label><div class="sbtns">' + steps + "</div></div>" +

      '<div class="field"><label for="ordTrack">ملاحظة للزبون (بتظهر في صفحة التتبّع)</label>' +
        '<input id="ordTrack" type="text" value="' + esc(o.tracking) + '" placeholder="مثلاً: المندوب أحمد 010xxxxxxxx — هيوصل الساعة 5">' +
        '<button type="button" class="abtn abtn--quiet" id="ordTrackSave" style="margin-top:8px;">حفظ الملاحظة</button></div>' +

      '<div class="ord__links">' +
        (o.phone ? '<a class="abtn abtn--quiet" target="_blank" rel="noopener" href="' +
          esc(customerWa(o)) + '">واتساب للعميل</a>' : "") +
        '<a class="abtn abtn--quiet" target="_blank" rel="noopener" href="../order.html?id=' + esc(o.id) + '">صفحة التتبّع</a>' +
        (o.address ? '<a class="abtn abtn--quiet" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' +
          encodeURIComponent(o.address + "، " + o.area + "، 6 أكتوبر") + '">الخريطة</a>' : "") +
        '<button type="button" class="abtn abtn--danger" id="ordDel">حذف الطلب</button>' +
      "</div>";

    // رابط التتبّع نسبي للوحة اللي في نفس المجلد
    var trackLink = $("ordBody").querySelector('a[href^="../order.html"]');
    if (trackLink) trackLink.href = "order.html?id=" + encodeURIComponent(o.id);
  }

  function setOrdMsg(t, k) {
    var el = $("ordMsg");
    el.textContent = t || "";
    el.className = "msg" + (k ? " msg--" + k : "");
  }

  function closeSheet() {
    $("ordSheet").classList.remove("open");
    openId = null;
    setOrdMsg("");
  }

  $("ordClose").addEventListener("click", closeSheet);
  $("ordSheet").addEventListener("click", function (e) {
    if (e.target === $("ordSheet")) closeSheet();
  });

  $("ordBody").addEventListener("click", async function (e) {
    var o = current();
    if (!o) return;

    var st = e.target.closest("[data-status]");
    if (st) {
      await changeStatus(o, st.dataset.status);
      return;
    }

    if (e.target.id === "ordTrackSave") {
      var v = $("ordTrack").value.trim();
      setOrdMsg("جاري الحفظ…", "busy");
      try {
        await COL.doc(o.id).update({ tracking: v, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
        setOrdMsg("اتحفظ ✓", "ok");
      } catch (err) { setOrdMsg("خطأ: " + err.message, "err"); }
      return;
    }

    if (e.target.id === "ordDel") {
      if (!confirm("حذف الطلب " + o.num + "؟ الحذف نهائي ومش بيترجع.")) return;
      try { await COL.doc(o.id).delete(); closeSheet(); }
      catch (err) { setOrdMsg("تعذّر الحذف: " + err.message, "err"); }
    }
  });

  /* ============================== cost & profit ==============================
     Purchase prices live in an admin-only doc. When an order is confirmed, its
     cost is frozen in elite_private/order_<id>, so tomorrow's new avocado price
     doesn't change yesterday's profit. */

  var PRIVATE = db.collection(SITE.col.private);
  var frozen = {};   // orderId → { cost, complete }

  function costOfItems(items) {
    var costs = (window.ADMIN && window.ADMIN.costs()) || {};
    var total = 0, complete = true;
    (items || []).forEach(function (i) {
      var n = Number(i.qty) || 0;
      var parts = i.type === "o" ? ((offerById(i.id) || {}).items || []) : [{ id: i.id, qty: 1 }];
      if (!parts.length || !i.id) { complete = false; return; }
      parts.forEach(function (p) {
        var c = costs[p.id];
        if (typeof c === "number") total += c * (Number(p.qty) || 0) * n;
        else complete = false;
      });
    });
    return { cost: total, complete: complete };
  }

  function orderCost(o) {
    return frozen[o.id] || Object.assign(costOfItems(o.items), { estimated: true });
  }

  firebase.auth().onAuthStateChanged(function (user) {
    if (!user) return;
    PRIVATE.onSnapshot(function (snap) {
      frozen = {};
      snap.docs.forEach(function (d) {
        if (d.id.indexOf("order_") === 0) frozen[d.id.slice(6)] = d.data();
      });
      renderReports();
    }, function () {});
  });
  document.addEventListener("admin:costs", function () { renderReports(); });

  /* ============================== stock ==============================
     Stock goes down once, when an order is confirmed (stockApplied). The amount
     actually taken is saved on the order (stockDelta) and exactly that is put
     back on cancel — so short stock never inflates on return.
     Offer lines are expanded into their products. Everything runs in one
     transaction: either all of it happens or none. */

  function offerById(id) {
    var list = (window.ADMIN && window.ADMIN.offers) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // [{ id, qty }] per product, offers expanded
  function wantedFrom(items) {
    var map = {};
    (items || []).forEach(function (i) {
      var n = Number(i.qty) || 0;
      if (!i.id || n <= 0) return;
      if (i.type === "o") {
        var o = offerById(i.id);
        (o ? o.items : []).forEach(function (p) { map[p.id] = (map[p.id] || 0) + (Number(p.qty) || 0) * n; });
      } else map[i.id] = (map[i.id] || 0) + n;
    });
    return Object.keys(map).map(function (id) { return { id: id, qty: map[id] }; });
  }

  // sign -1 takes, +1 returns. Returns what really moved + a warning if stock was short.
  async function moveStock(tx, wanted, sign) {
    var list = (Array.isArray(wanted) ? wanted : []).filter(function (w) { return w.id && w.qty > 0; });
    var refs = list.map(function (w) { return db.collection(PRODUCTS).doc(w.id); });
    var snaps = [];
    for (var n = 0; n < refs.length; n++) snaps.push(await tx.get(refs[n]));   // all reads before writes

    var applied = [], missing = [];
    snaps.forEach(function (snap, k) {
      if (!snap.exists) return;
      var d = snap.data() || {};
      if (typeof d.qty !== "number") return;   // not tracked
      var move = list[k].qty;
      if (sign < 0 && move > d.qty) { missing.push((d.name || "منتج") + ": متاح " + d.qty + " من " + move); move = d.qty; }
      if (move <= 0) return;
      var next = d.qty + sign * move;
      applied.push({ id: list[k].id, qty: move });
      tx.update(refs[k], { qty: next, stock: next === 0 ? "out" : "in", updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    return { applied: applied, missing: missing.join(" · ") };
  }

  async function changeStatus(o, status) {
    if (status === o.status) return;
    setOrdMsg("جاري التحديث…", "busy");
    var shouldApply = COUNTED.indexOf(status) > -1;
    try {
      var missing = await db.runTransaction(async function (tx) {
        var patch = { status: status, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
        var warn = "";
        if (shouldApply && !o.stockApplied) {
          var r = await moveStock(tx, wantedFrom(o.items), -1);
          patch.stockApplied = true;
          patch.stockDelta = r.applied;
          warn = r.missing;
          var c = costOfItems(o.items);
          tx.set(PRIVATE.doc("order_" + o.id), { cost: c.cost, complete: c.complete, at: firebase.firestore.FieldValue.serverTimestamp() });
        } else if (!shouldApply && o.stockApplied) {
          await moveStock(tx, o.stockDelta || wantedFrom(o.items), 1);
          patch.stockApplied = false;
          patch.stockDelta = firebase.firestore.FieldValue.delete();
        }
        tx.update(COL.doc(o.id), patch);
        return warn;
      });
      if (missing) setOrdMsg("اتحدّث ✓ — بس المخزون ما كانش مكفّي (" + missing + ")", "err");
      else setOrdMsg("اتحدّث ✓", "ok");
    } catch (err) {
      setOrdMsg("خطأ: " + err.message, "err");
    }
  }

  /* ============================== manual order ============================== */

  var manItems = [];

  function manCatalogue() {
    var opts = ['<option value="">— اختار صنف —</option>'];
    var prods = (window.ADMIN && window.ADMIN.products()) || [];
    prods.forEach(function (p) {
      opts.push('<option value="p:' + esc(p.id) + '" data-price="' + p.price + '" data-name="' + esc(p.name) + '" data-unit="' + esc(p.unit) + '">' +
        esc(p.name) + " — " + esc(formatPrice(p.price)) + " / " + esc(p.unit) + "</option>");
    });
    var offs = ((window.ADMIN && window.ADMIN.offers) || []).filter(function (o) { return o.published; });
    if (offs.length) {
      opts.push('<optgroup label="العروض">');
      offs.forEach(function (o) {
        opts.push('<option value="o:' + esc(o.id) + '" data-price="' + o.price + '" data-name="' + esc(o.title) + '" data-unit="">' +
          esc(o.title) + " — " + esc(formatPrice(o.price)) + "</option>");
      });
      opts.push("</optgroup>");
    }
    $("mProduct").innerHTML = opts.join("");
  }

  function manAreas() {
    var s = (window.ADMIN && window.ADMIN.settings) || {};
    var areas = parseAreas(s.shippingRates || window.AREAS_FALLBACK);
    $("mArea").innerHTML = '<option value="">— مش مطلوبة —</option>' + areas.map(function (a) {
      var fee = a.fee == null ? Number(s.shippingDefault || 0) : a.fee;
      return '<option value="' + esc(a.name) + '" data-fee="' + fee + '">' + esc(a.name) + "</option>";
    }).join("");
  }

  $("mArea").addEventListener("change", function () {
    var opt = $("mArea").options[$("mArea").selectedIndex];
    if (opt && opt.dataset.fee) { $("mShip").value = opt.dataset.fee; renderManItems(); }
  });

  function renderManItems() {
    $("mItems").innerHTML = manItems.length ? manItems.map(function (i, idx) {
      return '<div class="mitem"><span>' + esc(i.name) + " — " + esc(qtyLabel(i.qty, i.unit)) + "</span>" +
        "<b>" + esc(formatPrice(i.price * i.qty)) + "</b>" +
        '<button type="button" data-mrm="' + idx + '" aria-label="حذف">✕</button></div>';
    }).join("") : '<div class="mitems__empty">لسه مضفتش حاجة.</div>';
    var sub = manItems.reduce(function (t, i) { return t + i.price * i.qty; }, 0);
    var ship = Number($("mShip").value) || 0;
    $("mTotal").innerHTML = "<span>الإجمالي</span><b>" + esc(formatPrice(sub + ship)) + "</b>";
  }

  $("mItems").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-mrm]");
    if (!btn) return;
    manItems.splice(Number(btn.dataset.mrm), 1);
    renderManItems();
  });
  $("mShip").addEventListener("input", renderManItems);

  $("mAdd").addEventListener("click", function () {
    var opt = $("mProduct").options[$("mProduct").selectedIndex];
    if (!opt || !opt.value) return;
    var type = opt.value.slice(0, 1), id = opt.value.slice(2);
    var qty = Math.max(1, Math.round(Number($("mQty").value)) || 1);
    var found = manItems.filter(function (i) { return i.id === id && i.type === type; })[0];
    if (found) found.qty += qty;
    else manItems.push({ type: type, id: id, name: opt.dataset.name, price: Number(opt.dataset.price) || 0, qty: qty, unit: opt.dataset.unit || "" });
    $("mQty").value = 1;
    renderManItems();
  });

  $("mAddFree").addEventListener("click", function () {
    var name = $("mFreeName").value.trim();
    if (!name) return;
    manItems.push({ type: "p", id: "", name: name, price: Number($("mFreePrice").value) || 0, qty: 1, unit: "" });
    $("mFreeName").value = "";
    $("mFreePrice").value = "";
    renderManItems();
  });

  function closeMan() { $("manSheet").classList.remove("open"); }

  $("manualBtn").addEventListener("click", function () {
    manItems = [];
    $("manForm").reset();
    $("mQty").value = 1;
    manCatalogue();
    manAreas();
    renderManItems();
    $("manMsg").textContent = "";
    $("manSheet").classList.add("open");
  });
  $("manCancel").addEventListener("click", closeMan);
  $("manSheet").addEventListener("click", function (e) { if (e.target === $("manSheet")) closeMan(); });

  $("manForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!manItems.length) { $("manMsg").textContent = "ضيف صنف واحد على الأقل."; $("manMsg").className = "msg msg--err"; return; }
    var sub = manItems.reduce(function (t, i) { return t + i.price * i.qty; }, 0);
    var ship = Number($("mShip").value) || 0;
    var status = $("mStatus").value;

    $("manSave").disabled = true;
    $("manMsg").textContent = "جاري التسجيل…";
    $("manMsg").className = "msg msg--busy";
    try {
      var order = {
        items: manItems.map(function (i) { return { type: i.type, id: i.id, name: i.name, price: i.price, qty: i.qty, unit: i.unit }; }),
        subtotal: sub, shipping: ship, total: sub + ship,
        name: $("mName").value.trim(),
        phone: $("mPhone").value.replace(/\D/g, ""),
        phone2: "",
        area: $("mArea").value,
        address: $("mAddress").value.trim(),
        notes: $("mNotes").value.trim(),
        payment: $("mPay").value,
        status: status,
        source: $("mSource").value,
        tracking: "",
        stockApplied: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      var ref = await COL.add(order);
      var missing = "";
      if (COUNTED.indexOf(status) > -1) {
        missing = await db.runTransaction(async function (tx) {
          var r = await moveStock(tx, wantedFrom(order.items), -1);
          tx.update(COL.doc(ref.id), { stockApplied: true, stockDelta: r.applied });
          var c = costOfItems(order.items);
          tx.set(PRIVATE.doc("order_" + ref.id), { cost: c.cost, complete: c.complete, at: firebase.firestore.FieldValue.serverTimestamp() });
          return r.missing;
        });
      }
      $("manMsg").textContent = missing ? "اتسجّل ✓ — بس المخزون ما كانش مكفّي (" + missing + ")" : "اتسجّل ✓";
      $("manMsg").className = missing ? "msg msg--err" : "msg msg--ok";
      if (!missing) setTimeout(closeMan, 700);
    } catch (err) {
      $("manMsg").textContent = "خطأ: " + err.message;
      $("manMsg").className = "msg msg--err";
    } finally {
      $("manSave").disabled = false;
    }
  });

  /* ================================ reports ================================ */

  function renderReports() {
    var counted = orders.filter(function (o) { return COUNTED.indexOf(o.status) > -1; });
    var revenue = counted.reduce(function (t, o) { return t + o.total; }, 0);
    var since = Date.now() - 30 * 864e5;
    var monthRevenue = counted.filter(function (o) { return o.createdAt > since; }).reduce(function (t, o) { return t + o.total; }, 0);
    var avg = counted.length ? Math.round(revenue / counted.length) : 0;

    // Profit = goods sold − their purchase cost (delivery fees left out)
    var profit = 0, monthProfit = 0, partial = 0;
    counted.forEach(function (o) {
      var c = orderCost(o);
      if (!c.complete) partial++;
      var g = o.subtotal - c.cost;
      profit += g;
      if (o.createdAt > since) monthProfit += g;
    });

    $("rStats").innerHTML =
      "<div><b>" + money(revenue) + "</b><small>كل المبيعات</small></div>" +
      "<div><b>" + money(profit) + "</b><small>الربح</small></div>" +
      "<div><b>" + money(monthRevenue) + "</b><small>مبيعات آخر 30 يوم</small></div>" +
      "<div><b>" + money(monthProfit) + "</b><small>ربح آخر 30 يوم</small></div>" +
      "<div><b>" + money(avg) + "</b><small>متوسط الطلب</small></div>" +
      "<div><b>" + counted.length + "</b><small>طلب</small></div>";

    var note = $("rCostNote");
    note.hidden = !partial;
    note.textContent = partial
      ? "⚠️ " + partial + " طلب فيه أصناف من غير سعر شرا — ربحهم محسوب كأن الشرا صفر. حط سعر الشرا للمنتج من «تعديل»."
      : "";

    var byProduct = {};
    counted.forEach(function (o) {
      o.items.forEach(function (i) {
        var k = i.name || "—";
        if (!byProduct[k]) byProduct[k] = { qty: 0, total: 0, profit: 0, known: true, unit: i.unit || "" };
        byProduct[k].qty += i.qty || 0;
        byProduct[k].total += (i.price || 0) * (i.qty || 0);
        var lc = costOfItems([i]);
        byProduct[k].profit += (i.price || 0) * (i.qty || 0) - lc.cost;
        if (!lc.complete) byProduct[k].known = false;
      });
    });
    $("rTop").innerHTML = bars(byProduct, "total", function (v) {
      return qtyLabel(v.qty, v.unit) + " · " + money(v.total) + (v.known ? " · ربح " + money(v.profit) : "");
    })
      || '<div class="empty">لسه مفيش مبيعات.</div>';

    function group(key) {
      var m = {};
      counted.forEach(function (o) {
        var k = key(o) || "—";
        if (!m[k]) m[k] = { qty: 0, total: 0 };
        m[k].qty += 1;
        m[k].total += o.total;
      });
      return m;
    }
    var lbl = function (v) { return v.qty + " طلب · " + money(v.total); };
    $("rGov").innerHTML = bars(group(function (o) { return o.area; }), "total", lbl) || '<div class="empty">لسه مفيش مبيعات.</div>';
    $("rSrc").innerHTML = bars(group(function (o) { return SOURCES[o.source]; }), "total", lbl) || '<div class="empty">لسه مفيش مبيعات.</div>';
  }

  function bars(map, key, label) {
    var rows = Object.keys(map).map(function (k) { return { name: k, v: map[k] }; });
    if (!rows.length) return "";
    rows.sort(function (a, b) { return b.v[key] - a.v[key]; });
    var max = rows[0].v[key] || 1;
    return rows.slice(0, 10).map(function (r) {
      var pct = Math.max(4, Math.round((r.v[key] / max) * 100));
      return '<div class="bar"><div class="bar__top"><span>' + esc(r.name) + "</span><b>" + esc(label(r.v)) + "</b></div>" +
        '<div class="bar__track"><i style="width:' + pct + '%"></i></div></div>';
    }).join("");
  }
})();
