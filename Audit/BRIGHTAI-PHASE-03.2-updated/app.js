gsap.registerPlugin(MotionPathPlugin);

const byId = id => document.getElementById(id);
const stage = byId('stage');
const depth = byId('depth');
const picture = byId('art');
const image = picture.querySelector('img');
const source = picture.querySelector('source');
const architecture = byId('architecture');
const terrain = byId('terrain');
const foreground = byId('foreground');
const gates = [byId('left-gate'), byId('right-gate')];
const route = byId('route');
const track = byId('track');
const signal = byId('signal');
const endpoint = byId('endpoint');
const packet = byId('packet');
const relay = byId('relay');
const media = matchMedia('(max-width: 600px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const motion = byId('motion');
const layersToggle = byId('layers-toggle');
let selected = 'master';
let animation;
let motionEnabled = true;
let layersEnabled = false;
let pointerTweens;

function layered() {
  return selected === 'firewall' && layersEnabled && !media.matches;
}

function state(id, label) {
  stage.dataset.state = id;
  byId('status').textContent = label;
  relay.hidden = id !== 'inspect';
}

function center() {
  pointerTweens?.forEach(update => update.tween.kill());
  pointerTweens = undefined;
  gsap.set([depth, foreground], { x: 0, y: 0 });
}

function reset() {
  animation?.kill();
  animation = undefined;
  gsap.set(gates, { xPercent: 0 });
  gsap.set(signal, { strokeDashoffset: 1 });
  gsap.set([endpoint, packet], { opacity: 0 });
  state('idle', 'جاهز لمحاكاة الإشارة');
}

function select(id) {
  selected = id;
  reset();
  center();
  const [title, desc, wide, narrow] = scenes[id];
  const isLayered = layered();
  layersToggle.hidden = id !== 'firewall' || media.matches;
  layersToggle.setAttribute('aria-pressed', String(isLayered));
  architecture.hidden = foreground.hidden = !isLayered;
  if (isLayered) {
    terrain.src = 'layers/terrain.webp';
    foreground.src = 'layers/foreground.webp';
    gates[0].src = 'layers/gate-left.webp';
    gates[1].src = 'layers/gate-right.webp';
  }
  source.srcset = `art/${id}-mobile-640.webp 640w, art/${id}-mobile.webp 1024w`;
  image.srcset = isLayered ? '' : `art/${id}-960.webp 960w, art/${id}.webp 1672w`;
  image.src = isLayered ? 'layers/plate.webp' : 'art/' + id + '.webp';
  image.alt = title;
  byId('title').textContent = title;
  byId('description').textContent = desc;
  const assets = window.sceneAssets;
  const sizes = isLayered ? assets.plate : assets[id][media.matches ? 'mobile' : 'desktop'];
  stage.style.setProperty('--ratio', sizes.join('/'));
  route.setAttribute('viewBox', '0 0 100 100');
  const path = isLayered ? canyonRoute : media.matches ? narrow : wide;
  track.setAttribute('d', path);
  signal.setAttribute('d', path);
  const end = track.getPointAtLength(track.getTotalLength());
  endpoint.setAttribute('cx', end.x);
  endpoint.setAttribute('cy', end.y);
  relay.style.left = end.x + '%';
  relay.style.top = end.y + '%';
  for (const button of byId('scenes').children) {
    button.setAttribute('aria-pressed', String(button.dataset.id === id));
  }
  if (!reduced.matches && motionEnabled) gsap.fromTo(depth, {opacity: .66}, {opacity: 1, duration: .45, overwrite: 'auto'});
  else gsap.set(depth, {opacity: 1});
}

function run(result) {
  reset();
  const finish = () => {
    state(result, result === 'allow' ? 'نتيجة المحاكاة: السماح بمرور الإشارة' : 'نتيجة المحاكاة: حجب الإشارة عند نقطة التفتيش');
    gsap.set(endpoint, {opacity: 1});
  };
  if (reduced.matches || !motionEnabled) {
    gsap.set(signal, {strokeDashoffset: 0});
    finish();
    return;
  }
  state('received', 'وصلت إشارة محاكاة');
  animation = gsap.timeline({onComplete: finish});
  animation.set(packet, {opacity: 1}, 0)
    .to(packet, {
      motionPath: {path: track, align: track, alignOrigin: [.5, .5]},
      duration: .86,
      ease: 'power1.inOut'
    }, 0)
    .to(signal, {strokeDashoffset: 0, duration: .86, ease: 'power1.inOut'}, 0)
    .set(packet, {opacity: 0})
    .call(() => state('inspect','يجري فحص الإشارة التجريبية'))
    .to(endpoint, {opacity: 1, duration: .22})
    .to(endpoint, {opacity: .35, duration: .23});
  if (result === 'allow' && layered()) {
    animation.to(gates, {xPercent: index => index ? 1.45 : -1.45, duration: .55, ease: 'power2.inOut'}, '>-0.1');
  }
}

layersToggle.addEventListener('click', () => {
  layersEnabled = !layersEnabled;
  select(selected);
});
motion.addEventListener('click', () => {
  motionEnabled = !motionEnabled;
  motion.setAttribute('aria-pressed', String(motionEnabled));
  reset();
  center();
});
function syncMotion() {
  motion.disabled = reduced.matches;
  motion.setAttribute('aria-pressed', String(motionEnabled && !reduced.matches));
  select(selected);
}
stage.addEventListener('pointermove', event => {
  if (!layered() || !motionEnabled || reduced.matches || event.pointerType !== 'mouse') return;
  const bounds = stage.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  pointerTweens ??= [
    gsap.quickTo(depth, 'x', {duration: .35}),
    gsap.quickTo(depth, 'y', {duration: .35}),
    gsap.quickTo(foreground, 'x', {duration: .45}),
    gsap.quickTo(foreground, 'y', {duration: .45})
  ];
  [-x * 12, -y * 8, -x * 20, -y * 12].forEach((offset, index) => pointerTweens[index](offset));
});
stage.addEventListener('pointerleave', center);
for (const [id, [title]] of Object.entries(scenes)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.id = id;
  button.textContent = title;
  button.addEventListener('click', () => select(id));
  byId('scenes').append(button);
}
byId('allow').addEventListener('click', () => run('allow'));
byId('block').addEventListener('click', () => run('block'));
byId('reset').addEventListener('click', reset);
media.addEventListener('change', () => select(selected));
reduced.addEventListener('change', syncMotion);
syncMotion();
