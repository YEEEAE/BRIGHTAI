// Server-rendered public lab routes cannot appear in the static sitemap that
// @astrojs/sitemap emits from prerendered pages. They are registered, indexable
// public entry points, so this integration appends them to the generated
// sitemap after the sitemap integration and before the SEO coverage gate.
import { readFile, readdir, writeFile } from 'node:fs/promises';

import { publicSite } from '../src/server/seo/indexability.mjs';
import { labSitemapPaths } from '../src/shared/lab-routes.mjs';

const urlEntry = path => `<url><loc>${publicSite}${path}</loc></url>`;

export default function labSitemap() {
  let client;
  return {
    name: 'brightai-lab-sitemap',
    hooks: {
      'astro:config:done': ({ config }) => { client = config.build.client; },
      'astro:build:done': async ({ logger }) => {
        const files = (await readdir(client)).filter(name => /^sitemap-\d+\.xml$/.test(name)).sort();
        if (!files.length) throw new Error('lab-sitemap: no sitemap chunk found');
        const file = new URL(files[files.length - 1], client);
        let xml = await readFile(file, 'utf8');
        const missing = labSitemapPaths().filter(path => !xml.includes(`<loc>${publicSite}${path}</loc>`));
        if (!missing.length) return;
        xml = xml.replace('</urlset>', `${missing.map(urlEntry).join('')}</urlset>`);
        await writeFile(file, xml);
        logger.info(`lab-sitemap: added ${missing.length} public lab routes to ${files[files.length - 1]}`);
      },
    },
  };
}
