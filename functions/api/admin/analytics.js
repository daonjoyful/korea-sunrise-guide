import { json, getAdminSession, getSiteSettings } from '../../_shared/auth.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const VALID_PERIODS = new Set(['today', 'yesterday', '7', '14', '30', '60', '90']);
const EVENT_NAMES = [
  'spot_select',
  'weather_map',
  'route_calc',
  'cctv_watch',
  'outbound_nav',
  'search',
  'checklist_toggle'
];
const PLATFORM_BUCKETS = [
  ['naver', '네이버'],
  ['google', '구글'],
  ['daum', '다음·카카오'],
  ['bing', '빙 (Bing)'],
  ['other', '기타·SNS'],
  ['direct', '직접 방문']
];

function base64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getGoogleAccessToken(serviceAccountJson) {
  const parsed = JSON.parse(serviceAccountJson);
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('GA4 서비스 계정 JSON에 client_email 또는 private_key가 없습니다.');
  }
  const pem = parsed.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const rawKey = atob(pem);
  const keyBytes = new Uint8Array(new ArrayBuffer(rawKey.length));
  for (let i = 0; i < rawKey.length; i++) keyBytes[i] = rawKey.charCodeAt(i);

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const enc = new TextEncoder();
  const iat = Math.floor(Date.now() / 1000);
  const header = base64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = base64url(
    enc.encode(
      JSON.stringify({
        iss: parsed.client_email,
        scope: 'https://www.googleapis.com/auth/analytics.readonly',
        aud: TOKEN_URL,
        iat,
        exp: iat + 600
      })
    )
  );
  const payload = `${header}.${claim}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, enc.encode(payload));

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${payload}.${base64url(new Uint8Array(sig))}`
    }),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) throw new Error(`Google OAuth HTTP ${res.status}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('Google OAuth access_token이 비어 있습니다.');
  return data.access_token;
}

function classifyPlatform(sourceMedium = '') {
  const s = String(sourceMedium || '').toLowerCase();
  if (/naver/.test(s)) return 'naver';
  if (/google|discover/.test(s)) return 'google';
  if (/daum|kakao|tistory/.test(s)) return 'daum';
  if (/bing/.test(s)) return 'bing';
  if (/^\(direct\)|^direct\s*\//.test(s)) return 'direct';
  return 'other';
}

function resolveRanges(rawPeriod) {
  const period = VALID_PERIODS.has(rawPeriod) ? rawPeriod : '30';
  const days = /^\d+$/.test(period) ? Number(period) : 1;
  const range =
    period === 'today'
      ? { startDate: 'today', endDate: 'today' }
      : period === 'yesterday'
        ? { startDate: 'yesterday', endDate: 'yesterday' }
        : { startDate: `${days - 1}daysAgo`, endDate: 'today' };
  const previous =
    period === 'today'
      ? { startDate: 'yesterday', endDate: 'yesterday' }
      : period === 'yesterday'
        ? { startDate: '2daysAgo', endDate: '2daysAgo' }
        : { startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo` };

  const nowMs = Date.now();
  const kstDay = (offsetDays) => {
    const dt = new Date(nowMs + 9 * 60 * 60 * 1000 + offsetDays * 86400000);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  };

  let startDay, endDay, prevStartDay, prevEndDay;
  if (period === 'today') {
    startDay = endDay = kstDay(0);
    prevStartDay = prevEndDay = kstDay(-1);
  } else if (period === 'yesterday') {
    startDay = endDay = kstDay(-1);
    prevStartDay = prevEndDay = kstDay(-2);
  } else {
    startDay = kstDay(-(days - 1));
    endDay = kstDay(0);
    prevStartDay = kstDay(-(days * 2 - 1));
    prevEndDay = kstDay(-days);
  }

  return { period, days, range, previous, startDay, endDay, prevStartDay, prevEndDay };
}

async function queryD1Analytics(db, ranges, mode) {
  const nowSec = Math.floor(Date.now() / 1000);
  const since30m = nowSec - 1800;

  const rtSummary = await db
    .prepare(
      `SELECT COUNT(DISTINCT visitor_id) AS users30m,
              SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS views30m,
              COUNT(*) AS hits30m
       FROM sunrise_analytics_hits WHERE ts >= ?`
    )
    .bind(since30m)
    .first();

  const rtScreensRes = await db
    .prepare(
      `SELECT CASE WHEN spot_name != '' THEN spot_name ELSE path END AS label,
              COUNT(DISTINCT visitor_id) AS users,
              COUNT(*) AS views
       FROM sunrise_analytics_hits
       WHERE ts >= ?
       GROUP BY label
       ORDER BY views DESC LIMIT 12`
    )
    .bind(since30m)
    .all();

  const activeUsers30m = Number(rtSummary?.users30m || 0);
  const views30m = Number(rtSummary?.views30m || 0);
  const topScreens = (rtScreensRes.results || []).map((r) => ({
    title: r.label || '/',
    users: Number(r.users || 0),
    views: Number(r.views || 0)
  }));

  if (mode === 'live') {
    return { activeUsers30m, views30m, topScreens };
  }

  const [curSum, prevSum, dailyRes, platRes, refRes, pagesRes, spotsRes, eventsRes, devRes, cityRes] = await Promise.all([
    db
      .prepare(
        `SELECT SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS views,
                COUNT(DISTINCT visitor_id) AS users,
                COUNT(*) AS total_hits
         FROM sunrise_analytics_hits WHERE day_kst BETWEEN ? AND ?`
      )
      .bind(ranges.startDay, ranges.endDay)
      .first(),
    db
      .prepare(
        `SELECT SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS views,
                COUNT(DISTINCT visitor_id) AS users
         FROM sunrise_analytics_hits WHERE day_kst BETWEEN ? AND ?`
      )
      .bind(ranges.prevStartDay, ranges.prevEndDay)
      .first(),
    db
      .prepare(
        `SELECT day_kst AS date,
                SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS views,
                COUNT(DISTINCT visitor_id) AS users
         FROM sunrise_analytics_hits
         WHERE day_kst BETWEEN ? AND ?
         GROUP BY day_kst ORDER BY day_kst ASC`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT platform, COUNT(*) AS sessions
         FROM sunrise_analytics_hits
         WHERE event_type = 'pageview' AND day_kst BETWEEN ? AND ?
         GROUP BY platform`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT CASE WHEN referrer = '' THEN '(직접 방문)' ELSE referrer END AS label,
                platform, COUNT(*) AS sessions
         FROM sunrise_analytics_hits
         WHERE event_type = 'pageview' AND day_kst BETWEEN ? AND ?
         GROUP BY label, platform ORDER BY sessions DESC LIMIT 10`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT path, MAX(title) AS title, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS users
         FROM sunrise_analytics_hits
         WHERE event_type = 'pageview' AND day_kst BETWEEN ? AND ?
         GROUP BY path ORDER BY views DESC LIMIT 15`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT spot_id, spot_name, COUNT(*) AS hits, COUNT(DISTINCT visitor_id) AS users
         FROM sunrise_analytics_hits
         WHERE spot_name != '' AND day_kst BETWEEN ? AND ?
         GROUP BY spot_id, spot_name ORDER BY hits DESC LIMIT 12`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT event_type, COUNT(*) AS cnt
         FROM sunrise_analytics_hits
         WHERE event_type != 'pageview' AND day_kst BETWEEN ? AND ?
         GROUP BY event_type`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT device, COUNT(*) AS sessions
         FROM sunrise_analytics_hits
         WHERE event_type = 'pageview' AND day_kst BETWEEN ? AND ?
         GROUP BY device ORDER BY sessions DESC`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all(),
    db
      .prepare(
        `SELECT city, COUNT(DISTINCT visitor_id) AS users
         FROM sunrise_analytics_hits
         WHERE city != '' AND day_kst BETWEEN ? AND ?
         GROUP BY city ORDER BY users DESC LIMIT 8`
      )
      .bind(ranges.startDay, ranges.endDay)
      .all()
  ]);

  const platMap = new Map((platRes.results || []).map((r) => [r.platform, Number(r.sessions || 0)]));
  const platforms = PLATFORM_BUCKETS.map(([key, label]) => ({
    key,
    label,
    sessions: platMap.get(key) || 0
  }));

  const events = Object.fromEntries(EVENT_NAMES.map((n) => [n, 0]));
  for (const r of eventsRes.results || []) {
    if (r.event_type in events) events[r.event_type] = Number(r.cnt || 0);
  }

  const devLabels = { mobile: '모바일', desktop: '데스크톱', tablet: '태블릿' };
  const devices = (devRes.results || []).map((r) => ({
    key: r.device,
    label: devLabels[r.device] || r.device,
    sessions: Number(r.sessions || 0)
  }));

  return {
    activeUsers30m,
    views30m,
    topScreens,
    totalViews: Number(curSum?.views || 0),
    totalUsers: Number(curSum?.users || 0),
    totalSessions: Number(curSum?.views || 0),
    previousViews: Number(prevSum?.views || 0),
    previousUsers: Number(prevSum?.users || 0),
    daily: (dailyRes.results || []).map((r) => ({
      date: r.date,
      views: Number(r.views || 0),
      users: Number(r.users || 0)
    })),
    platforms,
    topSources: (refRes.results || []).map((r) => ({
      label: r.label,
      platform: r.platform,
      sessions: Number(r.sessions || 0)
    })),
    topPages: (pagesRes.results || []).map((r) => ({
      path: r.path,
      title: r.title || r.path,
      views: Number(r.views || 0),
      users: Number(r.users || 0)
    })),
    topSpots: (spotsRes.results || []).map((r) => ({
      spotId: r.spot_id,
      spotName: r.spot_name,
      hits: Number(r.hits || 0),
      users: Number(r.users || 0)
    })),
    events,
    devices,
    cities: (cityRes.results || []).map((r) => ({
      city: r.city,
      users: Number(r.users || 0)
    }))
  };
}

async function queryGa4Analytics(propertyId, saJson, ranges, mode) {
  const base = `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}`;
  const token = await getGoogleAccessToken(saJson);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const run = async (path, body) => {
    const r = await fetch(`${base}:${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`GA4 ${path} HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`);
    }
    return await r.json();
  };

  if (mode === 'live') {
    const [rtTotal, rtScreens] = await Promise.all([
      run('runRealtimeReport', { metrics: [{ name: 'activeUsers' }] }).catch(() => ({ rows: [] })),
      run('runRealtimeReport', {
        dimensions: [{ name: 'unifiedScreenName' }],
        metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
        limit: 12
      }).catch(() => ({ rows: [] }))
    ]);
    return {
      configured: true,
      propertyId,
      activeUsers30m: Number(rtTotal.rows?.[0]?.metricValues?.[0]?.value || 0),
      topScreens: (rtScreens.rows || []).map((r) => ({
        title: String(r.dimensionValues?.[0]?.value || '(알 수 없음)'),
        users: Number(r.metricValues?.[0]?.value || 0),
        views: Number(r.metricValues?.[1]?.value || 0)
      }))
    };
  }

  const [rtTotal, rtScreens, sumCur, sumPrev, dailyRes, sourcesRes, pagesRes, eventsRes, devicesRes, citiesRes] =
    await Promise.all([
      run('runRealtimeReport', { metrics: [{ name: 'activeUsers' }] }).catch(() => ({ rows: [] })),
      run('runRealtimeReport', {
        dimensions: [{ name: 'unifiedScreenName' }],
        metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }],
        limit: 12
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        metrics: [
          { name: 'screenPageViews' },
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'engagementRate' },
          { name: 'averageSessionDuration' }
        ]
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.previous],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }]
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
        orderBys: [{ dimension: { dimensionName: 'date' } }]
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'sessionSourceMedium' }],
        metrics: [{ name: 'sessions' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 30
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: 15
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'eventName' }],
        metrics: [{ name: 'eventCount' }],
        dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: EVENT_NAMES } } }
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'deviceCategory' }],
        metrics: [{ name: 'sessions' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }]
      }).catch(() => ({ rows: [] })),
      run('runReport', {
        dateRanges: [ranges.range],
        dimensions: [{ name: 'city' }],
        metrics: [{ name: 'activeUsers' }],
        orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
        limit: 8
      }).catch(() => ({ rows: [] }))
    ]);

  const curRow = sumCur.rows?.[0]?.metricValues || [];
  const prevRow = sumPrev.rows?.[0]?.metricValues || [];

  const platTotals = new Map(PLATFORM_BUCKETS.map(([k]) => [k, 0]));
  const topSources = [];
  for (const r of sourcesRes.rows || []) {
    const sm = r.dimensionValues?.[0]?.value || '(not set)';
    const sessions = Number(r.metricValues?.[0]?.value || 0);
    const pf = classifyPlatform(sm);
    platTotals.set(pf, (platTotals.get(pf) || 0) + sessions);
    if (topSources.length < 10) topSources.push({ label: sm, platform: pf, sessions });
  }

  const events = Object.fromEntries(EVENT_NAMES.map((n) => [n, 0]));
  for (const r of eventsRes.rows || []) {
    const name = r.dimensionValues?.[0]?.value;
    if (name && name in events) events[name] = Number(r.metricValues?.[0]?.value || 0);
  }

  const devLabels = { mobile: '모바일', desktop: '데스크톱', tablet: '태블릿' };
  return {
    configured: true,
    propertyId,
    activeUsers30m: Number(rtTotal.rows?.[0]?.metricValues?.[0]?.value || 0),
    topScreens: (rtScreens.rows || []).map((r) => ({
      title: String(r.dimensionValues?.[0]?.value || '(알 수 없음)'),
      users: Number(r.metricValues?.[0]?.value || 0),
      views: Number(r.metricValues?.[1]?.value || 0)
    })),
    totalViews: Number(curRow[0]?.value || 0),
    totalUsers: Number(curRow[1]?.value || 0),
    totalSessions: Number(curRow[2]?.value || 0),
    engagementRate: Math.round(Number(curRow[3]?.value || 0) * 1000) / 10,
    avgSessionDuration: Math.round(Number(curRow[4]?.value || 0)),
    previousViews: Number(prevRow[0]?.value || 0),
    previousUsers: Number(prevRow[1]?.value || 0),
    daily: (dailyRes.rows || []).map((r) => {
      const d = r.dimensionValues?.[0]?.value || '';
      return {
        date: d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d,
        views: Number(r.metricValues?.[0]?.value || 0),
        users: Number(r.metricValues?.[1]?.value || 0)
      };
    }),
    platforms: PLATFORM_BUCKETS.map(([key, label]) => ({
      key,
      label,
      sessions: platTotals.get(key) || 0
    })),
    topSources,
    topPages: (pagesRes.results || pagesRes.rows || []).map((r) => ({
      path: r.dimensionValues?.[0]?.value || '/',
      title: r.dimensionValues?.[1]?.value || '/',
      views: Number(r.metricValues?.[0]?.value || 0),
      users: Number(r.metricValues?.[1]?.value || 0)
    })),
    events,
    devices: (devicesRes.rows || []).map((r) => {
      const k = String(r.dimensionValues?.[0]?.value || 'other').toLowerCase();
      return { key: k, label: devLabels[k] || k, sessions: Number(r.metricValues?.[0]?.value || 0) };
    }),
    cities: (citiesRes.rows || [])
      .map((r) => ({ city: r.dimensionValues?.[0]?.value || '(미상)', users: Number(r.metricValues?.[0]?.value || 0) }))
      .filter((c) => c.city !== '(not set)')
  };
}

export async function onRequestGet({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') || 'full';
  const ranges = resolveRanges(url.searchParams.get('period') || '30');

  const [settings, d1] = await Promise.all([
    getSiteSettings(env.DB),
    queryD1Analytics(env.DB, ranges, mode)
  ]);

  const propertyId = String(env.GA4_PROPERTY_ID || settings.ga4PropertyId || '').trim().replace(/^properties\//, '');
  const saJson = String(env.GA4_SERVICE_ACCOUNT_JSON || settings.ga4ServiceAccountJson || '').trim();

  let ga4 = {
    configured: false,
    measurementId: settings.ga4MeasurementId || '',
    propertyId: propertyId || '',
    message: 'GA4 속성 ID와 서비스 계정 JSON을 설정하면 GA4 실시간 30분·기간별 리포트가 자동 연동됩니다.'
  };

  if (propertyId && saJson) {
    try {
      ga4 = await queryGa4Analytics(propertyId, saJson, ranges, mode);
      ga4.measurementId = settings.ga4MeasurementId || '';
    } catch (err) {
      ga4 = {
        configured: true,
        propertyId,
        measurementId: settings.ga4MeasurementId || '',
        error: `GA4 API 조회 오류: ${err instanceof Error ? err.message : String(err)}`
      };
    }
  }

  return json({
    ok: true,
    period: ranges.period,
    mode,
    d1,
    ga4,
    checkedAt: new Date().toISOString()
  });
}
