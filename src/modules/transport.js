import { escapeHtml } from './explorer.js';

export class TransportSection {
  constructor({ transportData, spotsMap, onSelectSpot }) {
    this.data = transportData;
    this.spotsMap = spotsMap;
    this.onSelectSpot = onSelectSpot;
    this.state = {
      corridor: 'all',
      mode: 'all',
      highlightSpotId: null
    };

    this.els = {
      hubs: document.getElementById('booking-hubs'),
      corridors: document.getElementById('corridor-tabs'),
      modes: document.querySelectorAll('#transport-mode-tabs .mode-pill'),
      grid: document.getElementById('transport-grid')
    };

    this.renderHubs();
    this.renderCorridorTabs();
    this.bindModeTabs();
    this.renderCards();
  }

  renderHubs() {
    this.els.hubs.innerHTML = this.data.bookingHubs
      .map(
        (hub) => `
        <a href="${escapeHtml(hub.url)}" target="_blank" rel="noopener noreferrer" class="hub-card">
          <div class="hub-top">
            <span class="badge badge-gold">${escapeHtml(hub.category)}</span>
            <span class="muted-xs">바로가기 ↗</span>
          </div>
          <strong>${escapeHtml(hub.name)}</strong>
          <p>${escapeHtml(hub.desc)}</p>
        </a>
      `
      )
      .join('');
  }

  renderCorridorTabs() {
    this.els.corridors.innerHTML = this.data.corridors
      .map(
        (c) =>
          `<button type="button" class="chip ${this.state.corridor === c.id ? 'active' : ''}" data-corridor="${escapeHtml(c.id)}" role="tab">${escapeHtml(c.label)}</button>`
      )
      .join('');

    this.els.corridors.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.corridor = btn.dataset.corridor;
        this.els.corridors.querySelectorAll('.chip').forEach((b) => {
          b.classList.toggle('active', b.dataset.corridor === this.state.corridor);
        });
        this.renderCards();
      });
    });
  }

  bindModeTabs() {
    this.els.modes.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.mode = btn.dataset.mode;
        this.els.modes.forEach((b) => b.classList.toggle('active', b.dataset.mode === this.state.mode));
        this.renderCards();
      });
    });
  }

  focusSpotGuide(spotId) {
    const guide = this.data.guides.find((g) => g.spotId === spotId);
    this.state.highlightSpotId = spotId;
    if (guide) {
      this.state.corridor = 'all';
      this.els.corridors.querySelectorAll('.chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.corridor === 'all');
      });
    }
    this.renderCards();
    const card = this.els.grid.querySelector(`[data-guide-spot="${CSS.escape(spotId)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      document.getElementById('transport')?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  setSelectedSpot(spotId) {
    this.state.highlightSpotId = spotId;
    this.renderCards();
  }

  renderCards() {
    const mode = this.state.mode;
    const guides = this.data.guides.filter(
      (g) => this.state.corridor === 'all' || g.corridor === this.state.corridor
    );

    const rowCls = (rowMode) => (mode !== 'all' && mode !== rowMode ? 't-row dimmed' : 't-row');

    this.els.grid.innerHTML = guides
      .map((g) => {
        const spot = this.spotsMap.get(g.spotId);
        const sunriseTime = spot?.newYearSunrise || '';
        const isHighlighted = g.spotId === this.state.highlightSpotId;
        const kakaoUrl =
          spot && Number.isFinite(spot.lat) && Number.isFinite(spot.lon)
            ? `https://map.kakao.com/link/to/${encodeURIComponent(spot.name)},${spot.lat},${spot.lon}`
            : `https://map.kakao.com/?q=${encodeURIComponent(g.name)}`;

        return `
          <article class="transport-card ${isHighlighted ? 'highlight-spot' : ''}" data-guide-spot="${escapeHtml(g.spotId)}">
            <div class="transport-head">
              <div>
                <h3>${escapeHtml(g.name)}</h3>
                <div class="transport-sub">${escapeHtml(g.region)} · ${escapeHtml(g.recommendedArrival)}</div>
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <span class="badge badge-gold">${escapeHtml(g.tag)}</span>
                ${sunriseTime ? `<div class="muted-xs" style="margin-top:0.3rem;">1/1 일출 <strong>${escapeHtml(sunriseTime)}</strong></div>` : ''}
              </div>
            </div>

            <div class="transport-rows">
              <div class="${rowCls('train')}">
                <span class="t-row-label">🚆 기차·KTX</span>
                <span>${escapeHtml(g.train)}</span>
              </div>
              <div class="${rowCls('bus')}">
                <span class="t-row-label">🚌 버스</span>
                <span>${escapeHtml(g.bus)}</span>
              </div>
              <div class="${rowCls('car')}">
                <span class="t-row-label">🚗 자차·주차</span>
                <span>${escapeHtml(g.car)}</span>
              </div>
              <div class="${rowCls('transit')}">
                <span class="t-row-label">🚇 현장 연계</span>
                <span>${escapeHtml(g.transit)}</span>
              </div>
            </div>

            <p class="transport-tip">💡 <strong>현장 팁:</strong> ${escapeHtml(g.tips)}</p>

            <div class="transport-foot">
              <button type="button" class="btn-outline btn-xs" data-select-spot="${escapeHtml(g.spotId)}">📍 지도 · 실시간 날씨 보기</button>
              <a href="${kakaoUrl}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-xs">카카오맵 길찾기 ↗</a>
            </div>
          </article>
        `;
      })
      .join('');

    this.els.grid.querySelectorAll('[data-select-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onSelectSpot?.(btn.dataset.selectSpot, { scrollIntoView: true });
      });
    });
  }
}
