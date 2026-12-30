import { json, getAdminSession, getSiteSettings, saveSiteSettings } from '../../_shared/auth.js';

export async function onRequestGet({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);

  const settings = await getSiteSettings(env.DB);
  return json({
    ok: true,
    settings: {
      ga4MeasurementId: settings.ga4MeasurementId || '',
      ga4PropertyId: settings.ga4PropertyId || '',
      hasServiceAccountJson: Boolean(settings.ga4ServiceAccountJson),
      notice: settings.notice,
      customLiveStreams: settings.customLiveStreams || {},
      naverReport: settings.naverReport
    }
  });
}

export async function onRequestPut({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '잘못된 JSON 요청입니다.' }, 400);
  }

  const current = await getSiteSettings(env.DB);
  const next = { ...current };

  if (typeof body.ga4MeasurementId === 'string') {
    next.ga4MeasurementId = body.ga4MeasurementId.trim();
  }
  if (typeof body.ga4PropertyId === 'string') {
    next.ga4PropertyId = body.ga4PropertyId.trim().replace(/^properties\//, '');
  }
  if (typeof body.ga4ServiceAccountJson === 'string') {
    const trimmed = body.ga4ServiceAccountJson.trim();
    if (trimmed === '__CLEAR__') {
      next.ga4ServiceAccountJson = '';
    } else if (trimmed.length > 0) {
      try {
        const parsed = JSON.parse(trimmed);
        if (!parsed.client_email || !parsed.private_key) {
          return json({ ok: false, error: '서비스 계정 JSON에 client_email 또는 private_key가 없습니다.' }, 400);
        }
        next.ga4ServiceAccountJson = trimmed;
      } catch {
        return json({ ok: false, error: '서비스 계정 JSON 형식이 올바르지 않습니다.' }, 400);
      }
    }
  }
  if (body.notice && typeof body.notice === 'object') {
    next.notice = {
      enabled: Boolean(body.notice.enabled),
      tone: ['gold', 'coral', 'info'].includes(body.notice.tone) ? body.notice.tone : 'gold',
      text: String(body.notice.text || '').trim().slice(0, 220),
      link: String(body.notice.link || '').trim().slice(0, 300)
    };
  }
  if (body.customLiveStreams && typeof body.customLiveStreams === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(body.customLiveStreams)) {
      const vid = String(v || '').trim();
      if (vid && /^[a-zA-Z0-9_-]{6,20}$/.test(vid)) clean[k] = vid;
    }
    next.customLiveStreams = clean;
  }
  if (body.naverReport && typeof body.naverReport === 'object') {
    next.naverReport = {
      updatedAt: new Date().toISOString(),
      rawText: String(body.naverReport.rawText || '').slice(0, 12000),
      rows: Array.isArray(body.naverReport.rows) ? body.naverReport.rows.slice(0, 50) : []
    };
  }

  await saveSiteSettings(env.DB, next);
  return json({
    ok: true,
    settings: {
      ga4MeasurementId: next.ga4MeasurementId,
      ga4PropertyId: next.ga4PropertyId,
      hasServiceAccountJson: Boolean(next.ga4ServiceAccountJson),
      notice: next.notice,
      customLiveStreams: next.customLiveStreams,
      naverReport: next.naverReport
    }
  });
}
