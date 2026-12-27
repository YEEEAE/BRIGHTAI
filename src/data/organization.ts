import { brand } from './brand';
import { productReferences } from './product-entities';
import { approvedIdentity } from './entity-identity';
// Owner naming baseline: docs/MASTER-PROJECT-BLUEPRINT.md §00.
// This is a public identity, not proof of incorporation, address or certification.
// `name` and `description` come from the SEO-16 identity register so JSON-LD and
// visible copy share one source. `sameAs`, `legalName`, `address`, `taxID` and
// `contactPoint` are withheld until a verifiable document exists.
export const organization = {
  '@type': 'Organization',
  '@id': 'https://brightai.live/#organization',
  name: approvedIdentity.traderName,
  alternateName: [approvedIdentity.brandName, approvedIdentity.visualMark],
  description: approvedIdentity.description,
  url: approvedIdentity.officialUrl,
  logo: approvedIdentity.logo,
  brand: { '@id': 'https://brightai.live/#brand' },
  areaServed: { '@type': 'Country', name: approvedIdentity.areaServed },
  knowsLanguage: ['ar-SA', 'en'],
  knowsAbout: approvedIdentity.knowsAbout,
  hasPart: productReferences,
};
export const identityLimit = 'الاسم المتداول وفق مرجع المالك؛ الصيغة القانونية ورقم السجل والعنوان والشهادات والروابط الخارجية للكيان غير مثبتة هنا.';

// Declared once per page graph so the Organization and site share one brand
// node instead of re-defining the mark. No `sameAs` or legal identity is added.
export const brandEntity = {
  '@type': 'Brand',
  '@id': 'https://brightai.live/#brand',
  name: approvedIdentity.brandName,
  alternateName: [approvedIdentity.visualMark],
  url: approvedIdentity.officialUrl,
  logo: approvedIdentity.logo,
} as const;
