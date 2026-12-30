import { getSiteSettings } from '../../_shared/auth.js';

export async function onRequestGet({ env }) {
  const settings = await getSiteSettings(env.DB);
  return new Response(
    JSON.stringify({
      ga4MeasurementId: settings.ga4MeasurementId || '',
      notice: settings.notice?.enabled ? settings.notice : { enabled: false },
      customLiveStreams: settings.customLiveStreams || {}
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60'
      }
    }
  );
}
