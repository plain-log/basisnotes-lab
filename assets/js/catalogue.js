import { escapeHtml, formatNumber, formatPct, getStrategyIndex, getStrategyUrl } from "./data-loader.js";
import { renderLayout } from "./layout.js";

const PAGE_SIZE = 20;
let strategies = [];
let state = readState();

function readState() {
  const params = new URLSearchParams(window.location.search);
  return {
    q: params.get("q") || "",
    preset: params.get("preset") || "",
    tag: params.get("tag") || "",
    asset: params.get("asset") || "",
    freq: params.get("freq") || "",
    status: params.get("status") || "",
    sort: ["sharpe", "cagr", "max_drawdown"].includes(params.get("sort")) ? params.get("sort") : "sharpe",
    dir: params.get("dir") === "asc" ? "asc" : "desc",
    page: Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1)
  };
}

function syncUrl(replace = true) {
  const params = new URLSearchParams();
  Object.entries(state).forEach(([key, value]) => {
    if (value !== "" && !(key === "page" && value === 1) && !(key === "sort" && value === "sharpe") && !(key === "dir" && value === "desc")) params.set(key, value);
  });
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history[replace ? "replaceState" : "pushState"]({}, "", url);
}

function uniqueValues(key) {
  return [...new Set(strategies.map((strategy) => strategy[key]))].sort();
}

function renderFilters() {
  const definitions = [
    ["asset", "Asset", uniqueValues("asset_class")],
    ["freq", "Rebalance", uniqueValues("rebalance_freq")],
    ["status", "Status", uniqueValues("status")]
  ];
  document.getElementById("filter-groups").innerHTML = definitions.map(([key, label, values]) => `<div class="filter-group">
    <span class="filter-label">${label}</span><div class="filter-pills">
      <button class="filter-pill${state[key] === "" ? " is-active" : ""}" type="button" data-group="${key}" data-value="">All</button>
      ${values.map((value) => `<button class="filter-pill${state[key] === value ? " is-active" : ""}" type="button" data-group="${key}" data-value="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join("")}
    </div></div>`).join("");
  document.getElementById("strategy-search").value = state.q;
}

function filteredStrategies() {
  const query = state.q.trim().toLowerCase();
  const filtered = strategies.filter((strategy) => {
    if (query && !`${strategy.title} ${strategy.strategy_id}`.toLowerCase().includes(query)) return false;
    if (state.preset === "featured" && !strategy.featured) return false;
    if (state.tag && !strategy.tags.some((tag) => tag.toLowerCase() === state.tag.toLowerCase())) return false;
    if (state.asset && strategy.asset_class !== state.asset) return false;
    if (state.freq && strategy.rebalance_freq !== state.freq) return false;
    if (state.status && strategy.status !== state.status) return false;
    return true;
  });
  return filtered.sort((a, b) => {
    const delta = a.metrics[state.sort] - b.metrics[state.sort];
    return (state.dir === "asc" ? delta : -delta) || a.title.localeCompare(b.title);
  });
}

function rowMarkup(strategy) {
  const url = getStrategyUrl(strategy.strategy_id);
  return `<tr data-href="${url}" tabindex="0" role="link" aria-label="Open ${escapeHtml(strategy.title)}">
    <td class="title-cell"><a href="${url}">${escapeHtml(strategy.title)}</a><span class="subline">${escapeHtml(strategy.strategy_id)} · ${escapeHtml(strategy.tags.join(" / "))}</span></td>
    <td>${escapeHtml(strategy.asset_class)}</td><td>${escapeHtml(strategy.rebalance_freq)}</td>
    <td class="numeric">${formatNumber(strategy.metrics.sharpe)}</td>
    <td class="numeric">${formatPct(strategy.metrics.cagr)}</td>
    <td class="numeric">${formatPct(strategy.metrics.max_drawdown)}</td>
    <td><span class="status-dot">${escapeHtml(strategy.status)}</span></td>
  </tr>`;
}

function renderTable() {
  const filtered = filteredStrategies();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  state.page = Math.min(state.page, totalPages);
  const start = (state.page - 1) * PAGE_SIZE;
  const rows = filtered.slice(start, start + PAGE_SIZE);
  const tbody = document.getElementById("strategy-rows");
  tbody.innerHTML = rows.map(rowMarkup).join("");
  document.getElementById("empty-state").hidden = rows.length > 0;
  document.getElementById("result-count").textContent = filtered.length ? `${start + 1}–${start + rows.length} of ${filtered.length}` : "0 of 0";
  document.getElementById("page-indicator").textContent = `Page ${state.page} / ${totalPages}`;
  document.getElementById("prev-page").disabled = state.page <= 1;
  document.getElementById("next-page").disabled = state.page >= totalPages;
  document.querySelectorAll("[data-sort]").forEach((button) => {
    const active = button.dataset.sort === state.sort;
    button.classList.toggle("is-active", active);
    button.querySelector(".sort-mark").textContent = active ? (state.dir === "asc" ? "↑" : "↓") : "↕";
    button.closest("th").setAttribute("aria-sort", active ? (state.dir === "asc" ? "ascending" : "descending") : "none");
  });
  syncUrl();
}

function changeState(patch) {
  state = { ...state, ...patch };
  if (!Object.hasOwn(patch, "page")) state.page = 1;
  renderFilters();
  renderTable();
}

function bindEvents() {
  document.getElementById("strategy-search").addEventListener("input", (event) => changeState({ q: event.target.value }));
  document.getElementById("filter-groups").addEventListener("click", (event) => {
    const button = event.target.closest("[data-group]");
    if (button) changeState({ [button.dataset.group]: button.dataset.value });
  });
  document.querySelectorAll("[data-sort]").forEach((button) => button.addEventListener("click", () => {
    const sort = button.dataset.sort;
    changeState({ sort, dir: state.sort === sort && state.dir === "desc" ? "asc" : "desc" });
  }));
  document.getElementById("reset-filters").addEventListener("click", () => changeState({ q: "", preset: "", tag: "", asset: "", freq: "", status: "", sort: "sharpe", dir: "desc", page: 1 }));
  document.getElementById("prev-page").addEventListener("click", () => changeState({ page: state.page - 1 }));
  document.getElementById("next-page").addEventListener("click", () => changeState({ page: state.page + 1 }));
  document.getElementById("strategy-rows").addEventListener("click", (event) => {
    if (event.target.closest("a")) return;
    const row = event.target.closest("tr[data-href]");
    if (row) window.location.href = row.dataset.href;
  });
  document.getElementById("strategy-rows").addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("tr[data-href]")) {
      event.preventDefault();
      window.location.href = event.target.dataset.href;
    }
  });
  window.addEventListener("popstate", () => {
    state = readState();
    renderFilters();
    renderTable();
  });
}

async function init() {
  try {
    await renderLayout();
    strategies = await getStrategyIndex();
    renderFilters();
    renderTable();
    bindEvents();
    document.getElementById("catalogue-content").hidden = false;
    document.getElementById("catalogue-status").hidden = true;
  } catch (error) {
    console.error(error);
    const status = document.getElementById("catalogue-status");
    status.classList.add("inline-error");
    status.textContent = "The strategy catalogue could not be loaded. Serve the repository over HTTP and check the data files.";
  }
}

init();
