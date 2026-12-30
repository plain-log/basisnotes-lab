import { escapeHtml, formatNumber, formatPct, getStrategyIndex, getStrategyUrl, siteUrl } from "./data-loader.js";
import { renderLayout } from "./layout.js";

function renderHero(config) {
  const { hero } = config;
  document.querySelector(".hero .eyebrow").textContent = hero.eyebrow;
  const title = escapeHtml(hero.title);
  const accent = escapeHtml(hero.accent);
  document.getElementById("hero-title").innerHTML = title.replace(accent, `<span class="accent">${accent}</span>`);
  document.getElementById("hero-summary").textContent = hero.summary;
  document.getElementById("hero-note").textContent = hero.note;
  const primary = document.getElementById("hero-primary");
  primary.textContent = hero.primary_label;
  primary.href = siteUrl("strategies/index.html?preset=featured");
  const secondary = document.getElementById("hero-secondary");
  secondary.textContent = hero.secondary_label;
  secondary.href = siteUrl("strategies/index.html");
  document.getElementById("quick-stats").innerHTML = hero.quick_stats.map((stat) => `<a class="quick-stat" href="${siteUrl(stat.path)}">
    <span class="quick-stat-value">${escapeHtml(stat.value)}</span><span class="quick-stat-label">${escapeHtml(stat.label)}</span><span class="quick-stat-arrow" aria-hidden="true">→</span>
  </a>`).join("");
  document.getElementById("coverage-grid").innerHTML = config.coverage.map((item) => `<div><strong class="coverage-value">${escapeHtml(item.value)}</strong><span class="coverage-label">${escapeHtml(item.label)}</span></div>`).join("");
}

function cardMarkup(strategy) {
  const live = strategy.metrics.reference_sharpe == null;
  const rows = live
    ? `<div class="compare-row"><span>CAGR</span><strong>${formatPct(strategy.metrics.cagr, { digits: 1 })}</strong></div>
       <div class="compare-row"><span>Sharpe</span><strong class="accent">${formatNumber(strategy.metrics.sharpe)}</strong></div>
       <div class="compare-row"><span>Max Drawdown</span><strong>${formatPct(strategy.metrics.max_drawdown, { digits: 1 })}</strong></div>`
    : `<div class="compare-row"><span>Reference Sharpe</span><strong>${formatNumber(strategy.metrics.reference_sharpe)}</strong></div>
       <div class="compare-row"><span>Our Sharpe</span><strong class="accent">${formatNumber(strategy.metrics.sharpe)}</strong></div>
       <div class="compare-row"><span>Post-Pub / OOS</span><strong>${formatNumber(strategy.metrics.oos_sharpe)}</strong></div>`;
  return `<a class="strategy-card" href="${getStrategyUrl(strategy.strategy_id)}">
    <div class="card-kicker"><span>${escapeHtml(strategy.short_source)}</span><span>${escapeHtml(strategy.strategy_id.split("_").at(-1))}</span></div>
    <h3>${escapeHtml(strategy.title)}</h3>
    <div class="compare-list">${rows}</div>
    <div class="card-footer"><span>${escapeHtml(strategy.rebalance_freq)}</span><span>Read study →</span></div>
  </a>`;
}

function renderPreview(strategy) {
  document.getElementById("preview-title").textContent = strategy.title;
  document.getElementById("preview-cagr").textContent = formatPct(strategy.metrics.cagr, { digits: 1 });
  document.getElementById("preview-vol").textContent = formatPct(strategy.metrics.volatility, { digits: 1 });
  document.getElementById("preview-dd").textContent = formatPct(strategy.metrics.max_drawdown, { digits: 1 });
  document.getElementById("preview-sharpe").textContent = formatNumber(strategy.metrics.sharpe);
  document.getElementById("preview-link").href = getStrategyUrl(strategy.strategy_id);
}

function showDataError(error) {
  console.error(error);
  const status = document.getElementById("home-status");
  status.hidden = false;
  status.textContent = "Live mock data could not be loaded. Initial static figures remain visible; run this site through a local HTTP server.";
}

async function init() {
  try {
    const config = await renderLayout();
    renderHero(config);
    const strategies = await getStrategyIndex();
    const featured = strategies.filter((strategy) => strategy.featured).slice(0, 4);
    if (featured.length) {
      document.getElementById("featured-grid").innerHTML = featured.map(cardMarkup).join("");
      renderPreview(featured[0]);
    }
  } catch (error) {
    showDataError(error);
  }
}

init();
