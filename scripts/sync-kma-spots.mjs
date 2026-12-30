import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'src', 'data', 'spots.json');
const KMA_URL = 'https://www.weather.go.kr/w/special/sunrise/sunrise-place.do';

const SIDO_SHORT_MAP = {
  '강원특별자치도': '강원',
  '경기도': '경기',
  '경상남도': '경남',
  '경상북도': '경북',
  '대구광역시': '대구',
  '대전광역시': '대전',
  '부산광역시': '부산',
  '서울특별시': '서울',
  '울산광역시': '울산',
  '인천광역시': '인천',
  '전남광주통합특별시': '전남·광주',
  '전라남도': '전남',
  '광주광역시': '광주',
  '전북특별자치도': '전북',
  '제주특별자치도': '제주',
  '충청남도': '충남',
  '충청북도': '충북',
  '세종특별자치시': '세종'
};

function parseKoreanTimeToMinutes(str) {
  if (!str) return null;
  const m = String(str).match(/(\d+)\s*시\s*(\d+)\s*분/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatTime24(str) {
  if (!str) return '-';
  const m = String(str).match(/(\d+)\s*시\s*(\d+)\s*분/);
  if (!m) return str.trim();
  return `${String(Number(m[1])).padStart(2, '0')}:${String(Number(m[2])).padStart(2, '0')}`;
}

async function main() {
  console.log(`Fetching KMA sunrise/sunset spots from ${KMA_URL}...`);
  const res = await fetch(KMA_URL, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; KoreaSunriseGuide/1.0)'
    }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while fetching KMA page`);
  }
  const html = await res.text();

  const match = html.match(/var\s+sunrisetZones\s*=\s*JSON\.parse\("([\s\S]*?)"\);/);
  if (!match) {
    throw new Error('Could not locate sunrisetZones JSON in KMA HTML');
  }

  const unescaped = JSON.parse('"' + match[1] + '"');
  const rawZones = JSON.parse(unescaped);

  const dateHeaders = [...html.matchAll(/<th>(\d+월\s*\d+일)<\/th>/g)].map((m) => m[1]);
  const dates = dateHeaders.length >= 4 ? dateHeaders.slice(0, 4) : ['12월 29일', '12월 30일', '12월 31일', '1월 1일'];

  const spots = rawZones
    .filter((z) => z && z.name)
    .map((z) => {
      const lat = Number.parseFloat(z.lat);
      const lon = Number.parseFloat(z.lon);
      const sunrise = Array.isArray(z.sunrise) ? z.sunrise.map(formatTime24) : [];
      const sunset = Array.isArray(z.sunset) ? z.sunset.map(formatTime24) : [];
      const newYearSunrise = sunrise[3] || sunrise[sunrise.length - 1] || '-';
      const yearEndSunset = sunset[2] || sunset[sunset.length - 1] || '-';
      const sunriseMinutes = parseKoreanTimeToMinutes(z.sunrise?.[3] || z.sunrise?.[0]);
      const sunsetMinutes = parseKoreanTimeToMinutes(z.sunset?.[2] || z.sunset?.[0]);

      return {
        id: String(z.id),
        type: z.type === 0 ? 'sunrise' : 'sunset',
        name: String(z.name).trim(),
        sido: String(z.sido || '').trim(),
        region: SIDO_SHORT_MAP[z.sido] || String(z.sido || '').trim(),
        gugun: String(z.gugun || '').trim(),
        dong: String(z.dong || '').trim(),
        address: [z.sido, z.gugun, z.dong].filter(Boolean).join(' '),
        lat: Number.isFinite(lat) ? Number(lat.toFixed(5)) : null,
        lon: Number.isFinite(lon) ? Number(lon.toFixed(5)) : null,
        gridX: z.x ? Number(z.x) : null,
        gridY: z.y ? Number(z.y) : null,
        dongCode: z.dongCode ? String(z.dongCode) : '',
        sunrise,
        sunset,
        newYearSunrise,
        yearEndSunset,
        sunriseMinutes,
        sunsetMinutes
      };
    });

  const payload = {
    source: KMA_URL,
    provider: '기상청 날씨누리 · 한국천문연구원',
    syncedAt: new Date().toISOString(),
    dates,
    counts: {
      total: spots.length,
      sunrise: spots.filter((s) => s.type === 'sunrise').length,
      sunset: spots.filter((s) => s.type === 'sunset').length
    },
    spots
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Saved ${payload.counts.total} spots (sunrise: ${payload.counts.sunrise}, sunset: ${payload.counts.sunset}) -> ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
