/* Product page: image gallery + live price/stock (pages are rebuilt hourly,
   but the avocado price can change any time from the admin panel). */
(function () {
  "use strict";

  function bindGallery(root) {
    var thumbs = (root || document).querySelectorAll(".pd__thumbs button");
    var main = document.getElementById("pdMain");
    thumbs.forEach(function (b) {
      b.addEventListener("click", function () {
        if (main) main.src = b.dataset.src;
        thumbs.forEach(function (x) { x.setAttribute("aria-current", String(x === b)); });
      });
    });
  }
  window.bindGallery = bindGallery;
  bindGallery();

  var add = document.querySelector(".pd [data-add]");
  if (!add || !window.firebase) return;

  try { firebase.initializeApp(window.firebaseConfig); } catch (e) {}
  firebase.firestore().collection(SITE.col.products).doc(add.dataset.add).onSnapshot(function (doc) {
    if (!doc.exists) return;
    var d = doc.data() || {};
    var price = Number(d.price) || 0;
    var el = document.querySelector(".pd__price");
    if (el) {
      el.innerHTML = render.money(price) + (d.unit ? " <small>/ " + esc(d.unit) + "</small>" : "") +
        (Number(d.compareAt) > price ? "<del>" + render.money(d.compareAt) + "</del>" : "");
    }
    add.dataset.price = price;
    if (d.stock === "out") { add.disabled = true; add.textContent = "خلصت الكمية"; }
  }, function () {});
})();
