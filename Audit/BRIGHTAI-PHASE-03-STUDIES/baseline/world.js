const districts = [
  ["risk","مرصد المخاطر","تقييم المخاطر وربطها بالضوابط.",23,24],
  ["chat","مركز الاتصالات","بيئة للتفاعل مع مساعدات الذكاء الاصطناعي بحسب السياسة.",77,26],
  ["human","مجلس المراجعة","مراجعة الإجراءات التي تستلزم اعتمادًا بشريًا.",49,45],
  ["ledger","أرشيف الأدلة","تتبّع الأدلة التشغيلية وإتاحتها للمراجعة.",22,66],
  ["firewall","بوابة التفتيش","فحص المدخلات والمخرجات وفق سياسة الجهة.",80,66]
];
const get = selector => document.querySelector(selector);
const world = get(".world");
const section = get("#section");
const controls = [];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const d = new URLSearchParams(location.search).get("d");
document.body.className = ["1","2","3"].includes(d) ? "d" + d : "d2";

function select(index) {
  document.querySelector(".facility")?.remove();
  world.classList.toggle("active",index !== null);
  controls.forEach(([button, i]) => button.setAttribute("aria-pressed", String(i === index)));
  if (index === null) {
    get("#name").textContent = "منشآت المنظومة";
    get("#description").textContent = "اختر منشأة على الخريطة أو من قائمة القدرات.";
    return;
  }
  const [key,name,description] = districts[index];
  const facility = new Image();
  facility.src = "assets/" + key + ".png";
  facility.alt = "";
  facility.className = "facility";
  world.insertBefore(facility,get(".pins"));
  get("#name").textContent = name;
  get("#description").textContent = description;
  if (!reducedMotion.matches) gsap.fromTo(facility,{y:8,opacity:.4},{y:0,opacity:1,duration:.32});
}

for (const [index,[key,name,,x,y]] of districts.entries()) {
  for (const [container,text] of [[get(".pins"),String(index+1)],[get(".choices"),name]]) {
    const button = document.createElement("button");
    button.textContent = text;
    button.setAttribute("aria-label",name);
    button.setAttribute("aria-pressed","false");
    button.style.left = x + "%";
    button.style.top = y + "%";
    button.addEventListener("click",() => select(index));
    container.append(button);
    controls.push([button,index]);
  }
}

let timeline;
function toggleSection(open) {
  timeline?.kill();
  section.hidden = !open;
  get("#open").setAttribute("aria-expanded",String(open));
  const layers = [...section.querySelectorAll("img")];
  gsap.set(layers,{clearProps:"transform"});
  if (!open || reducedMotion.matches) return;
  const travel = matchMedia("(max-width:640px)").matches ? 35 : 85;
  timeline = gsap.timeline({defaults:{duration:.8,ease:"power3.out"}});
  layers.forEach((layer,i) => timeline.fromTo(layer,{y:(1-i)*travel,x:(i-1)*travel/7},{y:0,x:0},i*.08));
}
get("#open").onclick = () => toggleSection(section.hidden);
get("#reset").onclick = () => { select(null);toggleSection(false);get("#open").focus(); };
reducedMotion.addEventListener("change",() => toggleSection(!section.hidden));
if (document.body.classList.contains("d3")) {
  toggleSection(true);
  const studies = document.createElement("div");
  studies.className = "studies";
  for (const [key,name] of districts) {
    const figure = document.createElement("figure");
    const image = new Image();
    image.src = "assets/" + key + "-study.webp";
    image.alt = "";
    const label = document.createElement("figcaption");
    label.textContent = name;
    figure.append(image,label);
    studies.append(figure);
  }
  get(".atlas").append(studies);
}

const plates = get(".plates");
const finePointer = matchMedia("(pointer:fine)");
plates.addEventListener("pointermove", event => {
  if (reducedMotion.matches || !finePointer.matches) return;
  const bounds = plates.getBoundingClientRect();
  const offset = (event.clientX - bounds.left) / bounds.width - .5;
  [...plates.children].forEach((layer,index) => {
    layer.style.translate = (index - 1) * offset * 20 + "px";
  });
});
function resetParallax() {
  [...plates.children].forEach(layer => layer.style.removeProperty("translate"));
}
plates.addEventListener("pointerleave",resetParallax);
reducedMotion.addEventListener("change",resetParallax);
