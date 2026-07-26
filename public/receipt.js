// receipt.js — draw the shareable receipt onto a <canvas>. Browser-only.
// Canvas-first so "download PNG" is free, works offline, and looks identical
// to what people screenshot. One renderer for both single-session and monthly
// receipts — framing/labels come in via the data object (see framing.js).
//
// data contract:
//   { title?, project, session?, date, dateIsMonth?, tool, plan?,
//     items:[{label,amount,color?}], total, totalLabel?, totalNote?,
//     prompts, durationMin?, cacheSavings?, lines?, stats?, quote? }
(function () {
  const QUOTES = [
    'the AI bill, itemized', 'every token accounted for', 'worth every token',
    'observability, served', 'know your spend', 'no surprises this month',
  ];
  const pickQuote = seed => QUOTES[Math.abs(hash(seed)) % QUOTES.length];
  function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

  function usd(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2); }
  function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function defaultStats(data) {
    const stats = [];
    if (data.durationMin != null) stats.push(['⏱  duration', data.durationMin + ' min']);
    stats.push(['\u{1F4AC}  prompts', String(data.prompts)]);
    if (data.lines) stats.push(['\u{1F4DD}  lines', data.lines]);
    if (data.cacheSavings) stats.push(['\u{1F49A}  cache saved', usd(data.cacheSavings), '#2e8b57']);
    stats.push([data.mode === 'value' ? '\u{1F4B0}  value / feature' : '\u{1F4B8}  cost / feature', usd(data.total)]);
    return stats;
  }

  function renderReceipt(canvas, data) {
    const stats = data.stats || defaultStats(data);
    const metaRows = buildMeta(data);

    const W = 360, PAD = 26;
    const dpr = Math.max(2, window.devicePixelRatio || 1);
    const H = estimateHeight({ metaRows, items: data.items, stats, totalNote: data.totalNote });

    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const INK = '#1a1a1a', SUB = '#666', PAPER = '#fbfaf7';
    const mono = (px, w = '400') => `${w} ${px}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    const L = PAD, R = W - PAD, C = W / 2;

    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    drawZigzag(ctx, W, 0, PAPER, true);
    drawZigzag(ctx, W, H, PAPER, false);

    let y = 30;
    const dashed = () => { y += 6; dash(ctx, L, R, y); y += 12; };
    const row = (left, right, o = {}) => {
      ctx.fillStyle = o.color || (o.dim ? SUB : INK);
      ctx.font = mono(o.size || 12, o.weight || '400');
      ctx.textAlign = 'left'; ctx.fillText(left, L, y);
      ctx.textAlign = 'right'; ctx.fillText(right, R, y);
      y += o.lh || 20;
    };
    const center = (text, o = {}) => {
      ctx.fillStyle = o.color || INK; ctx.font = mono(o.size || 12, o.weight || '400');
      ctx.textAlign = 'center';
      if (o.spacing) ctx.letterSpacing = o.spacing + 'px';
      ctx.fillText(text, C, y); ctx.letterSpacing = '0px';
      y += o.lh || 18;
    };

    center('✦ ' + (data.title || 'APP RECEIPT') + ' ✦', { size: 17, weight: '700', spacing: 2, lh: 20 });
    center(data.brand || 'llm-monitor', { size: 11, color: SUB, lh: 12 });
    dashed();

    for (const [k, v] of metaRows) row(k, v, { dim: true });
    dashed();

    ctx.fillStyle = SUB; ctx.font = mono(11); ctx.textAlign = 'left';
    ctx.letterSpacing = '1px'; ctx.fillText(data.dateIsMonth ? 'BY PROJECT' : 'ITEMS', L, y);
    ctx.letterSpacing = '0px'; y += 18;
    for (const it of data.items) row(truncate(it.label, 26), usd(it.amount), { color: it.color, size: 12, lh: 21 });
    dashed();

    row(data.totalLabel || 'TOTAL', usd(data.total), { weight: '800', size: 16, lh: data.totalNote ? 16 : 8 });
    if (data.totalNote) { ctx.textAlign = 'right'; ctx.fillStyle = SUB; ctx.font = mono(10); ctx.fillText(data.totalNote, R, y); y += 4; }
    dashed();

    for (let i = 0; i < stats.length; i++) {
      const bold = i === stats.length - 1;
      row(stats[i][0], stats[i][1], { color: stats[i][2] || (bold ? INK : '#555'), weight: bold ? '700' : '400', size: 11, lh: 19 });
    }
    dashed();

    center('“' + (data.quote || pickQuote(data.project + data.total)) + '” \u{1F9FE}', { size: 12, weight: '700', color: '#333', lh: 18 });
    center('★★★★★  would vibe again', { size: 10, color: SUB, lh: 20 });

    drawBarcode(ctx, L, R, y, INK); y += 30;
    const serial = 'VR-' + String(data.date).replace(/[^0-9]/g, '').slice(0, 8) + '-' + String(data.project).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    center(serial, { size: 10, color: SUB, spacing: 1, lh: 10 });

    return canvas;
  }

  function buildMeta(data) {
    const rows = [];
    rows.push([data.dateIsMonth ? 'MONTH' : 'PROJECT', data.project]);
    if (data.session) rows.push(['SESSION', truncate(data.session, 22)]);
    if (!data.dateIsMonth) rows.push(['DATE', data.date]);
    rows.push(['TOOL', data.tool || 'Claude Code']);
    if (data.plan) rows.push(['PLAN', data.plan]);
    return rows;
  }

  function estimateHeight({ metaRows, items, stats, totalNote }) {
    let y = 30;
    y += 20 + 12;                 // header + domain
    y += 18;                      // dashed
    y += metaRows.length * 20;    // meta
    y += 18;                      // dashed
    y += 18;                      // ITEMS label
    y += items.length * 21;
    y += 18;                      // dashed
    y += (totalNote ? 16 + 4 : 8);// total (+note)
    y += 18;                      // dashed
    y += stats.length * 19;
    y += 18;                      // dashed
    y += 18 + 20;                 // quote + stars
    y += 30 + 10;                 // barcode + serial
    y += 24;                      // bottom padding
    return Math.round(y);
  }

  function dash(ctx, x1, x2, y) {
    ctx.strokeStyle = '#bbb'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.setLineDash([]);
  }
  function drawZigzag(ctx, W, edgeY, paper, top) {
    const s = 8, h = 8; ctx.fillStyle = paper; ctx.beginPath();
    if (top) {
      ctx.moveTo(0, 0);
      for (let x = 0; x <= W; x += s) ctx.lineTo(x + s / 2, ((x / s) % 2 === 0) ? h : 0);
      ctx.lineTo(W, 0);
    } else {
      ctx.moveTo(0, edgeY);
      for (let x = 0; x <= W; x += s) ctx.lineTo(x + s / 2, edgeY - (((x / s) % 2 === 0) ? h : 0));
      ctx.lineTo(W, edgeY);
    }
    ctx.closePath(); ctx.fill();
  }
  function drawBarcode(ctx, x1, x2, y, ink) {
    ctx.fillStyle = ink; let x = x1 + 4; const top = y, height = 30, max = x2 - 4; let seed = 7;
    while (x < max) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const w = 1 + (seed % 3);
      if ((seed >> 3) % 2 === 0) ctx.fillRect(x, top, w, height);
      x += w + 1 + ((seed >> 5) % 2);
    }
  }

  window.VR_RECEIPT = { renderReceipt };
})();
