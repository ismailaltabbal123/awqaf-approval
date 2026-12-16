const $ = id => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const NS = "http://www.w3.org/2000/svg";

// التوقيع مرتبط بنسخة الهيكل: أي تغيير في المحتوى يعطي مفتاحاً جديداً
const content = JSON.stringify(DATA);
let h = 5381;
for (let i = 0; i < content.length; i++) h = (h * 33 ^ content.charCodeAt(i)) >>> 0;
const KEY = "awqaf-approval-" + h.toString(36);
let signed = [];
try { signed = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}

function save(next) {
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { return false; }
  signed = next;
  return true;
}

function list(cls, items, build) {
  const ul = el("ul", cls);
  ul.style.setProperty("--n", items.length);
  items.forEach(x => ul.append(build(x)));
  return ul;
}

function drawChart() {
  $("title").textContent = DATA.title;
  $("draft").hidden = !DATA.draft;
  $("chart").append(
    el("strong", "head", DATA.head), el("div", "stem"),
    list("offices", DATA.offices, o => el("li", "", o)), el("div", "stem"),
    list("depts", DATA.departments, d => {
      const li = el("li");
      li.append(el("b", "", d.name), list("", d.sections, s => el("li", "", s)));
      return li;
    })
  );
}

// نقاط اللمس إلى منحنى ناعم
function toPath(p) {
  if (p.length === 1) return `M${p[0]}L${p[0][0] + .1} ${p[0][1]}`;
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++)
    d += `Q${p[i]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`;
  return d + `L${p[p.length - 1]}`;
}
function addPath(svg, pts) {
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", toPath(pts));
  svg.append(path);
  return path;
}
let strokes = [], live = null;
const inkLength = () => strokes.reduce((t, p) => t + p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);

function button(text, cls, onclick) {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = onclick;
  return b;
}

function slotFor(who, i) {
  const s = signed[i], active = i === signed.length;
  const slot = el("div", "slot" + (active ? " active" : s ? "" : " locked"));
  const pad = document.createElementNS(NS, "svg");
  pad.setAttribute("class", "pad");
  pad.setAttribute("role", "img");
  pad.setAttribute("aria-label", (s ? "توقيع " : "مساحة توقيع ") + who.name);
  const name = el("img", "name");
  name.src = who.calligraphy;
  name.alt = who.name;
  const foot = el("div", "foot");
  slot.append(pad, name);
  if (who.title) slot.append(el("p", "job", who.title));
  slot.append(foot);
  if (s) {
    pad.setAttribute("viewBox", `0 0 ${s.w} ${s.h}`);
    s.strokes.forEach(p => addPath(pad, p));
    foot.append(el("span", "date", new Date(s.at).toLocaleString("ar-LY", { dateStyle: "long", timeStyle: "short" })));
  } else if (active) {
    const ok = button("اعتماد التوقيع", "primary", () => approve(pad));
    const clear = button("مسح", "", () => { strokes = []; live = null; pad.replaceChildren(); update(); });
    const update = () => { ok.disabled = inkLength() < 80; clear.disabled = !strokes.length; };
    foot.append(ok, clear);
    update();
    enableDrawing(pad, update);
  }
  return slot;
}

function enableDrawing(pad, update) {
  const point = e => {
    // يبقى المقاس صحيحاً حتى لو دار الآيباد أثناء التوقيع
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(pad.getScreenCTM().inverse());
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  };
  pad.addEventListener("pointerdown", e => {
    if (e.button) return;
    if (live) {
      // القلم أولى من راحة اليد: إن لمست اليد قبله نحذف أثرها
      if (e.pointerType !== "pen" || live.type === "pen") return;
      strokes.pop();
      live.path.remove();
    }
    e.preventDefault();
    if (!strokes.length) {
      const r = pad.getBoundingClientRect();
      pad.setAttribute("viewBox", `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
    }
    pad.setPointerCapture(e.pointerId);
    const pts = [point(e)];
    live = { id: e.pointerId, type: e.pointerType, pts, path: addPath(pad, pts) };
    strokes.push(pts);
    update();
  });
  pad.addEventListener("pointermove", e => {
    if (live?.id !== e.pointerId) return;
    const more = e.getCoalescedEvents?.() || [];
    for (const c of more.length ? more : [e]) {
      const p = point(c), q = live.pts[live.pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) live.pts.push(p);
    }
    live.path.setAttribute("d", toPath(live.pts));
  });
  for (const t of ["pointerup", "pointercancel"])
    pad.addEventListener(t, e => { if (live?.id === e.pointerId) { live = null; update(); } });
}

function approve(pad) {
  const box = pad.viewBox.baseVal;
  if (!save([...signed, { strokes, w: box.width, h: box.height, at: Date.now() }])) {
    $("status").textContent = "تعذّر حفظ التوقيع. أغلق وضع التصفح الخاص وأعد المحاولة.";
    return;
  }
  render();
}

function render() {
  const n = signed.length, total = DATA.signers.length;
  strokes = []; live = null;
  $("status").textContent =
    n === 0 ? "وقّع في المساحة البيضاء فوق اسمك. التوقيع الآن: " + DATA.signers[0].name :
    n < total ? "تم التوقيع الأول. التوقيع الآن: " + DATA.signers[n].name :
    DATA.draft ? "اكتمل التوقيعان على نسخة مسودة، وهي ليست اعتماداً رسمياً." : "تم اعتماد الهيكل التنظيمي بتوقيع المسؤولَين.";
  $("slots").replaceChildren(...DATA.signers.map(slotFor));
  $("print").hidden = n < total;
  $("reset").hidden = n === 0;
}

$("print").onclick = () => window.print();
$("reset").onclick = () => $("confirm").showModal();
$("no").onclick = () => $("confirm").close();
$("yes").onclick = () => { save([]); $("confirm").close(); render(); };

drawChart();
render();
