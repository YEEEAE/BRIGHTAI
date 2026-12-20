// Presentation only. Call after the owning controller accepts a UI change.
const entrances = new WeakMap<HTMLElement, Animation>();
const reducedMotion = typeof window === 'undefined'
  ? null
  : window.matchMedia('(prefers-reduced-motion: reduce)');

export function revealAigasSurface(surface: HTMLElement | null | undefined) {
  if (!surface?.isConnected) return;
  entrances.get(surface)?.cancel();
  if (reducedMotion?.matches || typeof surface.animate !== 'function') return;
  const style = getComputedStyle(surface);
  const timing = style.getPropertyValue('--aigas-dur-enter').trim();
  const duration = Number.parseFloat(timing) * (timing.endsWith('ms') ? 1 : 1000);
  if (!Number.isFinite(duration) || duration <= 0) return;
  const easing = style.getPropertyValue('--aigas-ease-enter').trim() || 'ease-out';
  entrances.set(surface, surface.animate([
    { opacity: 0.84, transform: 'translateY(3px)' },
    { opacity: 1, transform: 'none' },
  ], { duration, easing }));
}
