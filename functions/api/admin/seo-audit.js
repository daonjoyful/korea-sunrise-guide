import { json, getAdminSession } from '../../_shared/auth.js';

const SITE_ORIGIN = 'https://sunrise.dailylife137.com';
const INDEXNOW_KEY = 'a9f4c8e2b1d7403e9c5a2b8f6e1d4a7c';

export async function onRequestGet({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);

  const checks = [];
  const probe = async (label, path, testFn) => {
    try {
      const res = await fetch(`${SITE_ORIGIN}${path}`, { signal: AbortSignal.timeout(6000) });
      const text = await res.text();
      const detail = testFn ? testFn(res.status, text) : { ok: res.ok, note: `HTTP ${res.status}` };
      checks.push({ label, path, status: res.status, ...detail });
    } catch (err) {
      checks.push({ label, path, status: 0, ok: false, note: err.message });
    }
  };

  await Promise.all([
    probe('메인 페이지 · 메타·애드센스', '/', (st, html) => {
      const hasGoogle = html.includes('google-site-verification');
      const hasNaver = html.includes('naver-site-verification');
      const hasBing = html.includes('msvalidate.01');
      const hasAdsense = html.includes('ca-pub-8901961241982505');
      const slots = (html.match(/data-ad-slot="/g) || []).length;
      const ok = st === 200 && hasGoogle && hasNaver && hasBing && hasAdsense && slots >= 3;
      return {
        ok,
        note: `구글:${hasGoogle ? 'O' : 'X'} · 네이버:${hasNaver ? 'O' : 'X'} · 빙:${hasBing ? 'O' : 'X'} · 애드센스 슬롯 ${slots}개`
      };
    }),
    probe('ads.txt (애드센스 판매자)', '/ads.txt', (st, txt) => ({
      ok: st === 200 && txt.includes('pub-8901961241982505'),
      note: txt.trim().slice(0, 64)
    })),
    probe('robots.txt (크롤러 제어)', '/robots.txt', (st, txt) => ({
      ok: st === 200 && txt.includes('Sitemap:'),
      note: txt.includes('Disallow: /admin') ? '관리자 차단 포함 정상' : '정상 (Sitemap 포함)'
    })),
    probe('sitemap.xml (사이트맵)', '/sitemap.xml', (st, txt) => ({
      ok: st === 200 && txt.includes('<urlset'),
      note: `URL ${(txt.match(/<loc>/g) || []).length}개 등록`
    })),
    probe('rss.xml (네이버 RSS)', '/rss.xml', (st, txt) => ({
      ok: st === 200 && txt.includes('<rss'),
      note: `아이템 ${(txt.match(/<item>/g) || []).length}개`
    })),
    probe('개인정보처리방침 (/privacy)', '/privacy', (st) => ({ ok: st === 200, note: `HTTP ${st}` })),
    probe('서비스 소개 (/about)', '/about', (st) => ({ ok: st === 200, note: `HTTP ${st}` }))
  ]);

  const passed = checks.filter((c) => c.ok).length;
  return json({
    ok: true,
    score: Math.round((passed / checks.length) * 100),
    passed,
    total: checks.length,
    checks,
    checkedAt: new Date().toISOString()
  });
}

export async function onRequestPost({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);

  const payload = JSON.stringify({
    host: 'sunrise.dailylife137.com',
    key: INDEXNOW_KEY,
    keyLocation: `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`,
    urlList: [`${SITE_ORIGIN}/`, `${SITE_ORIGIN}/about`, `${SITE_ORIGIN}/privacy`]
  });

  const endpoints = [
    { name: 'Bing IndexNow', url: 'https://www.bing.com/indexnow' },
    { name: 'Naver IndexNow', url: 'https://searchadvisor.naver.com/indexnow' },
    { name: 'IndexNow Global', url: 'https://api.indexnow.org/indexnow' }
  ];

  const results = await Promise.all(
    endpoints.map(async (ep) => {
      try {
        const res = await fetch(ep.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: payload,
          signal: AbortSignal.timeout(7000)
        });
        return { name: ep.name, status: res.status, ok: res.status >= 200 && res.status < 300 };
      } catch (err) {
        return { name: ep.name, status: 0, ok: false, error: err.message };
      }
    })
  );

  return json({ ok: true, results, sentAt: new Date().toISOString() });
}
