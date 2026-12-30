const weatherCache = new Map();

function evaluateSunriseQuality(cloudCover, precipProb) {
  if (cloudCover == null) {
    return { label: '기상 확인 필요', cls: 'badge-warn', detail: '기상청 공식 동네예보를 함께 확인하세요.' };
  }
  if (cloudCover <= 30 && (precipProb ?? 0) <= 20) {
    return {
      label: '관측 최적 (맑음)',
      cls: 'badge-good',
      detail: `아침 07시 예상 운량 ${cloudCover}% · 수평선 시야 확보 가능성이 높습니다.`
    };
  }
  if (cloudCover <= 65 && (precipProb ?? 0) <= 45) {
    return {
      label: '관측 가능 (구름 조금)',
      cls: 'badge-warn',
      detail: `아침 07시 예상 운량 ${cloudCover}% · 구름 사이로 일출을 볼 가능성이 있습니다.`
    };
  }
  return {
    label: '관측 주의 (흐림/강수)',
    cls: 'badge-bad',
    detail: `아침 07시 예상 운량 ${cloudCover}% · 강수확률 ${precipProb ?? 0}%, 현장 CCTV를 꼭 확인하세요.`
  };
}

export async function fetchSpotWeather(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('좌표 정보 없음');
  }

  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (weatherCache.has(key)) {
    return weatherCache.get(key);
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,wind_speed_10m,cloud_cover` +
    `&hourly=temperature_2m,cloud_cover,precipitation_probability` +
    `&wind_speed_unit=ms&timezone=Asia%2FSeoul&forecast_days=2`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`기상 API 오류 (${res.status})`);
  }
  const data = await res.json();

  // 다음 아침 07:00 시점 찾기
  const times = data.hourly?.time || [];
  const now = new Date();
  let morningIdx = times.findIndex((t) => t.endsWith('T07:00') && new Date(t + '+09:00') > now);
  if (morningIdx === -1) {
    morningIdx = times.findIndex((t) => t.endsWith('T07:00'));
  }

  const morningCloud = morningIdx >= 0 ? data.hourly.cloud_cover?.[morningIdx] : data.current?.cloud_cover;
  const morningTemp = morningIdx >= 0 ? data.hourly.temperature_2m?.[morningIdx] : data.current?.temperature_2m;
  const morningPrecip = morningIdx >= 0 ? data.hourly.precipitation_probability?.[morningIdx] : 0;
  const morningLabel = morningIdx >= 0 ? times[morningIdx].replace('T', ' ').slice(5, 16) : '다음 일출 무렵';

  const result = {
    currentTemp: data.current?.temperature_2m,
    feelsLike: data.current?.apparent_temperature,
    windSpeed: data.current?.wind_speed_10m,
    currentCloud: data.current?.cloud_cover,
    morningLabel,
    morningTemp,
    morningCloud,
    morningPrecip,
    quality: evaluateSunriseQuality(morningCloud, morningPrecip)
  };

  weatherCache.set(key, result);
  return result;
}
