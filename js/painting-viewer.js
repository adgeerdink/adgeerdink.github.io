/*
 * Painting viewer: fly to close-ups, or zoom and move freely with mouse, touch
 * or keyboard. Markup: component-library/components/painting-viewer.
 *
 * The view is described by the point of the painting in the middle of the stage
 * (cx, cy: 0-1) and the zoom (1 = the whole painting fits).
 */
(function () {
  'use strict';

  var MAX_ZOOM = 12;
  var LARGE_FROM = 1.35;      // load the large image from this zoom on
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

  function Viewer(root) {
    var stage = root.querySelector('[data-viewer-stage]');
    var canvas = root.querySelector('[data-viewer-canvas]');
    var shade = root.querySelector('[data-viewer-shade]');
    var large = canvas.querySelector('[data-src]');
    var controls = root.querySelector('[data-viewer-controls]');
    var dashes = Array.prototype.slice.call(root.querySelectorAll('[data-viewer-dashes] button'));
    var fullButton = root.querySelector('[data-viewer-full]');
    var stops = Array.prototype.slice.call(root.querySelectorAll('[data-viewer-stops] > li'));
    var ratio = canvas.dataset.width / canvas.dataset.height;
    var view = { cx: 0.5, cy: 0.5, zoom: 1, ox: 0, oy: 0 };
    var current = 0;
    var size = {};

    // Size of the whole painting inside the stage, before zooming
    function measure() {
      var w = stage.clientWidth, h = stage.clientHeight;
      var fitW = Math.min(w, h * ratio);
      size = { w: w, h: h, pw: fitW, ph: fitW / ratio, wide: w > 768 };
      canvas.style.inset = 'auto';
      canvas.style.width = size.pw + 'px';
      canvas.style.height = size.ph + 'px';
    }

    function draw(fly) {
      canvas.classList.toggle('is-flying', !!fly && !reduced.matches);
      var x = size.w / 2 + view.ox - view.cx * size.pw * view.zoom;
      var y = size.h / 2 + view.oy - view.cy * size.ph * view.zoom;
      canvas.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + view.zoom + ')';
      stage.classList.toggle('is-zoomed', view.zoom > 1.01);
      if (view.zoom >= LARGE_FROM) loadLarge();
    }

    function loadLarge() {
      if (!large || large.src) return;
      large.hidden = false;
      large.onload = function () { large.classList.add('is-loaded'); };
      large.src = large.dataset.src;
    }

    function goTo(index, fly) {
      current = (index + stops.length) % stops.length;
      stops.forEach(function (stop, i) { stop.classList.toggle('is-active', i === current); });
      dashes.forEach(function (dash, i) {
        dash.classList.toggle('is-active', i === current);
        dash.setAttribute('aria-current', String(i === current));
      });
      var area = stops[current].dataset.area;
      if (!area) {
        view = { cx: 0.5, cy: 0.5, zoom: 1, ox: 0, oy: 0 };
        shade.classList.remove('is-on');
      } else {
        var a = area.split(',').map(Number);
        // On a wide screen the text is on the left, so the close-up sits right of it
        var ox = size.wide ? Math.min(size.w * 0.16, 230) : 0;
        var room = size.wide ? size.w - 2 * ox - 80 : size.w;
        var zoom = clamp(Math.min(room / (a[2] / 100 * size.pw), size.h * 0.86 / (a[3] / 100 * size.ph)), 1, MAX_ZOOM);
        view = { cx: (a[0] + a[2] / 2) / 100, cy: (a[1] + a[3] / 2) / 100, zoom: zoom, ox: ox, oy: 0 };
        shade.style.setProperty('--sx', (size.w / 2 + ox) + 'px');
        shade.style.setProperty('--sy', size.h / 2 + 'px');
        shade.style.setProperty('--rx', Math.max(a[2] / 100 * size.pw * zoom * 0.95, 220) + 'px');
        shade.style.setProperty('--ry', Math.max(a[3] / 100 * size.ph * zoom * 0.95, 220) + 'px');
        shade.classList.add('is-on');
      }
      draw(fly);
    }

    // Free movement: the light goes on everywhere, the painting stays in view
    function free() {
      shade.classList.remove('is-on');
      view.cx = clamp(view.cx, 0, 1);
      view.cy = clamp(view.cy, 0, 1);
      if (view.zoom <= 1.01) view = { cx: 0.5, cy: 0.5, zoom: 1, ox: 0, oy: 0 };
    }

    // Zoom while keeping the point under (px, py) in place; coordinates in the stage
    function zoomAt(factor, px, py, fly) {
      var zoom = clamp(view.zoom * factor, 1, MAX_ZOOM);
      var dx = px - size.w / 2 - view.ox, dy = py - size.h / 2 - view.oy;
      view.cx += dx / (size.pw * view.zoom) - dx / (size.pw * zoom);
      view.cy += dy / (size.ph * view.zoom) - dy / (size.ph * zoom);
      view.zoom = zoom;
      free();
      draw(fly);
    }

    function point(event) {
      var r = stage.getBoundingClientRect();
      return { x: event.clientX - r.left, y: event.clientY - r.top };
    }

    /* Mouse and touch: one finger moves, two fingers zoom */
    var pointers = {};
    function list() { return Object.keys(pointers).map(function (id) { return pointers[id]; }); }

    stage.addEventListener('pointerdown', function (event) {
      if (event.button) return;
      pointers[event.pointerId] = point(event);
      if (view.zoom > 1.01 || list().length > 1) stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', function (event) {
      var before = pointers[event.pointerId];
      if (!before) return;
      var now = point(event), all = list();
      if (all.length === 2) {
        var other = all[0] === before ? all[1] : all[0];
        var d0 = Math.hypot(before.x - other.x, before.y - other.y), d1 = Math.hypot(now.x - other.x, now.y - other.y);
        if (d0 > 0) zoomAt(d1 / d0, (now.x + other.x) / 2, (now.y + other.y) / 2);
      } else if (view.zoom > 1.01) {
        stage.classList.add('is-dragging');
        view.cx -= (now.x - before.x) / (size.pw * view.zoom);
        view.cy -= (now.y - before.y) / (size.ph * view.zoom);
        free();
        draw();
      }
      pointers[event.pointerId] = now;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (name) {
      stage.addEventListener(name, function (event) {
        delete pointers[event.pointerId];
        stage.classList.remove('is-dragging');
      });
    });
    // Two fingers on a phone would otherwise zoom the whole page
    stage.addEventListener('touchmove', function (event) {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    }, { passive: false });
    stage.addEventListener('dblclick', function (event) {
      var p = point(event);
      zoomAt(2, p.x, p.y, true);
    });
    // Scrolling keeps scrolling the page; Ctrl or Cmd (and pinching a trackpad) zooms
    stage.addEventListener('wheel', function (event) {
      if (!event.ctrlKey && !event.metaKey && document.fullscreenElement !== root) return;
      event.preventDefault();
      var p = point(event);
      zoomAt(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), p.x, p.y);
    }, { passive: false });

    /* Keyboard and buttons */
    function middle(factor) { zoomAt(factor, size.w / 2 + view.ox, size.h / 2 + view.oy, true); }
    stage.addEventListener('keydown', function (event) {
      var actions = {
        ArrowRight: function () { goTo(current + 1, true); },
        ArrowLeft: function () { goTo(current - 1, true); },
        '+': function () { middle(1.5); }, '=': function () { middle(1.5); }, '-': function () { middle(1 / 1.5); },
        Home: function () { goTo(0, true); }
      };
      if (!actions[event.key]) return;
      event.preventDefault();
      actions[event.key]();
    });
    root.querySelector('[data-viewer-prev]').addEventListener('click', function () { goTo(current - 1, true); });
    root.querySelector('[data-viewer-next]').addEventListener('click', function () { goTo(current + 1, true); });
    dashes.forEach(function (dash, i) { dash.addEventListener('click', function () { goTo(i, true); }); });
    root.querySelector('[data-viewer-in]').addEventListener('click', function () { middle(1.6); });
    root.querySelector('[data-viewer-out]').addEventListener('click', function () { middle(1 / 1.6); });
    if (root.requestFullscreen) {
      fullButton.hidden = false;
      fullButton.addEventListener('click', function () {
        if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen();
      });
      document.addEventListener('fullscreenchange', function () {
        fullButton.setAttribute('aria-label', document.fullscreenElement === root ? 'Volledig scherm sluiten' : 'Volledig scherm');
      });
    }

    /* Start: whole painting, or the close-up named in the address (#detail-2) */
    root.classList.add('is-ready');
    controls.hidden = false;
    measure();
    goTo(0);
    function fromHash() {
      var match = /^#detail-(\d+)$/.exec(location.hash);
      if (match && stops[+match[1]]) setTimeout(function () { goTo(+match[1], true); }, 500);
    }
    if (document.querySelector('[data-viewer]') === root) {
      fromHash();
      window.addEventListener('hashchange', fromHash);
    }
    new ResizeObserver(function () { measure(); goTo(current); }).observe(stage);
  }

  function start() { document.querySelectorAll('[data-viewer]:not(.is-ready)').forEach(Viewer); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
