// Calendario Escolar: app instalable (PWA).
// Con Firebase configurado (firebase-config.js) guarda las actividades en la nube y envía avisos push.
// Sin configurar, funciona en modo demostración dentro del propio teléfono.

const CFG = self.FIREBASE_CONFIG || {};
const DEMO = !CFG.apiKey || CFG.apiKey === "PEGAR_AQUI";
const TIPOS = { examen:{n:"Examen",c:"--t-examen"}, tarea:{n:"Tarea",c:"--t-tarea"}, proyecto:{n:"Proyecto",c:"--t-proyecto"}, expo:{n:"Exposición",c:"--t-expo"}, otro:{n:"Otro",c:"--t-otro"} };
const TODOS = "*";
// Cursos de la institución. Para cambiarlos, edite esta lista.
const CURSOS = ["Preescolar A", "Preescolar B", ...Array.from({ length: 11 }, (_, i) => [`${i + 1}A`, `${i + 1}B`]).flat()];

// ---------- Utilidades ----------
const today = new Date(); today.setHours(0,0,0,0);
const iso = d => d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const parse = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y,m-1,d); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const tc = t => "var(" + (TIPOS[t] || TIPOS.otro).c + ")";
const tipoN = t => (TIPOS[t] || TIPOS.otro).n;
const daysTo = f => Math.round((parse(f) - today) / 864e5);
const rel = f => { const d = daysTo(f); return d===0?"Hoy":d===1?"Mañana":d===-1?"Ayer":d<0?"Hace "+(-d)+" días":"En "+d+" días"; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const longDate = f => cap(parse(f).toLocaleDateString("es", {weekday:"long", day:"numeric", month:"long"}));
const lsGet = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

function toast(m) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role","status"); document.body.appendChild(t); }
  t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 3500);
}

// ---------- Almacenamiento: modo demostración ----------
function demoStore() {
  const K = "cal-demo";
  const plus = n => { const d = new Date(today); d.setDate(d.getDate()+n); return iso(d); };
  let st = lsGet(K, null) || { clase:{nombre:"Mi clase (demostración)", docente:"", institucion:""}, eventos:[
    {id:"ej1", titulo:"Examen parcial (ejemplo)", tipo:"examen", materia:"Matemáticas", curso:"8.º A", fecha:plus(5), hora:"08:00", detalle:"Temas: fracciones y decimales. Traer calculadora."},
    {id:"ej2", titulo:"Entrega de tarea (ejemplo)", tipo:"tarea", materia:"Lengua", curso:"8.º A", fecha:plus(2), hora:"", detalle:"Resumen del capítulo 3."},
    {id:"ej3", titulo:"Proyecto de ciencias (ejemplo)", tipo:"proyecto", materia:"Ciencias", curso:"8.º B", fecha:plus(15), hora:"", detalle:"Maqueta del sistema solar, en grupos de tres."}]};
  const subs = { ev:[], cl:[], au:[] };
  const emit = () => { lsSet(K, st); subs.ev.forEach(f => f(st.eventos.slice())); subs.cl.forEach(f => f(st.clase)); };
  async function demoNotify(o, verbo) {
    const pref = lsGet("cal-avisos", null);
    if (!pref || Notification.permission !== "granted") return;
    if (o.curso && !pref.cursos.includes(TODOS) && !pref.cursos.includes(o.curso)) return;
    const reg = await navigator.serviceWorker?.ready;
    reg?.active?.postMessage({ type:"demo-notify", title: tipoN(o.tipo)+" "+verbo+": "+o.titulo, body: longDate(o.fecha)+(o.hora?", "+o.hora:"")+(o.materia?" · "+o.materia:"") });
  }
  return {
    demo: true,
    onEvents(cb) { subs.ev.push(cb); cb(st.eventos.slice()); },
    onClase(cb) { subs.cl.push(cb); cb(st.clase); },
    onAuth(cb) { subs.au.push(cb); cb(lsGet("cal-demo-perfil", null)); },
    async login() { const p = { uid:"demo", nombre:"Docente (demostración)", admin:true }; lsSet("cal-demo-perfil", p); subs.au.forEach(f => f(p)); },
    async register(nombre) { const p = { uid:"demo", nombre, admin:true }; lsSet("cal-demo-perfil", p); subs.au.forEach(f => f(p)); },
    async resetPassword() {},
    async logout() { lsSet("cal-demo-perfil", null); subs.au.forEach(f => f(null)); },
    async getCodigo() { return lsGet("cal-demo-codigo", "DEMO-2026"); },
    async setCodigo(c) { lsSet("cal-demo-codigo", c); },
    async listDocentes() { const p = lsGet("cal-demo-perfil", null); return p ? [{ id:"demo", nombre:p.nombre, admin:true }] : []; },
    async removeDocente() {},
    async add(o) { st.eventos.push({ id: Date.now().toString(36), ...o }); emit(); demoNotify(o, "nuevo"); },
    async update(id, o) { Object.assign(st.eventos.find(e => e.id === id), o); emit(); demoNotify(o, "cambiado"); },
    async remove(id) { st.eventos = st.eventos.filter(e => e.id !== id); emit(); },
    async saveClase(c) { st.clase = c; emit(); },
    async subscribe(cursos, rol) {
      if (!("Notification" in window)) throw new Error("unsupported");
      if (await Notification.requestPermission() !== "granted") throw new Error("denied");
      lsSet("cal-avisos", { cursos, rol });
    }
  };
}

// ---------- Almacenamiento: Firebase ----------
async function firebaseStore() {
  const B = "https://www.gstatic.com/firebasejs/10.12.2/";
  const [{ initializeApp }, fs, au, ms] = await Promise.all([
    import(B+"firebase-app.js"), import(B+"firebase-firestore.js"), import(B+"firebase-auth.js"), import(B+"firebase-messaging.js")
  ]);
  const app = initializeApp(CFG), db = fs.getFirestore(app), auth = au.getAuth(app);
  let messaging = null, busy = false, authCb = () => {};
  async function check(u) {
    if (!u) return authCb(null);
    const d = await fs.getDoc(fs.doc(db, "docentes", u.uid)).catch(() => null);
    if (d && d.exists()) authCb({ uid: u.uid, nombre: d.data().nombre, admin: !!d.data().admin });
    else { authCb(null); toast("Esta cuenta no está registrada como docente."); au.signOut(auth); }
  }
  if (await ms.isSupported().catch(() => false)) {
    messaging = ms.getMessaging(app);
    ms.onMessage(messaging, p => toast((p.data?.title || "Aviso") + (p.data?.body ? ": " + p.data.body : "")));
  }
  return {
    demo: false,
    onEvents(cb) { fs.onSnapshot(fs.collection(db, "eventos"), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => toast("No se pudieron cargar las actividades. Revise su conexión.")); },
    onClase(cb) { fs.onSnapshot(fs.doc(db, "config", "clase"), s => cb(s.exists() ? s.data() : {})); },
    onAuth(cb) { authCb = cb; au.onAuthStateChanged(auth, u => { if (!busy) check(u); }); },
    login(email, pass) { return au.signInWithEmailAndPassword(auth, email, pass); },
    // Registro propio: con el código de la institución. El primer docente crea el código y queda como administrador.
    async register(nombre, email, pass, codigo) {
      busy = true;
      try {
        let cred;
        try { cred = await au.createUserWithEmailAndPassword(auth, email, pass); }
        catch (e) { if (e.code === "auth/email-already-in-use") cred = await au.signInWithEmailAndPassword(auth, email, pass); else throw e; }
        const uid = cred.user.uid, ref = fs.doc(db, "docentes", uid);
        const ya = await fs.getDoc(ref).catch(() => null);
        if (!(ya && ya.exists())) {
          try { await fs.setDoc(ref, { nombre, codigo, admin: false }); }
          catch {
            try { const b = fs.writeBatch(db); b.set(fs.doc(db, "privado", "codigo"), { codigo }); b.set(ref, { nombre, codigo, admin: true }); await b.commit(); }
            catch { await au.signOut(auth); throw Object.assign(new Error("codigo"), { code: "codigo" }); }
          }
        }
        await check(auth.currentUser);
      } finally { busy = false; }
    },
    resetPassword(email) { return au.sendPasswordResetEmail(auth, email); },
    async getCodigo() { const d = await fs.getDoc(fs.doc(db, "privado", "codigo")); return d.exists() ? d.data().codigo : ""; },
    setCodigo(c) { return fs.setDoc(fs.doc(db, "privado", "codigo"), { codigo: c }); },
    async listDocentes() { const s = await fs.getDocs(fs.collection(db, "docentes")); return s.docs.map(d => ({ id: d.id, nombre: d.data().nombre, admin: !!d.data().admin })); },
    removeDocente(id) { return fs.deleteDoc(fs.doc(db, "docentes", id)); },
    logout() { return au.signOut(auth); },
    add(o) { return fs.addDoc(fs.collection(db, "eventos"), { ...o, pendienteAviso: "nuevo", actualizado: fs.serverTimestamp() }); },
    update(id, o) { return fs.updateDoc(fs.doc(db, "eventos", id), { ...o, pendienteAviso: "cambio", actualizado: fs.serverTimestamp() }); },
    remove(id) { return fs.deleteDoc(fs.doc(db, "eventos", id)); },
    saveClase(c) { return fs.setDoc(fs.doc(db, "config", "clase"), c); },
    async subscribe(cursos, rol) {
      if (!messaging) throw new Error("unsupported");
      if (await Notification.requestPermission() !== "granted") throw new Error("denied");
      const reg = await navigator.serviceWorker.ready;
      const token = await ms.getToken(messaging, { vapidKey: self.FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
      await fs.setDoc(fs.doc(db, "suscriptores", token), { cursos, rol, actualizado: fs.serverTimestamp() });
      lsSet("cal-avisos", { cursos, rol });
    }
  };
}

// ---------- Estado de la interfaz ----------
let store, eventos = [], clase = {}, docente = false, perfil = null, installEvt = null;
const view = { y: today.getFullYear(), m: today.getMonth(), sel: iso(today), materia: "", curso: "", editing: null, confirmDel: null };
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const visible = () => eventos.filter(e => (!view.materia || e.materia === view.materia) && (!view.curso || e.curso === view.curso))
  .sort((a,b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99")));
const cursosConExtras = () => [...CURSOS, ...uniq("curso").filter(c => !CURSOS.includes(c))];
const uniq = k => [...new Set(eventos.map(e => e[k]).filter(Boolean))].sort((a,b) => a.localeCompare(b, "es"));

// ---------- Render ----------
function render() {
  const ev = visible(), up = ev.filter(e => daysTo(e.fecha) >= 0).slice(0, 4);
  const avisos = lsGet("cal-avisos", null) && ("Notification" in window) && Notification.permission === "granted";
  let h = `<div class="wrap"><header class="top"><div><h1>${esc(clase.nombre || "Calendario escolar")}</h1>
    <div class="sub">${esc([clase.docente && "Docente: " + clase.docente, clase.institucion].filter(Boolean).join(" · ") || "Exámenes, tareas y proyectos de la clase")}</div></div>
    <div class="row">${docente ? `<span class="mode">${esc(perfil.nombre || "Docente")}${perfil.admin ? " · administrador" : ""}</span>` : ""}
      ${installEvt && !standalone() ? `<button class="btn primary" type="button" data-act="install">Instalar app</button>` : ""}
      <button class="btn" type="button" data-act="avisos">${avisos ? "Avisos activos ✓" : "Activar avisos"}</button>
      ${docente ? `<button class="btn" type="button" data-act="logout">Salir</button>` : `<button class="btn" type="button" data-act="login">Soy docente</button>`}</div></header>`;
  if (store?.demo) h += `<div class="banner"><span><b>Modo demostración.</b> Las actividades se guardan solo en este teléfono. Al conectar Firebase se compartirán con alumnos y padres.</span></div>`;
  if (isIOS && !standalone()) h += `<div class="banner"><span><b>En iPhone:</b> toque el botón Compartir y luego «Añadir a pantalla de inicio». Abra la app desde ese icono para poder recibir avisos.</span></div>`;

  h += `<section><div class="sec-h"><h2>Lo próximo</h2><div class="row">${selectHTML("materia","Todas las materias")}${selectHTML("curso","Todos los cursos")}</div></div>`;
  h += up.length ? `<div class="next">${up.map(e => `<button type="button" class="ncard" style="--tc:${tc(e.tipo)}" data-go="${e.fecha}"><span class="tag" style="--tc:${tc(e.tipo)}">${esc(tipoN(e.tipo))}${e.materia ? " · " + esc(e.materia) : ""}</span><span class="when">${rel(e.fecha)}</span><span class="ttl">${esc(e.titulo)}</span><span class="m">${esc(longDate(e.fecha))}${e.hora ? ", " + esc(e.hora) : ""}${e.curso ? " · " + esc(e.curso) : ""}</span></button>`).join("")}</div>`
    : `<p class="empty">No hay entregas próximas${view.materia || view.curso ? " con este filtro" : ""}.</p>`;
  h += `</section><div class="main"><section class="panel">${calHTML(ev)}</section><section class="panel agenda">${agendaHTML(ev)}</section></div>`;
  if (docente) h += editorHTML();
  h += `</div>`;
  document.getElementById("app").innerHTML = h;
}
function selectHTML(k, all) {
  const o = k === "curso" ? cursosConExtras() : uniq(k); if (!o.length) return "";
  return `<select class="flt" id="flt-${k}" data-flt="${k}" aria-label="${all}"><option value="">${all}</option>${o.map(x => `<option ${view[k] === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
}
function calHTML(ev) {
  const first = new Date(view.y, view.m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const byDay = {}; ev.forEach(e => (byDay[e.fecha] ||= []).push(e));
  let h = `<div class="cal-h"><h3>${cap(first.toLocaleDateString("es", {month:"long", year:"numeric"}))}</h3><div class="row"><button class="btn small" type="button" data-act="prev" aria-label="Mes anterior">‹</button><button class="btn small" type="button" data-act="today">Hoy</button><button class="btn small" type="button" data-act="next" aria-label="Mes siguiente">›</button></div></div><div class="cal">`;
  h += ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(d => `<div class="dow">${d}</div>`).join("");
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i === 35 && d.getMonth() !== view.m) break;
    const k = iso(d), list = byDay[k] || [];
    h += `<button type="button" class="day${d.getMonth() !== view.m ? " out" : ""}${k === iso(today) ? " today" : ""}" data-day="${k}" aria-pressed="${view.sel === k}" aria-label="${esc(longDate(k))}, ${list.length} actividades"><span class="n">${d.getDate()}</span>${list.slice(0,3).map(e => `<span class="pill" style="--tc:${tc(e.tipo)}">${esc(e.titulo)}</span>`).join("")}${list.length > 3 ? `<span class="pill" style="--tc:var(--muted)">+${list.length - 3}</span>` : ""}<span class="dots">${list.map(e => `<i style="--tc:${tc(e.tipo)}"></i>`).join("")}</span></button>`;
  }
  return h + `</div><div class="legend">${Object.values(TIPOS).map(t => `<span><i style="--tc:var(${t.c})"></i>${t.n}</span>`).join("")}</div>`;
}
function agendaHTML(ev) {
  const list = ev.filter(e => e.fecha === view.sel);
  return `<h3>${esc(longDate(view.sel))}</h3>` + (list.length ? list.map(e => {
    const ed = !docente ? "" : view.confirmDel === e.id
      ? `<button class="btn small danger" type="button" data-del-yes="${esc(e.id)}">Sí, eliminar</button><button class="btn small" type="button" data-act="del-no">Cancelar</button>`
      : `<button class="btn small" type="button" data-edit="${esc(e.id)}">Editar</button><button class="btn small danger" type="button" data-del="${esc(e.id)}">Eliminar</button>`;
    return `<article class="ev" style="--tc:${tc(e.tipo)}"><div class="row"><span class="tag">${esc(tipoN(e.tipo))}</span><span class="meta">${rel(e.fecha)}${e.hora ? " · " + esc(e.hora) : ""}</span></div><div class="ttl">${esc(e.titulo)}</div><div class="meta">${esc([e.materia, e.curso].filter(Boolean).join(" · "))}</div>${e.detalle ? `<div class="det">${esc(e.detalle)}</div>` : ""}${ed ? `<div class="row">${ed}</div>` : ""}</article>`;
  }).join("") : `<p class="empty">Nada programado este día.${docente ? " Añada una actividad con el formulario de abajo." : ""}</p>`);
}
function editorHTML() {
  const e = view.editing ? eventos.find(x => x.id === view.editing) : null;
  const v = e || { titulo:"", tipo:"examen", materia:"", curso:"", fecha:view.sel, hora:"", detalle:"" };
  return `<section class="panel"><div class="sec-h"><h2>${e ? "Editar actividad" : "Nueva actividad"}</h2></div>
  <form class="ed" id="ev-form">
    <div class="fld full"><label for="f-titulo">Título</label><input id="f-titulo" name="titulo" required maxlength="120" value="${esc(v.titulo)}" placeholder="Ej.: Examen de la unidad 2"></div>
    <div class="fld"><label for="f-tipo">Tipo</label><select id="f-tipo" name="tipo">${Object.entries(TIPOS).map(([k,t]) => `<option value="${k}" ${v.tipo === k ? "selected" : ""}>${t.n}</option>`).join("")}</select></div>
    <div class="fld"><label for="f-fecha">Fecha</label><input id="f-fecha" name="fecha" type="date" required value="${esc(v.fecha)}"></div>
    <div class="fld"><label for="f-hora">Hora (opcional)</label><input id="f-hora" name="hora" type="time" value="${esc(v.hora)}"></div>
    <div class="fld"><label for="f-materia">Materia</label><input id="f-materia" name="materia" list="dl-materia" value="${esc(v.materia)}"><datalist id="dl-materia">${uniq("materia").map(o => `<option value="${esc(o)}">`).join("")}</datalist></div>
    <div class="fld"><label for="f-curso">Curso / grupo</label><select id="f-curso" name="curso" required><option value="" ${v.curso ? "" : "selected"} disabled>Elija el curso</option>${cursosConExtras().map(o => `<option ${v.curso === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></div>
    <div class="fld full"><label for="f-detalle">Indicaciones</label><textarea id="f-detalle" name="detalle" placeholder="Temas, materiales, criterios de evaluación…">${esc(v.detalle)}</textarea></div>
    <div class="row full"><button class="btn primary" type="submit">${e ? "Guardar y avisar" : "Publicar y avisar"}</button>${e ? `<button class="btn" type="button" data-act="cancel-edit">Cancelar</button>` : ""}<span class="meta" style="color:var(--muted);font-size:.82rem">Alumnos y padres suscritos a ese curso recibirán un aviso en los próximos minutos.</span></div>
  </form>
  <details style="margin-top:16px"><summary style="cursor:pointer;font-weight:700">Datos de la clase</summary>
    <form class="ed" id="clase-form" style="margin-top:10px">
      <div class="fld"><label for="c-nombre">Nombre del calendario</label><input id="c-nombre" name="nombre" value="${esc(clase.nombre)}"></div>
      <div class="fld"><label for="c-docente">Docente</label><input id="c-docente" name="docente" value="${esc(clase.docente)}"></div>
      <div class="fld"><label for="c-inst">Institución</label><input id="c-inst" name="institucion" value="${esc(clase.institucion)}"></div>
      <div class="row full"><button class="btn" type="submit">Guardar datos</button></div>
    </form></details>
  ${perfil && perfil.admin ? `<details id="admin-details" style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">Docentes y código de registro</summary><div id="admin-box" style="margin-top:10px"><p class="empty">Cargando…</p></div></details>` : ""}</section>`;
}

// ---------- Docentes ----------
function setLoginMode(modo) {
  const form = document.getElementById("login-form"); form.dataset.modo = modo;
  const reg = modo === "registro";
  document.getElementById("login-title").textContent = reg ? "Registrarme como docente" : "Entrar como docente";
  document.getElementById("login-note").textContent = reg
    ? "Necesita el código de docentes de su institución. Si es el primer docente en registrarse, invente un código: usted quedará como administrador y podrá compartirlo."
    : "Entre con el correo y la contraseña con que se registró.";
  form.querySelectorAll(".solo-registro").forEach(el => { el.hidden = !reg; el.querySelector("input").required = reg; });
  document.getElementById("l-pass").autocomplete = reg ? "new-password" : "current-password";
  document.getElementById("login-submit").textContent = reg ? "Registrarme" : "Entrar";
  document.querySelectorAll("[data-act=modo-entrar],[data-act=modo-registro]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.act === "modo-" + modo)));
  document.getElementById("olvide").hidden = reg;
}
async function loadAdmin() {
  const box = document.getElementById("admin-box"); if (!box) return;
  try {
    const [codigo, lista] = await Promise.all([store.getCodigo(), store.listDocentes()]);
    box.innerHTML = `<div class="fld" style="margin-bottom:12px"><label for="a-codigo">Código para que los docentes se registren</label>
      <div class="row"><input id="a-codigo" value="${esc(codigo)}" style="max-width:240px"><button class="btn small" type="button" data-act="cambiar-codigo">Cambiar código</button></div>
      <span style="font-size:.8rem;color:var(--muted)">Compártalo solo con docentes. Si cambia el código, quienes ya se registraron siguen teniendo acceso.</span></div>
      <div style="font-weight:700;font-size:.85rem;margin-bottom:6px">Docentes registrados (${lista.length})</div>
      ${lista.map(d => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding:6px 0"><span>${esc(d.nombre || "Sin nombre")}${d.admin ? " · administrador" : ""}</span>${d.id !== perfil.uid ? `<button class="btn small danger" type="button" data-quitar="${esc(d.id)}">Quitar</button>` : ""}</div>`).join("")}`;
  } catch { box.innerHTML = `<p class="empty">No se pudo cargar la lista de docentes.</p>`; }
}
document.addEventListener("toggle", e => { if (e.target.id === "admin-details" && e.target.open) loadAdmin(); }, true);

// ---------- Acciones ----------
const goTo = f => { view.sel = f; const d = parse(f); view.y = d.getFullYear(); view.m = d.getMonth(); };
function openAvisos() {
  if (isIOS && !standalone()) { toast("Primero añada la app a la pantalla de inicio y ábrala desde allí."); return; }
  if (!("Notification" in window)) { toast("Este navegador no permite avisos. Pruebe con Chrome o instale la app."); return; }
  const pref = lsGet("cal-avisos", { cursos:[TODOS], rol:"padre" });
  const cursos = cursosConExtras();
  document.getElementById("avisos-cursos").innerHTML = [[TODOS, "Todos"], ...cursos.map(c => [c, c])]
    .map(([v,l]) => `<label><input type="checkbox" name="cursos" value="${esc(v)}" ${pref.cursos.includes(v) ? "checked" : ""}> ${esc(l)}</label>`).join("");
  document.querySelectorAll('#avisos-form [name="rol"]').forEach(r => r.checked = r.value === pref.rol);
  document.getElementById("dlg-avisos").showModal();
}

document.addEventListener("click", async ev => {
  if (ev.target.closest("[data-close]")) { ev.target.closest("dialog").close(); return; }
  const t = ev.target.closest("button"); if (!t) return;
  const d = t.dataset;
  if (d.day) { goTo(d.day); render(); return; }
  if (d.go) { goTo(d.go); render(); document.querySelector(".agenda").scrollIntoView({ block:"nearest", behavior:"smooth" }); return; }
  if (d.edit) { view.editing = d.edit; view.confirmDel = null; render(); document.getElementById("f-titulo").focus(); return; }
  if (d.del) { view.confirmDel = d.del; render(); return; }
  if (d.quitar) {
    try { await store.removeDocente(d.quitar); toast("Docente quitado"); loadAdmin(); } catch { toast("No se pudo quitar."); }
    return;
  }
  if (d.delYes) { try { await store.remove(d.delYes); toast("Actividad eliminada"); } catch { toast("No se pudo eliminar. Revise su conexión."); } view.confirmDel = null; render(); return; }
  switch (d.act) {
    case "prev": if (--view.m < 0) { view.m = 11; view.y--; } render(); break;
    case "next": if (++view.m > 11) { view.m = 0; view.y++; } render(); break;
    case "today": goTo(iso(today)); render(); break;
    case "del-no": view.confirmDel = null; render(); break;
    case "cancel-edit": view.editing = null; render(); break;
    case "login": setLoginMode("entrar"); document.getElementById("dlg-login").showModal(); break;
    case "modo-entrar": setLoginMode("entrar"); break;
    case "modo-registro": setLoginMode("registro"); break;
    case "olvide": {
      const email = document.getElementById("l-email").value.trim();
      if (!email) { toast("Escriba primero su correo."); break; }
      try { await store.resetPassword(email); toast("Le enviamos un correo para cambiar la contraseña."); } catch { toast("No se pudo enviar el correo. Revise la dirección."); }
      break;
    }
    case "cambiar-codigo": {
      const c = document.getElementById("a-codigo").value.trim();
      if (c.length < 6) { toast("El código debe tener al menos 6 caracteres."); break; }
      try { await store.setCodigo(c); toast("Código actualizado. Compártalo solo con docentes."); } catch { toast("No se pudo cambiar el código."); }
      break;
    }
    case "logout": await store.logout(); break;
    case "avisos": openAvisos(); break;
    case "install": installEvt.prompt(); await installEvt.userChoice.catch(() => null); installEvt = null; render(); break;
  }
});
document.addEventListener("change", ev => { const k = ev.target.dataset?.flt; if (k) { view[k] = ev.target.value; render(); } });
document.addEventListener("submit", async ev => {
  const form = ev.target, f = new FormData(form);
  if (form.id === "login-form") {
    ev.preventDefault();
    const registro = form.dataset.modo === "registro";
    try {
      if (registro) {
        const nombre = (f.get("nombre") || "").trim(), codigo = (f.get("codigo") || "").trim();
        if (!nombre || codigo.length < 6) { toast("Escriba su nombre y un código de al menos 6 caracteres."); return; }
        await store.register(nombre, f.get("email").trim(), f.get("pass"), codigo);
        toast("Registro completado. Ya puede publicar actividades.");
      } else await store.login(f.get("email").trim(), f.get("pass"));
      form.closest("dialog").close(); form.reset();
    } catch (e) {
      const m = { "codigo":"El código de docentes no es correcto. Pídaselo al administrador del calendario.",
        "auth/weak-password":"La contraseña debe tener al menos 6 caracteres.",
        "auth/invalid-email":"El correo no es válido.",
        "auth/operation-not-allowed":"El registro con correo no está activado en Firebase (paso A5 de la guía)." }[e.code];
      toast(m || (registro ? "No se pudo completar el registro. Si ya tiene cuenta, use «Entrar»." : "Correo o contraseña incorrectos."));
    }
    return;
  }
  if (form.id === "avisos-form") {
    ev.preventDefault();
    const cursos = f.getAll("cursos"); if (!cursos.length) { toast("Elija al menos un curso."); return; }
    try { await store.subscribe(cursos, f.get("rol")); form.closest("dialog").close(); toast("Listo. Recibirá avisos en este teléfono."); render(); }
    catch (e) { toast(e.message === "denied" ? "Los avisos están bloqueados. Actívelos en los ajustes del navegador para esta app." : e.message === "unsupported" ? "Este navegador no admite avisos. Instale la app o use Chrome." : "No se pudieron activar los avisos. Inténtelo de nuevo."); }
    return;
  }
  ev.preventDefault();
  if (form.id === "ev-form") {
    const o = { titulo:f.get("titulo").trim(), tipo:f.get("tipo"), fecha:f.get("fecha"), hora:f.get("hora") || "", materia:f.get("materia").trim(), curso:f.get("curso").trim(), detalle:f.get("detalle").trim() };
    if (!o.titulo || !o.fecha) { toast("Escriba un título y una fecha."); return; }
    try {
      if (view.editing) { await store.update(view.editing, o); toast("Actividad actualizada"); }
      else { await store.add(o); toast("Actividad publicada"); }
      view.editing = null; goTo(o.fecha); render();
    } catch { toast("No se pudo guardar. Revise su conexión."); }
  }
  if (form.id === "clase-form") {
    try { await store.saveClase({ nombre:f.get("nombre").trim(), docente:f.get("docente").trim(), institucion:f.get("institucion").trim() }); toast("Datos guardados"); }
    catch { toast("No se pudieron guardar los datos."); }
  }
});
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; render(); });
addEventListener("appinstalled", () => { installEvt = null; toast("App instalada"); render(); });

// ---------- Arranque ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
render();
try { store = DEMO ? demoStore() : await firebaseStore(); }
catch { toast("No se pudo conectar con el servidor. Se usará el modo demostración."); store = demoStore(); }
store.onEvents(list => { eventos = list; render(); });
store.onClase(c => { clase = c || {}; render(); });
store.onAuth(p => { perfil = p; docente = !!p; render(); });
