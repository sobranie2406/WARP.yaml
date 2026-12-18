// Cloudflare Pages: node build-pages.mjs → dist. Keep upstream files untouched.
import { cpSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

function patch(source, changes) {
    for (const [before, after] of changes) {
        assert.equal(source.split(before).length, 2, "Check upstream changes around " + before);
        source = source.replace(before, () => after);
    }
    return source;
}

// Avoid Pages' HTML redirects. The Worker handles auth, public URLs and MIME types.
cpSync("admin", "dist/admin", { recursive: true });
for (const page of ["login", "index"]) {
    renameSync(`dist/admin/${page}.html`, `dist/admin/${page}.txt`);
}
const worker = patch(readFileSync("_worker.js", "utf8"), [
    ['fetch(`${base}/login.html`, { cf: { cacheEverything: true, cacheTtl: 300 } })',
     'env.ASSETS.fetch(new URL("/admin/login.txt", url).href)'],
    ['fetch(`${base}/${file}`, { cf: { cacheEverything: true, cacheTtl: 300 } })',
     'env.ASSETS.fetch(new URL("/admin/" + (file === "index.html" ? "index.txt" : file === "login.html" ? "login.txt" : file), url).href)'],
    ['headers: HTML_HEADERS,', 'headers: { ...HTML_HEADERS, "x-warp-ui": "pages" },'],
    ['rawBase: rawBase(env),', 'rawBase: "/admin",'],
    ['"public, max-age=300, must-revalidate"', 'ext === "html" ? "no-store" : "private, max-age=300, must-revalidate"'],
    [`const token = await ensureSubToken(env, host, ua);
    const wg = await kvJson(env, KV_WG);
    const masque = await kvJson(env, KV_MASQUE);`,
     `const [token, wg, masque] = await Promise.all([
        ensureSubToken(env, host, ua), kvJson(env, KV_WG), kvJson(env, KV_MASQUE)
    ]);`],
]);
writeFileSync("dist/_worker.js", worker);

// Status creates the initial token. Once ready, keys and subscription can load together.
const app = patch(readFileSync("admin/app.js", "utf8"), [
    ["async function loadStatus(quiet)", "async function loadStatus(quiet, withToken)"],
    ["await loadKeys();", "await Promise.all([loadKeys(), withToken && loadSubToken()]);"],
    ["await loadStatus(quiet);\n        await loadSubToken();", "await loadStatus(quiet, true);"],
    ["await loadStatus(false);", "await loadStatus(false, true);"],
    ["await loadSubToken();\n            renderQr(true);", "renderQr(true);"],
]);
writeFileSync("dist/admin/app.js", app);
