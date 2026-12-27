/*
 * Behaviour shared by all pages: menu, video banner, agenda, timeline.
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

  function each(selector, setup) { document.querySelectorAll(selector).forEach(setup); }
  document.addEventListener('DOMContentLoaded', function () {
    each('[data-header]', setupHeader);
    each('[data-banner-video]', setupVideo);
    each('[data-agenda]', setupAgenda);
    each('[data-timeline]', setupTimeline);
  });
})();
