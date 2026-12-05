/* Admin: add / update products from a JSON file.
   File format: { "products": [ { "name": "...", "price": 150, ... } ] } or a bare array.
   Products are matched by name. Only the fields present in the file change. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var A = window.ADMIN;
  var COL = A.db.collection(SITE.col.products);
  var setMsg = A.setMsgOf("impMsg");
  var plan = [];

  // file key → product field, with a cleaner for each
  var int = function (v) { var n = Math.round(Number(v)); return isFinite(n) ? n : undefined; };
  var str = function (v) { return v == null ? "" : String(v).trim(); };
  var FIELDS = {
    price: function (v) { var n = int(v); return n > 0 ? n : undefined; },
    unit: str,
    minQty: function (v) { var n = int(v); return n >= 1 ? n : 1; },
    compareAt: function (v) { var n = int(v); return n > 0 ? n : null; },
    note: str,
    emoji: str,
    category: str,
    desc: str,
    order: int,
    qty: function (v) { if (v === null || v === "") return null; var n = int(v); return n >= 0 ? n : undefined; },
    published: function (v) { return v !== false; },
    out: function (v) { return v === true; },
    cost: function (v) { if (v === null || v === "") return null; var n = int(v); return n >= 0 ? n : undefined; }
  };
  var LABEL = {
    price: "السعر", unit: "الوحدة", minQty: "أقل كمية", compareAt: "السعر قبل الخصم", note: "السطر الصغير",
    emoji: "الرمز", category: "القسم", desc: "الوصف", order: "الترتيب", qty: "الكمية", published: "الظهور", out: "خلصت الكمية", cost: "سعر الشرا"
  };

  function current(p, k) {
    if (k === "out") return p.stock === "out";
    if (k === "compareAt") return p.compareAt || null;
    if (k === "cost") { var c = A.costs()[p.id]; return typeof c === "number" ? c : null; }
    return p[k];
  }

  function show(v, k) {
    if (k === "published") return v ? "ظاهر" : "مخفي";
    if (k === "out") return v ? "آه" : "لأ";
    if (v === null || v === "" || v === undefined) return "—";
    if (k === "price" || k === "compareAt" || k === "cost") return formatPrice(v);
    return String(v).length > 40 ? String(v).slice(0, 40) + "…" : String(v);
  }

  function build(list) {
    var byName = {};
    A.products().forEach(function (p) { byName[p.name.trim()] = p; });
    return list.map(function (row) {
      var name = str(row && row.name);
      if (!name) return { kind: "bad", name: "(من غير اسم)", why: "كل منتج لازم يكون له اسم" };
      var old = byName[name];
      var patch = {}, changes = [];
      Object.keys(FIELDS).forEach(function (k) {
        if (!(k in row)) return;
        var v = FIELDS[k](row[k]);
        if (v === undefined) return;
        if (old && current(old, k) === v) return;
        patch[k] = v;
        changes.push(LABEL[k] + ": " + (old ? show(current(old, k), k) + " ← " : "") + show(v, k));
      });
      var imgs = Array.isArray(row.images)
        ? row.images.filter(function (d) { return /^data:image\/(jpeg|jpg|png|webp);base64,/.test(String(d)); }).slice(0, 5)
        : null;
      if (imgs && imgs.length) changes.push("الصور: " + imgs.length);
      if (!old) {
        if (!patch.price) return { kind: "bad", name: name, why: "منتج جديد من غير سعر" };
        if (!patch.unit) patch.unit = "كيلو";
        return { kind: "new", name: name, patch: patch, changes: changes, images: imgs };
      }
      return { kind: changes.length ? "upd" : "same", name: name, id: old.id, patch: patch, changes: changes, images: imgs };
    });
  }

  function render() {
    var n = { new: 0, upd: 0, same: 0, bad: 0 };
    plan.forEach(function (r) { n[r.kind]++; });
    var KIND = { new: ["جديد", "imp__new"], upd: ["تعديل", "imp__upd"], same: ["زي ما هو", "imp__same"], bad: ["مش صالح", "imp__bad"] };
    $("impPreview").innerHTML =
      '<div class="imp__list">' + plan.map(function (r) {
        return '<div class="imp__row"><b class="' + KIND[r.kind][1] + '">' + KIND[r.kind][0] + "</b><span>" + esc(r.name) +
          (r.changes && r.changes.length ? "<br><small>" + esc(r.changes.join(" · ")) + "</small>" : "") +
          (r.why ? "<br><small>" + esc(r.why) + "</small>" : "") + "</span></div>";
      }).join("") + "</div>";
    setMsg(n.new + " جديد · " + n.upd + " تعديل · " + n.same + " زي ما هو" + (n.bad ? " · " + n.bad + " مش صالح" : ""), n.bad ? "err" : "");
    $("impApply").disabled = !(n.new + n.upd);
  }

  function open() {
    var u = firebase.auth().currentUser;
    $("impWho").textContent = "الحساب المفتوح: " + (u && u.email ? u.email : "—");
    $("impPreview").innerHTML = "";
    $("impApply").disabled = true;
    plan = [];
    setMsg("");
    $("impSheet").classList.add("open");
  }
  function close() { $("impSheet").classList.remove("open"); }

  $("importBtn").addEventListener("click", open);
  $("impCancel").addEventListener("click", close);
  $("impSheet").addEventListener("click", function (e) { if (e.target === $("impSheet")) close(); });
  $("impDrop").addEventListener("click", function () { $("impFile").click(); });

  $("impFile").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    f.text().then(function (txt) {
      var data = JSON.parse(txt);
      var list = Array.isArray(data) ? data : (data && data.products);
      if (!Array.isArray(list) || !list.length) throw new Error("الملف ما فيه منتجات");
      plan = build(list);
      render();
    }).catch(function (err) {
      plan = [];
      $("impPreview").innerHTML = "";
      $("impApply").disabled = true;
      setMsg("الملف مش مظبوط: " + err.message, "err");
    });
  });

  $("impApply").addEventListener("click", async function () {
    var todo = plan.filter(function (r) { return r.kind === "new" || r.kind === "upd"; });
    if (!todo.length) return;
    $("impApply").disabled = true;
    setMsg("جاري التطبيق…", "busy");
    var TS = firebase.firestore.FieldValue.serverTimestamp();
    try {
      var batch = A.db.batch();
      var costPatch = {}, anyCost = false;
      todo.forEach(function (r) {
        var d = Object.assign({}, r.patch);
        var cost = "cost" in d ? d.cost : undefined;
        delete d.cost;
        var id = r.id;
        if ("out" in d) { d.stock = d.out ? "out" : "in"; delete d.out; }
        if (d.qty === 0) d.stock = "out";
        d.updatedAt = TS;
        if (r.kind === "new") {
          var ref = COL.doc();
          id = ref.id;
          r.newId = id;
          batch.set(ref, Object.assign({
            name: r.name, minQty: 1, compareAt: null, note: "", emoji: "", category: "", desc: "",
            qty: null, stock: "in", published: true, thumb: "", imageCount: 0, order: 0,
            slug: window.slugify(r.name, ref.id), createdAt: TS
          }, d));
        } else if (Object.keys(d).length > 1) {
          batch.update(COL.doc(r.id), d);
        }
        if (cost !== undefined) {
          costPatch[id] = cost === null ? firebase.firestore.FieldValue.delete() : cost;
          anyCost = true;
        }
      });
      // Purchase prices go to the admin-only doc, never onto the public product
      if (anyCost) batch.set(A.costsRef, costPatch, { merge: true });
      await batch.commit();

      var withImgs = todo.filter(function (r) { return r.images && r.images.length; });
      for (var k = 0; k < withImgs.length; k++) {
        var r = withImgs[k];
        setMsg("جاري رفع الصور… (" + (k + 1) + " من " + withImgs.length + ")", "busy");
        var ref = COL.doc(r.newId || r.id);
        var cover = await A.compress(r.images[0], 520, 0.62);
        var old = await ref.collection("assets").get();
        await Promise.all(old.docs.map(function (d) { return d.ref.delete(); }));
        for (var i = 0; i < r.images.length; i++) {
          await ref.collection("assets").doc(String(i + 1)).set({ data: r.images[i], order: i });
        }
        await ref.update({ thumb: cover, imageCount: r.images.length, updatedAt: TS });
      }
      setMsg("اتطبّق ✓ (" + todo.length + " منتج)", "ok");
      plan = [];
      setTimeout(close, 900);
    } catch (err) {
      setMsg("خطأ: " + err.message, "err");
      $("impApply").disabled = false;
    }
  });
})();
