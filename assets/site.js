// Shared behaviour for every page. Loaded with defer from partials/head.html.
(function () {
  if (window.psdSite) return; // the file may be linked twice
  window.psdSite = true;

  // GA4: one event for every WhatsApp link
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="//wa.me/"]');
    if (a && typeof window.gtag === 'function') window.gtag('event', 'whatsapp_click', { page_path: location.pathname });
  });

  // The floating button steps aside while the form, a guide's CTA or the footer bar is on screen
  var fab = document.getElementById('wa-float');
  if (fab && 'IntersectionObserver' in window) {
    var visible = new Set();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (x) { visible[x.isIntersecting ? 'add' : 'delete'](x.target); });
      fab.classList.toggle('is-hidden', visible.size > 0);
    });
    document.querySelectorAll('#psd-contact-form, .pseo-cta, .psd-band, #footer-bottom').forEach(function (el) { io.observe(el); });
  }

  // Search on the guides page. Without JavaScript the full list stays visible.
  var box = document.getElementById('guide-search'), list = document.getElementById('guide-list'), count = document.getElementById('guide-count');
  if (box && list && count) {
    var cards = Array.prototype.map.call(list.children, function (li) { return [li, li.textContent.toLowerCase().replace(/[’]/g, "'")]; });
    box.closest('p').hidden = false;
    var filter = function () {
      var q = box.value.toLowerCase().replace(/[’]/g, "'").split(/\s+/).filter(Boolean), n = 0;
      cards.forEach(function (c) {
        var ok = q.every(function (w) { return c[1].indexOf(w) >= 0; });
        c[0].hidden = !ok;
        if (ok) n++;
      });
      count.textContent = n === 1 ? '1 guide' : n + ' guides';
    };
    box.addEventListener('input', filter);
    filter();
  }
})();
