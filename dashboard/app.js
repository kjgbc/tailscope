/* TailScope dashboard M2 — renders the ranked board from analytics.json
   (relative path, so it works with no network when served locally).
   M2 adds: sector / narrative view, 7-day trend sparklines, and
   shareable per-token links via the URL hash (#token=SYMBOL). */
let DATA = null;
let sortKey = "rank";
let sortDir = 1;

const $ = (id) => document.getElementById(id);
const fmtUsd = (n) =>
  n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M"
  : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "k"
  : "$" + Math.round(n);
const fmtNum = (n) => n.toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const FLAG_LABELS = {
  LOW_LIQUIDITY: "Low liquidity (< $10k) — thin pools move fast on small trades.",
  HIGH_CONCENTRATION: "High concentration — top 10 holders own 60%+ of supply.",
  RUG_RISK: "Rug-risk shape — pool younger than 7 days and highly concentrated.",
  HONEYPOT_RISK: "Honeypot-risk proxy — concentrated holders plus thin liquidity, or unrenounced mint authority with 80%+ top-10 share.",
  SINGLE_HOLDER: "Single holder — effectively one owner.",
  STALE_POOL: "Stale pool — no 24h volume despite an old pool.",
  NO_DATA: "No onchain data in the snapshot for this token.",
};

/** Inline SVG sparkline for a 7-point price series. No libraries, no network. */
function sparkline(series, w, h) {
  const pts = (series || []).filter((v) => typeof v === "number" && Number.isFinite(v));
  if (pts.length < 2 || pts.every((v) => v === 0)) {
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="no trend data"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#30363d" stroke-width="1"/></svg>`;
  }
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || max || 1;
  const x = (i) => (i / (pts.length - 1)) * (w - 2) + 1;
  const y = (v) => h - 3 - ((v - min) / span) * (h - 6);
  const d = pts.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const up = pts[pts.length - 1] >= pts[0];
  const color = up ? "#3fb950" : "#f85149";
  const last = pts[pts.length - 1];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="7-day trend"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.5"/><circle cx="${x(pts.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="2.5" fill="${color}"/></svg>`;
}

function trendLabel(t) {
  const pct = t.trend7dPct;
  const sign = pct > 0 ? "+" : "";
  const color = pct > 0 ? "var(--green)" : pct < 0 ? "var(--red)" : "var(--muted)";
  return `<span style="color:${color};font-size:12px">${sign}${pct}%</span>`;
}

function filtered() {
  const band = $("bandFilter").value;
  const flag = $("flagFilter").value;
  const sector = $("sectorFilter").value;
  const q = $("search").value.trim().toLowerCase();
  let rows = DATA.tokens.filter((t) =>
    (!band || t.band === band) &&
    (!flag || (flag === "none" ? t.riskFlags.length === 0 : t.riskFlags.includes(flag))) &&
    (!sector || t.sector === sector) &&
    (!q || t.symbol.toLowerCase().includes(q) || t.mint.toLowerCase().includes(q) || t.name.toLowerCase().includes(q))
  );
  rows = [...rows].sort((a, b) => (a[sortKey] - b[sortKey]) * sortDir || (b.tailScopeScore - a.tailScopeScore));
  return rows;
}

function renderSummary() {
  const s = DATA.summary;
  const total = DATA.tokenCount;
  const flagged = DATA.tokens.filter((t) => t.riskFlags.length > 0).length;
  $("summary").innerHTML = [
    ["Tokens ranked", total],
    ["Band A", s.bands.A], ["Band B", s.bands.B], ["Band C", s.bands.C], ["Band D", s.bands.D],
    ["With risk flags", flagged],
    ["Top score", DATA.tokens[0] ? DATA.tokens[0].tailScopeScore : "—"],
    ["Median score", s.medianScore],
  ].map(([k, v]) => `<div class="card"><b>${v}</b><span>${k}</span></div>`).join("");
}

function renderSectors() {
  const sectors = DATA.summary.sectors || [];
  if (!sectors.length) { $("sectors").innerHTML = ""; return; }
  $("sectors").innerHTML = `<h2 style="width:100%;margin:2px 0 0;font-size:15px;color:var(--muted)">Sectors / narratives — click a card to filter the board</h2>` +
    sectors.map((s) => `<div class="card sector-card" data-sector="${esc(s.sector)}" title="Top: ${esc(s.topSymbol)} (${s.topScore})">
      <b>${esc(s.sector)}</b>
      <span>${s.count} tokens · avg ${s.avgScore} · top ${esc(s.topSymbol)} ${s.topScore}</span>
      <span>${s.flaggedCount} flagged</span>
    </div>`).join("");
  document.querySelectorAll(".sector-card").forEach((el) =>
    el.addEventListener("click", () => {
      const v = el.dataset.sector;
      $("sectorFilter").value = $("sectorFilter").value === v ? "" : v;
      renderTable();
      document.querySelectorAll(".sector-card").forEach((c) =>
        c.classList.toggle("active", c.dataset.sector === $("sectorFilter").value));
    }));
}

function renderTable() {
  const rows = filtered();
  $("rows").innerHTML = rows.map((t) => `<tr data-mint="${esc(t.mint)}" data-symbol="${esc(t.symbol)}">
    <td>${t.rank}</td>
    <td><span class="band ${t.band}">${t.band}</span> <b>${esc(t.symbol)}</b><br><span style="color:var(--muted);font-size:12px">${esc(t.name)}</span></td>
    <td>${esc(t.sector)}</td>
    <td><span class="scorebar"><i style="width:${t.tailScopeScore}%"></i></span> <b>${t.tailScopeScore}</b></td>
    <td>${sparkline(t.priceTrend7d, 96, 28)}<br>${trendLabel(t)}</td>
    <td>${fmtUsd(t.liquidityUsd)}</td>
    <td>${fmtUsd(t.volume24hUsd)}</td>
    <td>${fmtNum(t.holderCount)}</td>
    <td>${t.top10SharePct}%</td>
    <td>${t.riskFlags.length ? t.riskFlags.map((f) => `<span class="flag">${f}</span>`).join("") : `<span class="flag ok">clean</span>`}</td>
  </tr>`).join("");
  $("status").textContent = `Showing ${rows.length} of ${DATA.tokenCount} tokens.`;
  document.querySelectorAll("#rows tr").forEach((tr) =>
    tr.addEventListener("click", () => showDetail(tr.dataset.mint, tr)));
}

function subScoreRow(label, v) {
  return `<dt>${label}</dt><dd>${v}</dd><div class="meter" style="grid-column:1/-1"><i style="width:${v}%"></i></div>`;
}

/** Shareable per-token link: #token=SYMBOL opens straight into this token. */
function shareUrl(t) {
  return `${location.origin}${location.pathname}#token=${encodeURIComponent(t.symbol)}`;
}

function copyShareLink(t, btn) {
  const url = shareUrl(t);
  const done = () => { btn.textContent = "Link copied ✓"; setTimeout(() => { btn.textContent = "Copy share link"; }, 2000); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(() => fallbackCopy(url, done));
  } else {
    fallbackCopy(url, done);
  }
}

function fallbackCopy(text, done) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); done(); } catch (e) { /* clipboard unavailable */ }
  document.body.removeChild(ta);
}

function showDetail(mint, tr) {
  document.querySelectorAll("#rows tr").forEach((r) => r.classList.remove("sel"));
  if (tr) tr.classList.add("sel");
  const t = DATA.tokens.find((x) => x.mint === mint);
  if (!t) return;
  // Keep the URL shareable: selecting a token updates the hash.
  history.replaceState(null, "", `#token=${encodeURIComponent(t.symbol)}`);
  $("detail").innerHTML = `
    <h2>${esc(t.symbol)} <span class="band ${t.band}">${t.band}</span></h2>
    <p class="muted">${esc(t.name)} · ${esc(t.sector)}<br>${esc(t.mint)}</p>
    <div style="margin:8px 0 2px">${sparkline(t.priceTrend7d, 280, 64)}</div>
    <p style="font-size:13px;margin:2px 0 8px">7-day trend: <b>${t.trend7dPct > 0 ? "+" : ""}${t.trend7dPct}%</b>
      <span style="color:var(--muted)">(derived from the 7-day momentum in the snapshot — see README)</span></p>
    <button id="copyLink" style="background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:7px 12px;font-size:13px;cursor:pointer">Copy share link</button>
    <dl class="kv">
      <dt>TailScope Score</dt><dd><b>${t.tailScopeScore}</b> / 100</dd>
      ${subScoreRow("Holder concentration (30%)", t.concentrationScore)}
      ${subScoreRow("Liquidity depth (30%)", t.liquidityScore)}
      ${subScoreRow("Pool age (15%)", t.poolAgeScore)}
      ${subScoreRow("Momentum (25%)", t.momentumScore)}
      <dt>Price</dt><dd>$${t.priceUsd}</dd>
      <dt>Liquidity</dt><dd>${fmtUsd(t.liquidityUsd)}</dd>
      <dt>24h volume</dt><dd>${fmtUsd(t.volume24hUsd)}</dd>
      <dt>Holders</dt><dd>${fmtNum(t.holderCount)} (${t.holderGrowth7dPct > 0 ? "+" : ""}${t.holderGrowth7dPct}% / 7d)</dd>
      <dt>Top-10 share</dt><dd>${t.top10SharePct}%</dd>
      <dt>Pool age</dt><dd>${t.poolAgeDays} days</dd>
    </dl>
    <h3 style="margin:4px 0 6px;font-size:14px">Risk flags</h3>
    ${t.riskFlags.length
      ? t.riskFlags.map((f) => `<p style="font-size:13px;margin:6px 0"><span class="flag">${f}</span><br>${FLAG_LABELS[f] ?? f}</p>`).join("")
      : `<p style="font-size:13px"><span class="flag ok">clean</span><br>No risk flags on this snapshot.</p>`}
    <p style="color:var(--muted);font-size:12px">Flags are shape-based proxies for further research, not verdicts. Not financial advice.</p>`;
  $("copyLink").addEventListener("click", (e) => copyShareLink(t, e.currentTarget));
}

/** Deep link: #token=SYMBOL (or a mint) opens straight into that token. */
function applyHash(scroll) {
  const m = location.hash.match(/#token=([^&]+)/);
  if (!m || !DATA) return false;
  const key = decodeURIComponent(m[1]).toLowerCase();
  const t = DATA.tokens.find((x) => x.symbol.toLowerCase() === key || x.mint.toLowerCase() === key);
  if (!t) return false;
  // The token may be hidden by filters — clear them so the link always works.
  $("bandFilter").value = "";
  $("flagFilter").value = "";
  $("sectorFilter").value = "";
  $("search").value = "";
  renderTable();
  const tr = document.querySelector(`#rows tr[data-mint="${t.mint}"]`);
  showDetail(t.mint, tr);
  if (scroll && tr) tr.scrollIntoView({ block: "center" });
  return true;
}

async function init() {
  try {
    const res = await fetch("./analytics.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    DATA = await res.json();
  } catch (e) {
    $("meta").textContent = "Could not load analytics.json — run `npm run build` first, then serve this folder (npm run serve). " + e.message;
    return;
  }
  $("meta").textContent =
    `Snapshot: ${DATA.source} · generated ${new Date(DATA.generatedAt).toLocaleString()} · ${DATA.tokenCount} tokens`;
  renderSummary();
  renderSectors();
  renderTable();
  if (!applyHash(false) && DATA.tokens[0]) showDetail(DATA.tokens[0].mint, null);
  ["bandFilter", "flagFilter", "sectorFilter", "search"].forEach((id) =>
    $(id).addEventListener("input", renderTable));
  document.querySelectorAll("th[data-k]").forEach((th) =>
    th.addEventListener("click", () => {
      const k = th.dataset.k;
      if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = 1; }
      renderTable();
    }));
  window.addEventListener("hashchange", () => applyHash(true));
}
init();
