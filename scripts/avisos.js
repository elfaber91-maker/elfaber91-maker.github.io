// Envía los avisos push. Lo ejecuta GitHub Actions cada 10 minutos, gratis.
// 1) Actividades nuevas o cambiadas (marcadas con pendienteAviso por la app).
// 2) Una vez al día, a partir de HORA_RECORDATORIO, recuerda las actividades de mañana.
const admin = require("firebase-admin");

const cuenta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
if (!cuenta.project_id) { console.error("Falta el secreto FIREBASE_SERVICE_ACCOUNT."); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(cuenta) });
const db = admin.firestore();

const ZONA_HORARIA = process.env.ZONA_HORARIA || "America/Bogota";
const HORA_RECORDATORIO = Number(process.env.HORA_RECORDATORIO || 18);
const TIPOS = { examen: "Examen", tarea: "Tarea", proyecto: "Proyecto", expo: "Exposición", otro: "Actividad" };

const fechaLarga = f => {
  const [y, m, d] = f.split("-").map(Number);
  const s = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

async function tokensPara(curso) {
  const q = curso
    ? db.collection("suscriptores").where("cursos", "array-contains-any", [curso, "*"])
    : db.collection("suscriptores");
  return (await q.get()).docs.map(d => d.id);
}

async function enviar(tokens, data) {
  let ok = 0;
  for (let i = 0; i < tokens.length; i += 500) {
    const lote = tokens.slice(i, i + 500);
    const res = await admin.messaging().sendEachForMulticast({ tokens: lote, data, webpush: { headers: { Urgency: "high" } } });
    ok += res.successCount;
    const malos = [];
    res.responses.forEach((r, j) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") malos.push(lote[j]);
    });
    await Promise.all(malos.map(t => db.collection("suscriptores").doc(t).delete()));
  }
  return ok;
}

async function avisosPendientes() {
  const snap = await db.collection("eventos").where("pendienteAviso", "in", ["nuevo", "cambio"]).get();
  for (const doc of snap.docs) {
    const e = doc.data();
    const tokens = await tokensPara(e.curso);
    const tipo = TIPOS[e.tipo] || TIPOS.otro;
    const n = tokens.length ? await enviar(tokens, {
      title: `${e.pendienteAviso === "nuevo" ? "Nuevo" : "Cambio"}: ${tipo} · ${e.titulo}`.slice(0, 120),
      body: [fechaLarga(e.fecha) + (e.hora ? ", " + e.hora : ""), e.materia, e.curso].filter(Boolean).join(" · "),
      tag: "ev-" + doc.id,
      url: "./"
    }) : 0;
    await doc.ref.update({ pendienteAviso: admin.firestore.FieldValue.delete() });
    console.log(`Aviso «${e.titulo}»: ${n} teléfonos`);
  }
}

async function recordatorio() {
  const ahora = new Date();
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA }).format(ahora);
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONA_HORARIA, hour: "2-digit", hour12: false }).format(ahora));
  if (hora < HORA_RECORDATORIO) return;
  const estadoRef = db.collection("config").doc("estado");
  const estado = (await estadoRef.get()).data() || {};
  if (estado.ultimoRecordatorio === hoy) return;

  const [y, m, d] = hoy.split("-").map(Number);
  const manana = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  const snap = await db.collection("eventos").where("fecha", "==", manana).get();
  for (const doc of snap.docs) {
    const e = doc.data();
    const tokens = await tokensPara(e.curso);
    if (!tokens.length) continue;
    const n = await enviar(tokens, {
      title: `Mañana: ${TIPOS[e.tipo] || TIPOS.otro} · ${e.titulo}`.slice(0, 120),
      body: [e.hora && "A las " + e.hora, e.materia, e.curso, e.detalle].filter(Boolean).join(" · ").slice(0, 200),
      tag: "rec-" + doc.id,
      url: "./"
    });
    console.log(`Recordatorio «${e.titulo}»: ${n} teléfonos`);
  }
  await estadoRef.set({ ultimoRecordatorio: hoy }, { merge: true });
}

(async () => {
  await avisosPendientes();
  await recordatorio();
})().catch(err => { console.error(err); process.exit(1); });
