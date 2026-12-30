export const ORIGIN_PRESETS = [
  { id: 'seoul', label: '서울역', lat: 37.5547, lon: 126.9707 },
  { id: 'gangnam', label: '강남역', lat: 37.4979, lon: 127.0276 },
  { id: 'incheon', label: '인천', lat: 37.4563, lon: 126.7052 },
  { id: 'suwon', label: '수원역', lat: 37.266, lon: 127.0001 },
  { id: 'daejeon', label: '대전역', lat: 36.3325, lon: 127.4342 },
  { id: 'daegu', label: '동대구역', lat: 35.8796, lon: 128.6285 },
  { id: 'busan', label: '부산역', lat: 35.1152, lon: 129.0422 },
  { id: 'gwangju', label: '광주송정역', lat: 35.1375, lon: 126.7911 },
  { id: 'gangneung', label: '강릉역', lat: 37.7638, lon: 128.8991 },
  { id: 'jeju', label: '제주공항', lat: 33.5104, lon: 126.4914 }
];

const routeCache = new Map();
const geocodeCache = new Map();

export async function geocodeKoreanOrigin(query) {
  const q = String(query || '').trim();
  if (!q) throw new Error('출발지를 입력해 주세요.');
  if (geocodeCache.has(q)) return geocodeCache.get(q);

  const preset = ORIGIN_PRESETS.find((p) => p.label.includes(q) || q.includes(p.label.replace('역', '')));
  if (preset && q.length <= 4) {
    return preset;
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=kr&limit=1&accept-language=ko&q=${encodeURIComponent(q)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('출발지 검색 응답 오류');
  const rows = await res.json();
  if (!rows.length) {
    throw new Error(`"${q}" 위치를 찾지 못했습니다. 시/군/역 이름으로 검색해 보세요.`);
  }
  const hit = {
    id: `custom-${q}`,
    label: q,
    lat: Number.parseFloat(rows[0].lat),
    lon: Number.parseFloat(rows[0].lon)
  };
  geocodeCache.set(q, hit);
  return hit;
}

export async function fetchDrivingRoute(origin, destination) {
  if (!origin || !destination || !Number.isFinite(destination.lat) || !Number.isFinite(destination.lon)) {
    throw new Error('출발지 또는 목적지 좌표가 올바르지 않습니다.');
  }

  const key = `${origin.lat.toFixed(3)},${origin.lon.toFixed(3)}->${destination.lat.toFixed(3)},${destination.lon.toFixed(3)}`;
  if (routeCache.has(key)) {
    return routeCache.get(key);
  }

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.lon},${origin.lat};${destination.lon},${destination.lat}` +
    `?overview=full&geometries=geojson&steps=true`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('도로 경로 서버 연결에 실패했습니다.');
  }
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error('육로 차량 경로를 찾을 수 없습니다(도서 지역은 여객선/항공 이용).');
  }

  const route = data.routes[0];
  const distanceKm = Number((route.distance / 1000).toFixed(1));
  const durationMin = Math.max(1, Math.round(route.duration / 60));

  // Extract up to 6 distinct major road names from route steps
  const roadNames = [];
  const seen = new Set();
  for (const leg of route.legs || []) {
    for (const step of leg.steps || []) {
      const name = (step.name || '').trim();
      if (!name || name.length < 2 || seen.has(name)) continue;
      if (step.distance >= 1200 || roadNames.length < 2) {
        seen.add(name);
        roadNames.push(name);
      }
      if (roadNames.length >= 6) break;
    }
    if (roadNames.length >= 6) break;
  }

  const result = {
    origin,
    destination,
    distanceKm,
    durationMin,
    roads: roadNames,
    geojson: route.geometry
  };
  routeCache.set(key, result);
  return result;
}

export function formatDurationKo(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

export function computeRecommendedDeparture(sunriseMinutes, durationMin, bufferMin = 60) {
  if (!Number.isFinite(sunriseMinutes)) return null;
  let depart = sunriseMinutes - durationMin - bufferMin;
  let prevDay = false;
  while (depart < 0) {
    depart += 1440;
    prevDay = true;
  }
  const hh = String(Math.floor(depart / 60)).padStart(2, '0');
  const mm = String(depart % 60).padStart(2, '0');
  return {
    text: `${prevDay ? '전날 ' : '당일 '}${hh}:${mm} 출발`,
    bufferMin
  };
}
