'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets/hero.js'), 'utf8');
function setup(reduced = false) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window, doc = win.document;
  const timers = new Map(); let next = 0, changeMotion, visibility;
  win.setTimeout = (callback, delay) => { timers.set(++next, { callback, delay }); return next; };
  win.clearTimeout = id => timers.delete(id);
  const motion = { matches: reduced, addEventListener: (_, cb) => { changeMotion = cb; } };
  win.matchMedia = () => motion;
  win.IntersectionObserver = class { constructor(cb) { visibility = cb; } observe() {} };
  doc.querySelectorAll('[data-hero-slide] img').forEach(img => { img.decode = async () => {}; });
  win.eval(script);
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
  return { dom, win, doc, timers, flush,
    active: () => doc.querySelector('.brand-slide.is-active').id,
    click: index => doc.querySelectorAll('[data-hero-select]')[index].click(),
    tick: async () => { const [id, timer] = timers.entries().next().value; timers.delete(id); assert.equal(timer.delay, 4000); await timer.callback(); },
    reduce: value => { motion.matches = value; changeMotion(); },
    inView: value => visibility([{ isIntersecting: value }])
  };
}
test('auto rotation follows all three domains; manual selection stops rotation', async () => {
  const s = setup();
  assert.deepEqual([...s.doc.querySelectorAll('[data-hero-slide]')].map(el => el.id), ['hero-cad', 'hero-development', 'hero-archive']);
  assert.deepEqual([...s.doc.querySelectorAll('[data-hero-select]')].map(el => el.getAttribute('aria-controls')), ['hero-cad', 'hero-development', 'hero-archive']);
  assert.equal(s.active(), 'hero-cad');
  await s.tick(); assert.equal(s.active(), 'hero-development');
  await s.tick(); assert.equal(s.active(), 'hero-archive');
  await s.tick(); assert.equal(s.active(), 'hero-cad');
  s.click(2); await s.flush();
  assert.equal(s.active(), 'hero-archive');
  assert.equal(s.timers.size, 0);
  assert.equal(s.doc.querySelectorAll('[data-hero-select][aria-pressed="true"]').length, 1);
  assert.equal(s.doc.querySelectorAll('[data-hero-slide][aria-hidden="false"]').length, 1);
  s.doc.querySelector('[data-hero-pause]').click();
  assert.equal(s.timers.size, 1);
  s.dom.window.close();
});
test('reduced motion disables autoplay, permits manual selection, and tracks preference changes', async () => {
  const s = setup(true);
  const carousel = s.doc.querySelector('[data-hero-carousel]');
  assert.equal(carousel.classList.contains('has-motion-consent'), false);
  assert.equal(s.timers.size, 0);
  assert.equal(s.doc.querySelector('[data-hero-pause]').disabled, false);
  s.click(1); await s.flush(); assert.equal(s.active(), 'hero-development');
  assert.equal(carousel.classList.contains('has-motion-consent'), true);
  s.reduce(false); assert.equal(s.timers.size, 0); // Preserve manual pause.
  s.doc.querySelector('[data-hero-pause]').click(); assert.equal(s.timers.size, 1);
  s.reduce(true); assert.equal(s.timers.size, 0);
  assert.equal(carousel.classList.contains('has-motion-consent'), false);
  s.dom.window.close();
});

test('reduced motion starts paused but explicit Play rotates every four seconds and Pause stops it', async () => {
  const s = setup(true);
  const play = s.doc.querySelector('[data-hero-pause]');
  assert.equal(s.timers.size, 0);
  assert.equal(play.textContent, '自動切替を再生');
  play.focus(); play.click();
  assert.equal(s.doc.querySelector('[data-hero-carousel]').classList.contains('has-motion-consent'), true);
  assert.equal(play.textContent, '一時停止');
  await s.tick(); assert.equal(s.active(), 'hero-development');
  await s.tick(); assert.equal(s.active(), 'hero-archive');
  play.click(); assert.equal(s.timers.size, 0);
  s.inView(false); s.inView(true); assert.equal(s.timers.size, 0);
  play.click(); assert.equal(s.timers.size, 1);
  s.reduce(false); s.reduce(true); assert.equal(s.timers.size, 0);
  s.dom.window.close();
  const fresh = setup(true);
  assert.equal(fresh.timers.size, 0); // Playback permission never overrides future visits.
  fresh.dom.window.close();
});

test('explicit Play resumes while focused or hovered, including after touch selection', async () => {
  for (const pointerType of ['touch', 'mouse']) {
    const s = setup();
    const carousel = s.doc.querySelector('[data-hero-carousel]');
    const enter = new s.win.Event('pointerenter'); enter.pointerType = pointerType;
    carousel.dispatchEvent(enter);
    assert.equal(s.timers.size, pointerType === 'mouse' ? 0 : 1);
    s.doc.querySelector('[data-hero-select]').focus();
    s.click(1); await s.flush();
    const play = s.doc.querySelector('[data-hero-pause]');
    play.focus(); play.click();
    assert.equal(s.timers.size, 1);
    await s.tick(); assert.equal(s.active(), 'hero-archive');
    s.dom.window.close();
  }
});
test('focus, hover, hidden tabs and offscreen state suspend rotation', () => {
  const s = setup(); const carousel = s.doc.querySelector('[data-hero-carousel]');
  s.doc.querySelector('[data-hero-select]').focus(); assert.equal(s.timers.size, 0);
  s.doc.querySelector('.hero-service-link').focus(); assert.equal(s.timers.size, 1);
  const enter = new s.win.Event('pointerenter'); enter.pointerType = 'mouse';
  carousel.dispatchEvent(enter); assert.equal(s.timers.size, 0);
  carousel.dispatchEvent(new s.win.Event('pointerleave')); assert.equal(s.timers.size, 1);
  s.inView(false); assert.equal(s.timers.size, 0);
  s.inView(true); assert.equal(s.timers.size, 1);
  Object.defineProperty(s.doc, 'hidden', { configurable: true, value: true });
  s.doc.dispatchEvent(new s.win.Event('visibilitychange')); assert.equal(s.timers.size, 0);
  s.dom.window.close();
});
test('failed or stale image decoding never blanks or overrides a newer selection', async () => {
  const s = setup(); const images = s.doc.querySelectorAll('[data-hero-slide] img');
  images[1].decode = async () => { throw Error('load failed'); };
  await s.tick(); assert.equal(s.active(), 'hero-cad');
  let finish; images[1].decode = () => new Promise(resolve => { finish = resolve; });
  s.click(1); s.click(2); await s.flush();
  finish(); await s.flush(); assert.equal(s.active(), 'hero-archive');
  assert.equal(s.timers.size, 0);
  s.dom.window.close();
});
