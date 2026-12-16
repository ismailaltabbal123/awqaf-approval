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
function signatureSvg(s) {
  const svg = document.createElementNS(NS, "svg");
  const xs = s.strokes.flat().map(p => p[0]), ys = s.strokes.flat().map(p => p[1]);
  const x = Math.min(...xs) - 6, y = Math.min(...ys) - 6;
  svg.setAttribute("viewBox", `${x} ${y} ${Math.max(...xs) - x + 6} ${Math.max(...ys) - y + 6}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "توقيع " + s.name);
  s.strokes.forEach(p => addPath(svg, p));
  return svg;
}

function render() {
  const n = signed.length, total = DATA.signers.length;
  $("status").textContent =
    n === 0 ? `بانتظار توقيع ${DATA.signers[0].role}.` :
    n < total ? `تم التوقيع الأول. سلّم الآيباد إلى ${DATA.signers[n].role}.` :
    DATA.draft ? "اكتمل التوقيعان على نسخة مسودة، وهي ليست اعتماداً رسمياً." : "تم اعتماد الهيكل التنظيمي بتوقيع المسؤولَين.";
  $("slots").replaceChildren(...DATA.signers.map((who, i) => {
    const slot = el("div", "slot" + (i === n ? " active" : ""));
    const area = el("div", "area"), s = signed[i];
    slot.append(el("h3", "", who.role), area);
    if (s) {
      area.append(signatureSvg(s));
      const meta = el("div", "meta");
      meta.append(el("strong", "", s.name), el("span", "", new Date(s.at).toLocaleString("ar-LY", { dateStyle: "long", timeStyle: "short" })));
      slot.append(meta);
    } else if (i === n) {
      const b = el("button", "primary", "التوقيع الآن");
      b.onclick = openSign;
      area.append(b);
    } else area.textContent = `يُفتح بعد توقيع ${DATA.signers[i - 1].role}`;
    return slot;
  }));
  $("print").hidden = n < total;
  $("reset").hidden = n === 0;
}

let strokes = [], live = null;
function clearPad() {
  strokes = []; live = null;
  $("pad").replaceChildren();
  $("hint").hidden = false;
  $("error").textContent = "";
}
function openSign() {
  const who = DATA.signers[signed.length];
  clearPad();
  $("sign-h").textContent = "توقيع " + who.role + (who.name ? ": " + who.name : "");
  $("name-row").hidden = !!who.name;
  $("name").value = who.name;
  $("sign").showModal();
}

const pad = $("pad");
const point = e => {
  const r = pad.getBoundingClientRect();
  return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10];
};
pad.addEventListener("pointerdown", e => {
  if (live || e.button) return; // إصبع واحد فقط، لتجاهل راحة اليد
  e.preventDefault();
  document.activeElement?.blur(); // إغلاق لوحة المفاتيح
  pad.setPointerCapture(e.pointerId);
  const pts = [point(e)];
  live = { id: e.pointerId, pts, path: addPath(pad, pts) };
  strokes.push(pts);
  $("hint").hidden = true;
  $("error").textContent = "";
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
  pad.addEventListener(t, e => { if (live?.id === e.pointerId) live = null; });

$("clear").onclick = clearPad;
$("cancel").onclick = () => $("sign").close();
$("sign-form").onsubmit = e => {
  e.preventDefault();
  const name = $("name").value.trim();
  const length = strokes.reduce((t, p) => t + p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);
  if (!name) { $("error").textContent = "اكتب الاسم أولاً."; $("name").focus(); return; }
  if (length < 80) { $("error").textContent = "وقّع داخل المربع أولاً."; return; }
  if (!save([...signed, { name, strokes, at: Date.now() }])) {
    $("error").textContent = "تعذّر حفظ التوقيع. أغلق وضع التصفح الخاص وأعد المحاولة.";
    return;
  }
  $("sign").close();
  render();
  $("status").scrollIntoView({ block: "center" });
};

$("print").onclick = () => window.print();
$("reset").onclick = () => $("confirm").showModal();
$("no").onclick = () => $("confirm").close();
$("yes").onclick = () => { save([]); $("confirm").close(); render(); };

drawChart();
render();
