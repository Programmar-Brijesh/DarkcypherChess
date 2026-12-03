import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "assets", "js", "site-config.json");
const config = JSON.parse(await readFile(configPath, "utf8"));

function parseSiteBase(rawUrl, { strict = false } = {}) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("YOUR-SITE.netlify.app")) return null;

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : `${/^localhost(?::|\/|$)|^127\.0\.0\.1(?::|\/|$)/.test(trimmed) ? "http" : "https"}://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch (error) {
    if (strict) throw new Error(`Invalid site URL "${rawUrl}": ${error.message}`);
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    if (strict) throw new Error(`The site URL "${rawUrl}" must use HTTP or HTTPS.`);
    return null;
  }

  parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}/`;
  parsed.search = "";
  parsed.hash = "";
  return parsed;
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

function buildTextMap(cfg) {
  const githubUrl = cfg.urls?.github || "";
  const repositoryClone =
    (typeof cfg.repositoryClone === "string" && cfg.repositoryClone.trim()) ||
    deriveCloneUrl(githubUrl);
  const repositoryDir =
    (typeof cfg.repositoryDir === "string" && cfg.repositoryDir.trim()) ||
    deriveRepoDir(githubUrl);

  return {
    ...cfg,
    repositoryClone,
    repositoryDir
  };
}

function resolveConfiguredValue(urls, key) {
  if (!urls || !Object.prototype.hasOwnProperty.call(urls, key)) {
    throw new Error(`Missing URL key "${key}" in site-config.json.`);
  }
  const raw = String(urls[key] ?? "").trim();
  return key === "github" ? normalizeGithubUrl(raw) : raw;
}

function resolveRelativeHref(urls, key, pageRelDir) {
  const value = resolveConfiguredValue(urls, key);
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(value)) {
    return value;
  }

  const fakeBase = new URL("https://site.invalid/");
  const target = new URL(value, fakeBase);
  const fromDir = pageRelDir.replace(/^\/+|\/+$/g, "");
  const targetPath = target.pathname.replace(/^\/+/, "");
  const isTargetDir = target.pathname.endsWith("/");

  let rel = path.posix.relative(fromDir || ".", targetPath || ".");
  if (rel === "" || rel === ".") {
    if (!fromDir && (target.search || target.hash)) {
      return `${target.search}${target.hash}`;
    }
    rel = "index.html";
  } else if (isTargetDir) {
    rel = `${rel.replace(/\/+$/, "")}/index.html`;
  }

  return `${rel}${target.search}${target.hash}`;
}

function escapeHtmlAttr(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function escapeHtmlText(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function setTagAttribute(tag, attrName, newValue) {
  const attrRegex = new RegExp(`(\\s${attrName}=)(?:"[^"]*"|'[^']*')`, "i");
  const escaped = escapeHtmlAttr(newValue);
  if (attrRegex.test(tag)) {
    return tag.replace(attrRegex, `$1"${escaped}"`);
  }
  return tag.replace(/(\s*\/?>)$/, ` ${attrName}="${escaped}"$1`);
}

function syncHtml(html, pageRelDir, siteBase, textMap) {
  let updated = html;

  updated = updated.replace(/<a\b[^>]*\bdata-site-url=(?:"([^"]+)"|'([^']+)')[^>]*>/gi, (tag, dq, sq) => {
    const key = dq || sq;
    return setTagAttribute(tag, "href", resolveRelativeHref(config.urls, key, pageRelDir));
  });

  if (siteBase) {
    updated = updated.replace(/<link\b[^>]*\bdata-site-url=(?:"([^"]+)"|'([^']+)')[^>]*>/gi, (tag, dq, sq) => {
      const key = dq || sq;
      const absUrl = new URL(resolveConfiguredValue(config.urls, key), siteBase).href;
      return setTagAttribute(tag, "href", absUrl);
    });

    updated = updated.replace(/<meta\b[^>]*\bdata-site-url-content=(?:"([^"]+)"|'([^']+)')[^>]*>/gi, (tag, dq, sq) => {
      const key = dq || sq;
      const absUrl = new URL(resolveConfiguredValue(config.urls, key), siteBase).href;
      return setTagAttribute(tag, "content", absUrl);
    });

    updated = updated.replace(/<meta\b[^>]*\bdata-site-asset-content=(?:"([^"]+)"|'([^']+)')[^>]*>/gi, (tag, dq, sq) => {
      const assetPath = dq || sq;
      const absUrl = new URL(assetPath, siteBase).href;
      return setTagAttribute(tag, "content", absUrl);
    });

    updated = updated.replace(
      /(<script\b[^>]*\bdata-site-schema\b[^>]*>)([\s\S]*?)(<\/script>)/i,
      (full, openTag, body, closeTag) => {
        const data = JSON.parse(body);
        const pageMatch = openTag.match(/\bdata-site-schema-page=(?:"([^"]+)"|'([^']+)')/i);
        const pageKey = (pageMatch && (pageMatch[1] || pageMatch[2])) || "home";
        const pageUrl = new URL(resolveConfiguredValue(config.urls, pageKey), siteBase).href;
        data.url = pageUrl;
        if (Object.prototype.hasOwnProperty.call(data, "mainEntityOfPage")) {
          data.mainEntityOfPage = pageUrl;
        }
        if (Object.prototype.hasOwnProperty.call(data, "image")) {
          data.image = new URL("assets/og-image.png", siteBase).href;
        }
        if (Object.prototype.hasOwnProperty.call(data, "codeRepository")) {
          data.codeRepository = resolveConfiguredValue(config.urls, "github");
        }
        if (Object.prototype.hasOwnProperty.call(data, "downloadUrl") && config.urls?.appDownload) {
          const appDownloadVal = resolveConfiguredValue(config.urls, "appDownload");
          if (/^https?:\/\//i.test(appDownloadVal)) {
            data.downloadUrl = appDownloadVal;
          }
        }
        const indentMatch = body.match(/^\r?\n([ \t]*)/);
        const indent = indentMatch ? indentMatch[1] : "  ";
        const formatted = JSON.stringify(data, null, 2)
          .split("\n")
          .map(line => `${indent}${line}`)
          .join("\n");
        return `${openTag}\n${formatted}\n${indent}${closeTag}`;
      }
    );
  } else {
    updated = updated.replace(
      /(<script\b[^>]*\bdata-site-schema\b[^>]*>)([\s\S]*?)(<\/script>)/i,
      (full, openTag, body, closeTag) => {
        const data = JSON.parse(body);
        if (Object.prototype.hasOwnProperty.call(data, "codeRepository")) {
          data.codeRepository = resolveConfiguredValue(config.urls, "github");
        }
        if (Object.prototype.hasOwnProperty.call(data, "downloadUrl") && config.urls?.appDownload) {
          const appDownloadVal = resolveConfiguredValue(config.urls, "appDownload");
          if (/^https?:\/\//i.test(appDownloadVal)) {
            data.downloadUrl = appDownloadVal;
          }
        }
        const indentMatch = body.match(/^\r?\n([ \t]*)/);
        const indent = indentMatch ? indentMatch[1] : "  ";
        const formatted = JSON.stringify(data, null, 2)
          .split("\n")
          .map(line => `${indent}${line}`)
          .join("\n");
        return `${openTag}\n${formatted}\n${indent}${closeTag}`;
      }
    );
  }

  updated = updated.replace(
    /(<([a-zA-Z\d-]+)\b[^>]*\bdata-site-text=(?:"([^"]+)"|'([^']+)')[^>]*>)([\s\S]*?)(<\/\2>)/gi,
    (full, openTag, _tagName, dq, sq, _inner, closeTag) => {
      const key = dq || sq;
      if (!Object.prototype.hasOwnProperty.call(textMap, key) || typeof textMap[key] !== "string") {
        throw new Error(`Missing text key "${key}" in site-config.json.`);
      }
      return `${openTag}${escapeHtmlText(textMap[key])}${closeTag}`;
    }
  );

  return updated;
}

const configuredOrigin =
  process.env.SITE_URL ||
  (parseSiteBase(config.siteUrl) ? config.siteUrl : "") ||
  process.env.URL ||
  process.env.DEPLOY_PRIME_URL ||
  "";

const siteBase = configuredOrigin ? parseSiteBase(configuredOrigin, { strict: true }) : null;
const textMap = buildTextMap(config);

const htmlTargets = [
  { filePath: path.join(root, "index.html"), pageRelDir: "" },
  { filePath: path.join(root, "docs", "index.html"), pageRelDir: "docs/" },
  { filePath: path.join(root, "download", "index.html"), pageRelDir: "download/" }
];

for (const target of htmlTargets) {
  const original = await readFile(target.filePath, "utf8");
  const synced = syncHtml(original, target.pageRelDir, siteBase, textMap);
  if (synced !== original) {
    await writeFile(target.filePath, synced, "utf8");
  }
}

console.log("Synced HTML links and repository commands from assets/js/site-config.json.");

if (siteBase) {
  const homeUrl = new URL(resolveConfiguredValue(config.urls, "home"), siteBase).href;
  const docsUrl = new URL(resolveConfiguredValue(config.urls, "docs"), siteBase).href;
  const downloadUrl = new URL(resolveConfiguredValue(config.urls, "download"), siteBase).href;
  const sitemapUrl = new URL("sitemap.xml", siteBase).href;
  const lastmod = new Date().toISOString().slice(0, 10);

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${homeUrl}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>
  <url><loc>${downloadUrl}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>
  <url><loc>${docsUrl}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
</urlset>
`;
  const robots = `User-agent: *
Allow: /
Sitemap: ${sitemapUrl}
`;

  await Promise.all([
    writeFile(path.join(root, "sitemap.xml"), sitemap, "utf8"),
    writeFile(path.join(root, "robots.txt"), robots, "utf8")
  ]);

  console.log(`Generated sitemap.xml and robots.txt for ${siteBase.href}`);
} else {
  console.log("Skipped sitemap.xml and robots.txt (set siteUrl in site-config.json or URL/SITE_URL env var; Netlify sets URL automatically).");
}
