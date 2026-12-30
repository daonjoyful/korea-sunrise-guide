const VISITOR_KEY = 'sunrise_vid_v1';

function getVisitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return `s-${Math.random().toString(36).slice(2, 10)}`;
  }
}

let ga4Loaded = false;

export function loadGa4Script(measurementId) {
  const mid = String(measurementId || '').trim();
  if (!mid || !/^G-[A-Z0-9]+$/i.test(mid) || ga4Loaded) return;
  ga4Loaded = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', mid, { send_page_view: true });

  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(mid)}`;
  document.head.appendChild(s);
}

export function trackEvent(eventType, { spotId = '', spotName = '', extra = '' } = {}) {
  try {
    if (typeof window.gtag === 'function' && eventType !== 'pageview') {
      window.gtag('event', eventType, {
        spot_id: spotId,
        spot_name: spotName,
        detail: extra
      });
    }
  } catch {
    // ignore gtag errors
  }

  try {
    const payload = JSON.stringify({
      visitorId: getVisitorId(),
      path: window.location.pathname || '/',
      title: document.title || '',
      referrer: eventType === 'pageview' ? document.referrer || '' : '',
      eventType,
      spotId,
      spotName,
      extra
    });

    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/track', blob);
    } else {
      fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(() => {});
    }
  } catch {
    // non-fatal
  }
}

export async function fetchPublicConfig() {
  try {
    const res = await fetch('/api/public/config', { cache: 'default' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
