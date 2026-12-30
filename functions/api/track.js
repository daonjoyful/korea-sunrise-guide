function classifyReferrer(ref = '') {
  const s = String(ref || '').toLowerCase().trim();
  if (!s) return 'direct';
  try {
    const host = new URL(s).hostname.toLowerCase();
    if (host.includes('sunrise.dailylife137.com')) return 'direct';
    if (host.includes('naver')) return 'naver';
    if (host.includes('google') || host.includes('googleapis')) return 'google';
    if (host.includes('daum') || host.includes('kakao') || host.includes('tistory')) return 'daum';
    if (host.includes('bing')) return 'bing';
    return 'other';
  } catch {
    if (/naver/.test(s)) return 'naver';
    if (/google/.test(s)) return 'google';
    if (/daum|kakao|tistory/.test(s)) return 'daum';
    if (/bing/.test(s)) return 'bing';
    return 'other';
  }
}

function detectDevice(ua = '') {
  const s = String(ua || '').toLowerCase();
  if (/ipad|tablet|sm-t|kindle/.test(s)) return 'tablet';
  if (/mobile|android|iphone|ipod/.test(s)) return 'mobile';
  return 'desktop';
}

function getKstDay(nowMs) {
  const kst = new Date(nowMs + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) {
    return new Response(JSON.stringify({ ok: false }), { status: 200 });
  }

  // Skip obvious bots
  const ua = request.headers.get('User-Agent') || '';
  if (/bot|crawl|spider|slurp|lighthouse|headless/i.test(ua)) {
    return new Response(JSON.stringify({ ok: true, skipped: true }), { status: 200 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: false }), { status: 400 });
  }

  const nowMs = Date.now();
  const ts = Math.floor(nowMs / 1000);
  const dayKst = getKstDay(nowMs);
  const visitorId = String(body.visitorId || 'anon').slice(0, 48);
  const path = String(body.path || '/').slice(0, 120);
  if (path.startsWith('/admin')) {
    return new Response(JSON.stringify({ ok: true, skipped: true }), { status: 200 });
  }

  const title = String(body.title || '').slice(0, 120);
  const referrer = String(body.referrer || '').slice(0, 220);
  const platform = classifyReferrer(referrer);
  const device = detectDevice(ua);
  const city = String(request.cf?.city || '').slice(0, 60);
  const eventType = String(body.eventType || 'pageview').slice(0, 40);
  const spotId = String(body.spotId || '').slice(0, 24);
  const spotName = String(body.spotName || '').slice(0, 80);
  const extra = String(body.extra || '').slice(0, 120);

  try {
    await env.DB.prepare(
      `INSERT INTO sunrise_analytics_hits
       (ts, day_kst, visitor_id, path, title, platform, referrer, device, city, event_type, spot_id, spot_name, extra)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(ts, dayKst, visitorId, path, title, platform, referrer, device, city, eventType, spotId, spotName, extra)
      .run();
  } catch {
    // Non-fatal
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}
