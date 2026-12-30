import { escapeHtml } from './explorer.js';

const STORAGE_KEY = 'korea-sunrise-checklist-v1';

export class ExtrasSection {
  constructor(checklistData) {
    this.data = checklistData;
    this.checkedSet = this.loadChecked();

    this.els = {
      timeline: document.getElementById('sunrise-timeline'),
      groups: document.getElementById('checklist-groups'),
      progressText: document.getElementById('checklist-progress'),
      progressBar: document.getElementById('checklist-bar'),
      resetBtn: document.getElementById('checklist-reset'),
      nearbyLabel: document.getElementById('nearby-spot-label'),
      nearbyLinks: document.getElementById('nearby-links'),
      resources: document.getElementById('related-resources')
    };

    this.renderTimeline();
    this.renderChecklist();
    this.renderResources();
    this.els.resetBtn?.addEventListener('click', () => {
      this.checkedSet.clear();
      this.saveChecked();
      this.renderChecklist();
    });
  }

  loadChecked() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw));
    } catch {
      return new Set();
    }
  }

  saveChecked() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.checkedSet]));
    } catch {
      // ignore storage quota errors
    }
  }

  renderTimeline() {
    const stepIcons = ['🚗', '🌅', '📸', '☕'];
    this.els.timeline.innerHTML = this.data.timeline
      .map(
        (step, idx) => `
        <div class="timeline-step timeline-step-${idx + 1}">
          <div class="timeline-top-row">
            <span class="timeline-offset">${escapeHtml(step.offset)}</span>
            <span class="timeline-icon" aria-hidden="true">${stepIcons[idx] || '☀'}</span>
          </div>
          <h3>${escapeHtml(step.title)}</h3>
          <p>${escapeHtml(step.desc)}</p>
        </div>
      `
      )
      .join('');
  }

  renderChecklist() {
    const allItems = this.data.checklistGroups.flatMap((g) => g.items);
    const doneCount = allItems.filter((i) => this.checkedSet.has(i.id)).length;
    const pct = allItems.length ? Math.round((doneCount / allItems.length) * 100) : 0;

    this.els.progressText.textContent = `${doneCount} / ${allItems.length} 완료 (${pct}%)`;
    this.els.progressBar.style.width = `${pct}%`;

    this.els.groups.innerHTML = this.data.checklistGroups
      .map(
        (group) => `
        <div class="checklist-group">
          <h4>${escapeHtml(group.title)}</h4>
          ${group.items
            .map((item) => {
              const checked = this.checkedSet.has(item.id);
              return `
                <label class="check-item ${checked ? 'checked' : ''}">
                  <input type="checkbox" data-chk-id="${escapeHtml(item.id)}" ${checked ? 'checked' : ''} />
                  <span>${escapeHtml(item.label)}</span>
                </label>
              `;
            })
            .join('')}
        </div>
      `
      )
      .join('');

    this.els.groups.querySelectorAll('input[type="checkbox"]').forEach((input) => {
      input.addEventListener('change', () => {
        const id = input.dataset.chkId;
        if (input.checked) this.checkedSet.add(id);
        else this.checkedSet.delete(id);
        this.saveChecked();
        this.renderChecklist();
      });
    });
  }

  updateNearbyForSpot(spot) {
    if (!spot) return;
    this.els.nearbyLabel.textContent = `현재 선택 명소: ${spot.name} (${spot.region} ${spot.gugun}) 기준`;

    const baseQuery = `${spot.gugun} ${spot.name}`;
    const categories = [
      { icon: '☕', label: '일출 후 따뜻한 카페', query: `${baseQuery} 카페` },
      { icon: '🍲', label: '근처 아침식사 · 국밥', query: `${baseQuery} 아침식사 국밥` },
      { icon: '♨️', label: '인근 찜질방 · 온천', query: `${spot.gugun} 찜질방 온천` },
      { icon: '🅿️', label: '공영 · 임시 주차장', query: `${baseQuery} 주차장` },
      { icon: '🏪', label: '24시 편의점 (핫팩)', query: `${baseQuery} 편의점` },
      { icon: '🏨', label: '주변 숙소 · 오션뷰', query: `${baseQuery} 숙소` }
    ];

    this.els.nearbyLinks.innerHTML = categories
      .map(
        (cat) => `
        <a href="https://map.naver.com/p/search/${encodeURIComponent(cat.query)}" target="_blank" rel="noopener noreferrer" class="nearby-btn">
          <span>${cat.icon} ${escapeHtml(cat.label)}</span>
          <span class="muted-xs">↗</span>
        </a>
      `
      )
      .join('');
  }

  renderResources() {
    this.els.resources.innerHTML = this.data.relatedLinks
      .map(
        (link) => `
        <a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="resource-item">
          <div>
            <span class="badge badge-gold" style="margin-bottom:0.25rem;">${escapeHtml(link.badge)}</span>
            <strong>${escapeHtml(link.title)}</strong>
            <span>${escapeHtml(link.desc)}</span>
          </div>
          <span class="muted-xs">↗</span>
        </a>
      `
      )
      .join('');
  }
}
