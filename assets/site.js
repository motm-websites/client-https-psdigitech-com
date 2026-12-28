// Shared behaviour for every page. Loaded with defer from partials/head.html.
(function () {
  if (window.psdSite) return; // the file may be linked twice
  window.psdSite = true;

  // GA4: one event for every WhatsApp link
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="//wa.me/"]');
    if (a && typeof window.gtag === 'function') window.gtag('event', 'whatsapp_click', { page_path: location.pathname });
  });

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

  // Section menu (Digital PMO, About Us) and "On this page" (guides): mark the section that is on screen
  var menu = document.querySelector('.psd-subnav ul, .pseo-toc-nav ol');
  if (menu) {
    var items = [], current = null, waiting = false, isBar = !!menu.closest('.psd-subnav');
    menu.querySelectorAll('a[href*="#"]').forEach(function (a) {
      var t = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      if (t) items.push([a, isBar ? t.closest('section') || t : t]);
    });
    var mark = function () {
      waiting = false;
      var now = null, line = isBar ? 220 : 160;
      items.forEach(function (i) { if (i[1].getBoundingClientRect().top <= line) now = i[0]; });
      if (items.length && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && isBar) now = items[items.length - 1][0];
      if (now === current) return;
      if (current) current.removeAttribute('aria-current');
      if (now) {
        now.setAttribute('aria-current', 'true');
        // Keep it in view inside its own box; the page itself does not move
        var box = isBar ? menu : menu.closest('.pseo-aside');
        var r = now.getBoundingClientRect(), b = box.getBoundingClientRect();
        if (isBar) box.scrollLeft += r.left - b.left - 24;
        else if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - 80;
      }
      current = now;
    };
    window.addEventListener('scroll', function () { if (!waiting) { waiting = true; requestAnimationFrame(mark); } }, { passive: true });
    window.addEventListener('resize', mark);
    mark();
  }
})();
