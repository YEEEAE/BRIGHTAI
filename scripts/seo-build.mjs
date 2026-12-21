import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';

import { declaredNoindex, gatedSurfaces, publicSite as site, isPublicIndexPath, publicPages, serverRenderedIndexablePaths, sitemapPaths } from '../src/server/seo/indexability.mjs';
export function validateDiscoveryPage({ url, title, description }) {
  assert(url?.startsWith(site + '/') && isPublicIndexPath(new URL(url).pathname), 'Invalid discovery URL');
  assert(title?.trim() && description?.trim(), `Missing search metadata: ${url}`);
}

const locations = xml => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
const plain = text => text.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&')
  .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replace(/\s+/g, ' ').trim();
const metadataKey = value => value.normalize('NFKC').toLowerCase();

// Check every HTML artifact, including pages omitted from the sitemap. An
// accidental Markdown route must not silently pass just because it has no head.
export function verifyBuiltHtmlMetadata(html, label) {
  const head = html.match(/<head\b[^>]*>(.*?)<\/head>/is)?.[1] ?? '';
  const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1];
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const robots = metas.filter(tag => attribute(tag, 'name')?.toLowerCase() === 'robots');
  assert.equal(robots.length, 1, `Exactly one robots directive required: ${label}`);
  const tokens = (attribute(robots[0], 'content') ?? '').toLowerCase().split(/[\s,]+/);
  assert(tokens.includes('index') !== tokens.includes('noindex'), `Explicit index or noindex required: ${label}`);
  if (tokens.includes('index')) {
    for (const tag of metas.filter(tag => /^googlebot(?:-news)?$/i.test(attribute(tag, 'name') ?? ''))) {
      const directives = (attribute(tag, 'content') ?? '').toLowerCase().split(/[\s,]+/);
      assert(!directives.includes('noindex') && !directives.includes('none'), `Googlebot excluded from indexable page: ${label}`);
    }
  }
  const titles = [...head.matchAll(/<title\b[^>]*>(.*?)<\/title>/gis)];
  assert(titles.length === 1 && plain(titles[0][1]), `Missing title or multiple title tags: ${label}`);
  const descriptions = metas.filter(tag => attribute(tag, 'name')?.toLowerCase() === 'description');
  assert.equal(descriptions.length, 1, `Exactly one description required: ${label}`);
  assert(plain(attribute(descriptions[0], 'content') ?? ''), `Missing description: ${label}`);
  return { indexable: !tokens.includes('noindex') };
}

async function htmlFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) files.push(...await htmlFiles(url));
    else if (entry.name.endsWith('.html')) files.push(url);
  }
  return files;
}

// Run after @astrojs/sitemap. Use built HTML as the source of truth so expanded
// dynamic routes are covered, without publishing auth, workspace or draft pages.
export default function seoBuild() {
  let client;
  return {
    name: 'brightai-seo-coverage',
    hooks: {
      'astro:config:done': ({ config }) => { client = config.build.client; },
      'astro:build:setup': ({ pages, target }) => {
        if (target !== 'server') return;
        for (const { route } of pages.values()) {
          if (route.type !== 'page' || route.prerender) continue;
          const path = route.pathname ?? route.route;
          if (/^\/(app|auth)(?:\/|$)/.test(path)) continue; // Their own server authorization boundary.
          const routePrefix = path.replace(/\[.*$/, '');
          const covered = [...serverRenderedIndexablePaths].some(entry => route.pattern.test(entry))
            || Boolean(declaredNoindex(path))
            || gatedSurfaces.some(surface => routePrefix === surface.path && !surface.robots);
          assert(covered, `Declare the SSR page policy in the SEO registry: ${path}`);
        }
      },
      'astro:build:done': async ({ logger }) => {
        const index = await readFile(new URL('sitemap-index.xml', client), 'utf8');
        const sitemapUrls = [];
        for (const url of locations(index)) {
          assert.equal(new URL(url).origin, site, 'Unexpected sitemap origin');
          sitemapUrls.push(...locations(await readFile(new URL(new URL(url).pathname.slice(1), client), 'utf8')));
        }
        const pages = [];
        for (const file of await htmlFiles(client)) {
          const html = await readFile(file, 'utf8');
          const route = '/' + file.pathname.slice(client.pathname.length).replace(/index\.html$/, '');
          const { indexable } = verifyBuiltHtmlMetadata(html, file.pathname);
          assert(indexable ? isPublicIndexPath(route) : declaredNoindex(route),
            `Built HTML disagrees with the SEO registry: ${route}`);
          if (!indexable) continue;
          const url = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
          assert(url, `Missing canonical: ${file.pathname}`);
          const canonical = new URL(url);
          assert.equal([...html.matchAll(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi)].length, 1, `Exactly one canonical: ${url}`);
          assert(!canonical.hash, `Canonical fragment: ${url}`);
          assert.equal(canonical.origin, site, `Canonical origin: ${url}`);
          assert(isPublicIndexPath(canonical.pathname), `Private page indexed: ${url}`);
          assert(canonical.pathname.endsWith('/') && !canonical.search, `Unclean canonical: ${url}`);
          const expected = canonical.pathname === '/' ? 'index.html' : canonical.pathname.slice(1) + 'index.html';
          assert.equal(file.href, new URL(expected, client).href, `Canonical points to another page: ${url}`);
          pages.push({ url, title: plain(html.match(/<title>(.*?)<\/title>/s)?.[1] ?? ''),
            description: plain(html.match(/name="description" content="([^"]*)"/)?.[1] ?? '') });
        }
        assert(pages.length > 0, 'No public pages built');
        // Server-rendered indexable routes (the lab entry pages) are listed by
        // the sitemap integration but have no static artifact. The expected
        // sitemap is therefore: built indexable pages + the SSR registry set.
        const ssr = [...serverRenderedIndexablePaths].map(path => `${site}${path}`);
        for (const url of ssr) assert(isPublicIndexPath(new URL(url).pathname), `SSR page not registered: ${url}`);
        const expectedSitemap = [...new Set([...pages.map(page => page.url), ...ssr])];
        assert.deepEqual(sitemapUrls.sort(), expectedSitemap.sort(),
          'Sitemap must contain every indexable public page exactly once');
        assert.deepEqual(sitemapUrls, sitemapPaths().map(path => site + path).sort(),
          'Every indexable registry entry must exist in the built sitemap');
        const { redirects } = JSON.parse(await readFile(new URL('../redirects.json', import.meta.url), 'utf8'));
        assert.equal(new Set(redirects.map(item => item.source)).size, redirects.length, 'Duplicate redirect sources');
        const allPages = [...pages, ...ssr.map(url => {
          const entry = publicPages.find(page => page.path === new URL(url).pathname);
          return { url, title: entry.title ?? '', description: entry.description ?? '' };
        })];
        const titles = new Map();
        const descriptions = new Map();
        for (const { url, title, description } of allPages) {
          validateDiscoveryPage({ url, title, description });
          for (const [label, value, seen] of [['title', title, titles], ['description', description, descriptions]]) {
            const key = metadataKey(value);
            assert(!seen.has(key), `Duplicate ${label}: ${seen.get(key)} and ${url}`);
            seen.set(key, url);
          }
          const path = new URL(url).pathname;
          assert(!redirects.some(item => item.source === path), `Redirect in sitemap: ${url}`);
          const aliases = path === '/' ? ['/index.html'] : [path.slice(0, -1) + '.html', path + 'index.html'];
          for (const alias of aliases) assert(redirects.some(item => item.source === alias && item.destination === path),
            `Add ${alias} -> ${path} to redirects.json`);
        }
        const groups = [
          ['مختبر الحوكمة العام', page => new URL(page.url).pathname.startsWith('/governance-lab/')],
          ['التعريف والخدمات والثقة', page => !/^\/(governance-lab|knowledge|products|solutions|pillars)\//.test(new URL(page.url).pathname)],
          ['منتجات AIGAS', page => new URL(page.url).pathname.startsWith('/products/')],
          ['القطاعات وأركان الحوكمة', page => /^\/(solutions|pillars)\//.test(new URL(page.url).pathname)],
          ['أدلة المعرفة', page => new URL(page.url).pathname.startsWith('/knowledge/')],
        ];
        const text = ['# BRIGHTAI — مؤسسة مُشرقة', '',
          '> محتوى عربي عن حوكمة وأمان الذكاء الاصطناعي للمنشآت في السعودية.', '',
          'المواد تعليمية وليست استشارة قانونية أو شهادة امتثال. يتطلب تشغيل منتجات AIGAS تسجيل الدخول وتوفر الخدمة وصلاحيات الحساب.',
          'الصفحات التالية هي الروابط العامة الأساسية. مداخل المختبر عامة وقابلة للفهرسة، أما مساحة العمل والمصادقة وبيانات المستخدم فمستبعدة.', '',
          'خريطة XML: https://brightai.live/sitemap-index.xml', '',
          ...groups.flatMap(([name, matches]) => [`## ${name}`, '', ...allPages.filter(matches)
            .sort((a, b) => a.url.localeCompare(b.url))
            .map(page => `- [${page.title}](${page.url}): ${page.description}`), '']),
        ].join('\n');
        await writeFile(new URL('llms.txt', client), text);
        // Keep a reviewable, deployable copy in the source tree as requested.
        await writeFile(new URL('../public/llms.txt', import.meta.url), text);
        logger.info(`PASS: ${allPages.length} public pages in sitemap and llms.txt (${ssr.length} server-rendered); HTML aliases covered`);
      },
    },
  };
}
