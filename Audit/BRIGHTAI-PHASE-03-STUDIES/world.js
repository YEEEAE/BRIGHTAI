const districts = [
  { id:"risk", title:"مرصد المخاطر", product:"Risk Engine", detail:"تقييم المخاطر وربطها بالضوابط.", demo:"إضاءة مسار المؤشر حول المرصد.", point:[177,123], route:"M177 123 V152 L242 192 V332 L310 410 V453 H384" },
  { id:"chat", title:"مركز الاتصالات", product:"Secure Chat", detail:"بيئة للتفاعل مع مساعدات الذكاء الاصطناعي بحسب السياسة.", demo:"نبضة مرئية بين مركز الاتصالات والبنية المشتركة.", point:[591,133], route:"M591 133 V164 L530 204 V336 L458 414 V453 H384" },
  { id:"human", title:"مجلس المراجعة", product:"Human Gate", detail:"مراجعة الإجراءات التي تستلزم اعتمادًا بشريًا.", demo:"تمييز مسار المراجعة من المجلس إلى الأساس.", point:[376,230], route:"M376 230 V304 L348 335 V409 L384 433 V453" },
  { id:"ledger", title:"أرشيف الأدلة", product:"Ledger", detail:"تتبّع الأدلة التشغيلية وإتاحتها للمراجعة.", demo:"إشارة توضيحية على مسار الأرشيف.", point:[169,338], route:"M169 338 V391 L191 415 V453 H384" },
  { id:"firewall", title:"بوابة التفتيش", product:"AI Firewall", detail:"فحص المدخلات والمخرجات وفق سياسة الجهة.", demo:"إشارة مرئية في مسار التفتيش.", point:[614,338], route:"M614 338 V392 L591 414 V453 H384" }
];
const $ = selector => document.querySelector(selector);
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const motion = $("#motion");
const paths = $(".paths");
const reset = $("#reset");
const demo = $("#demo");
const signal = $("#signal");
const study = $("#study");
const plates = $("#plates");
const sectionToggle = $("#section-toggle");
const controls = [];
const timings = { a:[.19,0,4], b:[.55,.07,17], c:[.94,.13,32] };
let active = null;
let routeAnimation;
let sectionAnimation;
let lastControl;
const animate = () => window.gsap && !reduce.matches && motion.value !== "off";
const svg = name => document.createElementNS("http://www.w3.org/2000/svg",name);

function stopRoute() {
  routeAnimation?.kill();
  paths.replaceChildren();
}

function drawRoute(trace) {
  stopRoute();
  if (!active) return;
  const path = svg("path");
  path.setAttribute("d",active.route);
  const destination = svg("circle");
  destination.setAttribute("cx",384);
  destination.setAttribute("cy",453);
  destination.setAttribute("r",4);
  paths.append(path,destination);
  if (!trace || !animate()) return;
  const length = path.getTotalLength();
  const [duration] = timings[motion.value];
  routeAnimation = gsap.timeline();
  routeAnimation.fromTo(path,{strokeDasharray:length,strokeDashoffset:length},{strokeDashoffset:0,duration,ease:"power2.out"});
  if (motion.value === "b") routeAnimation.from(destination,{opacity:0,duration:.18},"<75%");
  if (motion.value === "c") {
    const packet = svg("circle");
    packet.setAttribute("r",5);
    paths.append(packet);
    const progress = { distance:0 };
    const positionPacket = () => {
      const point = path.getPointAtLength(progress.distance);
      packet.setAttribute("cx",point.x);
      packet.setAttribute("cy",point.y);
    };
    positionPacket();
    routeAnimation.to(progress,{distance:length,duration,ease:"none",onUpdate:positionPacket,onComplete:() => packet.remove()},0);
  }
}

function select(district, button) {
  active = district;
  if (button) lastControl = button;
  controls.forEach(([control,value]) => control.setAttribute("aria-pressed",String(value === district)));
  $("#product").textContent = district?.product ?? "AIGAS";
  $("#name").textContent = district?.title ?? "الحيّ بالكامل";
  $("#detail").textContent = district?.detail ?? "اختر منشأة على الخريطة أو من قائمة القدرات أدناه.";
  study.hidden = demo.hidden = !district;
  signal.hidden = true;
  if (district) study.src = "assets/" + district.id + "-study.webp";
  else study.removeAttribute("src");
  reset.disabled = !district;
  drawRoute(true);
}

districts.forEach((district,index) => {
  [$(".pins"),$(".choices")].forEach(container => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed","false");
    if (container.className === "pins") {
      button.className = "pin";
      button.textContent = index + 1;
      button.setAttribute("aria-label",district.title);
      button.style.left = district.point[0] / 768 * 100 + "%";
      button.style.top = district.point[1] / 512 * 100 + "%";
    } else {
      const number = document.createElement("span");
      number.setAttribute("aria-hidden","true");
      number.textContent = index + 1;
      button.append(number,district.title);
    }
    button.onclick = () => select(district,button);
    container.append(button);
    controls.push([button,district]);
  });
});
reset.onclick = () => { select(null); lastControl?.focus(); };
demo.onclick = () => {
  signal.textContent = active.demo;
  signal.hidden = false;
  drawRoute(true);
};

function clearSectionMotion() {
  sectionAnimation?.kill();
  if (plates.children.length) window.gsap?.set("#plates figure",{clearProps:"transform,opacity"});
}
sectionToggle.onclick = () => {
  clearSectionMotion();
  plates.hidden = !plates.hidden;
  sectionToggle.setAttribute("aria-expanded",String(!plates.hidden));
  sectionToggle.textContent = plates.hidden ? "اكشف طبقات الأساس" : "أخفِ طبقات الأساس";
  if (plates.hidden) return;
  if (!plates.children.length) plates.append($("#plate-images").content.cloneNode(true));
  if (!animate()) return;
  const [duration,stagger,travel] = timings[motion.value];
  sectionAnimation = gsap.from("#plates figure",{y:index => motion.value === "c" ? (index - 1) * travel : index * travel,opacity:.45,duration,stagger,ease:"power2.out",clearProps:"transform,opacity"});
};
function synchronizeMotion() { clearSectionMotion(); drawRoute(false); }
reduce.addEventListener("change",synchronizeMotion);
motion.addEventListener("change",synchronizeMotion);
