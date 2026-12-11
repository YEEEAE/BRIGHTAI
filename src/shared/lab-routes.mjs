// One product vocabulary for the authenticated lab application.
//
// `/app/lab/` is the real product surface of AIGAS. Every route below is
// private: the server guard in `src/middleware.ts` sends an unauthenticated
// visitor to the sign-in page and returns them to the exact route afterwards.
// There is no public or introductory variant of these routes.
export const labProducts = [
  {
    slug: 'kernel',
    name: 'Kernel',
    heading: 'نواة المنظومة ومساحة العمل',
    description: 'افحص العضوية والصلاحيات وسياسات kernel داخل مساحة العمل المؤسسية.',
    keywords: ['قرار الوصول', 'العضوية والسياسات'],
  },
  {
    slug: 'firewall',
    name: 'Firewall',
    heading: 'جدار حماية الذكاء الاصطناعي',
    description: 'افحص الطلبات ونتائج التنقيح والتصعيد والحجب باستخدام عينات اصطناعية داخل مساحة العمل.',
    keywords: ['عينات اصطناعية', 'التنقيح والتصعيد والحجب'],
  },
  {
    slug: 'risk-engine',
    name: 'Risk Engine',
    heading: 'تقييم مخاطر الذكاء الاصطناعي',
    description: 'قيّم مخاطر استخدامات الذكاء الاصطناعي بمصفوفة الاحتمال والأثر، ثم راجع الدرجة والضوابط.',
    keywords: ['مصفوفة الاحتمال والأثر', 'الدرجة داخل الجلسة'],
  },
  {
    slug: 'human-gate',
    name: 'Human Gate',
    heading: 'المراجعة البشرية والموافقات',
    description: 'سجّل قرار الاعتماد أو الرفض لطلب اصطناعي، وتحقّق من فصل المهام وسجل القرار.',
    keywords: ['قرار الاعتماد أو الرفض', 'مراجعة مستقلة'],
  },
  {
    slug: 'ledger',
    name: 'Ledger',
    heading: 'سجل الأدلة والتحقق',
    description: 'راجع أدلة القرارات وتحقّق من اتساق السلسلة والحدث داخل مساحة العمل.',
    keywords: ['اتساق سجل محلي', 'التحقق من الأدلة'],
  },
  {
    slug: 'secure-chat',
    name: 'Secure Chat',
    heading: 'محادثة مؤسسية محكومة',
    description: 'اختبر سياسات المحادثة وقارن طلبًا عاديًا بطلب حساس داخل مساحة مؤسسية محكومة.',
    keywords: ['سياسات المحادثة', 'محادثة مؤسسية محكومة'],
  },
];

export const labOverviewPath = '/app/lab/';

export const labProductForSlug = slug => labProducts.find(product => product.slug === slug) ?? null;

export const labRouteForSlug = slug => `/app/lab/${slug}/`;

export const labRoutes = Object.freeze([
  { path: labOverviewPath, slug: null, name: 'مساحة العمل', heading: 'مساحة عمل AIGAS' },
  ...labProducts.map(({ slug, name, heading }) => ({ path: labRouteForSlug(slug), slug, name, heading })),
]);

const labSlugs = new Set(labProducts.map(product => product.slug));
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Every path that belongs to the private lab application. Trailing slash
// variants are handled by normalizePath before this runs.
export const isLabPath = value => typeof value === 'string'
  && (value === '/app/lab' || value.startsWith('/app/lab/'));

// Canonical product route for a pathname, or null for the overview/unknown.
export function labSectionFromPath(pathname) {
  if (typeof pathname !== 'string' || !isLabPath(pathname)) return null;
  const segment = pathname.slice('/app/lab/'.length).split('/')[0];
  return labSlugs.has(segment) ? segment : null;
}

// Strict allowlist for post-sign-in return destinations. Only exact canonical
// lab routes and the UUID asset deep link are accepted; anything else returns
// the safe overview. Encoded aliases, queries, fragments, protocol-relative
// URLs, backslashes and traversal segments are rejected instead of normalized.
export function safeLabReturnTo(value) {
  if (typeof value !== 'string' || value.length > 200) return labOverviewPath;
  if (value === labOverviewPath) return value;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return labOverviewPath;
  if (value.includes('?') || value.includes('#')) return labOverviewPath;
  if (/%2f|%5c|%00/i.test(value)) return labOverviewPath;
  if (value.split('/').some(segment => segment === '.' || segment === '..')) return labOverviewPath;
  const asset = /^\/app\/lab\/risk-engine\/([0-9a-f-]{36})\/$/i.exec(value);
  if (asset && uuid.test(asset[1])) return value;
  const section = /^\/app\/lab\/([a-z0-9-]+)\/$/.exec(value);
  if (section && labSlugs.has(section[1])) return value;
  return labOverviewPath;
}

export const labSignInFor = pathname => `/auth/sign-in/?returnTo=${encodeURIComponent(safeLabReturnTo(pathname))}`;
