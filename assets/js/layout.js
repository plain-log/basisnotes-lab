import { escapeHtml, getSiteConfig, siteUrl } from "./data-loader.js";

function activeSection() {
  const path = window.location.pathname;
  if (path.includes("/strategies/")) return "strategies";
  if (path.includes("/datasets/") || path.endsWith("/datasets.html")) return "datasets";
  if (path.includes("/audits/")) return "audits";
  if (path.includes("/briefs/")) return "briefs";
  if (window.location.hash === "#methodology") return "methodology";
  return "home";
}

function brandMarkup(config) {
  return `<a class="brand" href="${siteUrl("index.html")}" aria-label="${escapeHtml(config.brand.wordmark)} home">
    <img class="brand-mark" src="${siteUrl("assets/icons/favicon.svg")}" alt="" width="27" height="27">
    <span>${escapeHtml(config.brand.wordmark)}</span>
  </a>`;
}

function renderHeader(config) {
  const header = document.getElementById("site-header");
  if (!header) return;
  const current = activeSection();
  const links = config.navigation.map((item) => `<a class="nav-link${item.active === current ? " is-active" : ""}" href="${siteUrl(item.path)}"${item.active === current ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>`).join("");
  const auth = config.features.auth_ui ? `<div class="auth-slot"><button class="auth-link" type="button">Log in</button><button class="button button-primary button-small" type="button">Sign up</button></div>` : "";
  header.className = "site-header";
  header.innerHTML = `<div class="container header-inner">
    ${brandMarkup(config)}
    <nav id="primary-nav" class="primary-nav" aria-label="Primary navigation">${links}</nav>
    ${auth}
    <button class="menu-toggle" type="button" aria-controls="primary-nav" aria-expanded="false" aria-label="Open navigation">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2 4h14M2 9h14M2 14h14" stroke="currentColor" stroke-width="1.4"/></svg>
    </button>
  </div>`;
  const toggle = header.querySelector(".menu-toggle");
  const nav = header.querySelector(".primary-nav");
  toggle?.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });
}

function renderFooter(config) {
  const footer = document.getElementById("site-footer");
  if (!footer) return;
  const columns = config.footer.map((column) => `<section class="footer-column">
    <h2>${escapeHtml(column.title)}</h2>
    <div class="footer-links">${column.links.map((link) => `<a href="${link.href || siteUrl(link.path)}">${escapeHtml(link.label)}</a>`).join("")}</div>
  </section>`).join("");
  footer.className = "site-footer";
  footer.innerHTML = `<div class="container">
    <div class="footer-grid">${columns}</div>
    <div class="footer-bottom"><span>${escapeHtml(config.copyright)}</span><span class="mono">${escapeHtml(config.brand.domain)}</span></div>
  </div>`;
}

function renderShellError(header, footer) {
  if (header) header.innerHTML = `<div class="container header-inner"><a class="brand" href="${siteUrl("index.html")}">BASIS</a><span class="inline-notice">Navigation could not be loaded.</span></div>`;
  if (footer) footer.innerHTML = `<div class="container footer-bottom">Research prototype only; not investment advice.</div>`;
}

export async function renderLayout() {
  const header = document.getElementById("site-header");
  const footer = document.getElementById("site-footer");
  try {
    const config = await getSiteConfig();
    renderHeader(config);
    renderFooter(config);
    return config;
  } catch (error) {
    console.error(error);
    renderShellError(header, footer);
    throw error;
  }
}
