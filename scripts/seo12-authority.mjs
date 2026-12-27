import { writeFileSync } from 'node:fs';
import { extractNetwork, pageRank } from './seo-link-authority.mjs';
import { PRODUCT_PATHS } from './internal-link-quality.mjs';

const [dist, output] = process.argv.slice(2);
if (!dist || !output) throw new Error('Usage: node scripts/seo12-authority.mjs DIST OUTPUT');
const graph = extractNetwork(dist, 'SEO-12 local static HTML', '/nonexistent-seo12-browser.json');
const paths = Object.keys(graph.pages);
const full = pageRank(paths, graph.edges);
const context = pageRank(paths, graph.edges, {navigationWeight: 0});
const weighted = pageRank(paths, graph.edges, {navigationWeight: .2});
const contextual = graph.edges.filter(edge => !edge.template);
const products = PRODUCT_PATHS.map(path => {
  const inbound = contextual.filter(edge => edge.target === path);
  return {path, full: full.get(path), contextual: context.get(path), weighted: weighted.get(path),
    editorialSources: [...new Set(inbound.map(edge => edge.source))],
    uniqueAnchors: [...new Set(inbound.map(edge => edge.anchor))], depth: graph.pages[path].depth};
});
writeFileSync(output, JSON.stringify({method: 'SEO-09 PageRank, damping .85; contextual excludes repeated/template links; static HTML only', summary: graph.summary, products,
  edges: graph.edges.map(({source,target,anchor,template,placement}) => ({source,target,anchor,template,placement}))}, null, 2)+'\n');
