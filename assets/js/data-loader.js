const SITE_ROOT = new URL("../../", import.meta.url);
const cache = new Map();

export function siteUrl(path = "") {
  return new URL(path, SITE_ROOT).href;
}

async function fetchJson(path) {
  const response = await fetch(siteUrl(path));
  if (!response.ok) throw new Error(`Data request failed (${response.status}): ${path}`);
  return response.json();
}

function cachedJson(path) {
  if (!cache.has(path)) {
    cache.set(path, fetchJson(path).catch((error) => {
      cache.delete(path);
      throw error;
    }));
  }
  return cache.get(path);
}

export function getSiteConfig() {
  return cachedJson("data/site-config.json");
}

export function getStrategyIndex() {
  return cachedJson("data/strategies/strategy_index.json");
}

export function getDatasets() {
  return cachedJson("data/datasets.json");
}

function assertId(id, kind) {
  if (!/^[a-z0-9_]+$/.test(id || "")) throw new Error(`Invalid ${kind} ID.`);
}

function strategyFileUrl(id, file) {
  assertId(id, "strategy");
  return `data/strategies/by_id/${id}/${file}.json`;
}

export async function getStrategy(id) {
  const [meta, dailyNav, rebalanceLog, dailyHoldings] = await Promise.all([
    cachedJson(strategyFileUrl(id, "meta")),
    cachedJson(strategyFileUrl(id, "daily_nav")),
    cachedJson(strategyFileUrl(id, "rebalance_log")),
    cachedJson(strategyFileUrl(id, "daily_holdings"))
  ]);
  return { meta, dailyNav, rebalanceLog, dailyHoldings };
}

export function getStrategyUrl(id) {
  assertId(id, "strategy");
  const url = new URL(siteUrl("strategies/detail.html"));
  url.searchParams.set("id", id);
  return url.href;
}

export function getDatasetUrl(id) {
  assertId(id, "dataset");
  const url = new URL(siteUrl("datasets/detail.html"));
  url.searchParams.set("id", id);
  return url.href;
}

export async function getDataset(id) {
  assertId(id, "dataset");
  const datasets = await getDatasets();
  const dataset = datasets.find((item) => item.dataset_id === id);
  if (!dataset) throw new Error(`Dataset not found: ${id}`);
  return dataset;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[character]);
}

export function formatNumber(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(number);
}

export function formatPct(value, { signed = false, digits = 1 } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "N/A";
  const sign = signed && number > 0 ? "+" : "";
  return `${sign}${formatNumber(number * 100, digits)}%`;
}

export function formatWeight(value) {
  return formatPct(value, { digits: 2 });
}

export function formatDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "N/A";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? "N/A" : value;
}
