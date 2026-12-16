import {
  appFetch,
  createWorkspaceAuth,
  getWorkspaceSession,
} from "../../../scripts/workspace-context";
import { trialClockText, trialDate } from "../lifecycle/presentation";
import type { ProvisioningResponse } from "./types";

const status = document.getElementById("trial-auth-status");
const consentCheck = document.querySelector<HTMLInputElement>(
  "[data-consent-check]",
);
const consentAccept = document.querySelector<HTMLButtonElement>(
  "[data-consent-accept]",
);
const stepList = document.querySelector<HTMLOListElement>(
  "[data-provision-steps]",
);
const auth =
  document.body.dataset.authConfigured === "true"
    ? createWorkspaceAuth()
    : null;
let consentVersion = "";
let busy = false;
function setStatus(text = "") {
  if (status) status.textContent = text;
}
function show(name: string) {
  document.querySelectorAll<HTMLElement>("[data-screen]").forEach((el) => {
    el.hidden = el.dataset.screen !== name;
  });
  const title = document.querySelector<HTMLElement>(
    "[data-screen]:not([hidden]) h1",
  );
  if (title) {
    title.tabIndex = -1;
    title.focus();
  }
}
async function workspace(path: string, init: RequestInit = {}) {
  if (!auth) throw new Error("خدمة الدخول غير مهيأة.");
  const response = await appFetch(
    auth,
    `/app/api/trial/workspace/${path}/`,
    init,
    { useSelectedWorkspace: false },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(data.message ?? "تعذر تأكيد حالة التجربة."), {
      status: response.status,
    });
  return data;
}
async function run(work: () => Promise<void>, pending: string) {
  if (busy) return;
  busy = true;
  document
    .querySelectorAll<HTMLButtonElement>("[data-retry]")
    .forEach((button) => {
      button.disabled = true;
    });
  setStatus(pending);
  try {
    await work();
  } catch (error) {
    const failure = error as { status?: number; unauthorized?: boolean };
    const expired = failure.status === 401 || failure.unauthorized;
    show(expired || !auth ? "entry" : "provisioning");
    setStatus(
      expired
        ? "انتهت الجلسة. سجّل الدخول مجددًا."
        : failure.status === 403
          ? "ليس لديك صلاحية الوصول إلى هذه المساحة."
          : "تعذر تأكيد حالة المساحة. حاول مجددًا عند توفر الخدمة.",
    );
  } finally {
    busy = false;
    document
      .querySelectorAll<HTMLButtonElement>("[data-retry]")
      .forEach((button) => {
        button.disabled = false;
      });
  }
}
function render(state: ProvisioningResponse) {
  if (state.consent.version !== document.body.dataset.version) {
    show("entry");
    setStatus("تغيّرت الشروط. أعد تحميل الصفحة لمراجعتها.");
    return;
  }
  consentVersion = state.consent.version;
  if (stepList)
    stepList.replaceChildren(
      ...state.steps.map((step) => {
        const row = document.createElement("li");
        row.className = "ob-prov-row";
        row.dataset.status = step.status;
        const title = document.createElement("span");
        title.className = "ob-prov-title";
        title.textContent = step.title;
        const value = document.createElement("span");
        value.className = "ob-prov-status";
        value.textContent =
          step.status === "done" ? "تم التأكيد" : "في الانتظار";
        row.title = step.detail;
        row.append(title, value);
        return row;
      }),
    );
  const lifecycle = document.querySelector("[data-lifecycle]");

  const welcomeState = document.querySelector("[data-welcome-state]");
  if (welcomeState)
    welcomeState.textContent =
      state.state === "read_only_export"
        ? "انتهت نافذة الكتابة. المساحة متاحة للقراءة والتصدير."
        : "مساحتك جاهزة، ويمكنك متابعة التجربة.";
  document.querySelectorAll<HTMLElement>(".ob-product").forEach((card) => {
    const product = state.products.find(
      (item) =>
        item.slug ===
        card.querySelector<HTMLElement>("[data-product-link]")?.dataset
          .productLink,
    );
    const badge = card.querySelector(".ob-product-badge");
    if (badge) badge.textContent = product?.enabled ? "متاح" : "غير متاح";
    const link = card.querySelector<HTMLAnchorElement>("[data-product-link]");
    if (link)
      link.hidden = !(
        product?.enabled && link.dataset.productLink === product.slug
      );
  });
  const destination = document.body.dataset.destination;
  const selectedProduct = document.body.dataset.selectedProduct;
  const readyProduct = state.products.find(
    (product) =>
      product.slug === selectedProduct &&
      product.enabled &&
      product.href === destination,
  );
  if (state.complete && readyProduct) {
    setStatus("جارٍ فتح المنتج…");
    location.replace(readyProduct.href);
    return;
  }
  if (
    state.state === "pending_consent" &&
    state.steps.some((step) => step.id === "identity" && step.status === "done")
  ) {
    if (consentCheck) consentCheck.checked = false;
    if (consentAccept) consentAccept.disabled = true;
    show("consent");
  } else if (state.complete && state.lifecycle?.can_read) {
    const life = state.lifecycle;
    if (lifecycle)
      lifecycle.textContent =
        life.can_write && life.expires_at
          ? `المتبقي عند التحقق ${trialClockText(life.remaining_ms)} · تنتهي الكتابة ${trialDate(life.expires_at)} بتوقيت الرياض`
          : life.read_only_until
            ? `متاحة حتى ${trialDate(life.read_only_until)} بتوقيت الرياض`
            : "";
    if (selectedProduct) setStatus("المنتج المطلوب غير متاح لهذه المساحة.");
    show("welcome");
  } else {
    show("provisioning");
    setStatus(
      state.state === "purged"
        ? "انتهت فترة إتاحة المساحة."
        : "لم تكتمل التهيئة. حدّث الحالة للمحاولة مجددًا.",
    );
  }
}
async function load() {
  const state = (await workspace("provisioning")) as ProvisioningResponse;
  setStatus("");
  render(state);
}
consentCheck?.addEventListener("change", () => {
  if (consentAccept) consentAccept.disabled = !consentCheck.checked;
});
consentAccept?.addEventListener("click", () => {
  if (!consentCheck?.checked || !consentVersion || !consentAccept) return;
  consentAccept.disabled = true;
  show("provisioning");
  void run(async () => {
    await workspace("consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: consentVersion }),
    });
    await load();
  }, "جارٍ حفظ الموافقة وتجهيز المساحة…");
});
document
  .querySelector("[data-retry]")
  ?.addEventListener("click", () => void run(load, "جارٍ تحديث الحالة…"));
document
  .querySelector("[data-reload]")
  ?.addEventListener("click", () => location.reload());
document.addEventListener("workspace-session-ended", () => {
  show("entry");
  setStatus("انتهت الجلسة. سجّل الدخول مجددًا.");
});
void run(async () => {
  if (!auth) throw new Error();
  const result = await getWorkspaceSession(auth, true);
  if (result.error) throw result.error;
  if (!result.data?.session || !result.data.user) {
    const link = document.querySelector<HTMLAnchorElement>(
      "[data-screen=entry] a",
    );
    if (link) location.replace(link.href);
    else {
      show("entry");
      setStatus("خدمة الدخول غير متاحة حاليًا.");
    }
    return;
  }
  await load();
}, "جارٍ التحقق من الجلسة وأهلية الحساب…");
