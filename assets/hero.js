(() => {
  'use strict';
  const carousel = document.querySelector('[data-hero-carousel]');
  if (!carousel) return;
  const slides = [...carousel.querySelectorAll('[data-hero-slide]')];
  const selectors = [...carousel.querySelectorAll('[data-hero-select]')];
  const controls = carousel.querySelector('[data-hero-controls]');
  const pause = carousel.querySelector('[data-hero-pause]');
  const status = carousel.querySelector('[data-hero-status]');
  if (slides.length < 2 || selectors.length !== slides.length || !controls || !pause) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const rotationInterval = 4000; // Shared by desktop and mobile.
  let current = 0;
  let timer;
  let request = 0;
  // Respect reduced motion initially, while allowing an explicit Play action.
  let userPaused = motion.matches;
  let focused = false;
  let hovered = false;
  let visible = true;
  const canPlay = () => !userPaused && !focused && !hovered && visible && !document.hidden;
  const stop = () => { window.clearTimeout(timer); timer = undefined; };
  const schedule = () => {
    stop();
    if (canPlay()) timer = window.setTimeout(() => show((current + 1) % slides.length, false), rotationInterval);
  };
  const renderPause = () => {
    pause.textContent = userPaused ? '自動切替を再生' : '一時停止';
    pause.setAttribute('aria-label', userPaused ? '画像の自動切り替えを再開' : '画像の自動切り替えを一時停止');
  };
  async function show(index, manual) {
    stop();
    const token = ++request;
    if (manual) {
      carousel.classList.add('has-motion-consent');
      userPaused = true;
      renderPause();
    }
    const image = slides[index].querySelector('img');
    try {
      if (image?.decode) await image.decode();
    } catch (_) {
      // Retain the current image if the next asset cannot load.
      if (token === request) schedule();
      return;
    }
    if (token !== request || (!manual && !canPlay())) return;
    current = index;
    slides.forEach((slide, i) => {
      slide.classList.toggle('is-active', i === index);
      slide.setAttribute('aria-hidden', String(i !== index));
      selectors[i].setAttribute('aria-pressed', String(i === index));
    });
    if (manual && status) status.textContent = slides[index].getAttribute('aria-label');
    schedule();
  }
  selectors.forEach((button, index) => button.addEventListener('click', () => show(index, true)));
  pause.addEventListener('click', () => {
    userPaused = !userPaused;
    // Explicit playback must work while focus or the pointer remains on Play.
    if (!userPaused) {
      carousel.classList.add('has-motion-consent');
      focused = false;
      hovered = false;
    }
    renderPause();
    schedule();
  });
  carousel.addEventListener('focusin', () => { focused = true; schedule(); });
  carousel.addEventListener('focusout', event => { focused = carousel.contains(event.relatedTarget); schedule(); });
  carousel.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; schedule(); } });
  carousel.addEventListener('pointerleave', () => { hovered = false; schedule(); });
  document.addEventListener('visibilitychange', schedule);
  motion.addEventListener('change', () => {
    // A new system request to reduce motion stops playback again.
    if (motion.matches) {
      userPaused = true;
      carousel.classList.remove('has-motion-consent');
    }
    renderPause();
    schedule();
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; schedule(); });
    observer.observe(carousel);
  }
  controls.hidden = false;
  renderPause();
  schedule();
})();
