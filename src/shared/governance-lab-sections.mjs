// Public-lab section vocabulary. Kept as a compatibility export for pages and
// the SEO registry; the single source is `lab-routes.mjs` so a route, its copy
// and its SEO entry can never drift apart.
import { labProducts } from './lab-routes.mjs';

export const governanceLabSections = labProducts;

export const governanceLabSection = slug => labProducts.find(section => section.slug === slug) ?? null;
