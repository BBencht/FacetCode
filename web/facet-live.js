/* FACET — élő frissítés a böngészőben vagy külön ablakban megnyitott előnézethez.
   A FACET motorja minden mentésnél üzen: CSS-nél csak a stíluslapot cseréljük, minden másnál újratöltünk. */
(function () {
  'use strict';
  if (window.__facetLive) return;
  window.__facetLive = true;
  var reloadT = null;
  var WATCH = /\.(html?|css|js|mjs|json|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|txt|md)$/i;

  function here(p) {
    // a lap mappájához képest a mentett fájl útvonala (a /ws/ utáni rész)
    try { return decodeURIComponent(new URL(p, location.href).pathname.replace(/^\/ws\//, '')); } catch (e) { return p; }
  }

  function swapCss(path) {
    var done = false;
    var links = document.querySelectorAll('link[rel~="stylesheet"][href]');
    for (var i = 0; i < links.length; i++) {
      var l = links[i];
      var href = l.getAttribute('href');
      if (!href || /^(https?:)?\/\//i.test(href) && href.indexOf(location.host) < 0) continue;
      if (here(href.split('?')[0]) === path) {
        var next = l.cloneNode();
        next.href = href.split('?')[0] + '?facet=' + Date.now();
        (function (old, nx) {
          var gone = false;
          var drop = function () { if (!gone && old.parentNode) { gone = true; old.remove(); } };
          nx.onload = drop;
          setTimeout(drop, 1500);
        })(l, next);
        l.parentNode.insertBefore(next, l.nextSibling);
        done = true;
      }
    }
    return done;
  }

  function onChange(path) {
    if (!path || /^\.facet(\/|$)/.test(path) || !WATCH.test(path)) return;
    if (/\.css$/i.test(path) && swapCss(path)) return;
    clearTimeout(reloadT);
    reloadT = setTimeout(function () {
      try { sessionStorage.setItem('facet-live-scroll', String(scrollY)); } catch (e) { /* nincs */ }
      location.reload();
    }, 120);
  }

  try {
    var y = +sessionStorage.getItem('facet-live-scroll');
    if (y) { sessionStorage.removeItem('facet-live-scroll'); addEventListener('load', function () { scrollTo(0, y); }); }
  } catch (e) { /* nincs */ }

  var es = new EventSource('/facet-live/events');
  es.onmessage = function (e) { try { onChange(JSON.parse(e.data).path); } catch (err) { /* hibás üzenet */ } };
  console.info('%cFACET%c élő frissítés: mentéskor ez a lap magától frissül.', 'background:#FF5C7A;color:#13090C;padding:1px 6px;border-radius:3px;font-weight:700', 'color:inherit');

  // A FACET külön előnézet-ablakában az F12 is megnyitja a fejlesztői eszközöket.
  var tauri = window.__TAURI_INTERNALS__;
  if (tauri && tauri.invoke) {
    addEventListener('keydown', function (e) {
      if (e.key === 'F12') { e.preventDefault(); tauri.invoke('plugin:webview|internal_toggle_devtools').catch(function () {}); }
    }, true);
  }
})();
