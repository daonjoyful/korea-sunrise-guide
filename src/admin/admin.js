import './admin.css';
import spotsData from '../data/spots.json';
import transportData from '../data/transport.json';
import cctvData from '../data/cctv.json';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('ko-KR');
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}분 ${s % 60}초` : `${s}초`;
}

function fmtKst(iso) {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function pctDelta(cur, prev) {
  const c = Number(cur || 0);
  const p = Number(prev || 0);
  if (p === 0) return c > 0 ? { text: '+100% (전기간 0)', cls: 'up' } : { text: '전기간 동일', cls: '' };
  const diff = Math.round(((c - p) / p) * 100);
  return {
    text: `${diff >= 0 ? '+' : ''}${diff}% (전기간 ${fmtNum(p)})`,
    cls: diff >= 0 ? 'up' : 'down'
  };
}

const EVENT_LABELS = {
  spot_select: '🌅 명소 선택 · 상세 조회',
  weather_map: '☁️ 실시간 기상 지도 · 레이더',
  route_calc: '🚗 인페이지 경로 · 출발시각 계산',
  cctv_watch: '📺 실시간 CCTV 라이브 시청',
  outbound_nav: '🗺 카카오맵 · 네이버지도 내비',
  search: '🔍 명소 검색',
  checklist_toggle: '🎒 준비물 체크리스트'
};

const TAB_TITLES = {
  dashboard: '대시보드 · 30분 실시간 통계',
  analytics: '유입 · 플랫폼 · GA4 상세 분석',
  operations: '긴급 공지 · 실시간 CCTV 채널 운영',
  seo: '색인 · SEO · 애드센스 진단',
  settings: 'GA4 연동 설정 · 비밀번호 변경'
};

const state = {
  tab: 'dashboard',
  period: '30',
  sourcePref: 'auto', // 'auto' | 'd1' | 'ga4'
  analytics: null,
  settings: null,
  autoRefreshTimer: null
};

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function getActiveDataset() {
  if (!state.analytics) return { kind: 'd1', data: null };
  const ga4Ready = state.analytics.ga4?.configured && !state.analytics.ga4?.error;
  if (state.sourcePref === 'ga4') return { kind: 'ga4', data: state.analytics.ga4 };
  if (state.sourcePref === 'd1') return { kind: 'd1', data: state.analytics.d1 };
  return ga4Ready ? { kind: 'ga4', data: state.analytics.ga4 } : { kind: 'd1', data: state.analytics.d1 };
}

function renderAnalyticsViews() {
  if (!state.analytics) return;
  const { kind, data } = getActiveDataset();
  const d1 = state.analytics.d1;
  const ga4 = state.analytics.ga4;

  // Header & Banner
  const checkedStr = fmtKst(state.analytics.checkedAt);
  document.getElementById('last-checked-time').textContent = `최근 조회: ${checkedStr}`;

  const rtUsers = (kind === 'ga4' && ga4?.configured && !ga4?.error ? ga4.activeUsers30m : d1?.activeUsers30m) || 0;
  document.getElementById('header-live-count').textContent = fmtNum(rtUsers);
  document.getElementById('rt-users').textContent = fmtNum(rtUsers);
  document.getElementById('rt-source-label').textContent =
    kind === 'ga4' && ga4?.configured && !ga4?.error
      ? `GA4 Realtime API (속성 ${ga4.propertyId})`
      : '자체 Cloudflare D1 실시간 집계';
  document.getElementById('rt-sub-note').textContent =
    kind === 'ga4' && ga4?.configured && !ga4?.error
      ? `GA4 최근 30분 활성 사용자 기준`
      : `최근 30분 페이지뷰 ${fmtNum(d1?.views30m || 0)}회`;

  const banner = document.getElementById('ga4-status-banner');
  if (ga4?.error) {
    banner.hidden = false;
    banner.className = 'info-banner err';
    banner.textContent = `⚠️ ${ga4.error} — 현재 자체 D1 실시간 통계로 표시 중입니다.`;
  } else if (!ga4?.configured) {
    banner.hidden = false;
    banner.className = 'info-banner';
    banner.innerHTML = `💡 현재 <strong>자체 Cloudflare D1 실시간 통계</strong>가 동작 중입니다. <strong>⚙️ GA4 연동 · 비밀번호</strong> 탭에서 GA4 측정 ID·속성 ID·서비스 계정 JSON을 등록하면 GA4 데이터도 함께 통합 조회됩니다.`;
  } else {
    banner.hidden = true;
  }

  // Realtime screens
  const screens = (kind === 'ga4' && ga4?.configured && !ga4?.error ? ga4.topScreens : d1?.topScreens) || [];
  document.getElementById('rt-screens-list').innerHTML = screens.length
    ? screens
        .slice(0, 6)
        .map(
          (s) => `
          <div class="rank-row">
            <span class="rank-row-main">${esc(s.title)}</span>
            <span class="rank-row-meta">${fmtNum(s.users)}명 · ${fmtNum(s.views)}뷰</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">최근 30분 내 활성 방문 기록이 아직 없습니다. 메인 사이트를 방문하면 즉시 집계됩니다.</p>';

  // Use D1 fallback if GA4 selected but not configured
  const active = kind === 'ga4' && ga4?.configured && !ga4?.error ? ga4 : d1;
  const totalEvents = Object.values(active?.events || {}).reduce((a, b) => a + Number(b || 0), 0);
  const viewsDelta = pctDelta(active?.totalViews, active?.previousViews);
  const usersDelta = pctDelta(active?.totalUsers, active?.previousUsers);

  document.getElementById('dashboard-kpis').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">총 페이지뷰</div>
      <strong class="kpi-val">${fmtNum(active?.totalViews)}</strong>
      <div class="kpi-delta ${viewsDelta.cls}">${esc(viewsDelta.text)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">순 방문자 (활성 사용자)</div>
      <strong class="kpi-val">${fmtNum(active?.totalUsers)}</strong>
      <div class="kpi-delta ${usersDelta.cls}">${esc(usersDelta.text)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">총 세션 수</div>
      <strong class="kpi-val">${fmtNum(active?.totalSessions)}</strong>
      <div class="kpi-delta">${kind === 'ga4' && ga4?.configured ? 'GA4 세션 기준' : 'D1 방문 기준'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">참여율 (GA4)</div>
      <strong class="kpi-val">${active?.engagementRate != null ? `${active.engagementRate}%` : '-'}</strong>
      <div class="kpi-delta">GA4 연동 시 집계</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">평균 체류시간 (GA4)</div>
      <strong class="kpi-val">${active?.avgSessionDuration != null ? fmtDuration(active.avgSessionDuration) : '-'}</strong>
      <div class="kpi-delta">인페이지 지도·CCTV 효과</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">핵심 기능 인터랙션</div>
      <strong class="kpi-val">${fmtNum(totalEvents)}</strong>
      <div class="kpi-delta">명소·날씨·길찾기·CCTV 클릭</div>
    </div>
  `;

  // Daily Bar Chart
  const daily = active?.daily || [];
  const maxViews = Math.max(1, ...daily.map((d) => d.views));
  document.getElementById('daily-chart').innerHTML = daily.length
    ? daily
        .map((d) => {
          const h = Math.max(6, Math.round((d.views / maxViews) * 120));
          return `
            <div class="bar-col" title="${esc(d.date)}: 조회 ${fmtNum(d.views)} / 방문자 ${fmtNum(d.users)}">
              <span class="bar-val">${fmtNum(d.views)}</span>
              <div class="bar-fill" style="height:${h}px"></div>
              <span class="bar-date">${esc(d.date.slice(5))}</span>
            </div>`;
        })
        .join('')
    : '<p class="muted-sm">선택 기간에 수집된 일별 데이터가 아직 없습니다.</p>';

  // Top Pages
  const pages = active?.topPages || [];
  document.getElementById('top-pages-list').innerHTML = pages.length
    ? pages
        .slice(0, 10)
        .map(
          (p, i) => `
          <div class="rank-row">
            <span class="rank-row-main"><strong>${i + 1}.</strong> ${esc(p.path)} <span class="muted-xs">${esc(p.title)}</span></span>
            <span class="rank-row-meta">${fmtNum(p.views)}뷰 · ${fmtNum(p.users)}명</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">집계된 페이지 조회 데이터가 없습니다.</p>';

  // Popular Sunrise Spots (from D1 spot tracking)
  const spots = d1?.topSpots || [];
  document.getElementById('top-spots-list').innerHTML = spots.length
    ? spots
        .slice(0, 10)
        .map(
          (s, i) => `
          <div class="rank-row">
            <span class="rank-row-main"><strong>${i + 1}.</strong> ${esc(s.spotName)}</span>
            <span class="rank-row-meta">${fmtNum(s.hits)}회 · ${fmtNum(s.users)}명</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">방문자가 명소를 탐색하면 인기 해돋이 명소 순위가 자동 집계됩니다.</p>';

  // Platforms (Tab 2)
  document.getElementById('platform-source-badge').textContent =
    kind === 'ga4' && ga4?.configured && !ga4?.error ? 'GA4 연동 기준' : '자체 D1 기준';
  const platforms = active?.platforms || [];
  const totalPf = Math.max(1, platforms.reduce((s, p) => s + p.sessions, 0));
  document.getElementById('platform-cards').innerHTML = platforms
    .map((p) => {
      const pct = Math.round((p.sessions / totalPf) * 100);
      return `
        <div class="platform-card pf-${esc(p.key)}">
          <div class="platform-head">
            <span>${esc(p.label)}</span>
            <span>${pct}%</span>
          </div>
          <div class="platform-num">${fmtNum(p.sessions)}</div>
          <div class="mini-bar-track"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    })
    .join('');

  // Top Sources
  const sources = active?.topSources || [];
  document.getElementById('top-sources-list').innerHTML = sources.length
    ? sources
        .map(
          (s) => `
          <div class="rank-row">
            <span class="rank-row-main">${esc(s.label)}</span>
            <span class="rank-row-meta">${fmtNum(s.sessions)}</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">유입 소스 기록이 아직 없습니다.</p>';

  // Events
  const evEntries = Object.entries(active?.events || {}).sort((a, b) => b[1] - a[1]);
  document.getElementById('events-list').innerHTML = evEntries
    .map(
      ([k, v]) => `
      <div class="rank-row">
        <span class="rank-row-main">${esc(EVENT_LABELS[k] || k)}</span>
        <span class="rank-row-meta">${fmtNum(v)}회</span>
      </div>`
    )
    .join('');

  // Devices
  const devices = active?.devices || [];
  const devTotal = Math.max(1, devices.reduce((s, d) => s + d.sessions, 0));
  document.getElementById('devices-list').innerHTML = devices.length
    ? devices
        .map(
          (d) => `
          <div class="rank-row">
            <span class="rank-row-main">${esc(d.label)}</span>
            <span class="rank-row-meta">${fmtNum(d.sessions)} (${Math.round((d.sessions / devTotal) * 100)}%)</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">기기 통계가 아직 없습니다.</p>';

  // Cities
  const cities = active?.cities || [];
  document.getElementById('cities-list').innerHTML = cities.length
    ? cities
        .map(
          (c) => `
          <div class="rank-row">
            <span class="rank-row-main">${esc(c.city)}</span>
            <span class="rank-row-meta">${fmtNum(c.users)}명</span>
          </div>`
        )
        .join('')
    : '<p class="muted-xs">접속 도시 데이터가 아직 없습니다.</p>';
}

async function loadAnalytics(mode = 'full') {
  try {
    const res = await api(`/api/admin/analytics?period=${encodeURIComponent(state.period)}&mode=${mode}`);
    if (mode === 'live' && state.analytics) {
      state.analytics.d1 = { ...state.analytics.d1, ...res.d1 };
      state.analytics.ga4 = { ...state.analytics.ga4, ...res.ga4 };
      state.analytics.checkedAt = res.checkedAt;
    } else {
      state.analytics = res;
    }
    renderAnalyticsViews();
  } catch (err) {
    console.error(err);
  }
}

function renderSettingsViews() {
  const s = state.settings;
  if (!s) return;

  // GA4 settings
  document.getElementById('ga4-measurement-id').value = s.ga4MeasurementId || '';
  document.getElementById('ga4-property-id').value = s.ga4PropertyId || '';
  const saBadge = document.getElementById('ga4-sa-badge');
  saBadge.textContent = s.hasServiceAccountJson ? '서비스 계정 등록됨 ✓' : '서비스 계정 미등록';
  saBadge.className = `badge ${s.hasServiceAccountJson ? 'badge-good' : 'badge-slate'}`;

  // Notice settings
  document.getElementById('notice-enabled').checked = Boolean(s.notice?.enabled);
  document.getElementById('notice-tone').value = s.notice?.tone || 'gold';
  document.getElementById('notice-text').value = s.notice?.text || '';
  document.getElementById('notice-link').value = s.notice?.link || '';

  // CCTV overrides
  const custom = s.customLiveStreams || {};
  document.getElementById('cctv-overrides-list').innerHTML = (cctvData.liveStreams || [])
    .map(
      (st) => `
      <div class="cctv-edit-row">
        <label for="cctv-in-${esc(st.id)}">${esc(st.title)} <span class="muted-xs">(${esc(st.provider)})</span></label>
        <input type="text" id="cctv-in-${esc(st.id)}" data-cctv-stream="${esc(st.id)}" value="${esc(custom[st.id] || st.videoId)}" placeholder="기본값: ${esc(st.videoId)}" />
      </div>`
    )
    .join('');

  // Inventory KPIs
  document.getElementById('data-inventory-kpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">공식 해돋이 명소</div><strong class="kpi-val">${spotsData.counts.sunrise}곳</strong></div>
    <div class="kpi-card"><div class="kpi-label">공식 해넘이 명소</div><strong class="kpi-val">${spotsData.counts.sunset}곳</strong></div>
    <div class="kpi-card"><div class="kpi-label">상세 교통편 가이드</div><strong class="kpi-val">${transportData.guides.length}곳</strong></div>
    <div class="kpi-card"><div class="kpi-label">실시간 CCTV 채널</div><strong class="kpi-val">${(cctvData.liveStreams || []).length}개 + ${cctvData.items.length}개</strong></div>
  `;

  // Naver Search Report
  if (s.naverReport?.updatedAt) {
    document.getElementById('naver-report-updated').textContent = `저장 시각: ${fmtKst(s.naverReport.updatedAt)}`;
  }
  document.getElementById('naver-report-input').value = s.naverReport?.rawText || '';
  renderNaverReportTable(s.naverReport?.rows || []);
}

function parseNaverTable(raw) {
  const rows = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = trimmed.includes('\t') ? trimmed.split('\t') : trimmed.split(',');
    if (cols.length < 3) continue;
    const label = cols[0].trim();
    const clicks = Number(cols[1].replace(/[^0-9.]/g, '')) || 0;
    const impressions = Number(cols[2].replace(/[^0-9.]/g, '')) || 0;
    if (!label || (clicks === 0 && impressions === 0 && /검색어|페이지|클릭/.test(label))) continue;
    const ctr = cols[3] ? cols[3].trim() : impressions > 0 ? `${((clicks / impressions) * 100).toFixed(1)}%` : '0%';
    rows.push({ label, clicks, impressions, ctr });
  }
  return rows.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}

function renderNaverReportTable(rows) {
  const el = document.getElementById('naver-report-table');
  if (!rows.length) {
    el.innerHTML = '<p class="muted-xs">저장된 네이버 서치어드바이저 리포트가 없습니다.</p>';
    return;
  }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr><th>검색어 / 페이지</th><th>클릭수</th><th>노출수</th><th>CTR</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (r) => `<tr><td><strong>${esc(r.label)}</strong></td><td>${fmtNum(r.clicks)}</td><td>${fmtNum(r.impressions)}</td><td>${esc(r.ctr)}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;
}

async function loadSettings() {
  const res = await api('/api/admin/settings');
  state.settings = res.settings;
  renderSettingsViews();
}

async function runSeoAudit() {
  const out = document.getElementById('seo-audit-result');
  out.innerHTML = '<p class="muted-sm">🔍 sunrise.dailylife137.com 실시간 점검 중...</p>';
  try {
    const res = await api('/api/admin/seo-audit');
    out.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:0.75rem; flex-wrap:wrap; gap:0.5rem;">
        <div><strong>종합 점수: ${res.score}점</strong> (${res.passed} / ${res.total} 통과)</div>
        <span class="muted-xs">점검 시각: ${fmtKst(res.checkedAt)}</span>
      </div>
      <div class="rank-list">
        ${res.checks
          .map(
            (c) => `
            <div class="rank-row">
              <span class="rank-row-main">
                <span class="badge ${c.ok ? 'badge-good' : 'badge-bad'}" style="margin-right:0.4rem;">${c.ok ? '정상' : '점검'}</span>
                ${esc(c.label)} <span class="muted-xs">(${esc(c.path)})</span>
              </span>
              <span class="rank-row-meta">${esc(c.note)}</span>
            </div>`
          )
          .join('')}
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<p class="form-error">${esc(err.message)}</p>`;
  }
}

async function runIndexNow() {
  const out = document.getElementById('indexnow-result');
  out.innerHTML = '<p class="muted-sm">⚡ Bing · Naver IndexNow 색인 신호 전송 중...</p>';
  try {
    const res = await api('/api/admin/seo-audit', { method: 'POST', body: '{}' });
    out.innerHTML = `
      <div class="rank-list">
        ${res.results
          .map(
            (r) => `
            <div class="rank-row">
              <span class="rank-row-main">${esc(r.name)}</span>
              <span class="badge ${r.ok ? 'badge-good' : 'badge-warn'}">${r.ok ? `HTTP ${r.status} 접수 완료` : `HTTP ${r.status || '오류'}`}</span>
            </div>`
          )
          .join('')}
      </div>
    `;
  } catch (err) {
    out.innerHTML = `<p class="form-error">${esc(err.message)}</p>`;
  }
}

function setupAutoRefresh() {
  const chk = document.getElementById('auto-refresh-toggle');
  const start = () => {
    clearInterval(state.autoRefreshTimer);
    if (chk?.checked) {
      state.autoRefreshTimer = setInterval(() => loadAnalytics('live'), 30000);
    }
  };
  chk?.addEventListener('change', start);
  start();
}

function showMsg(elId, text, isErr = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = `save-msg ${isErr ? 'err' : ''}`;
  setTimeout(() => {
    if (el.textContent === text) el.textContent = '';
  }, 4500);
}

function bindEvents() {
  // Tabs
  document.querySelectorAll('#admin-nav .nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      document.querySelectorAll('#admin-nav .nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${state.tab}`));
      document.getElementById('tab-title').textContent = TAB_TITLES[state.tab] || '관리자 콘솔';
      if (state.tab === 'seo' && !document.getElementById('seo-audit-result').innerHTML.trim()) {
        runSeoAudit();
      }
    });
  });

  // Period selector
  document.querySelectorAll('#period-selector .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.period = btn.dataset.period;
      document.querySelectorAll('#period-selector .pill').forEach((b) => b.classList.toggle('active', b === btn));
      loadAnalytics('full');
    });
  });

  // Source selector
  document.querySelectorAll('#source-selector .src-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sourcePref = btn.dataset.source;
      document.querySelectorAll('#source-selector .src-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderAnalyticsViews();
    });
  });

  document.getElementById('refresh-all-btn').addEventListener('click', () => loadAnalytics('full'));
  document.getElementById('rt-refresh-btn').addEventListener('click', () => loadAnalytics('live'));
  document.getElementById('run-seo-audit-btn').addEventListener('click', runSeoAudit);
  document.getElementById('run-indexnow-btn').addEventListener('click', runIndexNow);

  // Save Notice
  document.getElementById('save-notice-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          notice: {
            enabled: document.getElementById('notice-enabled').checked,
            tone: document.getElementById('notice-tone').value,
            text: document.getElementById('notice-text').value,
            link: document.getElementById('notice-link').value
          }
        })
      });
      state.settings = res.settings;
      showMsg('notice-save-msg', '공지 배너가 저장되었습니다! (최대 1분 내 라이브 반영)');
    } catch (err) {
      showMsg('notice-save-msg', err.message, true);
    }
  });

  // Save CCTV overrides
  document.getElementById('save-cctv-btn').addEventListener('click', async () => {
    const map = {};
    document.querySelectorAll('[data-cctv-stream]').forEach((input) => {
      const id = input.dataset.cctvStream;
      const val = input.value.trim();
      const def = cctvData.liveStreams.find((s) => s.id === id)?.videoId;
      if (val && val !== def) map[id] = val;
    });
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ customLiveStreams: map })
      });
      state.settings = res.settings;
      showMsg('cctv-save-msg', '실시간 CCTV 채널 설정이 저장되었습니다.');
    } catch (err) {
      showMsg('cctv-save-msg', err.message, true);
    }
  });

  document.getElementById('reset-cctv-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ customLiveStreams: {} })
      });
      state.settings = res.settings;
      renderSettingsViews();
      showMsg('cctv-save-msg', '모든 CCTV 채널이 기본값으로 복원되었습니다.');
    } catch (err) {
      showMsg('cctv-save-msg', err.message, true);
    }
  });

  // Save Naver Report
  document.getElementById('save-naver-report-btn').addEventListener('click', async () => {
    const rawText = document.getElementById('naver-report-input').value;
    const rows = parseNaverTable(rawText);
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ naverReport: { rawText, rows } })
      });
      state.settings = res.settings;
      renderSettingsViews();
    } catch (err) {
      alert(err.message);
    }
  });

  // Save GA4
  document.getElementById('save-ga4-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ga4MeasurementId: document.getElementById('ga4-measurement-id').value,
          ga4PropertyId: document.getElementById('ga4-property-id').value,
          ga4ServiceAccountJson: document.getElementById('ga4-sa-json').value
        })
      });
      state.settings = res.settings;
      document.getElementById('ga4-sa-json').value = '';
      renderSettingsViews();
      showMsg('ga4-save-msg', 'GA4 설정이 저장되었습니다. 통계를 다시 불러옵니다...');
      await loadAnalytics('full');
    } catch (err) {
      showMsg('ga4-save-msg', err.message, true);
    }
  });

  document.getElementById('clear-ga4-sa-btn').addEventListener('click', async () => {
    try {
      const res = await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ ga4ServiceAccountJson: '__CLEAR__' })
      });
      state.settings = res.settings;
      renderSettingsViews();
      showMsg('ga4-save-msg', '저장된 서비스 계정 JSON을 삭제했습니다.');
      await loadAnalytics('full');
    } catch (err) {
      showMsg('ga4-save-msg', err.message, true);
    }
  });

  // Change Password
  document.getElementById('pw-change-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('pw-current').value;
    const newPassword = document.getElementById('pw-new').value;
    const confirmPassword = document.getElementById('pw-confirm').value;
    if (newPassword !== confirmPassword) {
      showMsg('pw-save-msg', '새 비밀번호와 확인 입력이 일치하지 않습니다.', true);
      return;
    }
    try {
      const res = await api('/api/admin/auth', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      e.target.reset();
      showMsg('pw-save-msg', res.message || '비밀번호가 변경되었습니다.');
    } catch (err) {
      showMsg('pw-save-msg', err.message, true);
    }
  });

  // Logout
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await api('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
    clearInterval(state.autoRefreshTimer);
    const loginEl = document.getElementById('login-screen');
    const shellEl = document.getElementById('admin-shell');
    shellEl.hidden = true;
    shellEl.style.display = 'none';
    loginEl.hidden = false;
    loginEl.style.display = 'grid';
  });
}

async function enterAdmin() {
  const loginEl = document.getElementById('login-screen');
  const shellEl = document.getElementById('admin-shell');
  loginEl.hidden = true;
  loginEl.style.display = 'none';
  shellEl.hidden = false;
  shellEl.style.display = 'grid';
  await Promise.all([loadSettings(), loadAnalytics('full')]);
  setupAutoRefresh();
}

async function init() {
  bindEvents();

  const togglePw = document.getElementById('toggle-login-pw');
  const pwInput = document.getElementById('login-password');
  togglePw?.addEventListener('click', () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    togglePw.textContent = show ? '숨김' : '보기';
  });

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    const submitBtn = document.getElementById('login-submit');
    errEl.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = '인증 중...';
    try {
      await api('/api/admin/auth', {
        method: 'POST',
        body: JSON.stringify({
          username: document.getElementById('login-username').value.trim(),
          password: document.getElementById('login-password').value
        })
      });
      document.getElementById('login-password').value = '';
      await enterAdmin();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '로그인';
    }
  });

  try {
    const me = await api('/api/admin/auth');
    if (me.authenticated) {
      await enterAdmin();
      return;
    }
  } catch {
    // not logged in
  }
  const loginEl = document.getElementById('login-screen');
  const shellEl = document.getElementById('admin-shell');
  shellEl.hidden = true;
  shellEl.style.display = 'none';
  loginEl.hidden = false;
  loginEl.style.display = 'grid';
}

init();
