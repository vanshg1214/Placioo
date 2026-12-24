/*!
 * Placioo embed: 3D viewers and "View in AR" buttons for any website.
 *
 *   <script src="https://YOUR-PLACIOO-ADDRESS/embed.js" async></script>
 *
 *   3D viewer:  <div data-placioo-model="address/product" data-height="480"></div>
 *               options: data-ar="false"  data-rotate="true"  data-background="transparent"
 *
 *   Collection: <div data-placioo-collection="address/collection"></div>
 *               options: data-columns="2|3|4"  data-prices="false"  data-background="transparent"
 *               (grows to fit its products; each product opens in 3D with its AR button)
 *
 *   AR button:  <div data-placioo-ar="address/product"></div>
 *               options: data-label="View in your room"  data-color="#18181b"
 *                        data-text-color="#ffffff"  data-shape="pill|rounded|square"
 *
 * The AR button opens AR straight away: AR Quick Look on iPhone and iPad, and
 * Google Scene Viewer (through ARCore) on Android, also for AR buttons inside
 * our 3D viewers on the page. On Android phones where Scene Viewer crashes, AR
 * opens inside Chrome instead (model-viewer, from /ar-runtime.js). On a computer it shows a QR
 * code to scan with a phone. Anything else opens the product's page, which
 * explains what to do. Elements added later (single-page sites) are picked up
 * automatically; window.Placioo.scan() does it on demand.
 *
 * Keep the AR links in step with src/lib/share/ar-links.ts.
 */
(function () {
  "use strict";
  if (window.Placioo && window.Placioo.version) return; // loaded twice: the first copy handles everything

  var script =
    document.currentScript ||
    (function () {
      var all = document.querySelectorAll('script[src*="embed.js"]');
      return all[all.length - 1];
    })();
  var ORIGIN = new URL(script && script.src ? script.src : "/", window.location.href).origin;
  var DONE = "placiooReady";
  var cache = {};

  function ref(value) {
    var parts = String(value || "").trim().split("/");
    if (parts.length !== 2 || !/^[a-z0-9-]{3,40}$/i.test(parts[0]) || !/^[a-z0-9-]{1,120}$/i.test(parts[1])) return null;
    return { site: parts[0].toLowerCase(), product: parts[1] };
  }

  function path(r) {
    return encodeURIComponent(r.site) + "/" + encodeURIComponent(r.product);
  }

  function platform() {
    var ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/i.test(ua)) return "android";
    return "desktop";
  }

  // In-app browsers (Instagram, Facebook...) can't start AR: the product page tells visitors how to open it properly.
  var IN_APP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|Pinterest|\bLine\//i;

  /* ---------------------------------------------------------------- Android AR */

  // Google's AR viewer (model-viewer) right on this page. It needs each product loaded
  // before the tap, because AR must start in the tap itself; until then, taps open the
  // product page instead (where one more tap starts AR).
  var arLoading = false;
  var arWaiting = []; // products to prepare once the AR code has loaded

  function prepareAr(ar) {
    if (!ar || typeof ar.modelUrl !== "string" || platform() !== "android" || IN_APP.test(navigator.userAgent) || !navigator.xr || !window.isSecureContext) return;
    var product = { modelUrl: ar.modelUrl, placement: ar.placement, scale: ar.scale };
    if (window.PlaciooAR && window.PlaciooAR.version === 2) return window.PlaciooAR.prepare(product);
    arWaiting.push(product);
    if (arLoading) return;
    arLoading = true;
    navigator.xr
      .isSessionSupported("immersive-ar")
      .then(function (supported) {
        if (!supported) return;
        window.addEventListener("placioo:ar-ready", function () {
          for (var i = 0; i < arWaiting.length; i++) window.PlaciooAR.prepare(arWaiting[i]);
          arWaiting = [];
        }, { once: true });
        var tag = document.createElement("script");
        tag.src = ORIGIN + "/ar-runtime.js";
        tag.async = true;
        document.head.appendChild(tag);
      })
      .catch(function () {});
  }

  /** Starts AR on this page; false when it can't start here (then the product page should open). */
  function launchAr(modelUrl, onFail) {
    return Boolean(window.PlaciooAR && window.PlaciooAR.version === 2 && window.PlaciooAR.launch(modelUrl, onFail));
  }

  // Google Scene Viewer first, AR inside Chrome as the backup on phones where it
  // crashes (the phone comes straight back). Mirrors src/lib/ar/scene-viewer-backup.ts.
  var SV_KEY = "placioo:scene-viewer-failed";
  var SV_LINK = "intent://arvr.google.com/scene-viewer/";
  var CRASH_MS = 4000;

  function sceneViewerFailed() {
    try {
      return localStorage.getItem(SV_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  /** Opens Scene Viewer from a link /api/share made; false if it isn't one. */
  function openSceneViewer(url, onFailed) {
    if (typeof url !== "string" || url.indexOf(SV_LINK) !== 0) return false;
    var left = 0;
    function onChange() {
      if (document.visibilityState === "hidden") {
        left = Date.now();
        return;
      }
      document.removeEventListener("visibilitychange", onChange);
      if (left && Date.now() - left < CRASH_MS) {
        try {
          localStorage.setItem(SV_KEY, "1");
        } catch (e) {}
        onFailed();
      }
    }
    document.addEventListener("visibilitychange", onChange);
    setTimeout(function () {
      document.removeEventListener("visibilitychange", onChange);
    }, 60000);
    window.location.href = url;
    return true;
  }

  /** Android AR for one product: Scene Viewer, or AR inside Chrome where it failed. False: open the product page. */
  function startAndroidAr(ar, onSceneViewerFailed, onFail) {
    if (!sceneViewerFailed()) {
      return openSceneViewer(ar.androidUrl, function () {
        prepareAr(ar); // ready for the next tap
        onSceneViewerFailed();
      });
    }
    return launchAr(ar.modelUrl, onFail);
  }

  function load(r) {
    var key = path(r);
    if (!cache[key]) {
      cache[key] = fetch(ORIGIN + "/api/share/" + key, { credentials: "omit" }).then(function (response) {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      });
      cache[key].catch(function () {
        delete cache[key]; // a network blip shouldn't break the button for the whole visit
      });
    }
    return cache[key];
  }

  /* ---------------------------------------------------------------- counting */

  // Daily totals only (see /api/track): once per tab session per product and kind, no cookies.
  function count(r, kind) {
    var key = "placioo.counted." + kind + ".button." + r.site + "/" + r.product.toLowerCase();
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch (e) {
      /* storage blocked: count anyway */
    }
    var body = JSON.stringify({ brand: r.site, product: r.product.toLowerCase(), kind: kind, source: "button" });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(ORIGIN + "/api/track", new Blob([body], { type: "text/plain" }))) return;
    } catch (e) {
      /* fall through */
    }
    if (window.fetch) fetch(ORIGIN + "/api/track", { method: "POST", body: body, keepalive: true, credentials: "omit" }).catch(function () {});
  }

  /* ---------------------------------------------------------------- 3D viewer */

  var frames = []; // our iframes on this page: for their size messages and AR requests

  function mountModel(el) {
    var r = ref(el.getAttribute("data-placioo-model"));
    if (!r) return warn(el, "data-placioo-model should look like \"address/product\"");
    var params = [];
    if (el.getAttribute("data-ar") === "false") params.push("ar=0");
    if (el.getAttribute("data-rotate") === "true") params.push("rotate=1");
    if (el.getAttribute("data-background") === "transparent") params.push("bg=transparent");

    var height = el.getAttribute("data-height");
    var frame = document.createElement("iframe");
    frame.src = ORIGIN + "/embed/" + path(r) + (params.length ? "?" + params.join("&") : "");
    frame.title = el.getAttribute("data-title") || "3D view of the product";
    frame.loading = "lazy";
    frame.allow = "xr-spatial-tracking; fullscreen";
    frame.setAttribute("allowfullscreen", "");
    frame.style.cssText =
      "display:block;width:100%;border:0;background:transparent;height:" +
      (height ? (/^\d+$/.test(height) ? height + "px" : height) : el.clientHeight > 0 ? el.clientHeight + "px" : "480px");
    frames.push(frame);
    if (el.getAttribute("data-ar") !== "false" && platform() === "android") {
      load(r).then(function (data) {
        if (data && data.mode !== "local" && sceneViewerFailed()) prepareAr(data.ar);
      }, function () {});
    }
    el.replaceChildren(frame);
  }

  /* ---------------------------------------------------------------- collection widget */


  function mountCollection(el) {
    var r = ref(el.getAttribute("data-placioo-collection"));
    if (!r) return warn(el, "data-placioo-collection should look like \"address/collection\"");
    var params = [];
    var cols = el.getAttribute("data-columns");
    if (cols === "2" || cols === "4") params.push("cols=" + cols);
    if (el.getAttribute("data-prices") === "false") params.push("price=0");
    if (el.getAttribute("data-background") === "transparent") params.push("bg=transparent");

    var frame = document.createElement("iframe");
    frame.src = ORIGIN + "/embed/" + encodeURIComponent(r.site) + "/collections/" + encodeURIComponent(r.product) + (params.length ? "?" + params.join("&") : "");
    frame.title = el.getAttribute("data-title") || "Products in 3D";
    frame.loading = "lazy";
    frame.allow = "xr-spatial-tracking; fullscreen";
    frame.setAttribute("allowfullscreen", "");
    frame.setAttribute("scrolling", "no");
    frame.style.cssText = "display:block;width:100%;border:0;background:transparent;overflow:hidden;height:600px";
    frames.push(frame);
    el.replaceChildren(frame);
  }

  function onMessage(event) {
    if (event.origin !== ORIGIN || !event.data || typeof event.data.type !== "string") return;
    for (var i = 0; i < frames.length; i++) {
      var frame = frames[i];
      if (frame.contentWindow !== event.source) continue;
      if (event.data.type === "placioo:hello") {
        event.source.postMessage({ type: "placioo:host" }, ORIGIN);
      } else if (event.data.type === "placioo:ar") {
        var request = event.data;
        var pageUrl = typeof request.pageUrl === "string" && request.pageUrl.indexOf(ORIGIN + "/") === 0 ? request.pageUrl : null;
        var source = event.source;
        var openFallback = function () {
          if (pageUrl) window.open(pageUrl + "?ar=1", "_blank", "noopener");
        };
        var ar = { androidUrl: request.androidUrl, modelUrl: request.modelUrl, placement: request.placement, scale: request.scale };
        var started = typeof ar.modelUrl === "string" && startAndroidAr(ar, function () {
          source.postMessage({ type: "placioo:ar-retry" }, ORIGIN); // the viewer asks for one more tap
        }, openFallback);
        if (!started) openFallback();
      } else if (event.data.type === "placioo:resize" && typeof event.data.height === "number") {
        frame.style.height = Math.max(120, Math.min(20000, Math.round(event.data.height))) + "px";
      } else if (event.data.type === "placioo:focus") {
        var top = frame.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * 0.6) frame.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
  }

  /* ---------------------------------------------------------------- AR button */

  var STYLE =
    ":host{display:inline-block;position:relative;font:inherit;line-height:1}" +
    "button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:.5em;" +
    "padding:.85em 1.35em;font:600 15px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;cursor:pointer;" +
    "background:var(--c);color:var(--t);border-radius:var(--r);transition:filter .15s;-webkit-tap-highlight-color:transparent}" +
    "button:hover{filter:brightness(1.1)}button:focus-visible{outline:3px solid var(--c);outline-offset:3px}" +
    "button[aria-busy=true]{opacity:.7;cursor:progress}svg{width:1.15em;height:1.15em;flex:none}" +
    ".pop{position:absolute;z-index:2147483000;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);display:flex;gap:14px;" +
    "align-items:center;width:300px;max-width:90vw;box-sizing:border-box;padding:14px;background:#fff;color:#18181b;border-radius:12px;" +
    "border:1px solid rgba(0,0,0,.1);box-shadow:0 12px 32px -8px rgba(0,0,0,.3);font:13px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:left}" +
    ".pop img{width:112px;height:112px;flex:none;border-radius:6px}.pop b{display:block;font-size:14px;margin-bottom:4px}" +
    ".pop p{margin:0;color:#52525b}.x{all:unset;position:absolute;top:6px;right:8px;cursor:pointer;color:#71717a;font-size:18px;line-height:1;padding:4px}";

  var ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/></svg>';

  var RADIUS = { pill: "999px", rounded: "10px", square: "0" };

  function mountButton(el) {
    var r = ref(el.getAttribute("data-placioo-ar"));
    if (!r) return warn(el, "data-placioo-ar should look like \"address/product\"");

    var root = el.shadowRoot || el.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + STYLE + "</style>";
    var host = root.host;
    host.style.setProperty("--c", el.getAttribute("data-color") || "#18181b");
    host.style.setProperty("--t", el.getAttribute("data-text-color") || "#ffffff");
    host.style.setProperty("--r", RADIUS[el.getAttribute("data-shape")] || RADIUS.pill);

    var button = document.createElement("button");
    button.type = "button";
    button.innerHTML = ICON + "<span></span>";
    var text = button.querySelector("span");
    text.textContent = el.getAttribute("data-label") || "View in your room";
    root.appendChild(button);

    var data;
    var state = load(r).then(
      function (result) {
        data = result;
        if (data === null) {
          host.hidden = true; // not shared (any more): show nothing rather than a broken button
          warn(el, "\"" + r.site + "/" + r.product + "\" isn't shared, or sharing was stopped");
        } else if (data.ar === null && data.mode !== "local") {
          host.hidden = true; // the owner turned AR off for this product
        } else {
          if (sceneViewerFailed()) prepareAr(data.ar);
          if (!el.getAttribute("data-label") && data.label) text.textContent = data.label;
          if (data.mode !== "local") count(r, "view");
        }
      },
      function () {
        data = undefined;
      },
    );

    button.addEventListener("click", function () {
      // A tap lets the page open an AR app for a few seconds, so an early tap waits for the
      // product's data and then opens AR; if it's slower than that, the product page opens.
      if (data === undefined) {
        var tapped = Date.now();
        button.setAttribute("aria-busy", "true");
        state.then(function () {
          button.removeAttribute("aria-busy");
          if (data && Date.now() - tapped < 3000) start(data, r, root, button);
          else openPage(data, r);
        });
        return;
      }
      start(data, r, root, button);
    });
  }

  function start(data, r, root, button) {
    if (!data || data.mode === "local" || !data.ar) return openPage(data, r);
    var device = platform();
    if (device === "desktop") return showQr(data, root, button);
    if (IN_APP.test(navigator.userAgent)) return openPage(data, r);

    // Android: Google Scene Viewer, or AR inside Chrome where it crashed; else the product page.
    if (device === "android") {
      var started = startAndroidAr(data.ar, function () {
        showNote(root, button, "Google's AR viewer closed", "It doesn't work on this phone yet. Tap the button again to see it in your room in the browser.");
      }, function () {
        showNote(root, button, "AR couldn't start", "Allow the camera for this site in your browser and try again, or open the product page.");
      });
      if (started) return count(r, "ar");
      return openPage(data, r);
    }
    var link = document.createElement("a");
    if (data.ar.iosUrl && link.relList && link.relList.supports && link.relList.supports("ar")) {
      // AR Quick Look opens from a rel="ar" link that wraps an image.
      count(r, "ar");
      link.rel = "ar";
      link.href = data.ar.iosUrl;
      link.appendChild(document.createElement("img"));
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      setTimeout(function () {
        link.remove();
      }, 1000);
      return;
    }
    openPage(data, r);
  }

  function openPage(data, r) {
    var url = data && data.pageUrl ? data.pageUrl : ORIGIN + "/p/" + path(r);
    window.open(url + (url.indexOf("?") < 0 ? "?" : "&") + "ar=1", "_blank", "noopener");
  }

  function showNote(root, button, title, message) {
    var existing = root.querySelector(".pop");
    if (existing) existing.remove();
    var pop = document.createElement("div");
    pop.className = "pop";
    pop.setAttribute("role", "alert");
    pop.innerHTML = '<div><b></b><p></p></div><button class="x" type="button" aria-label="Close">×</button>';
    pop.querySelector("b").textContent = title;
    pop.querySelector("p").textContent = message;
    pop.querySelector(".x").addEventListener("click", function () {
      pop.remove();
      button.focus();
    });
    root.appendChild(pop);
  }

  function showQr(data, root, button) {
    var existing = root.querySelector(".pop");
    if (existing) return existing.remove();
    var pop = document.createElement("div");
    pop.className = "pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Scan to view in AR");
    pop.innerHTML = '<img alt="QR code that opens this product on a phone"><div><b>Scan to view in AR</b><p></p></div><button class="x" type="button" aria-label="Close">×</button>';
    pop.querySelector("img").src = data.qrUrl;
    pop.querySelector("p").textContent = "Point your phone's camera at the code. AR runs on phones and tablets.";
    root.appendChild(pop);

    function close(event) {
      if (event && event.type === "keydown" && event.key !== "Escape") return;
      if (event && event.type === "pointerdown" && event.composedPath().indexOf(root.host) >= 0) return;
      pop.remove();
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", close, true);
      if (event && event.type === "keydown") button.focus();
    }
    pop.querySelector(".x").addEventListener("click", function () {
      close();
      button.focus();
    });
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", close, true);
  }

  /* ---------------------------------------------------------------- wiring */

  function warn(el, message) {
    if (window.console) console.warn("[Placioo] " + message, el);
  }

  function scan(scope) {
    var root = scope || document;
    root.querySelectorAll("[data-placioo-model],[data-placioo-ar],[data-placioo-collection]").forEach(function (el) {
      if (el.dataset[DONE]) return;
      el.dataset[DONE] = "1";
      if (el.hasAttribute("data-placioo-model")) mountModel(el);
      else if (el.hasAttribute("data-placioo-collection")) mountCollection(el);
      else mountButton(el);
    });
  }

  window.Placioo = { version: "1", scan: function () { scan(); } };
  window.addEventListener("message", onMessage);

  function boot() {
    scan();
    if (window.MutationObserver) {
      var queued = false;
      new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
          queued = false;
          scan();
        });
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
