import pool from "../db.js";
import { generarProtocoloPDF } from "./protocoloPDF.js";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
const fecha = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
};
const estado = (v) => v === true || v === "CONFORME" ? '<span class="conforme">CONFORME</span>' : v === false || v === "NO CONFORME" ? '<span class="no-conforme">NO CONFORME</span>' : '<span class="na">NO APLICA</span>';
const nombreSeguro = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

function tablaMediciones(items) {
  return '<table class="tabla"><thead><tr><th style="width:6%">Nº</th><th>Parámetro</th><th>Referencia / tolerancia</th><th>Valor medido</th><th style="width:17%">Resultado</th><th>Observaciones</th></tr></thead><tbody>' +
    items.map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(x.parametro) + '</td><td>' + esc(x.valor_nominal || x.rango_aceptacion) + (x.rango_aceptacion ? '<br><small>' + esc(x.rango_aceptacion) + '</small>' : '') + '</td><td>' + esc(x.medicion) + ' ' + esc(x.unidad) + '</td><td>' + estado(x.grupo === "VERIFICACION_FUNCIONAL" ? x.medicion : x.conforme) + '</td><td>' + esc(x.observaciones || "") + '</td></tr>').join("") +
    '</tbody></table>';
}

function tablaMantenimiento(d) {
  const items = [
    ["Limpieza", d.mantenimiento_usuario_limpieza_ok],
    ["Integridad", d.mantenimiento_usuario_integridad_ok],
    ["Verificación funcional", d.mantenimiento_usuario_verificacion_funcional_ok],
    ["Capacitación del personal", d.mantenimiento_usuario_capacitacion_personal_ok]
  ];
  return '<table class="tabla"><thead><tr><th>Control de mantenimiento de usuario</th><th style="width:22%">Resultado</th></tr></thead><tbody>' +
    items.map(x => '<tr><td>' + x[0] + '</td><td>' + estado(x[1]) + '</td></tr>').join("") +
    '</tbody></table>';
}

export async function obtenerAptitudCardio(id) {
  const q = await pool.query(
    `SELECT a.*, e.sub_servicio, e.encargado AS encargado_equipo, e.ultimo_mant, e.periodo
     FROM public.au_cardio a
     JOIN public.equipos e ON e.id = a.equipo_id
     WHERE a.id = $1`,
    [Number(id)]
  );
  if (!q.rowCount) throw new Error("No se encontró la evaluación de Aptitud de Uso Cardio.");
  const d = q.rows[0];
  const mediciones = await pool.query(
    `SELECT grupo, orden, parametro, valor_nominal, medicion, unidad, rango_aceptacion, conforme, observaciones
     FROM public.au_cardio_mediciones WHERE au_cardio_id = $1 ORDER BY
       CASE grupo WHEN 'ENERGIA' THEN 1 WHEN 'SINCRONISMO' THEN 2 WHEN 'FORMA_ONDA' THEN 3 WHEN 'CARGA' THEN 4 ELSE 5 END,
       orden, id`,
    [Number(id)]
  );
  const ric = await pool.query(
    "SELECT id, fecha, resultado_general FROM public.ric37 WHERE equipo_id = $1 ORDER BY fecha DESC NULLS LAST, id DESC LIMIT 1",
    [d.equipo_id]
  );
  d.mediciones = mediciones.rows;
  d.ric37 = ric.rows[0] || null;
  const esenciales = d.mediciones.filter(x => x.grupo !== "VERIFICACION_FUNCIONAL");
  const funcionales = d.mediciones.filter(x => x.grupo === "VERIFICACION_FUNCIONAL");
  const controles = [d.mantenimiento_usuario_limpieza_ok, d.mantenimiento_usuario_integridad_ok, d.mantenimiento_usuario_verificacion_funcional_ok, d.mantenimiento_usuario_capacitacion_personal_ok];
  if (esenciales.length !== 7 || esenciales.some(x => x.medicion === null || x.medicion === "" || x.conforme === null) ||
      funcionales.length !== 4 || funcionales.some(x => !["CONFORME", "NO CONFORME", "NO APLICA"].includes(x.medicion)) ||
      d.mediciones.some(x => x.conforme === false && !String(x.observaciones || "").trim()) ||
      !d.mantenimiento_usuario_id || !controles.every(x => typeof x === "boolean") ||
      (controles.some(x => x === false) && !String(d.mantenimiento_usuario_observaciones || "").trim()) ||
      !d.ric37 || !String(d.ric37.resultado_general || "").trim()) {
    throw new Error("La evaluación está incompleta. No se puede generar el PDF ni enviarlo a Drive.");
  }
  return d;
}

export async function generarAptitudCardioPDF(id) {
  const d = await obtenerAptitudCardio(id);
  const esenciales = d.mediciones.filter(x => x.grupo !== "VERIFICACION_FUNCIONAL");
  const funcionales = d.mediciones.filter(x => x.grupo === "VERIFICACION_FUNCIONAL");
  const ultimo = fecha(d.ultimo_mant);
  const periodo = Number(String(d.periodo || "").replace(",", "."));
  const parseFecha = (valor) => {
    if (!valor) return null;
    const texto = String(valor).trim();
    const partes = texto.match(/^(\\d{1,2})[\\/-](\\d{1,2})[\\/-](\\d{4})$/);
    if (partes) return new Date(Number(partes[3]), Number(partes[2]) - 1, Number(partes[1]));
    const fechaISO = new Date(texto);
    return Number.isNaN(fechaISO.getTime()) ? null : new Date(fechaISO.getFullYear(), fechaISO.getMonth(), fechaISO.getDate());
  };
  let vencimiento = "";
  let estadoPreventivo = "PENDIENTE";
  const fechaUltimo = parseFecha(d.ultimo_mant);
  if (fechaUltimo && Number.isFinite(periodo) && periodo > 0) {
    fechaUltimo.setDate(fechaUltimo.getDate() + periodo);
    vencimiento = fecha(fechaUltimo);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    estadoPreventivo = fechaUltimo < hoy ? "NO CONFORME" : "CONFORME";
  }
  const observacionesEtapa1 = estadoPreventivo === "NO CONFORME" ? "Mantenimiento preventivo vencido." : "";
  const nombreArchivo = "AU_CARDIO_" + nombreSeguro(d.descripcion) + "_" + nombreSeguro(d.numero_serie) + "_" + d.id + "_" + fecha(d.fecha).replace(/\//g, "-") + ".pdf";
  const variables = {
    CODIGO: "AU CARDIO",
    TITULO: "APTITUD DE USO - CARDIODESFIBRILADOR",
    DESCRIPCION: esc(d.descripcion),
    MARCA_MODELO: esc(d.marca_modelo),
    SERIE: esc(d.numero_serie),
    AREA: esc(d.area),
    SERVICIO: esc(d.servicio),
    SUB_SERVICIO: esc(d.sub_servicio),
    ENCARGADO: esc(d.encargado_equipo),
    TECNICO: esc(d.tecnico),
    FECHA_MANTENIMIENTO: fecha(d.fecha),
    REGISTRO: esc(d.id),
    ESTADO_PREVENTIVO: estadoPreventivo,
    ULTIMO_PREVENTIVO: ultimo,
    PERIODO_PREVENTIVO: esc(d.periodo),
    VENCIMIENTO_PREVENTIVO: vencimiento,
    OBSERVACION_PREVENTIVO: esc(observacionesEtapa1),
    FECHA_USUARIO: fecha(d.mantenimiento_usuario_fecha),
    CONTROLES_USUARIO: tablaMantenimiento(d),
    OBSERVACIONES_USUARIO: esc(d.mantenimiento_usuario_observaciones || ""),
    RIC37: esc("#" + d.ric37.id + " · " + d.ric37.resultado_general + " · " + fecha(d.ric37.fecha)),
    PARAMETROS: tablaMediciones(esenciales),
    FUNCIONALES: tablaMediciones(funcionales),
    RESULTADO_GENERAL: esc(d.resultado_general || "")
  };
  const pdf = await generarProtocoloPDF({
    plantilla: "au_cardio.html",
    variables,
    nombreArchivo,
    formato: "A4",
    orientacion: "portrait"
  });
  return { pdf, nombreArchivo };
}
