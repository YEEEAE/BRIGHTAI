// Shared sitemap/build policy.
//
// The policy now lives in `page-registry.mjs` as an explicit, auditable list:
// a route is indexable only when the registry registers it as index + sitemap.
// Unregistered paths fail closed, so a new page cannot become discoverable by
// accident. HTML robots (meta + X-Robots-Tag) remains an additional mandatory
// gate; this module never replaces the server-side auth or portal gate.
export {
  publicSite,
  clusters,
  declaredNoindex,
  publicPages,
  gatedSurfaces,
  isPublicIndexPath,
  normalizePathname,
  pageFor,
  serverRenderedIndexablePaths,
  sitemapPaths,
} from './page-registry.mjs';
