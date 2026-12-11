import { appFetch, createWorkspaceAuth } from './workspace-context';

// Authenticated lab overview controller.
//
// Reads the real workspace dashboard from `/app/api/kernel/` and renders only
// what the server returned. It has no simulation, no local engine and no stored
// session state: a field the server omits is shown as "—" and never guessed.
type Tenant = { tenant_id?: string; name?: string; role?: string };
type Product = {
  slug?: string;
  name?: string;
  enabled?: boolean;
  href?: string | null;
  label?: string;
  state?: string;
  readiness?: string;
};
type Dashboard = {
  tenant?: Tenant | null;
  role?: string | null;
  products?: Product[];
  summary?: { members?: number; events?: number; coverage?: { enabled?: number; total?: number } } | null;
  trialLifecycle?: { state?: string } | null;
  system?: { connection?: string } | null;
  connection?: string;
  policyEngine?: { state?: string } | null;
};

const ROLE: Record<string, string> = {
  OWNER: 'مالك المؤسسة',
  ADMIN: 'مدير المساحة',
  APPROVER: 'مراجع الالتزام',
  ANALYST: 'محلل',
  MEMBER: 'عضو',
  VIEWER: 'مشاهد',
};
const TRIAL: Record<string, string> = {
  REQUESTED: 'طلبت',
  ELIGIBILITY_REVIEW: 'قيد مراجعة الأهلية',
  APPROVED: 'معتمدة',
  ACTIVATED: 'مفعّلة',
  ACTIVE: 'نشطة',
  EXPIRED: 'منتهية',
  CLOSED: 'مغلقة',
  REJECTED: 'مرفوضة',
  CANCELLED: 'ملغاة',
};
const POLICY: Record<string, string> = {
  CONFIGURED: 'مهيأة',
  NO_PUBLISHED_POLICIES: 'بلا نسخة منشورة',
  NOT_CONFIGURED: 'غير مهيأة',
  NOT_CHECKED: 'غير مفحوصة',
};

const root = document.querySelector<HTMLElement>('[data-lab-overview]');

if (root) {
  const auth = createWorkspaceAuth();
  const status = root.querySelector<HTMLElement>('#overview-status');
  const set = (selector: string, text: string) => {
    const node = root.querySelector<HTMLElement>(selector);
    if (node) node.textContent = text;
  };
  const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) >= 0 ? String(value) : '—');
  const asProductList = (data: Dashboard) => (Array.isArray(data.products) ? data.products : []);
  const roleOf = (data: Dashboard) => data.role ?? data.tenant?.role ?? '';
  const labelProduct = (product: Product) => {
    if (product.enabled && product.href) return `متاح · ${product.label || 'مساحة العمل جاهزة'}`;
    return product.label || (product.readiness === 'SETUP_REQUIRED' ? 'يلزم إكمال التهيئة' : 'غير متاح ضمن صلاحيتك');
  };
  let busy = false;

  async function load() {
    if (busy) return;
    busy = true;
    for (const button of root!.querySelectorAll<HTMLButtonElement>('[data-overview-refresh]')) button.disabled = true;
    if (status) status.textContent = 'جارٍ قراءة حالة مساحة العمل من الخادم…';
    try {
      const response = await appFetch(auth, '/app/api/kernel/');
      if (response.status === 403) {
        const payload = await response.json().catch(() => ({})) as { code?: string };
        if (status) status.textContent = payload.code === 'NO_WORKSPACE'
          ? 'لا توجد مساحة عمل بعد. أنشئ مساحة من «نواة المنظومة» ثم أعد التحديث.'
          : 'لا تملك صلاحية قراءة هذه المساحة في الجلسة الحالية.';
        set('#overview-coverage', 'غير متاح');
        return;
      }
      if (response.status === 401) {
        if (status) status.textContent = 'انتهت جلسة الدخول. سجّل الدخول من جديد ثم أعد التحديث.';
        return;
      }
      if (!response.ok) {
        if (status) status.textContent = 'الخادم غير جاهز الآن. أعد المحاولة عندما تعود التبعية.';
        return;
      }
      const data = await response.json() as Dashboard;
      const products = asProductList(data);
      const enabled = products.filter(product => product.enabled === true).length;
      const total = products.length || 5;

      set('#metric-products', `${enabled} / ${total}`);
      set('#metric-members', count(data.summary?.members));
      set('#metric-events', count(data.summary?.events));
      set('#metric-trial', data.trialLifecycle?.state ? (TRIAL[data.trialLifecycle.state] ?? data.trialLifecycle.state) : 'غير مهيأة');
      set('#overview-coverage', `${enabled} / ${total} متاح`);

      set('[data-org-name]', data.tenant?.name?.trim() || '—');
      set('[data-role]', ROLE[roleOf(data)] ?? (roleOf(data) || '—'));
      set('[data-connection]', (data.system?.connection ?? data.connection) === 'CONNECTED' ? 'متصل' : 'غير متصل');
      set('[data-policy-state]', data.policyEngine?.state ? (POLICY[data.policyEngine.state] ?? data.policyEngine.state) : 'غير مهيأة');

      const bySlug = new Map(products.map(product => [product.slug, product]));
      for (const item of root!.querySelectorAll<HTMLElement>('[data-product-slug]')) {
        const slug = item.dataset.productSlug ?? '';
        const product = bySlug.get(slug);
        const state = item.querySelector<HTMLElement>('[data-product-state]');
        const link = item.querySelector<HTMLAnchorElement>('a');
        if (product && link && product.href) link.href = product.href;
        if (state) state.textContent = product ? labelProduct(product) : 'حالتها غير متاحة من الخادم';
      }

      if (status) status.textContent = 'حُدِّثت الحالة من الخادم.';
    } catch (error) {
      const unauthorized = Boolean(error && typeof error === 'object' && 'unauthorized' in error);
      if (status) status.textContent = unauthorized
        ? 'انتهت جلسة الدخول. سجّل الدخول من جديد ثم أعد التحديث.'
        : 'تعذر جلب الحالة من الخادم. تحقق من الشبكة وحاول مرة ثانية.';
    } finally {
      busy = false;
      for (const button of root!.querySelectorAll<HTMLButtonElement>('[data-overview-refresh]')) button.disabled = false;
    }
  }

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-overview-refresh]')) {
    button.addEventListener('click', () => { void load(); });
  }
  document.addEventListener('workspace-session-ended', () => {
    if (status) status.textContent = 'انتهت الجلسة. سجّل الدخول من جديد.';
  });
  void load();
}
