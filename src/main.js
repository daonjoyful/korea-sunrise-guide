import './styles/main.css';
import spotsData from './data/spots.json';
import transportData from './data/transport.json';
import cctvData from './data/cctv.json';
import checklistData from './data/checklist.json';

import { initCountdown } from './modules/countdown.js';
import { SunriseMap } from './modules/map.js';
import { SpotExplorer, escapeHtml } from './modules/explorer.js';
import { TransportSection } from './modules/transport.js';
import { CctvSection } from './modules/cctv.js';
import { ExtrasSection } from './modules/extras.js';
import { fetchPublicConfig, loadGa4Script, trackEvent } from './modules/analytics.js';

const THEME_KEY = 'korea-sunrise-theme';

function initThemeToggle() {
  const html = document.documentElement;
  const btn = document.getElementById('theme-toggle');
  const label = btn?.querySelector('.theme-label');

  const applyTheme = (theme) => {
    html.setAttribute('data-theme', theme);
    if (label) label.textContent = theme === 'dark' ? '라이트' : '다크';
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  };

  let saved = 'dark';
  try {
    saved = localStorage.getItem(THEME_KEY) || 'dark';
  } catch {
    saved = 'dark';
  }
  applyTheme(saved);

  btn?.addEventListener('click', () => {
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });
}

function initIconicTimes(spotsMap, onSelectSpot) {
  const container = document.getElementById('iconic-list');
  if (!container) return;

  const iconicIds = ['1000053', '1000089', '1000056', '1000084', '1000011', '1000096'];
  const items = iconicIds.map((id) => spotsMap.get(id)).filter(Boolean);

  container.innerHTML = items
    .map(
      (spot) => `
      <button type="button" class="iconic-btn" data-iconic-id="${escapeHtml(spot.id)}">
        <span style="min-width:0;">
          <span class="iconic-name">${escapeHtml(spot.name)}</span>
          <span class="iconic-region">${escapeHtml(spot.region)} ${escapeHtml(spot.gugun)}</span>
        </span>
        <span class="iconic-time">${escapeHtml(spot.newYearSunrise)}</span>
      </button>
    `
    )
    .join('');

  container.querySelectorAll('.iconic-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectSpot(btn.dataset.iconicId, { scrollIntoView: true });
    });
  });
}

function initHeroSearch(allSpots, onSelectSpot) {
  const input = document.getElementById('hero-search-input');
  const resultsEl = document.getElementById('hero-search-results');
  const searchBtn = document.getElementById('hero-search-btn');
  if (!input || !resultsEl) return;

  let currentMatches = [];

  const renderResults = (query) => {
    const q = query.trim().toLowerCase();
    if (!q) {
      resultsEl.hidden = true;
      currentMatches = [];
      return;
    }

    currentMatches = allSpots
      .filter((s) => `${s.name} ${s.sido} ${s.region} ${s.gugun} ${s.dong}`.toLowerCase().includes(q))
      .slice(0, 8);

    if (currentMatches.length === 0) {
      resultsEl.innerHTML = `<div style="padding:0.9rem 1rem; color:var(--text-muted); font-size:0.86rem;">일치하는 명소가 없습니다.</div>`;
      resultsEl.hidden = false;
      return;
    }

    resultsEl.innerHTML = currentMatches
      .map(
        (s) => `
        <button type="button" class="search-result-item" data-pick-id="${escapeHtml(s.id)}" role="option">
          <div class="search-result-main">
            <strong>${escapeHtml(s.name)}</strong>
            <span>${escapeHtml(s.address)} · ${s.type === 'sunrise' ? '해돋이' : '해넘이'}</span>
          </div>
          <span class="badge ${s.type === 'sunrise' ? 'badge-gold' : 'badge-coral'}">
            ${s.type === 'sunrise' ? `일출 ${escapeHtml(s.newYearSunrise)}` : `일몰 ${escapeHtml(s.yearEndSunset)}`}
          </span>
        </button>
      `
      )
      .join('');
    resultsEl.hidden = false;

    resultsEl.querySelectorAll('.search-result-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        resultsEl.hidden = true;
        const picked = allSpots.find((x) => x.id === btn.dataset.pickId);
        trackEvent('search', { spotId: picked?.id || '', spotName: picked?.name || '', extra: input.value.trim() });
        input.value = '';
        onSelectSpot(btn.dataset.pickId, { scrollIntoView: true });
      });
    });
  };

  input.addEventListener('input', (e) => renderResults(e.target.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && currentMatches.length > 0) {
      e.preventDefault();
      resultsEl.hidden = true;
      trackEvent('search', { spotId: currentMatches[0].id, spotName: currentMatches[0].name, extra: input.value.trim() });
      onSelectSpot(currentMatches[0].id, { scrollIntoView: true });
    } else if (e.key === 'Escape') {
      resultsEl.hidden = true;
    }
  });

  searchBtn?.addEventListener('click', () => {
    if (currentMatches.length > 0) {
      resultsEl.hidden = true;
      trackEvent('search', { spotId: currentMatches[0].id, spotName: currentMatches[0].name, extra: input.value.trim() });
      onSelectSpot(currentMatches[0].id, { scrollIntoView: true });
    } else {
      document.getElementById('explorer')?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  document.addEventListener('click', (e) => {
    if (!resultsEl.contains(e.target) && e.target !== input) {
      resultsEl.hidden = true;
    }
  });
}

function initManualAdSlots() {
  const slots = document.querySelectorAll('ins.adsbygoogle[data-ad-slot]');
  if (!slots.length) return;
  window.adsbygoogle = window.adsbygoogle || [];
  slots.forEach(() => {
    try {
      window.adsbygoogle.push({});
    } catch {
      // Ignore ad-blocker or duplicate push errors
    }
  });
}

function renderSiteNotice(notice) {
  if (!notice?.enabled || !notice.text) return;
  const header = document.getElementById('top');
  if (!header) return;
  const bar = document.createElement('div');
  bar.className = `site-notice-bar notice-${notice.tone || 'gold'}`;
  const linkHtml = notice.link
    ? ` <a href="${escapeHtml(notice.link)}" target="_blank" rel="noopener noreferrer" class="notice-link">자세히 보기 ↗</a>`
    : '';
  bar.innerHTML = `<div class="container site-notice-inner"><span>📢 ${escapeHtml(notice.text)}${linkHtml}</span></div>`;
  header.parentNode.insertBefore(bar, header);
}

function bindGlobalFeatureTracking() {
  document.addEventListener('click', (e) => {
    const target = e.target.closest('button, a');
    if (!target) return;

    if (target.matches('[data-map-mode="weather"], #open-weather-map-btn')) {
      trackEvent('weather_map', { extra: 'windy_map' });
    } else if (target.matches('#radar-toggle-btn')) {
      trackEvent('weather_map', { extra: 'rain_radar' });
    } else if (target.matches('[data-origin-id], #route-my-location')) {
      trackEvent('route_calc', { extra: target.textContent.trim() });
    } else if (target.matches('[data-stream-id], #jump-cctv-btn')) {
      trackEvent('cctv_watch', { extra: target.textContent.trim().slice(0, 60) });
    } else if (target.matches('a[href*="map.kakao.com"], a[href*="map.naver.com"]')) {
      trackEvent('outbound_nav', { extra: target.textContent.trim().slice(0, 60) });
    } else if (target.matches('input[data-chk-id]')) {
      trackEvent('checklist_toggle', { extra: target.dataset.chkId || '' });
    }
  });
}

function bootstrap() {
  initThemeToggle();
  initCountdown();
  initManualAdSlots();
  bindGlobalFeatureTracking();

  // Log initial pageview
  trackEvent('pageview');

  const spotsMap = new Map(spotsData.spots.map((s) => [s.id, s]));

  const countSunrise = document.getElementById('count-sunrise');
  const countSunset = document.getElementById('count-sunset');
  if (countSunrise) countSunrise.textContent = String(spotsData.counts.sunrise);
  if (countSunset) countSunset.textContent = String(spotsData.counts.sunset);

  const syncedEl = document.getElementById('data-synced-info');
  if (syncedEl && spotsData.syncedAt) {
    const dt = new Date(spotsData.syncedAt);
    syncedEl.textContent = `기상청 명소 데이터 동기화: ${dt.toLocaleDateString('ko-KR')} · 총 ${spotsData.counts.total}곳 (해돋이 ${spotsData.counts.sunrise} / 해넘이 ${spotsData.counts.sunset})`;
  }

  let explorer;
  let initialSpotEventSkipped = false;
  const cctvSection = new CctvSection(cctvData);
  const extrasSection = new ExtrasSection(checklistData);
  const transportSection = new TransportSection({
    transportData,
    spotsMap,
    onSelectSpot: (id, opts) => explorer?.selectSpot(id, opts)
  });

  const sunriseMap = new SunriseMap('sunrise-map', (spotId, opts) => {
    explorer?.selectSpot(spotId, opts);
  });

  explorer = new SpotExplorer({
    spotsData,
    transportGuides: transportData.guides,
    cctvItems: cctvData.items,
    map: sunriseMap,
    onSpotChange: (spot) => {
      transportSection.setSelectedSpot(spot.id);
      cctvSection.setSelectedSpot(spot);
      extrasSection.updateNearbyForSpot(spot);
      if (initialSpotEventSkipped) {
        trackEvent('spot_select', { spotId: spot.id, spotName: spot.name, extra: spot.region });
      } else {
        initialSpotEventSkipped = true;
      }
    },
    onJumpTransport: (spotId) => transportSection.focusSpotGuide(spotId),
    onJumpCctv: (spot) => cctvSection.scrollToSection(spot)
  });

  initIconicTimes(spotsMap, (id, opts) => explorer.selectSpot(id, opts));
  initHeroSearch(spotsData.spots, (id, opts) => explorer.selectSpot(id, opts));

  // Fetch dynamic admin config (GA4 Measurement ID, emergency notice, live CCTV overrides)
  fetchPublicConfig().then((cfg) => {
    if (!cfg) return;
    if (cfg.ga4MeasurementId) {
      loadGa4Script(cfg.ga4MeasurementId);
    }
    if (cfg.notice?.enabled) {
      renderSiteNotice(cfg.notice);
    }
    if (cfg.customLiveStreams && Object.keys(cfg.customLiveStreams).length > 0) {
      let changed = false;
      for (const stream of cctvSection.streams) {
        if (cfg.customLiveStreams[stream.id]) {
          stream.videoId = cfg.customLiveStreams[stream.id];
          changed = true;
        }
      }
      if (changed) cctvSection.renderLivePlayer();
    }
  });
}

bootstrap();
