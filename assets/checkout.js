/* Checkout — saves the order to Firestore, then opens WhatsApp with its number */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var areas = [];          // [{ name, fee }]
  var shipDefault = 0;
  var freeOver = 0;
  var OTHER = "منطقة تانية في 6 أكتوبر";

  function shippingFor(area) {
    if (!area) return null;
    var sub = cartSubtotal();
    if (freeOver > 0 && sub >= freeOver) return 0;
    for (var i = 0; i < areas.length; i++) {
      if (areas[i].name === area) return areas[i].fee == null ? shipDefault : areas[i].fee;
    }
    return shipDefault;
  }

  function paint() {
    if (!$("coItems")) return;
    var items = cartItems();
    if (!items.length) {
      $("co").innerHTML =
        '<div class="co__empty"><h1>السلة فاضية</h1>' +
        "<p>ضيف منتجات للسلة الأول.</p>" +
        '<a class="btn btn--solid" href="./#catalog">تسوّق المنتجات</a></div>';
      return;
    }

    $("coItems").innerHTML = items.map(function (i) {
      return '<div class="co__line">' +
        '<div class="co__lmedia">' + cartMedia(i) + '<span class="co__lqty">' + esc(qtyLabel(i.qty, "")) + "</span></div>" +
        '<div class="co__lname">' + esc(i.name) +
          "<small>" + esc(qtyLabel(i.qty, i.unit)) + " × " + esc(formatPrice(i.price)) + "</small>" +
          (i.schedule ? "<small>🗓 " + esc(i.schedule) + "</small>" : "") + "</div>" +
        '<div class="co__lprice">' + esc(formatPrice(i.price * i.qty)) + "</div>" +
      "</div>";
    }).join("");

    var sched = items.filter(function (i) { return i.schedule; });
    var box = $("coSched");
    if (box) {
      box.innerHTML = sched.map(function (i) { return "🗓 <b>" + esc(i.name) + "</b>: " + esc(i.schedule); }).join("<br>");
      box.hidden = !sched.length;
    }

    var sub = cartSubtotal();
    var ship = shippingFor($("cArea").value);
    $("coSub").textContent = formatPrice(sub);
    $("coShip").textContent = ship === null ? "اختار المنطقة" : (ship > 0 ? formatPrice(ship) : "مجاني");
    $("coTotal").textContent = formatPrice(sub + (ship || 0));

    var free = $("coFree");
    if (freeOver > 0 && sub < freeOver) {
      free.textContent = "فاضلك " + formatPrice(freeOver - sub) + " وياخد الطلب توصيل مجاني 🛵";
      free.hidden = false;
    } else if (freeOver > 0) {
      free.textContent = "طلبك واخد توصيل مجاني 🎉";
      free.hidden = false;
    } else free.hidden = true;
  }

  function fillAreas() {
    var sel = $("cArea");
    var cur = sel.value;
    sel.innerHTML = '<option value="">اختار المنطقة</option>' +
      areas.map(function (a) { return '<option value="' + esc(a.name) + '">' + esc(a.name) + "</option>"; }).join("") +
      '<option value="' + esc(OTHER) + '">' + esc(OTHER) + " (اكتبها في العنوان)</option>";
    sel.value = cur;
  }

  function readSettings(s) {
    if (!$("cArea")) return;
    s = s || window.SETTINGS || {};
    areas = parseAreas(s.shippingRates || window.AREAS_FALLBACK);
    shipDefault = Number(s.shippingDefault || 0) || 0;
    freeOver = Number(s.freeShipOver || 0) || 0;
    // Pick the first payment method that is actually shown
    var first = document.querySelector('#cPay label:not([hidden]) input');
    var checked = document.querySelector('#cPay input:checked');
    if (first && (!checked || checked.closest("label").hidden)) first.checked = true;
    fillAreas();
    paint();
  }

  function setMsg(text, kind) {
    var el = $("coMsg");
    el.textContent = text || "";
    el.className = "msg" + (kind ? " msg--" + kind : "");
  }

  function submit(e) {
    e.preventDefault();
    var items = cartItems();
    if (!items.length) return;
    if (items.length > 8) { setMsg("أقصى حد 8 أصناف مختلفة في الطلب الواحد.", "err"); return; }

    var name = $("cName").value.trim();
    if (name.length < 2) { setMsg("اكتب الاسم.", "err"); $("cName").focus(); return; }
    var phone = $("cPhone").value.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 15) { setMsg("رقم الموبايل مش مظبوط.", "err"); $("cPhone").focus(); return; }
    var area = $("cArea").value;
    if (!area) { setMsg("اختار المنطقة.", "err"); $("cArea").focus(); return; }
    var address = $("cAddress").value.trim();
    if (address.length < 4) { setMsg("اكتب العنوان بالتفصيل.", "err"); $("cAddress").focus(); return; }
    var payEl = document.querySelector("#cPay input:checked");
    var payment = payEl ? payEl.value : "cod";

    var ship = shippingFor(area);
    var sub = cartSubtotal();
    var order = {
      items: items.map(function (i) {
        return { type: i.type, id: i.id, name: i.name, price: i.price, qty: i.qty, unit: i.unit || "" };
      }),
      subtotal: sub,
      shipping: ship,
      total: sub + ship,
      name: name,
      phone: phone,
      phone2: $("cPhone2").value.replace(/\D/g, "").slice(0, 15),
      area: area,
      address: address,
      notes: $("cNotes").value.trim(),
      payment: payment,
      status: "new",
      tracking: "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    $("coSubmit").disabled = true;
    setMsg("جاري تسجيل الطلب…", "busy");

    // Open the WhatsApp tab now (inside the click) so the browser doesn't block it
    var waWin = null;
    try { waWin = window.open("", "_blank"); } catch (err) {}

    firebase.firestore().collection(SITE.col.orders).add(order)
      .then(function (ref) {
        var num = orderNumber(ref.id);
        var lines = ["السلام عليكم " + (SITE.emoji || ""), "طلب جديد رقم: " + num, ""];
        items.forEach(function (i) {
          lines.push("• " + i.name + " — " + qtyLabel(i.qty, i.unit) + (i.schedule ? " (" + i.schedule + ")" : ""));
        });
        lines.push("", "المجموع: " + formatPrice(sub));
        lines.push("التوصيل: " + (ship > 0 ? formatPrice(ship) : "مجاني"));
        lines.push("الإجمالي: " + formatPrice(sub + ship));
        lines.push("الدفع: " + ({ cod: "كاش عند الاستلام", vodafone: "محفظة إلكترونية", instapay: "إنستا باي" }[payment] || payment));
        lines.push("", "الاسم: " + name);
        lines.push("الموبايل: " + phone + (order.phone2 ? " / " + order.phone2 : ""));
        lines.push("المنطقة: " + area);
        lines.push("العنوان: " + address);
        if (order.notes) lines.push("ملاحظات: " + order.notes);
        lines.push("", "متابعة الطلب: " + location.href.replace(/checkout\.html.*$/, "") + "order.html?id=" + ref.id);
        if (payment !== "cod") lines.push("", "📸 هبعتلكم سكرين شوت التحويل هنا.");

        cartClear();
        var wa = waLink(lines.join("\n"));
        if (waWin) waWin.location.href = wa;
        location.href = "order.html?id=" + encodeURIComponent(ref.id) + "&new=1";
      })
      .catch(function (err) {
        if (waWin) waWin.close();
        setMsg(err.code === "permission-denied"
          ? "في صنف سعره اتغيّر أو خلص، أو عرض انتهى — شيله من السلة وضيفه تاني."
          : "تعذّر تسجيل الطلب: " + err.message, "err");
        $("coSubmit").disabled = false;
      });
  }

  /* Prices change (avocado follows the market) and offers expire, so the cart
     is re-checked against the database before the customer confirms. */
  function refreshCart() {
    var items = cartItems();
    if (!items.length) return Promise.resolve();
    var db = firebase.firestore();
    return Promise.all(items.map(function (i) {
      var col = i.type === "o" ? SITE.col.offers : SITE.col.products;
      return db.collection(col).doc(i.id).get().then(function (d) { return d; }, function () { return null; });
    })).then(function (docs) {
      var notes = [];
      var next = [];
      items.forEach(function (i, k) {
        var doc = docs[k];
        var d = doc && doc.exists ? doc.data() : null;
        var live = d && d.published !== false &&
          (i.type === "o"
            ? offerLive({ published: true, startsAt: d.startsAt && d.startsAt.toMillis(), endsAt: d.endsAt && d.endsAt.toMillis() })
            : d.stock !== "out");
        if (!live) { notes.push(i.name + " مبقاش متاح واتشال من السلة"); return; }
        var price = Number(d.price) || 0;
        if (price !== i.price) notes.push("سعر " + i.name + " بقى " + formatPrice(price));
        i.price = price;
        if (i.type !== "o") {
          i.schedule = d.schedule || "";
          i.minQty = Math.max(1, Number(d.minQty) || 1);
          i.unit = d.unit || i.unit;
          i.max = typeof d.qty === "number" ? d.qty : null;
          if (i.qty < i.minQty) i.qty = i.minQty;
          if (i.max !== null && i.qty > i.max) { i.qty = i.max; notes.push("الكمية المتاحة من " + i.name + " " + i.max); }
        }
        next.push(i);
      });
      cartReplace(next);
      if (notes.length) setMsg(notes.join(" · "), "err");
    });
  }

  try { firebase.initializeApp(window.firebaseConfig); } catch (e) {}
  refreshCart().then(paint);

  readSettings({});
  $("cArea").addEventListener("change", paint);
  $("coForm").addEventListener("submit", submit);
  document.addEventListener("settings:ready", function (e) { readSettings(e.detail); });
  document.addEventListener("cart:change", paint);
  if (window.SETTINGS) readSettings(window.SETTINGS);
})();
