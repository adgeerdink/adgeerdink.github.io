/*
 * Behaviour shared by all pages: menu, video banner, candle, agenda, timeline, sliders.
 */
(function () {
  'use strict';

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Header: hides on the way down, returns on the way up */
  function setupHeader(header) {
    var toggle = header.querySelector('[data-menu-toggle]');
    var last = window.scrollY;

    function update() {
      var y = Math.max(window.scrollY, 0);
      header.classList.toggle('is-scrolled', y > window.innerHeight * 0.6);
      if (Math.abs(y - last) < 6) return;
      header.classList.toggle('is-hidden', y > last && y > 120);
      last = y;
    }
    window.addEventListener('scroll', update, { passive: true });
    update();

    function setOpen(open) {
      header.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      document.documentElement.style.overflow = open ? 'hidden' : '';
    }
    toggle.addEventListener('click', function () { setOpen(!header.classList.contains('is-open')); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && header.classList.contains('is-open')) { setOpen(false); toggle.focus(); }
    });
    window.matchMedia('(min-width: 769px)').addEventListener('change', function () { setOpen(false); });
  }

  /* Video banner: the still image stays for less motion or when saving data */
  function setupVideo(video) {
    var saveData = navigator.connection && navigator.connection.saveData;
    function update() {
      if (reducedMotion.matches || saveData) {
        video.pause();
        video.classList.remove('is-playing');
        return;
      }
      if (!video.src) video.src = video.dataset.src;
      video.muted = true;
      var started = video.play();
      if (started) started.catch(function () { /* the still image remains */ });
    }
    video.addEventListener('playing', function () { video.classList.add('is-playing'); });
    reducedMotion.addEventListener('change', update);
    update();
    // No need to play while it is out of view
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) update(); else video.pause();
    }).observe(video);
  }

  /*
   * Candle: the light follows the pointer or finger. Left alone, it wanders
   * slowly along the close-ups of the painting that are in view.
   */
  function setupCandle(section) {
    if (getComputedStyle(section).display === 'none') return;   // another season
    var image = section.querySelector('img');
    var light = section.querySelector('[data-candle-light]');
    var ratio = image.getAttribute('width') / image.getAttribute('height');
    var x = null, y = null, target = null, stop = 0, frame = 0, restUntil = 0, nextStop = 0;

    // Close-ups as points in the section, given how the painting is cropped
    function points() {
      var w = section.clientWidth, h = section.clientHeight;
      var pw = Math.max(w, h * ratio), ph = pw / ratio;
      var position = getComputedStyle(image).objectPosition.split(' ').map(parseFloat);
      var left = (w - pw) * position[0] / 100, top = (h - ph) * position[1] / 100;
      return section.dataset.stops.split(';').map(function (area) {
        var a = area.split(',').map(Number);
        return { x: left + (a[0] + a[2] / 2) / 100 * pw, y: top + (a[1] + a[3] / 2) / 100 * ph };
      }).filter(function (p) { return p.x > 0 && p.x < w && p.y > 0 && p.y < h; })
        // The text is at the bottom: keep the light just above it
        .map(function (p) { return { x: p.x, y: Math.min(p.y, h * 0.62) }; });
    }

    function place() {
      light.style.setProperty('--x', x.toFixed(1) + 'px');
      light.style.setProperty('--y', y.toFixed(1) + 'px');
    }

    function tick(now) {
      if (now > restUntil && now > nextStop) {
        var all = points();
        if (all.length) target = all[stop++ % all.length];
        nextStop = now + 5200;
      }
      // Quick behind the pointer, slow when wandering
      var speed = now < restUntil ? 0.16 : 0.014;
      x += (target.x - x) * speed;
      y += (target.y - y) * speed;
      place();
      frame = requestAnimationFrame(tick);
    }

    function follow(event) {
      var r = section.getBoundingClientRect();
      target = { x: event.clientX - r.left, y: event.clientY - r.top };
      restUntil = performance.now() + 4000;
      if (reducedMotion.matches) { x = target.x; y = target.y; place(); }
    }
    section.addEventListener('pointermove', follow);
    section.addEventListener('pointerdown', follow);

    target = points()[0] || { x: section.clientWidth / 2, y: section.clientHeight * 0.45 };
    x = target.x;
    y = target.y;
    stop = 1;
    place();

    new IntersectionObserver(function (entries) {
      cancelAnimationFrame(frame);
      if (!entries[0].isIntersecting || reducedMotion.matches) return;
      nextStop = performance.now() + 2500;
      frame = requestAnimationFrame(tick);
    }).observe(section);
  }

  /* Agenda: hide what has passed since the last build, then apply the limit */
  function setupAgenda(agenda) {
    var now = new Date();
    var today = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
    var limit = Number(agenda.dataset.agendaLimit) || Infinity;
    var shown = 0;
    agenda.querySelectorAll('[data-last-day]').forEach(function (item) {
      item.hidden = item.dataset.lastDay < today || shown >= limit;
      if (!item.hidden) shown++;
    });
    if (shown) return;
    // On the home page an empty block disappears; the agenda page says so
    if (limit !== Infinity) agenda.hidden = true;
    else agenda.querySelector('[data-agenda-empty]').hidden = false;
  }

  /* Timeline: filter by category; the choice is kept in the address (?soort=lezing) */
  function setupTimeline(timeline) {
    var filter = timeline.querySelector('[data-timeline-filter]');
    if (!filter) return;
    var chips = Array.prototype.slice.call(filter.querySelectorAll('button'));

    function show(category) {
      if (!chips.some(function (chip) { return chip.dataset.category === category; })) category = '';
      chips.forEach(function (chip) { chip.setAttribute('aria-pressed', String(chip.dataset.category === category)); });
      timeline.querySelectorAll('[data-timeline-year]').forEach(function (year) {
        var any = false;
        year.querySelectorAll('li[data-category]').forEach(function (item) {
          item.hidden = !!category && item.dataset.category !== category;
          if (!item.hidden) any = true;
        });
        year.hidden = !any;
      });
      return category;
    }
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var category = show(chip.dataset.category);
        history.replaceState(null, '', category ? '?soort=' + category : location.pathname);
      });
    });
    filter.hidden = false;
    show(new URLSearchParams(location.search).get('soort') || '');
  }

  /* Slider: arrows move one card; hidden when everything fits */
  function setupSlider(slider) {
    var track = slider.querySelector('[data-slider-track]');
    var controls = slider.querySelector('[data-slider-controls]');
    var prev = controls.querySelector('[data-slider-prev]');
    var next = controls.querySelector('[data-slider-next]');

    function update() {
      var room = track.scrollWidth - track.clientWidth;
      controls.hidden = room < 2;
      prev.disabled = track.scrollLeft < 2;
      next.disabled = track.scrollLeft > room - 2;
    }
    function move(direction) {
      var step = track.firstElementChild.offsetWidth + parseFloat(getComputedStyle(track).columnGap);
      track.scrollBy({ left: direction * step, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
    prev.addEventListener('click', function () { move(-1); });
    next.addEventListener('click', function () { move(1); });
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  function each(selector, setup) { document.querySelectorAll(selector).forEach(setup); }
  document.addEventListener('DOMContentLoaded', function () {
    each('[data-header]', setupHeader);
    each('[data-banner-video]', setupVideo);
    each('[data-candle]', setupCandle);
    each('[data-agenda]', setupAgenda);
    each('[data-timeline]', setupTimeline);
    each('[data-slider]', setupSlider);
  });
})();
