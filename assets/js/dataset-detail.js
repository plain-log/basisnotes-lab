import { escapeHtml, formatDate, getDataset, getDatasets, siteUrl } from "./data-loader.js";
import { renderLayout } from "./layout.js";

async function resolveId() {
  const requested = new URLSearchParams(window.location.search).get("id");
  if (requested) return requested;
  const datasets = await getDatasets();
  if (!datasets.length) throw new Error("No datasets are available.");
  return datasets[0].dataset_id;
}

function render(dataset) {
  document.title = `${dataset.name} | BASIS`;
  document.getElementById("dataset-title").textContent = dataset.name;
  document.getElementById("dataset-description").textContent = dataset.description;
  document.getElementById("dataset-tags").innerHTML = dataset.markets.map((market) => `<span class="tag">${escapeHtml(market)}</span>`).join("");
  document.getElementById("dataset-schema").innerHTML = dataset.schema_preview.map((field) => `<li><strong>${escapeHtml(field.name)}</strong><span>${escapeHtml(field.type)}</span></li>`).join("");
  document.getElementById("dataset-coverage").innerHTML = Object.entries(dataset.sample_coverage).map(([label, value]) => `<div class="meta-item"><span class="meta-label">${escapeHtml(label.replaceAll("_", " "))}</span><strong class="meta-value">${escapeHtml(value)}</strong></div>`).join("");
  document.getElementById("dataset-facts").innerHTML = [
    ["Dataset ID", dataset.dataset_id], ["Frequency", dataset.frequency], ["Start date", formatDate(dataset.start_date)],
    ["Point-in-Time", dataset.point_in_time ? "Yes" : "No"], ["Markets", dataset.markets.join(", ")]
  ].map(([label, value]) => `<div class="data-spec"><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
  document.getElementById("dataset-jsonld").textContent = JSON.stringify({
    "@context": "https://schema.org", "@type": "Dataset", name: dataset.name,
    description: dataset.description, identifier: dataset.dataset_id,
    temporalCoverage: `${dataset.start_date}/..`, creator: { "@type": "Organization", name: "Basis" }
  });
}

async function init() {
  try {
    await renderLayout();
    const dataset = await getDataset(await resolveId());
    render(dataset);
    document.getElementById("dataset-status").hidden = true;
    document.getElementById("dataset-content").hidden = false;
  } catch (error) {
    console.error(error);
    const status = document.getElementById("dataset-status");
    status.classList.add("inline-error");
    status.innerHTML = `This dataset could not be loaded. Return to the <a class="text-link" href="${siteUrl("datasets.html")}">dataset catalogue</a>.`;
  }
}

init();
