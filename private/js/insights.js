// Symbol insights (TradingView-style side panel): Performance tiles, Seasonals chart, Technicals gauge.
// Everything is computed from DAILY bars: [{ t, o, h, l, c, v }, ...] oldest → newest.

// ------------------------------------------------------------------ Performance
export function performance(bars) {
  if (!bars || bars.length < 2) return null;
  const last = bars[bars.length - 1], lastT = last.t;
  const back = (days) => { // close of the last bar at or before (now - days)
    const target = lastT - days * 86400e3; let b = null;
    for (let i = bars.length - 1; i >= 0; i--) if (bars[i].t <= target) { b = bars[i]; break; }
    return b;
  };
  const pc = (from) => (from && from.c ? ((last.c - from.c) / from.c) * 100 : null);
  const yr = new Date(lastT).getUTCFullYear();
  const prevYearEnd = [...bars].reverse().find((b) => new Date(b.t).getUTCFullYear() < yr) || bars[0];
  return [['1W', pc(back(7))], ['1M', pc(back(30))], ['3M', pc(back(91))], ['6M', pc(back(182))], ['YTD', pc(prevYearEnd)], ['1Y', pc(back(365))]];
}

// ------------------------------------------------------------------ Seasonals
// cumulative % change since the first trading day of each year, plotted against the day of the year (this year + 2 before)
const SEASON_COLORS = ['#3b82f6', '#22c55e', '#f59e0b'];
export function seasonalsSvg(bars, w = 300, h = 150) {
  if (!bars || bars.length < 30) return '';
  const thisYear = new Date(bars[bars.length - 1].t).getUTCFullYear();
  const series = [];
  for (let k = 0; k < 3; k++) {
    const y = thisYear - k; const yb = bars.filter((b) => new Date(b.t).getUTCFullYear() === y);
    if (yb.length < 5) continue;
    const base = yb[0].o || yb[0].c;
    series.push({ y, color: SEASON_COLORS[k], pts: yb.map((b) => ({ d: (b.t - Date.UTC(y, 0, 1)) / 86400e3, v: ((b.c - base) / base) * 100 })) });
  }
  if (!series.length) return '';
  let lo = Infinity, hi = -Infinity; for (const s of series) for (const p of s.pts) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
  lo = Math.min(lo, 0); hi = Math.max(hi, 0); const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const L = 6, R = 6, T = 6, B = 22, pw = w - L - R, ph = h - T - B;
  const X = (d) => L + (d / 365) * pw, Y = (v) => T + (1 - (v - lo) / (hi - lo)) * ph;
  const lines = series.map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="${s.y === thisYear ? 2.2 : 1.4}" points="${s.pts.map((p) => `${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')}"/>`).join('');
  const last = series[0], lp = last.pts[last.pts.length - 1];
  const months = ['Jan', 'May', 'Sep'].map((m, i) => `<text x="${X([0, 120, 243][i])}" y="${h - 6}" fill="#94a3b8" font-size="10">${m}</text>`).join('');
  const legend = series.map((s) => `<span class="sd-leg"><i style="background:${s.color}"></i>${s.y}</span>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Seasonals">
    <line x1="${L}" x2="${w - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="rgba(148,163,184,.55)" stroke-dasharray="3 3"/>${lines}
    <circle cx="${X(lp.d)}" cy="${Y(lp.v)}" r="3.2" fill="${last.color}"/>${months}</svg><div class="sd-legend">${legend}</div>`;
}

// ------------------------------------------------------------------ Technicals
const smaAt = (c, n) => { if (c.length < n) return null; let s = 0; for (let i = c.length - n; i < c.length; i++) s += c[i]; return s / n; };
function emaArr(c, n) { const k = 2 / (n + 1); const out = []; let e = null; for (let i = 0; i < c.length; i++) { e = e === null ? c[i] : c[i] * k + e * (1 - k); out.push(e); } return out; }
function rsi(c, n = 14) {
  if (c.length <= n) return null; let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
const hh = (b, n) => Math.max(...b.slice(-n).map((x) => x.h)), ll = (b, n) => Math.min(...b.slice(-n).map((x) => x.l));

export function technicals(bars) {
  if (!bars || bars.length < 40) return null;
  const c = bars.map((b) => b.c), price = c[c.length - 1];
  const ma = [], osc = []; // votes: 1 buy, -1 sell, 0 neutral
  for (const n of [10, 20, 30, 50, 100, 200]) {
    const s = smaAt(c, n); if (s !== null) ma.push(price > s ? 1 : price < s ? -1 : 0);
    if (c.length >= n) { const e = emaArr(c, n); const ev = e[e.length - 1]; ma.push(price > ev ? 1 : price < ev ? -1 : 0); }
  }
  const r = rsi(c, 14); if (r !== null) osc.push(r < 30 ? 1 : r > 70 ? -1 : 0);
  { const k = ((price - ll(bars, 14)) / ((hh(bars, 14) - ll(bars, 14)) || 1)) * 100; osc.push(k < 20 ? 1 : k > 80 ? -1 : 0); } // stochastic %K
  { const tp = bars.slice(-20).map((b) => (b.h + b.l + b.c) / 3), m = tp.reduce((a, b) => a + b, 0) / 20, md = tp.reduce((a, b) => a + Math.abs(b - m), 0) / 20 || 1; const cci = (tp[19] - m) / (0.015 * md); osc.push(cci < -100 ? 1 : cci > 100 ? -1 : 0); }
  { const e12 = emaArr(c, 12), e26 = emaArr(c, 26), macd = e12.map((v, i) => v - e26[i]), sig = emaArr(macd, 9); osc.push(macd[macd.length - 1] > sig[sig.length - 1] ? 1 : -1); }
  osc.push(price > c[c.length - 11] ? 1 : -1); // momentum(10)
  { const wr = ((hh(bars, 14) - price) / ((hh(bars, 14) - ll(bars, 14)) || 1)) * -100; osc.push(wr < -80 ? 1 : wr > -20 ? -1 : 0); } // Williams %R
  { const mid = bars.map((b) => (b.h + b.l) / 2), ao = smaAt(mid, 5) - smaAt(mid, 34); osc.push(ao > 0 ? 1 : ao < 0 ? -1 : 0); } // awesome oscillator
  const tally = (v) => ({ buy: v.filter((x) => x > 0).length, sell: v.filter((x) => x < 0).length, neutral: v.filter((x) => x === 0).length });
  const score = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  const label = (s) => (s >= 0.5 ? 'Strong Buy' : s >= 0.1 ? 'Buy' : s > -0.1 ? 'Neutral' : s > -0.5 ? 'Sell' : 'Strong Sell');
  const all = [...ma, ...osc];
  return { summary: { score: score(all), label: label(score(all)), ...tally(all) }, osc: { score: score(osc), label: label(score(osc)), ...tally(osc) }, ma: { score: score(ma), label: label(score(ma)), ...tally(ma) } };
}

// semi-circle gauge: 5 coloured arcs (strong sell → strong buy) and a needle for score in [-1, 1]
export function gaugeSvg(score, label, size = 150) {
  const cx = size / 2, cy = size * 0.62, r = size * 0.42; const cols = ['#ef4444', '#f87171', '#94a3b8', '#60a5fa', '#3b82f6'];
  const pt = (deg, rad = r) => [cx + rad * Math.cos((Math.PI * (180 - deg)) / 180), cy - rad * Math.sin((Math.PI * (180 - deg)) / 180)];
  const arcs = cols.map((col, i) => { const a0 = i * 36 + 3, a1 = (i + 1) * 36 - 3; const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round"/>`; }).join('');
  const ang = (Math.max(-1, Math.min(1, score)) + 1) * 90; const [nx, ny] = pt(ang, r - 10);
  const tone = score >= 0.1 ? '#60a5fa' : score <= -0.1 ? '#f87171' : '#cbd5e1';
  return `<svg viewBox="0 0 ${size} ${size * 0.86}" width="${size}" role="img" aria-label="Technicals ${label}">${arcs}
    <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="4" fill="#e2e8f0"/>
    <text x="${cx}" y="${cy + 26}" text-anchor="middle" font-size="17" font-weight="700" fill="${tone}">${label}</text></svg>`;
}
