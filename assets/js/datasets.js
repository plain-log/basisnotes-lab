import { escapeHtml, formatDate, getDatasets, getDatasetUrl } from "./data-loader.js";
import { renderLayout } from "./layout.js";

function rowMarkup(dataset) {
  const url = getDatasetUrl(dataset.dataset_id);
  return `<tr data-href="${url}" tabindex="0" role="link" aria-label="Open ${escapeHtml(dataset.name)}">
    <td class="mono">${escapeHtml(dataset.dataset_id)}</td>
    <td class="title-cell"><a href="${url}">${escapeHtml(dataset.name)}</a></td>
    <td>${escapeHtml(dataset.markets.join(", "))}</td><td>${escapeHtml(dataset.frequency)}</td>
    <td>${formatDate(dataset.start_date)}</td><td>${dataset.point_in_time ? '<span class="status-dot">Yes</span>' : "No"}</td>
    <td class="description-cell">${escapeHtml(dataset.description)}</td>
  </tr>`;
}

async function init() {
  try {
    await renderLayout();
    const datasets = await getDatasets();
    document.getElementById("dataset-rows").innerHTML = datasets.map(rowMarkup).join("");
    document.getElementById("dataset-count").textContent = `${datasets.length} datasets`;
    document.getElementById("datasets-status").hidden = true;
    document.getElementById("datasets-content").hidden = false;
    document.getElementById("dataset-rows").addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      const row = event.target.closest("tr[data-href]");
      if (row) window.location.href = row.dataset.href;
    });
    document.getElementById("dataset-rows").addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && event.target.matches("tr[data-href]")) {
        event.preventDefault();
        window.location.href = event.target.dataset.href;
      }
    });
  } catch (error) {
    console.error(error);
    const status = document.getElementById("datasets-status");
    status.classList.add("inline-error");
    status.textContent = "Datasets could not be loaded. Serve the repository over HTTP and check data/datasets.json.";
  }
}

init();
