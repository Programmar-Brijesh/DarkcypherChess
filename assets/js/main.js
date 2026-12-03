const scriptElement =
  document.currentScript ||
  document.querySelector('script[src*="assets/js/main.js"]');
const mainScriptUrl = scriptElement
  ? new URL(scriptElement.getAttribute("src"), window.location.href).href
  : new URL("assets/js/main.js", window.location.href).href;
const siteBaseUrl = new URL("../../", mainScriptUrl);
const siteConfigUrl = new URL("site-config.json", new URL("./", mainScriptUrl));

function parseSiteBase(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("YOUR-SITE.netlify.app")) return null;

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `${/^localhost(?::|\/|$)|^127\.0\.0\.1(?::|\/|$)/.test(trimmed) ? "http" : "https"}://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}/`;
    parsed.search = "";
    parsed.hash = "";
    return parsed;
  } catch {
    return null;
  }
}

function normalizeGithubUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  return rawUrl.trim().replace(/\/+$/, "").replace(/\.git$/i, "");
}

function deriveCloneUrl(githubUrl) {
  const clean = normalizeGithubUrl(githubUrl);
  return clean ? `${clean}.git` : "";
}

function deriveRepoDir(githubUrl) {
  const clean = normalizeGithubUrl(githubUrl);
  if (!clean) return "";
  try {
    const segments = new URL(clean).pathname.split("/").filter(Boolean);
    return segments.length ? decodeURIComponent(segments[segments.length - 1]) : "";
  } catch {
    return "";
  }
}

function resolveConfiguredUrl(urls, key, baseUrl) {
  if (!urls || !Object.prototype.hasOwnProperty.call(urls, key)) {
    throw new Error(`Missing URL key "${key}" in site-config.json.`);
  }
  const raw = String(urls[key] ?? "").trim();
  const value = key === "github" ? normalizeGithubUrl(raw) : raw;
  return new URL(value, baseUrl).href;
}

function buildTextMap(config) {
  const githubUrl = config.urls?.github || "";
  const repositoryClone =
    (typeof config.repositoryClone === "string" && config.repositoryClone.trim()) ||
    deriveCloneUrl(githubUrl);
  const repositoryDir =
    (typeof config.repositoryDir === "string" && config.repositoryDir.trim()) ||
    deriveRepoDir(githubUrl);

  return {
    ...config,
    repositoryClone,
    repositoryDir
  };
}

function initializeSite(config) {
  const canonicalBase = parseSiteBase(config.siteUrl) || siteBaseUrl;
  const textMap = buildTextMap(config);

  document.querySelectorAll("[data-site-url]").forEach(element => {
    const key = element.dataset.siteUrl;
    const isCanonical = element.tagName === "LINK" && element.relList?.contains("canonical");
    const base = isCanonical ? canonicalBase : siteBaseUrl;
    element.href = resolveConfiguredUrl(config.urls, key, base);
  });

  document.querySelectorAll("[data-site-url-content]").forEach(element => {
    const key = element.dataset.siteUrlContent;
    element.content = resolveConfiguredUrl(config.urls, key, canonicalBase);
  });

  document.querySelectorAll("[data-site-asset-content]").forEach(element => {
    element.content = new URL(element.dataset.siteAssetContent, canonicalBase).href;
  });

  document.querySelectorAll("[data-site-text]").forEach(element => {
    const key = element.dataset.siteText;
    if (!Object.prototype.hasOwnProperty.call(textMap, key) || typeof textMap[key] !== "string") {
      throw new Error(`Missing text key "${key}" in site-config.json.`);
    }
    element.textContent = textMap[key];
  });

  const schema = document.querySelector("[data-site-schema]");
  if (schema) {
    try {
      const data = JSON.parse(schema.textContent);
      const pageKey = schema.dataset?.siteSchemaPage || "home";
      const pageUrl = resolveConfiguredUrl(config.urls, pageKey, canonicalBase);
      data.url = pageUrl;
      if (Object.prototype.hasOwnProperty.call(data, "mainEntityOfPage")) {
        data.mainEntityOfPage = pageUrl;
      }
      if (Object.prototype.hasOwnProperty.call(data, "image")) {
        data.image = new URL("assets/og-image.png", canonicalBase).href;
      }
      if (Object.prototype.hasOwnProperty.call(data, "codeRepository")) {
        data.codeRepository = resolveConfiguredUrl(config.urls, "github", canonicalBase);
      }
      if (Object.prototype.hasOwnProperty.call(data, "downloadUrl") && config.urls?.appDownload) {
        data.downloadUrl = resolveConfiguredUrl(config.urls, "appDownload", canonicalBase);
      }
      schema.textContent = JSON.stringify(data);
    } catch (error) {
      console.error("Unable to update structured data URL:", error);
    }
  }
}

function initializeNavigation() {
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".nav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
      nav.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    }));
  }

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
}

fetch(siteConfigUrl, { cache: "no-cache" })
  .then(response => {
    if (!response.ok) {
      throw new Error(`Unable to load site-config.json (${response.status}).`);
    }
    return response.json();
  })
  .then(initializeSite)
  .catch(error => {
    if (window.location.protocol !== "file:") {
      console.error("Site URL configuration failed:", error);
    }
  });

document.addEventListener("DOMContentLoaded", initializeNavigation);
