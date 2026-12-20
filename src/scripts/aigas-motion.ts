// Presentation only. Call after the owning controller accepts a UI change.
const entrances = new WeakMap<HTMLElement, Animation>();
const activeEntrances = new Set<Animation>();
const reducedMotion = typeof window === 'undefined'
  ? null
  : window.matchMedia('(prefers-reduced-motion: reduce)');

function cancelEntrances() {
  for (const animation of activeEntrances) animation.cancel();
}

function onMotionPreferenceChange(event: MediaQueryListEvent) {
  if (event.matches) cancelEntrances();
}

export function cancelAigasReveal(surface: HTMLElement | null | undefined) {
  if (surface) entrances.get(surface)?.cancel();
}

export function revealAigasSurface(surface: HTMLElement | null | undefined) {
  cancelAigasReveal(surface);
  if (!surface?.isConnected || reducedMotion?.matches || typeof surface.animate !== 'function') return;
  const style = getComputedStyle(surface);
  const timing = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/.exec(style.getPropertyValue('--aigas-dur-enter').trim());
  const duration = timing ? Number(timing[1]) * (timing[2] === 'ms' ? 1 : 1000) : 0;
  const easing = style.getPropertyValue('--aigas-ease-enter').trim();
  if (!Number.isFinite(duration) || duration <= 0 || !easing || !CSS.supports('animation-timing-function', easing)) return;

  let animation: Animation;
  try {
    animation = surface.animate([
      { opacity: 0.84, transform: 'translateY(3px)' },
      { opacity: 1, transform: 'none' },
    ], { duration, easing });
  } catch {
    return;
  }
  if (!activeEntrances.size) {
    reducedMotion?.addEventListener('change', onMotionPreferenceChange);
    document.addEventListener('astro:before-swap', cancelEntrances);
    window.addEventListener('pagehide', cancelEntrances);
  }
  entrances.set(surface, animation);
  activeEntrances.add(animation);

  // Watch only the active surface and its direct removal paths while it enters.
  const lifetime = new MutationObserver(() => {
    if (!surface.isConnected || surface.hidden) animation.cancel();
  });
  lifetime.observe(surface, { attributes: true, attributeFilter: ['hidden'] });
  for (let parent = surface.parentNode; parent; parent = parent.parentNode) {
    lifetime.observe(parent, { childList: true });
  }

  const release = () => {
    lifetime.disconnect();
    if (entrances.get(surface) === animation) entrances.delete(surface);
    activeEntrances.delete(animation);
    if (!activeEntrances.size) {
      reducedMotion?.removeEventListener('change', onMotionPreferenceChange);
      document.removeEventListener('astro:before-swap', cancelEntrances);
      window.removeEventListener('pagehide', cancelEntrances);
    }
  };
  void animation.finished.then(release, release);
}
