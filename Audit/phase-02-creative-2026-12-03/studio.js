const designs = {
  city: ["المدينة المحكومة", "قدرات مستقلة تتصل ببنية حوكمة مشتركة.", "أحياء متدرجة فوق منصة واحدة", "غروب بنفسجي، حجر دافئ، وإشارات ضوء على امتداد المرافق.", ["#17132a","#77505f","#c28776","#f0bc87","#b683ec","#65cfaa"], "استكشف الأحياء"],
  campus: ["الحرم التقني", "مساحات عمل توضّح كيف تحمي المؤسسة قراراتها واتصالاتها.", "أجنحة تشغيلية حول فناء مظلّل", "حجر رملي وظلال باردة. الفناء هو المساحة المشتركة التي تربط الأجنحة.", ["#102a29","#204340","#54736a","#ad9a75","#e1c595","#a7d6ae"], "استكشف الأجنحة"],
  atlas: ["أطلس الحوكمة", "خمس قدرات على أساس مشترك. استكشف دور كل قدرة بحسب حاجة مؤسستك.", "مقطع معماري يوضح الوحدات والبنية المشتركة", "ورق داكن، مقاطع بنفسجية، ووصلات خضراء. الحواف المضيئة تحدد الطبقات.", ["#181225","#302143","#655181","#9e7eae","#e2c2a9","#78d5b6"], "اقرأ طبقات المنظومة"]
};
const products = [
  ["firewall","Firewall","فحص المدخلات والمخرجات وفق سياسة الجهة."],
  ["risk-engine","Risk Engine","تقييم المخاطر وربطها بالضوابط ذات الصلة."],
  ["human-gate","Human Gate","مراجعة القرارات والإجراءات التي تستلزم اعتمادًا بشريًا."],
  ["ledger","Ledger","تتبّع الأدلة التشغيلية وإتاحتها للمراجعة."],
  ["secure-chat","Secure Chat","التفاعل مع مساعدات الذكاء الاصطناعي داخل بيئة محكومة."],
  ["kernel","الأساس المشترك","بنية حوكمة تدعم القدرات الخمس بحسب إعداد المؤسسة."]
];
const view = new URLSearchParams(location.search).get("view");
const byId = id => document.getElementById(id);
if (Object.hasOwn(designs, view)) {
  const [title, lead, caption, material, colors, interaction] = designs[view];
  document.body.classList.add(view);
  byId("gallery").hidden = true;
  byId("concept").hidden = false;
  document.querySelector("nav a[href='?view=" + view + "']").setAttribute("aria-current","page");
  document.querySelector(".intro h1").textContent = title;
  byId("lead").textContent = lead;
  document.querySelector("figcaption").textContent = caption;
  const art = byId("art");
  const mobile = document.querySelector("picture source");
  art.src = "assets/" + view + ".png";
  art.alt = caption;
  mobile.srcset = "assets/" + view + "-mobile.png";
  byId("explore-title").textContent = interaction;
  byId("material").textContent = material;
  byId("study").src = "assets/" + view + "-mobile.png";
  colors.forEach(color => {
    const item = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.style.backgroundColor = color;
    item.append(swatch, color);
    byId("swatches").append(item);
  });

  const detail = byId("detail");
  products.forEach(([slug, name, description], index) => {
    const button = document.createElement("button");
    button.textContent = name;
    button.type = "button";
    if (slug !== "kernel") button.lang = "en";
    button.setAttribute("aria-pressed", "false");
    function select() {
      byId("controls").querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      detail.querySelector("h3").textContent = name;
      detail.querySelector("h3").lang = slug === "kernel" ? "ar" : "en";
      detail.querySelector("p").textContent = description;
      const link = detail.querySelector("a");
      if (slug === "kernel") link.removeAttribute("href");
      else link.href = "https://brightai.live/products/" + slug + "/";
      if (view !== "atlas") return;
      art.classList.remove("cutaway");
      const expanded = slug === "kernel";
      art.src = expanded ? "assets/atlas-section.png" : "assets/atlas.png";
      mobile.srcset = expanded ? "assets/atlas-section-mobile.png" : "assets/atlas-mobile.png";
      art.alt = expanded ? "طبقات الأساس متباعدة لإظهار اتصالها بالوحدات" : caption;
      if (expanded && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        requestAnimationFrame(() => {
          if (button.getAttribute("aria-pressed") === "true") art.classList.add("cutaway");
        });
      }
    }
    button.addEventListener("click", select);
    byId("controls").append(button);
    if (index === 0) select();
  });
}
