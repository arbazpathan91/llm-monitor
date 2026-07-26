// dashboard.js — poll /api/stats and render the live cost dashboard.
(function () {
  const $ = id => document.getElementById(id);
  const COLORS = ['#ffb020', '#39d98a', '#5b9bff', '#ff6b9d', '#b07bff', '#4ecdc4'];
  const usd = n => '$' + Number(n).toFixed(2);
  const tk = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
  const money = n => '$' + Number(n).toFixed(Number(n) < 1 ? 4 : 2);

  // ease the hero number for a "ticker" feel
  let shownToday = 0, targetToday = 0;
  function easeLoop() {
    shownToday += (targetToday - shownToday) * 0.2;
    if (Math.abs(targetToday - shownToday) < 0.0005) shownToday = targetToday;
    $('today').textContent = usd(shownToday);
    requestAnimationFrame(easeLoop);
  }
  easeLoop();

  function bars(el, entries, key) {
    const max = Math.max(1e-9, ...entries.map(e => e[1][key] !== undefined ? e[1][key] : e[1].cost));
    el.innerHTML = '';
    entries.forEach(([name, v], i) => {
      const cost = v.cost;
      const row = document.createElement('div');
      row.className = 'bar-row';
      row.innerHTML =
        `<span class="name" title="${name}">${name}</span>` +
        `<span class="bar-track"><span class="bar-fill" style="width:${(cost / max * 100).toFixed(1)}%;background:${COLORS[i % COLORS.length]}"></span></span>` +
        `<span class="amt">${money(cost)}</span>`;
      el.appendChild(row);
    });
    if (!entries.length) el.innerHTML = '<span style="color:var(--sub);font-size:13px">no data yet — send some spans</span>';
  }

  function feed(recent) {
    const el = $('feed');
    el.innerHTML = '';
    if (!recent.length) { el.innerHTML = '<span style="color:var(--sub);font-size:13px">waiting for requests…</span>'; return; }
    for (const e of recent) {
      const t = new Date(e.ts).toLocaleTimeString();
      const div = document.createElement('div');
      div.className = 'ev';
      div.innerHTML =
        `<span class="svc">${e.service}</span>` +
        `<span class="cost">${money(e.cost)}</span>` +
        `<span class="mdl">${e.model} · ${t}</span>` +
        `<span class="tok">in ${tk(e.inTok)} · out ${tk(e.outTok)}</span>`;
      el.appendChild(div);
    }
  }

  function receipt(s) {
    const canvas = $('receipt');
    if (!window.VR_RECEIPT) return;
    const models = Object.entries(s.byModel).sort((a, b) => b[1].cost - a[1].cost).slice(0, 6);
    if (!models.length) { canvas.style.display = 'none'; return; }
    canvas.style.display = 'block';
    const data = {
      title: 'APP RECEIPT',
      project: 'all apps',
      session: s.monthLabel + ' · AI spend',
      date: s.monthLabel,
      dateIsMonth: true,
      tool: 'OpenLLMetry',
      items: models.map(([m, v]) => ({ label: m, amount: v.cost })),
      total: s.month,
      totalLabel: 'SPENT',
      totalNote: 'metered · real spend',
      mode: 'spend',
      prompts: s.reqs,
      cacheSavings: 0,
      stats: [
        ['\u{1F4E1}  requests', String(s.reqs)],
        ['\u{1F520}  tokens in', tk(s.inTok)],
        ['\u{1F4E4}  tokens out', tk(s.outTok)],
        ['\u{1F4B8}  spent', usd(s.month)],
      ],
      quote: 'the AI bill, itemized',
    };
    window.VR_RECEIPT.renderReceipt(canvas, data);
  }

  async function tick() {
    try {
      const s = await (await fetch('/api/stats')).json();
      $('conn').textContent = 'live';
      targetToday = s.today;
      $('month').textContent = usd(s.month);
      $('reqs').textContent = s.reqs.toLocaleString();
      $('tokens').textContent = `${tk(s.inTok)} / ${tk(s.outTok)}`;
      bars($('byModel'), Object.entries(s.byModel).sort((a, b) => b[1].cost - a[1].cost));
      bars($('byService'), Object.entries(s.byService).sort((a, b) => b[1].cost - a[1].cost));
      feed(s.recent);
      receipt(s);
    } catch {
      $('conn').textContent = 'offline';
    }
  }

  tick();
  setInterval(tick, 1500);
})();
