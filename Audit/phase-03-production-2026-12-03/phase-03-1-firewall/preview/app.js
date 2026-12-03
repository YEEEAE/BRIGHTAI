(() => {
  const stage = document.querySelector('[data-stage]');
  const scene = document.querySelector('[data-scene]');
  const cards = [...document.querySelectorAll('[data-concept]')];
  const scan = document.querySelector('[data-scan]');
  const node = document.querySelector('[data-scan-node]');
  const button = document.querySelector('[data-scan-button]');
  const state = document.querySelector('[data-state]');
  const substate = document.querySelector('[data-substate]');
  const lamp = document.querySelector('[data-lamp]');
  const parallaxButton = document.querySelector('[data-parallax]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const paths = {
    approved: './assets/approved-firewall-study.webp',
    civic: './assets/civic-span.webp',
    canyon: './assets/canyon-threshold.webp'
  };
  let timeline;
  let parallaxEnabled = false;
  let statusTimer;

  function setState(title, detail, active) {
    state.textContent = title;
    substate.textContent = detail;
    lamp.classList.toggle('is-active', Boolean(active));
  }

  function activateConcept(name, card) {
    scene.src = paths[name];
    scene.alt = card.querySelector('img').alt;
    cards.forEach((item) => {
      const selected = item === card;
      item.classList.toggle('is-selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    stage.dataset.concept = name;
    setState('جاهز للفحص', 'بانتظار إشارة الاختبار', false);
    gsap.set([scan, node], { clearProps: 'all' });
    gsap.set(scan, { strokeDasharray: '0 1200' });
    gsap.set(node, { opacity: 0, scale: 0.6, transformOrigin: 'center' });
    if (timeline) timeline.kill();
  }

  cards.forEach((card) => card.addEventListener('click', () => activateConcept(card.dataset.concept, card)));

  function runScan() {
    clearTimeout(statusTimer);
    if (timeline) timeline.kill();
    setState('جارٍ فحص المسار', 'تتحرك الإشارة على طبقة DOM مستقلة', false);
    if (reduced.matches) {
      gsap.set(scan, { strokeDasharray: '1200 0' });
      gsap.set(node, { opacity: 1, scale: 1 });
      setState('اكتمل الاختبار', 'حركة فورية وفق تفضيل تقليل الحركة', true);
      return;
    }
    gsap.set(scan, { strokeDasharray: '0 1200' });
    gsap.set(node, { opacity: 0, scale: 0.6 });
    timeline = gsap.timeline({
      defaults: { ease: 'power2.out' },
      onComplete: () => setState('اكتمل الاختبار', 'إشارة تجريبية وصلت إلى نقطة التفتيش', true)
    });
    timeline.to(scan, { strokeDasharray: '1200 0', duration: 1.5 }, 0)
      .to(node, { opacity: 1, scale: 1.25, duration: 0.25, repeat: 1, yoyo: true }, 1.25);
  }
  button.addEventListener('click', runScan);

  parallaxButton.addEventListener('click', () => {
    parallaxEnabled = !parallaxEnabled;
    parallaxButton.setAttribute('aria-pressed', String(parallaxEnabled));
    parallaxButton.innerHTML = `Parallax: <b>${parallaxEnabled ? 'on' : 'off'}</b>`;
    if (!parallaxEnabled) gsap.to(scene, { x: 0, y: 0, duration: reduced.matches ? 0 : 0.45, ease: 'power2.out' });
  });
  stage.addEventListener('pointermove', (event) => {
    if (!parallaxEnabled || reduced.matches || event.pointerType !== 'mouse') return;
    const rect = stage.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * -5;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * -3;
    gsap.to(scene, { x, y, duration: 0.65, overwrite: 'auto', ease: 'power2.out' });
  });
  stage.addEventListener('pointerleave', () => {
    if (parallaxEnabled) gsap.to(scene, { x: 0, y: 0, duration: reduced.matches ? 0 : 0.55, ease: 'power2.out' });
  });

  if (reduced.matches) gsap.set(scene, { scale: 1, x: 0, y: 0 });
  else gsap.fromTo(scene, { scale: 1.045, y: 4 }, { scale: 1.015, y: 0, duration: 1.2, ease: 'power3.out' });

  window.__phase031 = {
    gsapVersion: gsap.version,
    reducedMotion: () => reduced.matches,
    parallaxEnabled: () => parallaxEnabled,
    currentConcept: () => stage.dataset.concept || 'canyon',
    animationActive: () => Boolean(timeline && timeline.isActive())
  };
})();
