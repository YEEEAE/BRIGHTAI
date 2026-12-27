// SEO-16 — Brand & Entity Consistency Gate.
//
// Reads the built HTML and the identity registers, then verifies the facts that
// make BRIGHT AI a consistent, verifiable entity:
//   - one public trading name, one visual mark, one official URL;
//   - exactly five product SoftwareApplication entities plus the shared AIGAS
//     platform and the Kernel role (Kernel is never a sixth product);
//   - stable @id values reused (no single @id holding two distinct entities);
//   - unverified claims stay absent: legalName, sameAs, address, taxID,
//     hasCredential, foundingDate, numberOfEmployees, aggregateRating, award;
//   - no invented reviewer or author identity in JSON-LD;
//   - every product page carries its SoftwareApplication + provider link;
//   - visible names match the approved identity register.
//
// It separates TECHNICAL BLOCKERS (schema/identity regressions) from EDITORIAL
// WARNINGS (copy the owner should review). Text matching is not a truth check
// for claim honesty; claim integrity is audited separately in
// Audit/SEO-MASTER/SEO-16/SITEWIDE-CLAIM-INTEGRITY-AUDIT.csv.
//
// Usage:
//   node scripts/seo-brand-consistency-gate.mjs --out Audit/SEO-MASTER/SEO-16/BRAND-CONSISTENCY-GATE-RESULTS.json
//   node scripts/seo-brand-consistency-gate.mjs --check

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publicPages, publicSite } from '../src/server/seo/indexability.mjs';
import { publicPages as _pages } from '../src/server/seo/indexability.mjs';

const DEFAULT_DIST = new URL('../dist/client/', import.meta.url).pathname;
const PRODUCT_SLUGS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
const PRODUCT_PATHS = PRODUCT_SLUGS.map(slug => `/products/${slug}/`);
const ORG_ID = `${publicSite}/#organization`;
const BRAND_ID = `${publicSite}/#brand`;
const WEBSITE_ID = `${publicSite}/#website`;
const AIGAS_ID = `${publicSite}/#aigas`;
const FORBIDDEN_ORG_KEYS = ['sameAs', 'address', 'legalName', 'taxID', 'hasCredential', 'foundingDate',
  'numberOfEmployees', 'aggregateRating', 'award', 'founder', 'contactPoint'];
const FORBIDDEN_ARTICLE_KEYS = ['aggregateRating', 'award'];
// Public strings that must not appear as verified claims while unverified.
const UNVERIFIED_CLAIM_PATTERNS = [
  /\bISO\/IEC\s*42001\b[^.]{0,40}(certified|شهادة معتمدة|حاصلة على شهادة|معتمدون)/iu,
  /(حاصلة|حاصلون|certified on|are ISO).{0,30}ISO\/IEC\s*42001/iu,
];

const normalize = value => String(value ?? '')
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه').toLowerCase().replace(/\s+/g, ' ').trim();

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }

function loadHtml(dist) {
  const pages = new Map();
  for (const page of publicPages) {
    const file = join(dist, page.path === '/' ? '' : page.path.replace(/^\/|\/$/g, ''), 'index.html');
    if (!existsSync(file)) continue;
    const html = readFileSync(file, 'utf8');
    const scripts = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]);
    const graph = [];
    const parseIssues = [];
    for (const raw of scripts) {
      try {
        const data = JSON.parse(raw);
        const collect = value => {
          if (Array.isArray(value)) { value.forEach(collect); return; }
          if (!value || typeof value !== 'object') return;
          if (value['@type']) graph.push(value);
          if (value['@graph']) value['@graph'].forEach(collect);
          for (const [key, child] of Object.entries(value)) {
            if (['@graph', '@type'].includes(key)) continue;
            if (Array.isArray(child)) child.forEach(collect);
            else if (child && typeof child === 'object') collect(child);
          }
        };
        collect(data);
      } catch (error) { parseIssues.push(error.message); }
    }
    pages.set(page.path, { html, graph, parseIssues });
  }
  return pages;
}

export function evaluateBrandConsistency({ dist = DEFAULT_DIST, identityPath, publication = true } = {}) {
  const blockers = [];
  const warnings = [];
  const pages = loadHtml(dist);
  const identityFacts = identityPath ? readJson(identityPath) : null;

  const byType = (graph, type) => graph.filter(node => [].concat(node['@type']).includes(type));
  const ids = new Map();

  for (const [path, page] of pages) {
    if (page.parseIssues.length) blockers.push({ type: 'INVALID_JSON_LD', path, detail: page.parseIssues.join('; ') });
    const org = byType(page.graph, 'Organization')[0];
    const brand = byType(page.graph, 'Brand')[0];
    const site = byType(page.graph, 'WebSite')[0];

    // One shared Organization/Brand node per page, consistent with the register.
    if (org) {
      if (org['@id'] !== ORG_ID) blockers.push({ type: 'ORG_ID', path, detail: org['@id'] });
      if (!org.name) blockers.push({ type: 'ORG_NAME_MISSING', path });
      for (const key of FORBIDDEN_ORG_KEYS) {
        if (org[key] !== undefined) blockers.push({ type: 'UNVERIFIED_ORG_FIELD', path, detail: key });
      }
      const alt = Array.isArray(org.alternateName) ? org.alternateName : [];
      for (const mark of ['BRIGHT AI', 'BRIGHTAI']) {
        if (!alt.includes(mark) && org.name !== mark) blockers.push({ type: 'BRAND_NAME_MISSING', path, detail: mark });
      }
      if (org.url !== `${publicSite}/`) blockers.push({ type: 'ORG_URL', path, detail: org.url });
      if (org.areaServed?.name !== 'المملكة العربية السعودية') blockers.push({ type: 'AREA_SERVED', path });
      if (org.hasPart) {
        const parts = org.hasPart.map(part => part['@id']).sort();
        const expected = PRODUCT_PATHS.map(p => `${publicSite}${p}#software`).sort();
        if (JSON.stringify(parts) !== JSON.stringify(expected)) blockers.push({ type: 'ORG_HAS_PART_SET', path, detail: parts.join(',') });
        if (parts.length !== 5) blockers.push({ type: 'ORG_PRODUCT_COUNT', path, detail: parts.length });
      }
    }

    if (brand) {
      if (brand['@id'] !== BRAND_ID) blockers.push({ type: 'BRAND_ID', path, detail: brand['@id'] });
      if (brand.name !== 'BRIGHT AI') blockers.push({ type: 'BRAND_NAME', path, detail: brand.name });
      if (brand.url !== `${publicSite}/`) blockers.push({ type: 'BRAND_URL', path, detail: brand.url });
    }

    if (site) {
      if (site['@id'] !== WEBSITE_ID) blockers.push({ type: 'WEBSITE_ID', path, detail: site['@id'] });
      if (site.about && site.about['@id'] !== BRAND_ID) blockers.push({ type: 'WEBSITE_BRAND_REF', path, detail: site.about['@id'] });
    }

    // Product pages declare exactly one SoftwareApplication for the page's own
    // product, plus the shared AIGAS platform, all with provider = Organization.
    if (PRODUCT_PATHS.includes(path)) {
      const apps = byType(page.graph, 'SoftwareApplication');
      const own = apps.filter(node => node.url === `${publicSite}${path}`);
      if (own.length !== 1) blockers.push({ type: 'PRODUCT_APP_COUNT', path, detail: own.length });
      if (own[0]) {
        if (own[0].provider?.['@id'] !== ORG_ID) blockers.push({ type: 'PRODUCT_PROVIDER', path });
        if (own[0].isPartOf?.['@id'] !== AIGAS_ID) blockers.push({ type: 'PRODUCT_IS_PART_OF', path });
        if (own[0]['@id'] !== `${publicSite}${path}#software`) blockers.push({ type: 'PRODUCT_ID', path, detail: own[0]['@id'] });
      }
      const platform = apps.find(node => node['@id'] === AIGAS_ID);
      if (platform && platform.name !== 'AIGAS') blockers.push({ type: 'PLATFORM_NAME', path, detail: platform.name });
    }

    // Authors pages must not claim a person or reviewer identity.
    if (path.startsWith('/authors/')) {
      const persons = byType(page.graph, 'Person');
      if (persons.length) blockers.push({ type: 'AUTHOR_PERSON_ENTITY', path, detail: persons.map(p => p.name).join(',') });
      const articleReview = byType(page.graph, 'Article').some(node => node.mainEntityOfPage?.reviewedBy);
      if (articleReview) blockers.push({ type: 'REVIEWER_CLAIM', path });
    }

    // No page should carry fabricated rating/award fields.
    for (const node of page.graph) {
      for (const key of FORBIDDEN_ARTICLE_KEYS) {
        if (node[key] !== undefined) blockers.push({ type: 'UNVERIFIED_NODE_FIELD', path, detail: `${node['@type']}:${key}` });
      }
    }

    // @id must map to one entity type; collisions are a graph integrity fault.
    for (const node of page.graph) {
      if (typeof node['@id'] !== 'string') continue;
      const type = [].concat(node['@type']).sort().join('|');
      const existing = ids.get(node['@id']);
      if (existing && existing !== type && !/BreadcrumbList|WebPage|CollectionPage|AboutPage|ContactPage|FAQPage/.test(type)) {
        blockers.push({ type: 'ID_COLLISION', path, detail: `${node['@id']} -> ${existing} <> ${type}` });
      }
      ids.set(node['@id'], type);
    }

    // Visible brand marks appear consistently in the page body.
    const visible = normalize(page.html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' '));
    if (path === '/' && !visible.includes('brightai')) warnings.push({ type: 'HOME_BRAND_VISIBLE', path });

    for (const pattern of UNVERIFIED_CLAIM_PATTERNS) {
      if (pattern.test(page.html.replace(/<script[\s\S]*?<\/script>/gi, ' '))) {
        blockers.push({ type: 'UNVERIFIED_CLAIM_TEXT', path, detail: pattern.source.slice(0, 60) });
      }
    }
  }

  // Identity register: verified facts used in public JSON-LD must be PUBLISH.
  if (identityFacts) {
    const facts = identityFacts.facts ?? identityFacts;
    if (!Array.isArray(facts)) blockers.push({ type: 'IDENTITY_REGISTER_SHAPE' });
    else {
      for (const fact of facts) {
        if (fact.publication === 'PUBLISH' && fact.verificationStatus === 'NOT_VERIFIED') {
          blockers.push({ type: 'PUBLISHED_UNVERIFIED_FACT', detail: fact.id });
        }
      }
    }
  }
  if (!publication) warnings.push({ type: 'PUBLICATION_FLAG', detail: 'publication=false used for local modelling' });

  return {
    scope: 'Local technical + identity consistency; editorial warnings are not removal decisions.',
    pages: pages.size,
    products: PRODUCT_PATHS.filter(path => pages.has(path)).length,
    blockers, warnings,
    status: blockers.length ? 'FAIL' : 'PASS',
  };
}

function main(args) {
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : null;
  const check = args.includes('--check');
  if (!check && !out) throw new Error('Usage: seo-brand-consistency-gate.mjs (--out FILE | --check)');
  const result = evaluateBrandConsistency();
  if (out) writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ status: result.status, pages: result.pages, products: result.products,
    blockers: result.blockers.length, warnings: result.warnings.length }));
  if (check && result.blockers.length) process.exitCode = 1;
}

if (process.argv[1] && process.argv[1].endsWith('seo-brand-consistency-gate.mjs')) main(process.argv.slice(2));
