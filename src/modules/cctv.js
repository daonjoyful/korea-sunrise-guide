import { escapeHtml } from './explorer.js';

export class CctvSection {
  constructor(cctvData) {
    this.data = cctvData;
    this.state = {
      category: 'all',
      selectedSpot: null
    };

    this.els = {
      banner: document.getElementById('cctv-spot-banner'),
      tabs: document.getElementById('cctv-category-tabs'),
      grid: document.getElementById('cctv-grid')
    };

    this.renderCategoryTabs();
    this.render();
  }

  renderCategoryTabs() {
    this.els.tabs.innerHTML = this.data.categories
      .map(
        (c) =>
          `<button type="button" class="chip ${this.state.category === c.id ? 'active' : ''}" data-cctv-cat="${escapeHtml(c.id)}" role="tab">${escapeHtml(c.label)}</button>`
      )
      .join('');

    this.els.tabs.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.category = btn.dataset.cctvCat;
        this.els.tabs.querySelectorAll('.chip').forEach((b) => {
          b.classList.toggle('active', b.dataset.cctvCat === this.state.category);
        });
        this.renderGrid();
      });
    });
  }

  setSelectedSpot(spot) {
    this.state.selectedSpot = spot;
    this.render();
  }

  scrollToSection(spot) {
    if (spot) this.state.selectedSpot = spot;
    this.state.category = 'all';
    this.renderCategoryTabs();
    this.render();
    document.getElementById('cctv')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  isMatched(item, spot) {
    if (!spot) return false;
    if (item.spotIds?.includes(spot.id)) return true;
    const regionHit = item.region.includes(spot.region) || item.region.includes(spot.gugun.replace(/[시군구]$/, ''));
    return regionHit;
  }

  renderBanner() {
    const spot = this.state.selectedSpot;
    if (!spot) {
      this.els.banner.innerHTML = `
        <div>
          <strong>📹 전국 실시간 CCTV 통합 모니터링</strong>
          <p class="muted-sm">명소 탐색기에서 원하는 해돋이 명소를 선택하면 해당 권역 CCTV를 상단에 자동으로 강조 표시합니다.</p>
        </div>
        <a href="https://www.its.go.kr/map/cctv" target="_blank" rel="noopener noreferrer" class="btn-primary btn-sm">국가교통정보센터 CCTV 열기 ↗</a>
      `;
      return;
    }

    const ytQuery = encodeURIComponent(`${spot.gugun} ${spot.name} 실시간 CCTV 라이브`);
    const naverTraffic = `https://map.naver.com/p/search/${encodeURIComponent(`${spot.sido} ${spot.gugun} ${spot.name}`)}`;

    this.els.banner.innerHTML = `
      <div>
        <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
          <span class="badge badge-good">선택 명소 연동</span>
          <strong>${escapeHtml(spot.name)} (${escapeHtml(spot.region)} ${escapeHtml(spot.gugun)})</strong>
        </div>
        <p class="muted-sm">출발 전 인근 도로 정체와 수평선 구름 상태를 실시간 CCTV·유튜브 라이브로 확인하세요.</p>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
        <a href="https://www.youtube.com/results?search_query=${ytQuery}&sp=EgJAAQ%253D%253D" target="_blank" rel="noopener noreferrer" class="btn-primary btn-sm">▶ 유튜브 라이브 검색</a>
        <a href="https://www.its.go.kr/map/cctv" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🛣 ITS 도로 CCTV</a>
        <a href="${naverTraffic}" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🚦 주변 교통 지도</a>
      </div>
    `;
  }

  renderGrid() {
    const spot = this.state.selectedSpot;
    let items = this.data.items.filter(
      (item) => this.state.category === 'all' || item.category === this.state.category
    );

    // 선택된 명소와 매칭되는 CCTV를 최상단으로 정렬
    items = [...items].sort((a, b) => Number(this.isMatched(b, spot)) - Number(this.isMatched(a, spot)));

    const catLabels = {
      coastal: '🌊 해안·명소 현장',
      highway: '🛣 고속도로·국도',
      mountain: '⛰ 산악·국립공원'
    };

    this.els.grid.innerHTML = items
      .map((item) => {
        const matched = this.isMatched(item, spot);
        return `
          <article class="cctv-card ${matched ? 'matched' : ''}">
            <div class="cctv-head">
              <span class="badge ${matched ? 'badge-good' : 'badge-gold'}">
                ${matched ? '★ 선택 명소 추천' : catLabels[item.category] || item.category}
              </span>
              <span class="muted-xs">${escapeHtml(item.statusLabel)}</span>
            </div>
            <h3>${escapeHtml(item.title)}</h3>
            <div class="muted-xs">${escapeHtml(item.provider)} · ${escapeHtml(item.region)}</div>
            <p>${escapeHtml(item.desc)}</p>
            <div class="cctv-tags">
              ${item.tags.map((t) => `<span class="mini-tag">#${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="cctv-actions">
              <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-xs">공식 CCTV 열기 ↗</a>
              ${
                item.youtubeSearch
                  ? `<a href="${escapeHtml(item.youtubeSearch)}" target="_blank" rel="noopener noreferrer" class="btn-outline btn-xs">▶ 실시간 라이브</a>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  render() {
    this.renderBanner();
    this.renderGrid();
  }
}
