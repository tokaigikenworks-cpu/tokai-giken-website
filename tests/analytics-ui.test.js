'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const analytics = fs.readFileSync(path.join(root, 'assets/analytics.js'), 'utf8');
const contact = fs.readFileSync(path.join(root, 'assets/script.js'), 'utf8');
const measurementId = 'G-62Y5Y04G7N';
const key = 'tokai-analytics-choice-v1';
function setup({ url = 'https://tokai-giken.com/contact?email=private@example.test#secret', saved, blockedStore = false } = {}) {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'contact.html'), 'utf8'), {
    url, referrer: 'https://example.test/private?email=private@example.test',
    runScripts: 'outside-only', virtualConsole: new VirtualConsole()
  });
  if (saved) dom.window.localStorage.setItem(key, JSON.stringify(saved));
  if (blockedStore) Object.defineProperty(dom.window, 'localStorage', { get() { throw Error('blocked'); } });
  dom.window.eval(analytics);
  const choose = (value) => dom.window.document.querySelector(`[data-choice="${value}"]`).click();
  const commands = () => Array.from(dom.window.dataLayer || [], (entry) => Array.from(entry));
  const events = (name) => commands().filter((entry) => entry[0] === 'event' && entry[1] === name);
  return { dom, win: dom.window, doc: dom.window.document, choose, commands, events };
}
test('no Google script or events before consent, after refusal, or with expired consent', () => {
  for (const saved of [undefined, { value: 'denied', expires: Date.now() + 100000 }, { value: 'granted', expires: 1 }]) {
    const s = setup({ saved });
    assert.equal(s.doc.querySelector('script[src*="googletagmanager"]'), null);
    assert.equal(s.commands().length, 0);
    s.choose('denied');
    assert.equal(s.commands().length, 0);
    s.dom.window.close();
  }
});
test('consent loads once; URL and referrer are scrubbed; revocation stops events and removes cookies', async () => {
  const s = setup();
  s.choose('granted');
  assert.equal(s.doc.querySelectorAll('script[src*="googletagmanager"]').length, 1);
  assert.equal(s.events('page_view').length, 1);
  const config = s.commands().find((entry) => entry[0] === 'config')[2];
  assert.equal(config.page_location, 'https://tokai-giken.com/contact');
  assert.equal(config.page_referrer, 'https://example.test/');
  assert.equal(config.send_page_view, false);
  assert.equal(config.allow_google_signals, false);
  assert.doesNotMatch(JSON.stringify(s.commands()), /private@|secret|\?email=/);
  s.doc.cookie = '_ga=test; Path=/';
  s.choose('denied');
  await s.win.tokaiAnalytics.lead();
  assert.equal(s.events('generate_lead').length, 0);
  assert.equal(s.win[`ga-disable-${measurementId}`], true);
  assert.doesNotMatch(s.doc.cookie, /_ga=/);
  s.choose('granted');
  assert.equal(s.doc.querySelectorAll('script[src*="googletagmanager"]').length, 1);
  assert.equal(s.events('page_view').length, 1);
  s.dom.window.close();
});
test('preview, internal tools, privacy and direct completion URLs cannot send analytics', async () => {
  for (const url of ['https://preview.pages.dev/contact', 'http://localhost/contact', 'https://tokai-giken.com/estimate', 'https://tokai-giken.com/privacy', 'https://tokai-giken.com/contact-complete.html?id=TG-SECRET']) {
    const s = setup({ url }); s.choose('granted');
    await s.win.tokaiAnalytics.lead();
    assert.equal(s.commands().length, 0, url);
    assert.equal(s.doc.querySelector('script[src*="googletagmanager"]'), null);
    s.dom.window.close();
  }
});
test('input starts once, success counts once, invalid and failed submissions never count as leads', async () => {
  const s = setup(); s.choose('granted');
  let requests = 0; let ok = false;
  s.win.fetch = async () => { requests++; return { ok, json: async () => ({ inquiryId: 'TG-PRIVATE', message: 'private@example.test' }) }; };
  s.win.eval(contact);
  const submit = s.doc.querySelector('.submit');
  submit.click();
  assert.equal(requests, 0);
  assert.equal(s.events('form_error')[0][2].error_type, 'validation');
  for (const [name, value] of Object.entries({ name: 'PRIVATE NAME', email: 'private@example.test', message: 'PRIVATE BODY' })) {
    const input = s.doc.querySelector(`[name="${name}"]`); input.value = value;
    input.dispatchEvent(new s.win.Event('input', { bubbles: true }));
  }
  assert.equal(s.events('form_start').length, 1);
  submit.click(); await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(s.events('generate_lead').length, 0);
  assert.equal(s.events('form_error').at(-1)[2].error_type, 'request_failed');
  ok = true; submit.click(); submit.click();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(requests, 2);
  assert.equal(s.events('generate_lead').length, 1);
  s.events('generate_lead')[0][2].event_callback();
  await s.win.tokaiAnalytics.lead();
  assert.equal(s.events('generate_lead').length, 1);
  assert.doesNotMatch(JSON.stringify(s.commands()), /PRIVATE|private@example|TG-PRIVATE/);
  s.dom.window.close();
});
test('blocked storage and blocked analytics still allow a successful form to reach navigation', async () => {
  const s = setup({ blockedStore: true }); s.choose('granted');
  s.win.fetch = async () => ({ ok: true, json: async () => ({ inquiryId: 'TG-OK' }) });
  let navigations = 0;
  s.dom.virtualConsole.on('jsdomError', (error) => { if (/navigation/.test(error.message)) navigations++; });
  s.win.eval(contact);
  for (const [name, value] of Object.entries({ name: 'test', email: 'test@example.test', message: 'test' })) s.doc.querySelector(`[name="${name}"]`).value = value;
  s.doc.querySelector('.submit').click();
  await new Promise((resolve) => setTimeout(resolve, 950));
  assert.equal(navigations, 1, 'navigation continues despite no Google event callback');
  s.dom.window.close();
});
