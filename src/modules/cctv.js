import { escapeHtml, haversineKm } from './explorer.js';

export class CctvSection {
  constructor(cctvData) {
    this.data = cctvData;
    this.streams = cctvData.liveStreams || [];
    this.state = {
      category: 'all',
      selectedSpot: null,
      activeStreamId: this.streams[0]?.id || null,
      secondStreamId: this.streams[1]?.id || null,
      multiView: false
    };

    this.els = {
      playerWrap: document.getElementById('cctv-live-player'),
      banner: document.getElementById('cctv-spot-banner'),
      tabs: document.getElementById('cctv-category-tabs'),
      grid: document.getElementById('cctv-grid')
    };

    this.renderCategoryTabs();
    this.render();
  }

  findBestStreamForSpot(spot) {
    if (!spot || !this.streams.length) return this.streams[0] || null;
    const direct = this.streams.find((s) => s.spotIds?.includes(spot.id));
    if (direct) return direct;
    // Fallback to geographically nearest live stream
    let best = this.streams[0];
    let bestDist = Infinity;
    for (const s of this.streams) {
      const d = haversineKm(spot.lat, spot.lon, s.lat, s.lon);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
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
    const best = this.findBestStreamForSpot(spot);
    if (best) {
      this.state.activeStreamId = best.id;
      const alt = this.streams.find((s) => s.id !== best.id);
      if (alt) this.state.secondStreamId = alt.id;
    }
    this.render();
  }

  scrollToSection(spot) {
    if (spot) this.setSelectedSpot(spot);
    this.state.category = 'all';
    this.renderCategoryTabs();
    this.render();
    document.getElementById('cctv')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  isMatched(item, spot) {
    if (!spot) return false;
    if (item.spotIds?.includes(spot.id)) return true;
    return item.region.includes(spot.region) || item.region.includes(spot.gugun.replace(/[시군구]$/, ''));
  }

  buildPlayerFrame(stream) {
    if (!stream) return '';
    const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(stream.videoId)}?autoplay=0&mute=1&rel=0&modestbranding=1`;
    return `
      <div class="live-screen-card">
        <div class="live-screen-head">
          <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
            <span class="live-pill"><i class="live-pulse"></i> LIVE</span>
            <strong>${escapeHtml(stream.title)}</strong>
          </div>
          <div style="display:flex; align-items:center; gap:0.5rem;">
            <span class="muted-xs">${escapeHtml(stream.provider)}</span>
            <a href="https://www.youtube.com/watch?v=${encodeURIComponent(stream.videoId)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-xs">유튜브 원본 ↗</a>
          </div>
        </div>
        <div class="live-iframe-box">
          <iframe
            src="${embedSrc}"
            title="${escapeHtml(stream.title)}"
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
          ></iframe>
        </div>
        <p class="live-screen-desc">${escapeHtml(stream.desc)}</p>
      </div>
    `;
  }

  renderLivePlayer() {
    if (!this.els.playerWrap || !this.streams.length) return;
    const primary = this.streams.find((s) => s.id === this.state.activeStreamId) || this.streams[0];
    const secondary = this.streams.find((s) => s.id === this.state.secondStreamId && s.id !== primary.id) || this.streams.find((s) => s.id !== primary.id);

    const spotNote = this.state.selectedSpot
      ? `선택 명소(${this.state.selectedSpot.name}) 인근 채널 자동 추천됨`
      : '전국 주요 해돋이 명소 24시간 실시간 현장 영상';

    const channelPills = this.streams
      .map(
        (s) => `
        <button type="button" class="live-ch-btn ${s.id === primary.id ? 'active' : ''}" data-stream-id="${escapeHtml(s.id)}">
          <span class="live-dot-sm"></span>
          <span>${escapeHtml(s.region)}</span>
          <small>${escapeHtml(s.title.split(' ')[1] || s.title)}</small>
        </button>
      `
      )
      .join('');

    this.els.playerWrap.innerHTML = `
      <div class="live-studio-top">
        <div>
          <span class="badge badge-coral">📺 페이지 내 바로 시청</span>
          <h3 class="live-studio-title">공식 · 현장 실시간 CCTV 라이브 뷰어</h3>
          <p class="muted-sm">${escapeHtml(spotNote)} · 아래 채널 버튼을 눌러 이탈 없이 현장 구름·바다 상태를 바로 비교하세요.</p>
        </div>
        <div class="live-studio-controls">
          <button type="button" class="btn-outline btn-xs ${this.state.multiView ? 'active-toggle' : ''}" id="toggle-multiview-btn">
            ${this.state.multiView ? '▣ 단일 화면 보기' : '⊞ 2채널 동시 비교'}
          </button>
        </div>
      </div>

      <div class="live-channel-strip" role="tablist" aria-label="실시간 CCTV 채널 선택">
        ${channelPills}
      </div>

      <div class="live-screens-grid ${this.state.multiView ? 'multi' : ''}">
        ${this.buildPlayerFrame(primary)}
        ${this.state.multiView && secondary ? this.buildPlayerFrame(secondary) : ''}
      </div>
    `;

    this.els.playerWrap.querySelectorAll('[data-stream-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.dataset.streamId;
        if (nextId === this.state.activeStreamId) return;
        this.state.secondStreamId = this.state.activeStreamId;
        this.state.activeStreamId = nextId;
        this.renderLivePlayer();
      });
    });

    this.els.playerWrap.querySelector('#toggle-multiview-btn')?.addEventListener('click', () => {
      this.state.multiView = !this.state.multiView;
      this.renderLivePlayer();
    });
  }

  renderBanner() {
    const spot = this.state.selectedSpot;
    if (!spot) {
      this.els.banner.innerHTML = `
        <div>
          <strong>🛣 고속도로 · 국립공원 · 지자체 공식 CCTV 포털</strong>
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
        <p class="muted-sm">위 실시간 라이브 뷰어와 함께 인근 고속도로·국도 정체 CCTV도 교차 확인하세요.</p>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
        <a href="https://www.youtube.com/results?search_query=${ytQuery}&sp=EgJAAQ%253D%253D" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">▶ 이 지역 라이브 더 찾기 ↗</a>
        <a href="https://www.its.go.kr/map/cctv" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🛣 ITS 도로 CCTV ↗</a>
        <a href="${naverTraffic}" target="_blank" rel="noopener noreferrer" class="btn-outline btn-sm">🚦 주변 교통 지도 ↗</a>
      </div>
    `;
  }

  renderGrid() {
    const spot = this.state.selectedSpot;
    let items = this.data.items.filter(
      (item) => this.state.category === 'all' || item.category === this.state.category
    );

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
    this.renderLivePlayer();
    this.renderBanner();
    this.renderGrid();
  }
}
