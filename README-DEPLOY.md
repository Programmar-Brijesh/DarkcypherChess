# DarkCypher Chess Website & Documentation

A static, responsive landing page and documentation site for DarkCypher - Chess, prepared for Netlify hosting.

## Single Source of Truth for All URLs
All website and repository URLs are managed in one place: **`assets/js/site-config.json`**.

```json
{
  "siteUrl": "",
  "urls": {
    "home": "./",
    "features": "#features",
    "technology": "#technology",
    "roadmap": "#roadmap",
    "docs": "docs/",
    "github": "https://github.com/Programmar-Brijesh"
  }
}
```

- **`siteUrl`**: Your live Netlify or custom domain URL (e.g. `https://darkcypher-chess.netlify.app`). Leave `""` when deploying via Git on Netlify — Netlify automatically provides the active `URL`, and `assets/js/main.js` resolves the current origin at runtime.
- **`urls.github`**: Your GitHub repository URL. Every GitHub button/link, the `git clone ...` command, and `cd <repo>` directory name in `docs/index.html` are automatically derived from this single field.
- **`urls.*`**: Internal route and section targets used across both `index.html` and `docs/index.html`.

## Files
- `index.html` — project landing page
- `docs/index.html` — project documentation
- `assets/css/style.css`, `assets/css/redesign.css` — site styles
- `assets/js/main.js` — runtime URL hydration from `site-config.json`, mobile navigation, and footer year
- `assets/js/site-config.json` — single configuration file for all site and repository URLs
- `scripts/generate-seo.mjs` — syncs static fallback HTML links, SEO metadata, `sitemap.xml`, and `robots.txt` from `site-config.json`
- `robots.txt`, `sitemap.xml` — SEO crawler files
- `netlify.toml` — Netlify build and security headers configuration

## Deploy to Netlify
1. **Git-connected deploy (recommended):**
   - Update `urls.github` (and optionally `siteUrl`) in `assets/js/site-config.json`.
   - Connect the repository to Netlify with publish directory `.`.
   - Netlify automatically runs `node scripts/generate-seo.mjs` (via `netlify.toml`), updating `sitemap.xml`, `robots.txt`, canonical tags, Open Graph URLs, and JSON-LD using the live deployment URL.
2. **Manual drag-and-drop deploy:**
   - Set `"siteUrl"` in `assets/js/site-config.json` to your Netlify site URL (e.g. `https://your-site.netlify.app`).
   - Run `node scripts/generate-seo.mjs` locally to sync `index.html`, `docs/index.html`, `sitemap.xml`, and `robots.txt`, then upload the project folder to Netlify.
   - Even if you only edit `assets/js/site-config.json` and re-upload, `assets/js/main.js` dynamically updates all links and metadata on load.

## Roadmap status
All four roadmap phases are marked complete on the website, as requested. This is a manually maintained status and does not independently verify implementation or platform release readiness.
