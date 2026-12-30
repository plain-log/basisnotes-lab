import { escapeHtml, formatDate, formatNumber, formatPct, formatWeight, getSiteConfig, getStrategy, getStrategyIndex, siteUrl } from "./data-loader.js";
import { renderLayout } from "./layout.js";
import { StrategyChart } from "./charts.js";

function text(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function renderHero(meta) {
  document.title = `${meta.title} | BASIS`;
  text("strategy-title", meta.title);
  text("strategy-abstract", meta.abstract);
  document.getElementById("strategy-tags").innerHTML = meta.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("");
  const items = [
    ["Strategy ID", meta.strategy_id], ["Universe", meta.universe], ["Rebalance", meta.rebalance_freq],
    ["Inception", formatDate(meta.inception_date)], ["Benchmark", meta.benchmark_name], ["Last updated", formatDate(meta.last_updated)]
  ];
  document.getElementById("strategy-meta").innerHTML = items.map(([label, value]) => `<div class="meta-item"><span class="meta-label">${label}</span><strong class="meta-value">${escapeHtml(value)}</strong></div>`).join("");
}

function renderEvidence(data) {
  const { meta, dailyHoldings, rebalanceLog } = data;
  document.getElementById("characteristics").innerHTML = meta.characteristics.map((item) => `<span class="characteristic">${escapeHtml(item)}</span>`).join("");
  document.getElementById("references").innerHTML = meta.references.map((reference) => `<li>${reference.url ? `<a href="${escapeHtml(reference.url)}" rel="noopener noreferrer">${escapeHtml(reference.citation)}</a>` : escapeHtml(reference.citation)}</li>`).join("");
  const metrics = [
    ["CAGR", "cagr", "pct"], ["Volatility", "volatility", "pct"], ["Sharpe", "sharpe", "number"],
    ["Max Drawdown", "max_drawdown", "pct"], ["Calmar", "calmar", "number"]
  ];
  const cell = (value, format) => (value == null ? "—" : format(value));
  document.getElementById("metric-rows").innerHTML = metrics.map(([label, key, type]) => {
    const format = type === "pct" ? (value) => formatPct(value) : (value) => formatNumber(value);
    return `<tr><th scope="row">${label}</th><td class="numeric">${cell(meta.metrics[key], format)}</td><td class="numeric">${cell(meta.benchmark_metrics?.[key], format)}</td></tr>`;
  }).join("");
  document.getElementById("annual-rows").innerHTML = meta.annual_returns.map((row) => `<tr><td>${row.year}</td><td class="numeric">${cell(row.strategy_return, (v) => formatPct(v, { signed: true }))}</td><td class="numeric">${cell(row.benchmark_return, (v) => formatPct(v, { signed: true }))}</td><td class="numeric">${formatPct(row.max_drawdown)}</td></tr>`).join("");
  const latestDate = dailyHoldings.map((row) => row.trade_date).sort().at(-1);
  const holdings = dailyHoldings.filter((row) => row.trade_date === latestDate);
  text("holdings-date", latestDate);
  document.getElementById("holding-rows").innerHTML = holdings.map((row) => `<tr><td><strong>${escapeHtml(row.asset_name)}</strong><span class="subline">${escapeHtml(row.asset_id)}</span></td><td>${escapeHtml(row.market)}</td><td class="numeric">${formatWeight(row.drift_weight)}</td><td class="numeric">${formatPct(row.asset_daily_return, { signed: true, digits: 2 })}</td></tr>`).join("");
  const totalWeight = holdings.reduce((sum, row) => sum + Number(row.drift_weight), 0);
  text("weight-total", `Normalized drift weight total: ${formatWeight(totalWeight)}`);
  const recentLog = [...rebalanceLog].sort((a, b) => b.rebalance_date.localeCompare(a.rebalance_date) || a.asset_id.localeCompare(b.asset_id)).slice(0, 12);
  document.getElementById("rebalance-rows").innerHTML = recentLog.map((row) => `<tr><td>${formatDate(row.rebalance_date)}</td><td>${escapeHtml(row.asset_id)}</td><td class="numeric">${formatWeight(row.prev_weight)} → ${formatWeight(row.target_weight)}</td><td class="numeric">${formatPct(row.weight_change, { signed: true, digits: 2 })}</td></tr>`).join("");
}

function renderRail(meta, config) {
  document.getElementById("pseudo-code").innerHTML = meta.pseudo_code.map((step) => `<li>${escapeHtml(step.replace(/^\d+\.\s*/, ""))}</li>`).join("");
  document.getElementById("audit-notes").innerHTML = meta.audit_notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("");
  const tabs = ["Rules", "Rebalance", "Audit"];
  if (config.features.code_tab) tabs.push("Code");
  document.getElementById("rail-tabs").innerHTML = tabs.map((tab) => `<a class="rail-tab${tab === "Code" ? " is-enabled" : ""}" href="#rail-${tab.toLowerCase()}">${tab}</a>`).join("");
  const codeModule = document.getElementById("rail-code");
  if (config.features.code_tab && meta.code) {
    codeModule.hidden = false;
    document.getElementById("code-block").innerHTML = String(meta.code).split("\n").map((line) => `<span class="code-line">${escapeHtml(line) || " "}</span>`).join("");
  }
}

function applyGate(meta, config) {
  if (!config.features.paywall_gate || meta.access !== "gated") return;
  const module = document.getElementById("backtest-module");
  module.classList.add("is-gated");
  const card = document.createElement("div");
  card.className = "gate-card";
  card.innerHTML = "<strong>Subscriber research</strong><p>This module is gated by configuration. No payment flow is included in this prototype.</p>";
  module.append(card);
}

function bindChart(data) {
  const note = document.getElementById("chart-note");
  if (note) {
    note.textContent = data.meta.source === "lakehouse:strategy_lib"
      ? "Daily observations from strategy_lib.strategy_daily_nav · Hover to inspect aligned values."
      : "Synthetic daily observations · Benchmark dashed gray · Hover to inspect aligned values.";
  }
  const chart = new StrategyChart(document.getElementById("strategy-chart"), data.dailyNav);
  document.querySelectorAll("[data-chart-mode]").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll("[data-chart-mode]").forEach((item) => item.classList.toggle("is-active", item === button));
    chart.setMode(button.dataset.chartMode);
  }));
  document.querySelectorAll("[data-chart-range]").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll("[data-chart-range]").forEach((item) => item.classList.toggle("is-active", item === button));
    chart.setRange(button.dataset.chartRange);
  }));
}

function updateJsonLd(meta) {
  const node = document.getElementById("strategy-jsonld");
  node.textContent = JSON.stringify({
    "@context": "https://schema.org", "@type": "TechArticle", headline: meta.title,
    description: meta.abstract, identifier: meta.strategy_id, dateModified: meta.last_updated,
    isAccessibleForFree: meta.access === "public", author: { "@type": "Organization", name: "Basis" }
  });
}

async function resolveId() {
  const requested = new URLSearchParams(window.location.search).get("id");
  if (requested) return requested;
  const index = await getStrategyIndex();
  if (!index.length) throw new Error("No strategies are available.");
  return index[0].strategy_id;
}

async function init() {
  try {
    await renderLayout();
    const [id, config] = await Promise.all([resolveId(), getSiteConfig()]);
    const data = await getStrategy(id);
    renderHero(data.meta);
    renderEvidence(data);
    renderRail(data.meta, config);
    applyGate(data.meta, config);
    updateJsonLd(data.meta);
    bindChart(data);
    document.getElementById("detail-status").hidden = true;
    document.getElementById("detail-content").hidden = false;
  } catch (error) {
    console.error(error);
    const status = document.getElementById("detail-status");
    status.classList.add("inline-error");
    status.innerHTML = `This strategy could not be loaded. Check the URL ID or return to the <a class="text-link" href="${siteUrl("strategies/index.html")}">strategy catalogue</a>.`;
  }
}

init();
