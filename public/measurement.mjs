import {createPublicMeasurement} from './measurement-core.mjs';
const id = 'G-9LMB4PGTWJ';
if (!window.__brightaiMeasurementInstalled) {
  window.__brightaiMeasurementInstalled = true;
  let ready = false, stopped = false, checking = false;
  const stop = () => { stopped = true; ready = false; };
  const enabled = () => ready && !stopped;
  const track = createPublicMeasurement({
    enabled,
    send: (name, properties) => window.gtag?.('event', name, properties),
  });
  window.addEventListener('brightai:measurement-stop', stop);
  window.addEventListener('brightai:measurement', e => {
    const {name, properties, eventId} = e.detail || {};
    const accepted = track(name, properties, eventId);
    if (e.detail) e.detail.accepted = accepted;
  });
  // The status document is the only source the page shows. When it cannot be
  // read the state is removed instead of being replaced by a guess.
  const publish = state => state ? window.__brightaiMeasurementStatus = state : delete window.__brightaiMeasurementStatus;
  async function readStatus() {
    const options = {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(4000)};
    const response = await fetch('/api/measurement-status/', options);
    // Static hosting has no runtime env, so its control file is an explicit
    // opt-in contract. A bare {"enabled":true} answer beside a 404 status API
    // is not evidence of the server state and must never be shown as one.
    if (response.status === 404) {
      const control = await fetch('/measurement-control.json', options);
      if (!control.ok) return null;
      const documentState = await control.json().catch(() => null);
      if (documentState?.contract !== 'measurement-control-v1') return null;
      const on = documentState.enabled === true;
      return {status: on ? 'enabled' : 'paused', enabled: on, property: null, checkedAt: null};
    }
    if (!response.ok) return null;
    const state = await response.json().catch(() => null);
    if (!state || typeof state.enabled !== 'boolean') return null;
    // A document that names a state must agree with its boolean; a contradictory
    // answer is refused instead of enabling interaction events on a guess.
    if (state.status !== undefined && (state.status === 'enabled') !== state.enabled) return null;
    return state;
  }
  async function check() {
    if (checking || stopped) return;
    checking = true;
    try {
      const state = await readStatus();
      publish(state);
      if (!state) { ready = false; return; }
      if (state.enabled === false) { stop(); return; }
      ready = true;
    } catch {
      // Pause interaction events and hide the state until the control recovers.
      publish(null);
      ready = false;
    } finally { checking = false; }
  }
  if (!(/^\/(?:app|auth|api)(?:\/|$)/i.test(window.location.pathname) && !/^\/app\/lab\//i.test(window.location.pathname))) {
    const product = window.location.pathname.match(/^\/products\/(firewall|risk-engine|ledger|secure-chat)\/$/)?.[1];
    if (product) {
      let engaged = false;
      const record = name => track(name, {product}, crypto.randomUUID());
      const engage = () => { if (!engaged) engaged = record('product_engaged'); };
      document.addEventListener('change', event => {
        if (!event.isTrusted || !enabled() || !event.target.matches?.('#inspection input[type=radio], #risk-sim input[type=checkbox], #evidence-explorer input[type=radio], #chat-lab input[type=radio]')) return;
        engage();
        record('product_demo_used');
      });
      document.addEventListener('click', event => {
        if (!event.isTrusted || !enabled()) return;
        if (event.target.closest?.('main a, main summary, main button')) engage();
        const href = event.target.closest?.('a')?.getAttribute('href');
        if (href === '/app/lab/' + product + '/') record('trial_cta_clicked');
        if (href === '/contact/' || href?.startsWith('/request-access/')) record('product_contact_clicked');
      }, {capture:true});
    }
    const controlSelector = 'a[href],area[href],button,summary,input[type="button"],input[type="submit"],input[type="reset"],input[type="image"],[role="button"],[role="link"]';
    const trackClick = event => {
      if (!event.isTrusted || !enabled()) return;
      const path = event.composedPath();
      const control = path.find(element => element.matches?.(controlSelector));
      if (!control) return;
      const link = control.matches('a[href],area[href]');
      if (event.type === 'auxclick' && (event.button !== 1 || !link)) return;

      const region = path.find(element => element.matches?.('header,nav,main,aside,footer'));
      const parameters = {
        send_to: id,
        element_type: link || control.matches('[role="link"]') ? 'link' : control.matches('summary') ? 'disclosure' : 'button',
        page_section: region?.localName ?? 'other',
      };
      if (link) {
        if (control.hasAttribute('download')) parameters.link_type = 'download';
        else {
          parameters.link_type = 'other';
          try {
            const destination = new URL(control.getAttribute('href'), document.baseURI);
            if (destination.protocol === 'mailto:') parameters.link_type = 'email';
            else if (destination.protocol === 'tel:') parameters.link_type = 'phone';
            else if (destination.protocol === 'http:' || destination.protocol === 'https:') {
              parameters.link_type = destination.origin === window.location.origin ? 'internal' : 'external';
            }
          } catch {
            // Keep the click count even when a link has an invalid destination.
          }
        }
      }
      window.gtag?.('event', 'site_click', parameters);
    };
    document.addEventListener('click', trackClick, {capture: true, passive: true});
    document.addEventListener('auxclick', trackClick, {capture: true, passive: true});
  }
  document.addEventListener('click', e => {
    const link = e.target?.closest?.('a');
    if (!link || e.defaultPrevented || e.detail > 1) return;
    const channel = link.dataset.measureChannel;
    const asset = link.dataset.measureAsset;
    if (channel) track('contact_channel_opened', {channel}, crypto.randomUUID());
    else if (asset) track('template_download_requested', {asset_code:asset, format:link.dataset.measureFormat}, crypto.randomUUID());
  });
  void check();
  setInterval(() => void check(), 15000);
  document.addEventListener('visibilitychange', () => {if (!document.hidden) void check();});
}
