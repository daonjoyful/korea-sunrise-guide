import { fetchSpotWeather } from './weather.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return Infinity;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildExternalLinks(spot) {
  const encodedName = encodeURIComponent(spot.name);
  const encodedFull = encodeURIComponent(`${spot.sido} ${spot.gugun} ${spot.name}`);
  return {
    kakaoRoute:
      Number.isFinite(spot.lat) && Number.isFinite(spot.lon)
        ? `https://map.kakao.com/link/to/${encodedName},${spot.lat},${spot.lon}`
        : `https://map.kakao.com/?q=${encodedFull}`,
    naverSearch: `https://map.naver.com/p/search/${encodedFull}`,
    kmaSpecial: 'https://www.weather.go.kr/w/special/sunrise/sunrise-place.do',
    kmaLocal: spot.dongCode
      ? `https://www.weather.go.kr/w/weather/forecast/short-term.do?dong=${encodeURIComponent(spot.dongCode)}`
      : 'https://www.weather.go.kr/w/weather/forecast/short-term.do'
  };
}

export class SpotExplorer {
  constructor({ spotsData, transportGuides, cctvItems, map, onSpotChange, onJumpTransport, onJumpCctv }) {
    this.spotsData = spotsData;
    this.allSpots = spotsData.spots;
    this.dates = spotsData.dates;
    this.transportMap = new Map(transportGuides.map((g) => [g.spotId, g]));
    this.cctvSpotSet = new Set(cctvItems.flatMap((c) => c.spotIds || []));
    this.map = map;
    this.onSpotChange = onSpotChange;
    this.onJumpTransport = onJumpTransport;
    this.onJumpCctv = onJumpCctv;

    this.state = {
      type: 'sunrise',
      region: '전체',
      query: '',
      sort: 'sunrise',
      selectedId: '1000011', // 기본 선택: 정동진 모래시계공원
      userCoords: null
    };

    this.els = {
      typeTabs: document.querySelectorAll('.type-tab'),
      regionChips: document.getElementById('region-chips'),
      filterInput: document.getElementById('spot-filter-input'),
      sortSelect: document.getElementById('spot-sort-select'),
      locateBtn: document.getElementById('locate-btn'),
      resultCount: document.getElementById('spot-result-count'),
      locationStatus: document.getElementById('location-status'),
      spotList: document.getElementById('spot-list'),
      detailCard: document.getElementById('spot-detail'),
      mapCaption: document.getElementById('map-caption')
    };

    this.bindEvents();
    this.renderRegionChips();
    this.renderAll({ flyToSelected: false });
  }

  bindEvents() {
    this.els.typeTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.type;
        if (type === this.state.type) return;
        this.state.type = type;
        this.state.region = '전체';
        this.els.typeTabs.forEach((b) => {
          const active = b.dataset.type === type;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        this.renderRegionChips();
        const filtered = this.getFilteredSpots();
        if (filtered.length > 0 && !filtered.some((s) => s.id === this.state.selectedId)) {
          this.state.selectedId = filtered[0].id;
        }
        this.renderAll({ flyToSelected: true });
      });
    });

    this.els.filterInput.addEventListener('input', (e) => {
      this.state.query = e.target.value.trim().toLowerCase();
      this.renderListAndMap();
    });

    this.els.sortSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'distance' && !this.state.userCoords) {
        this.requestGeolocation();
      }
      this.state.sort = val;
      this.renderListAndMap();
    });

    this.els.locateBtn.addEventListener('click', () => {
      this.requestGeolocation();
    });
  }

  requestGeolocation() {
    if (!navigator.geolocation) {
      this.els.locationStatus.textContent = '이 브라우저는 위치 기능을 지원하지 않습니다.';
      return;
    }
    this.els.locationStatus.textContent = '위치 확인 중...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.state.userCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        this.state.sort = 'distance';
        this.els.sortSelect.value = 'distance';
        this.els.locationStatus.textContent = '내 위치 거리 계산 적용됨';
        this.renderListAndMap();
        this.renderDetail(this.getSelectedSpot());
      },
      () => {
        this.els.locationStatus.textContent = '위치 권한이 거부되었습니다.';
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  getRegionsForType(type) {
    const counts = new Map();
    for (const s of this.allSpots) {
      if (s.type !== type) continue;
      counts.set(s.region, (counts.get(s.region) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }

  renderRegionChips() {
    const regions = this.getRegionsForType(this.state.type);
    const total = regions.reduce((sum, [, c]) => sum + c, 0);

    const chips = [
      `<button type="button" class="chip ${this.state.region === '전체' ? 'active' : ''}" data-region="전체">전체 (${total})</button>`,
      ...regions.map(
        ([reg, count]) =>
          `<button type="button" class="chip ${this.state.region === reg ? 'active' : ''}" data-region="${escapeHtml(reg)}">${escapeHtml(reg)} (${count})</button>`
      )
    ];

    this.els.regionChips.innerHTML = chips.join('');
    this.els.regionChips.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.state.region = chip.dataset.region;
        this.els.regionChips.querySelectorAll('.chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.region === this.state.region);
        });
        const filtered = this.getFilteredSpots();
        if (filtered.length > 0 && !filtered.some((s) => s.id === this.state.selectedId)) {
          this.state.selectedId = filtered[0].id;
        }
        this.renderAll({ flyToSelected: true });
      });
    });
  }

  getFilteredSpots() {
    const q = this.state.query;
    const list = this.allSpots.filter((s) => {
      if (s.type !== this.state.type) return false;
      if (this.state.region !== '전체' && s.region !== this.state.region) return false;
      if (q) {
        const hay = `${s.name} ${s.sido} ${s.region} ${s.gugun} ${s.dong}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (this.state.sort === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    } else if (this.state.sort === 'distance' && this.state.userCoords) {
      const { lat, lon } = this.state.userCoords;
      list.sort((a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon));
    } else {
      list.sort((a, b) => {
        const aVal = this.state.type === 'sunrise' ? (a.sunriseMinutes ?? 9999) : (a.sunsetMinutes ?? 9999);
        const bVal = this.state.type === 'sunrise' ? (b.sunriseMinutes ?? 9999) : (b.sunsetMinutes ?? 9999);
        return aVal - bVal || a.name.localeCompare(b.name, 'ko');
      });
    }

    return list;
  }

  getSelectedSpot() {
    return this.allSpots.find((s) => s.id === this.state.selectedId) || this.allSpots[0];
  }

  selectSpot(spotId, options = {}) {
    const target = this.allSpots.find((s) => s.id === spotId);
    if (!target) return;

    const typeChanged = target.type !== this.state.type;
    if (typeChanged) {
      this.state.type = target.type;
      this.state.region = '전체';
      this.els.typeTabs.forEach((b) => {
        const active = b.dataset.type === target.type;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      this.renderRegionChips();
    } else if (this.state.region !== '전체' && target.region !== this.state.region) {
      this.state.region = '전체';
      this.renderRegionChips();
    }

    this.state.selectedId = target.id;
    this.renderAll({ flyToSelected: !options.fromMap });

    if (options.scrollIntoView) {
      document.getElementById('explorer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  renderAll({ flyToSelected = false } = {}) {
    this.renderListAndMap();
    const selected = this.getSelectedSpot();
    this.renderDetail(selected);
    if (selected) {
      this.map.focusSpot(selected, flyToSelected);
      this.onSpotChange?.(selected);
    }
  }

  renderListAndMap() {
    const spots = this.getFilteredSpots();
    const labelType = this.state.type === 'sunrise' ? '해돋이' : '해넘이';
    this.els.resultCount.textContent = `총 ${spots.length}개 ${labelType} 명소`;
    this.els.mapCaption.textContent =
      this.state.region === '전체'
        ? `전국 ${labelType} 명소 지도 (${spots.length}곳)`
        : `${this.state.region} ${labelType} 명소 지도 (${spots.length}곳)`;

    if (spots.length === 0) {
      this.els.spotList.innerHTML = `<div style="padding: 1.5rem; text-align: center; color: var(--text-muted);">조건에 맞는 명소가 없습니다. 검색어나 권역 필터를 조정해 보세요.</div>`;
      this.map.renderSpots([], this.state.selectedId);
      return;
    }

    const html = spots
      .map((spot) => {
        const isActive = spot.id === this.state.selectedId;
        const mainTime = spot.type === 'sunrise' ? spot.newYearSunrise : spot.yearEndSunset;
        const timeCaption = spot.type === 'sunrise' ? '1/1 일출' : '12/31 일몰';
        const hasTransport = this.transportMap.has(spot.id);
        const hasCctv = this.cctvSpotSet.has(spot.id);
        const dist = this.state.userCoords
          ? `${Math.round(haversineKm(this.state.userCoords.lat, this.state.userCoords.lon, spot.lat, spot.lon))}km`
          : '';

        return `
          <button type="button" class="spot-item ${isActive ? 'active' : ''}" data-spot-id="${escapeHtml(spot.id)}" role="listitem">
            <div class="spot-item-top">
              <span class="spot-item-name">${escapeHtml(spot.name)}</span>
              <span class="spot-item-time" title="${timeCaption}">${escapeHtml(mainTime)}</span>
            </div>
            <div class="spot-item-addr">${escapeHtml(spot.address)}</div>
            <div class="spot-item-tags">
              <span class="mini-tag">${escapeHtml(spot.region)}</span>
              ${hasTransport ? '<span class="mini-tag mini-tag-accent">교통편 상세</span>' : ''}
              ${hasCctv ? '<span class="mini-tag">CCTV 연계</span>' : ''}
              ${dist ? `<span class="mini-tag">약 ${dist}</span>` : ''}
            </div>
          </button>
        `;
      })
      .join('');

    this.els.spotList.innerHTML = html;
    this.els.spotList.querySelectorAll('.spot-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectSpot(btn.dataset.spotId);
      });
    });

    this.map.renderSpots(spots, this.state.selectedId);
  }

  async renderDetail(spot) {
    if (!spot) return;
    const links = buildExternalLinks(spot);
    const curatedTransport = this.transportMap.get(spot.id);
    const distText = this.state.userCoords
      ? ` · 현재 위치에서 약 ${Math.round(haversineKm(this.state.userCoords.lat, this.state.userCoords.lon, spot.lat, spot.lon))}km`
      : '';

    const typeBadge =
      spot.type === 'sunrise'
        ? '<span class="badge badge-gold">☀ 해돋이 명소</span>'
        : '<span class="badge badge-coral">🌇 해넘이 명소</span>';

    const highlightLabel = spot.type === 'sunrise' ? '1월 1일 일출 시각' : '12월 31일 일몰 시각';
    const highlightTime = spot.type === 'sunrise' ? spot.newYearSunrise : spot.yearEndSunset;

    const headerCells = this.dates.map((d) => `<th>${escapeHtml(d)}</th>`).join('');
    const sunriseCells = spot.sunrise
      .map((t, i) => `<td class="${spot.type === 'sunrise' && i === 3 ? 'highlight-col' : ''}">${escapeHtml(t)}</td>`)
      .join('');
    const sunsetCells = spot.sunset
      .map((t, i) => `<td class="${spot.type === 'sunset' && i === 2 ? 'highlight-col' : ''}">${escapeHtml(t)}</td>`)
      .join('');

    this.els.detailCard.innerHTML = `
      <div class="detail-head">
        <div>
          <div class="detail-title-row">
            ${typeBadge}
            <h3 class="detail-title">${escapeHtml(spot.name)}</h3>
          </div>
          <p class="detail-addr">
            ${escapeHtml(spot.address)} · 위도 ${spot.lat ?? '-'}, 경도 ${spot.lon ?? '-'}${escapeHtml(distText)}
          </p>
        </div>
        <div class="detail-highlight-time">
          <span>${highlightLabel}</span>
          <strong>${escapeHtml(highlightTime)}</strong>
        </div>
      </div>

      <div class="detail-body-grid">
        <div class="sub-box">
          <h4>
            <span>📅 일출 · 일몰 시각표</span>
            <span class="muted-xs">한국천문연구원 제공</span>
          </h4>
          <table class="time-table">
            <thead>
              <tr>
                <th>구분</th>
                ${headerCells}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>일출</th>
                ${sunriseCells}
              </tr>
              <tr>
                <th>일몰</th>
                ${sunsetCells}
              </tr>
            </tbody>
          </table>
        </div>

        <div class="sub-box" id="spot-weather-box">
          <h4>
            <span>🌤 실시간 날씨 &amp; 관측 적합도</span>
            <span class="badge badge-warn">조회 중...</span>
          </h4>
          <p class="weather-forecast-note">Open-Meteo 실시간 기상 데이터를 불러오고 있습니다...</p>
        </div>
      </div>

      ${
        curatedTransport
          ? `
        <div class="curated-inline-tip">
          <div>
            <strong>🚆 상세 교통편 보유 명소</strong> · ${escapeHtml(curatedTransport.recommendedArrival)} — ${escapeHtml(curatedTransport.tips)}
          </div>
          <button type="button" class="btn-outline btn-xs" id="jump-transport-btn">교통편 상세 보기 ↓</button>
        </div>`
          : ''
      }

      <div class="detail-actions">
        <a href="${links.kakaoRoute}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-sm">🗺 카카오맵 길찾기</a>
        <a href="${links.naverSearch}" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🧭 네이버지도 보기</a>
        <a href="${links.kmaLocal}" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🌦 기상청 동네예보</a>
        <button type="button" class="btn-outline btn-sm" id="jump-cctv-btn">📹 관련 CCTV 확인 ↓</button>
      </div>
    `;

    this.els.detailCard.querySelector('#jump-transport-btn')?.addEventListener('click', () => {
      this.onJumpTransport?.(spot.id);
    });
    this.els.detailCard.querySelector('#jump-cctv-btn')?.addEventListener('click', () => {
      this.onJumpCctv?.(spot);
    });

    // 비동기 실시간 기상 데이터 로드
    const currentSpotId = spot.id;
    try {
      const w = await fetchSpotWeather(spot.lat, spot.lon);
      if (this.state.selectedId !== currentSpotId) return; // 다른 명소로 이미 전환됨
      const weatherBox = document.getElementById('spot-weather-box');
      if (!weatherBox) return;

      weatherBox.innerHTML = `
        <h4>
          <span>🌤 실시간 날씨 &amp; 관측 적합도</span>
          <span class="badge ${w.quality.cls}">${escapeHtml(w.quality.label)}</span>
        </h4>
        <div class="weather-metrics">
          <div class="weather-metric">
            <span>현재 기온 (체감)</span>
            <strong>${w.currentTemp != null ? `${w.currentTemp.toFixed(1)}℃` : '-'} (${w.feelsLike != null ? `${w.feelsLike.toFixed(1)}℃` : '-'})</strong>
          </div>
          <div class="weather-metric">
            <span>풍속 / 현재 운량</span>
            <strong>${w.windSpeed != null ? `${w.windSpeed.toFixed(1)} m/s` : '-'} · ${w.currentCloud ?? '-'}%</strong>
          </div>
          <div class="weather-metric">
            <span>일출 무렵(${escapeHtml(w.morningLabel)}) 기온</span>
            <strong>${w.morningTemp != null ? `${w.morningTemp.toFixed(1)}℃` : '-'}</strong>
          </div>
          <div class="weather-metric">
            <span>일출 무렵 운량 / 강수</span>
            <strong>${w.morningCloud ?? '-'}% · ${w.morningPrecip ?? 0}%</strong>
          </div>
        </div>
        <p class="weather-forecast-note">${escapeHtml(w.quality.detail)}</p>
      `;
    } catch {
      if (this.state.selectedId !== currentSpotId) return;
      const weatherBox = document.getElementById('spot-weather-box');
      if (weatherBox) {
        weatherBox.innerHTML = `
          <h4>
            <span>🌤 실시간 날씨</span>
            <span class="badge badge-warn">직접 확인</span>
          </h4>
          <p class="weather-forecast-note">실시간 기상 API 응답이 지연되고 있습니다. 아래 <strong>기상청 동네예보</strong> 버튼을 눌러 최신 날씨를 확인하세요.</p>
        `;
      }
    }
  }
}
