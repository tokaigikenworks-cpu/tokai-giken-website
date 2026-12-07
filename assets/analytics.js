(() => {
  'use strict';
  const measurementId = 'G-62Y5Y04G7N';
  const storageKey = 'tokai-analytics-choice-v1';
  const maxAge = 180 * 24 * 60 * 60 * 1000;
  const pages = { '/': 'home', '/service': 'service', '/process': 'process', '/contact': 'contact' };
  const path = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const page = pages[path];
  const production = location.protocol === 'https:' && location.hostname === 'tokai-giken.com';
  let choice = null;
  let loaded = false;
  let viewed = false;
  let started = false;
  let leadSent = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && ['granted', 'denied'].includes(saved.value) && saved.expires > Date.now()) choice = saved.value;
  } catch (_) { /* A blocked store must not block the site. */ }

  function gtag() { (window.dataLayer = window.dataLayer || []).push(arguments); }
  const enabled = () => production && Boolean(page) && choice === 'granted';
  const send = (name, params = {}) => {
    if (!enabled()) return false;
    gtag('event', name, { send_to: measurementId, page_type: page, ...params });
    return true;
  };
  const clearCookies = () => {
    document.cookie.split(';').forEach((cookie) => {
      const name = cookie.trim().split('=')[0];
      if (!/^_ga(?:_|$)/.test(name)) return;
      ['', '; Domain=tokai-giken.com', '; Domain=.tokai-giken.com'].forEach((domain) => {
        document.cookie = `${name}=; Max-Age=0; Path=/${domain}; SameSite=Lax; Secure`;
      });
    });
  };
  const start = () => {
    if (!enabled()) return;
    window[`ga-disable-${measurementId}`] = false;
    if (!loaded) {
      loaded = true;
      let referrer = '';
      try { referrer = new URL(document.referrer).origin + '/'; } catch (_) { /* Direct visit. */ }
      // Never pass location.search, hash, form values or inquiry IDs to Google.
      gtag('consent', 'default', {
        analytics_storage: 'granted', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      gtag('set', { page_location: `https://tokai-giken.com${path}`, page_referrer: referrer });
      gtag('js', new Date());
      gtag('config', measurementId, {
        send_page_view: false, allow_google_signals: false,
        allow_ad_personalization_signals: false, cookie_expires: 15552000,
        page_location: `https://tokai-giken.com${path}`, page_referrer: referrer
      });
      const script = document.createElement('script');
      script.async = true;
      script.referrerPolicy = 'strict-origin';
      script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.append(script);
    }
    if (!viewed) { viewed = true; send('page_view'); }
  };

  const panel = document.createElement('aside');
  panel.className = 'analytics-choice';
  panel.setAttribute('aria-label', 'アクセス解析の設定');
  panel.innerHTML = '<p>サイト改善のため、許可された場合にGoogle Analyticsで閲覧・相談操作を計測します。相談内容は送りません。<a href="/privacy">詳しく見る</a></p><div class="analytics-choice-actions"><button type="button" data-choice="granted">許可する</button><button type="button" data-choice="denied">許可しない</button></div>';
  document.body.append(panel);
  const status = document.querySelector('[data-analytics-status]');
  const render = () => {
    panel.hidden = choice !== null;
    document.body.classList.toggle('analytics-choice-open', !panel.hidden);
    if (status) status.textContent = choice === 'granted' ? '現在の設定：許可' : choice === 'denied' ? '現在の設定：許可しない' : '現在の設定：未選択（計測しません）';
  };
  panel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-choice]');
    if (!button) return;
    choice = button.dataset.choice;
    try { localStorage.setItem(storageKey, JSON.stringify({ value: choice, expires: Date.now() + maxAge })); } catch (_) { /* Keep the choice for this page. */ }
    if (choice === 'granted') start();
    else { window[`ga-disable-${measurementId}`] = true; clearCookies(); }
    render();
    document.querySelector('[data-analytics-settings]')?.focus({ preventScroll: true });
  });
  document.querySelectorAll('[data-analytics-settings]').forEach((button) => {
    button.addEventListener('click', () => {
      panel.hidden = false;
      document.body.classList.add('analytics-choice-open');
      panel.querySelector('button').focus();
    });
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    // Apply revocation in other open tabs; re-enabling requires a fresh page.
    choice = null;
    try { const saved = JSON.parse(event.newValue); if (saved?.value === 'denied') choice = 'denied'; } catch (_) { /* Removed or invalid setting. */ }
    window[`ga-disable-${measurementId}`] = true;
    clearCookies();
    render();
  });
  if (choice !== 'granted') { window[`ga-disable-${measurementId}`] = true; clearCookies(); }
  render();
  start();

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    const target = new URL(link.href, location.href);
    if (target.origin !== location.origin || !/^\/contact(?:\.html)?\/?$/.test(target.pathname)) return;
    const placement = link.closest('header') ? 'header' : link.closest('footer') ? 'footer' : 'content';
    send('contact_cta_click', { placement });
  });
  const form = document.querySelector('form[action="/api/contact"]');
  const onStart = (event) => {
    if (!event.target.matches('input:not([type="hidden"]):not([name="website"]), textarea, select')) return;
    if (!started && send('form_start')) started = true;
  };
  form?.addEventListener('input', onStart);
  form?.addEventListener('change', onStart);
  window.tokaiAnalytics = Object.freeze({
    error(type) {
      if (['validation', 'attachment_limit', 'request_failed'].includes(type)) send('form_error', { error_type: type });
    },
    lead() {
      if (!enabled() || leadSent) return Promise.resolve();
      leadSent = true;
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, 800);
        send('generate_lead', { event_callback: () => { clearTimeout(timer); resolve(); }, event_timeout: 700 });
      });
    }
  });
})();
