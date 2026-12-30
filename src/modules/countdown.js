const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function getKstParts(nowMs) {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  return {
    year: kst.getUTCFullYear(),
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
    second: kst.getUTCSeconds()
  };
}

function makeKstTimestamp(year, month, day, hour, minute) {
  return Date.UTC(year, month - 1, day, hour, minute, 0) - KST_OFFSET_MS;
}

export function initCountdown() {
  const badgeEl = document.getElementById('countdown-badge');
  const refEl = document.getElementById('countdown-ref');
  const noteEl = document.getElementById('countdown-note');
  const daysEl = document.getElementById('cd-days');
  const hoursEl = document.getElementById('cd-hours');
  const minsEl = document.getElementById('cd-mins');
  const secsEl = document.getElementById('cd-secs');

  if (!daysEl) return;

  function computeTarget(nowMs) {
    const kst = getKstParts(nowMs);
    // 연말(12/15~12/31) 또는 1월 1일 일출 전: 새해 첫 일출(간절곶 07:31) 기준
    if (kst.month === 12 && kst.day >= 15) {
      const targetYear = kst.year + 1;
      return {
        targetMs: makeKstTimestamp(targetYear, 1, 1, 7, 31),
        badge: `${targetYear}년 새해 첫 일출 카운트다운`,
        ref: '울산 간절곶 07:31 기준',
        note: `${targetYear}년 1월 1일 오전 7시 31분 (한국 표준시 KST)까지 남은 시간`
      };
    }
    if (kst.month === 1 && kst.day === 1) {
      const jan1Sunrise = makeKstTimestamp(kst.year, 1, 1, 7, 31);
      if (nowMs < jan1Sunrise) {
        return {
          targetMs: jan1Sunrise,
          badge: `${kst.year}년 새해 첫 일출 임박`,
          ref: '울산 간절곶 07:31 기준',
          note: '곧 새해 첫 해가 떠오릅니다. 수평선 운량과 CCTV를 확인하세요!'
        };
      }
    }

    // 평소 시즌: 다음 날 아침 일출(07:31 기준) 카운트다운
    let targetMs = makeKstTimestamp(kst.year, kst.month, kst.day, 7, 31);
    let label = '오늘 아침 일출 카운트다운';
    if (nowMs >= targetMs) {
      targetMs += 24 * 60 * 60 * 1000;
      label = '내일 아침 일출 카운트다운';
    }
    return {
      targetMs,
      badge: label,
      ref: '대표 동해안 기준 07:31',
      note: '실시간 한국 표준시(KST) 기준 다음 일출까지 남은 시간'
    };
  }

  function tick() {
    const nowMs = Date.now();
    const { targetMs, badge, ref, note } = computeTarget(nowMs);
    const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));

    const d = Math.floor(diff / 86400);
    const h = Math.floor((diff % 86400) / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;

    daysEl.textContent = String(d).padStart(2, '0');
    hoursEl.textContent = String(h).padStart(2, '0');
    minsEl.textContent = String(m).padStart(2, '0');
    secsEl.textContent = String(s).padStart(2, '0');
    badgeEl.textContent = badge;
    refEl.textContent = ref;
    noteEl.textContent = note;
  }

  tick();
  setInterval(tick, 1000);
}
