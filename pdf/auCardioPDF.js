import pool from "../db.js";
import { generarProtocoloPDF } from "./protocoloPDF.js";
import { calcularIPA } from "../controllers/ipaCatalogo.js";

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

function tablaSeguridadElectrica(items) {
  if (!items?.length) return '<p>El RIC37 no tiene determinaciones registradas.</p>';
  return '<table class="tabla"><thead><tr><th>Verificación de seguridad eléctrica</th><th>Valor medido</th><th>Criterio de aceptación</th><th>Resultado</th><th>Observaciones</th></tr></thead><tbody>' +
    items.map((x) => {
      const noAplica = x.no_aplica === true;
      const resultado = noAplica ? '<span class="na">NO APLICA</span>' : estado(x.conforme);
      const medicion = noAplica ? '—' : (x.medicion == null ? '—' : esc(x.medicion));
      const criterio = x.rango_aceptacion == null ? '—' : esc(x.rango_aceptacion);
      return '<tr><td>' + esc(x.nombre || ('Determinación ' + x.determinacion)) + '</td><td>' + medicion + '</td><td>' + criterio + '</td><td>' + resultado + '</td><td>' + esc(x.observaciones || '') + '</td></tr>';
    }).join('') +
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

async function obtenerResumenTecnicoEquipo(equipo) {
  const ahora = new Date();
  const fechaAltaDate = equipo.fecha_alta ? new Date(equipo.fecha_alta) : null;
  const diasDesdeAlta = fechaAltaDate && !Number.isNaN(fechaAltaDate.getTime()) ? Math.max(0, Math.floor((ahora - fechaAltaDate) / 86400000)) : null;
  const m = await pool.query("SELECT COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(tipo_mantenimiento,'')))='correctivo') AS correctivos, COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(tipo_mantenimiento,'')))='preventivo') AS preventivos, COUNT(*) AS total FROM public.ric01 WHERE numero_serie=$1", [equipo.numero_serie]);
  const mantenimientos = { correctivos:Number(m.rows[0].correctivos)||0, preventivos:Number(m.rows[0].preventivos)||0, total:Number(m.rows[0].total)||0 };
  const h = await pool.query("SELECT estado_nuevo, fecha FROM public.historial_estados WHERE numero_serie=$1 ORDER BY fecha ASC,id ASC", [equipo.numero_serie]);
  let fuera = 0;
  for (let i=0;i<h.rows.length;i++) { const inicio=new Date(h.rows[i].fecha); const fin=h.rows[i+1]?new Date(h.rows[i+1].fecha):ahora; if(Number.isNaN(inicio.getTime())||Number.isNaN(fin.getTime())) continue; const st=String(h.rows[i].estado_nuevo||'').trim().toLowerCase(); if(st!=='activo'&&st!=='activo restringido') fuera+=Math.max(0,(fin-inicio)/1000); }
  const diasFuera=Math.floor(fuera/86400);
  const diasOperativos=diasDesdeAlta==null?null:Math.max(0,diasDesdeAlta-diasFuera);
  const tmf=diasOperativos!=null&&mantenimientos.correctivos>0?Number((diasOperativos/mantenimientos.correctivos).toFixed(1)):null;
  const b=await pool.query("SELECT COUNT(*)::integer AS total FROM public.equipos e WHERE e.id<>$1 AND UPPER(TRIM(COALESCE(e.estado,'')))='ACTIVO' AND UPPER(TRIM(COALESCE(e.servicio,'')))=UPPER(TRIM($2)) AND UPPER(TRIM(COALESCE(e.descripcion,'')))=UPPER(TRIM($3))",[equipo.id,equipo.servicio,equipo.descripcion]);
  const ipa=calcularIPA({descripcion:equipo.descripcion,servicio:equipo.servicio,subservicio:equipo.sub_servicio,respaldos:Number(b.rows[0].total)});
  const r=await pool.query("SELECT a.ric01_id,a.ric01_anterior_id,a.fecha_actual AS fecha,COALESCE(NULLIF(BTRIM(a.diagnostico_actual),''),NULLIF(BTRIM(actual.tarea),''),NULLIF(BTRIM(actual.descripcion),''),NULLIF(BTRIM(actual.observacion),''),'Motivo no consignado') AS motivo,COALESCE(NULLIF(BTRIM(a.diagnostico_anterior),''),NULLIF(BTRIM(anterior.tarea),''),NULLIF(BTRIM(anterior.descripcion),''),NULLIF(BTRIM(anterior.observacion),''),'Motivo anterior no consignado') AS motivo_anterior FROM public.alertas_reincidencia a LEFT JOIN public.ric01 actual ON actual.id=a.ric01_id LEFT JOIN public.ric01 anterior ON anterior.id=a.ric01_anterior_id WHERE a.numero_serie=$1 AND a.mismo_problema IS TRUE ORDER BY a.fecha_actual DESC,a.ric01_id DESC",[equipo.numero_serie]);
  const sim=await pool.query("SELECT COUNT(*)::integer AS total FROM public.equipos e WHERE e.id<>$1 AND LOWER(TRIM(COALESCE(e.descripcion,'')))=LOWER(TRIM(COALESCE($2,''))) AND LOWER(TRIM(COALESCE(e.marca_modelo,'')))=LOWER(TRIM(COALESCE($3,'')))",[equipo.id,equipo.descripcion,equipo.marca_modelo]);
  const periodo=Number(String(equipo.periodo||'').replace(',','.'));
  let vencimiento=null; let estadoPreventivo='PENDIENTE';
  if(equipo.ultimo_mant&&Number.isFinite(periodo)&&periodo>0){ const raw=String(equipo.ultimo_mant).trim(); const p=raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/); const base=p?new Date(Number(p[3]),Number(p[2])-1,Number(p[1])):new Date(raw); if(!Number.isNaN(base.getTime())){vencimiento=new Date(base.getFullYear(),base.getMonth(),base.getDate());vencimiento.setDate(vencimiento.getDate()+periodo);const hoy=new Date();hoy.setHours(0,0,0,0);estadoPreventivo=vencimiento<hoy?'NO CONFORME':'CONFORME';}}
  return { fechaAlta:fecha(equipo.fecha_alta), diasDesdeAlta, ipa, tmf, tmfCorrectivos:mantenimientos.correctivos, diasFuera, diasOperativos, mantenimientos, ultimoPreventivo:fecha(equipo.ultimo_mant), periodo:equipo.periodo, vencimiento:vencimiento?fecha(vencimiento):'', estadoPreventivo, casosReproceso:r.rows, equiposSimilares:Number(sim.rows[0].total)||0, eventosAdversos:{disponible:false,estado:'SIN_REGISTRO',cantidad:null} };
}
export async function obtenerAptitudCardio(id) {
  const q = await pool.query(
    `SELECT a.*, e.sub_servicio, e.encargado AS encargado_equipo, e.ultimo_mant, e.periodo, e.fecha_alta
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
  d.ric37Determinaciones = d.ric37
    ? (await pool.query(
        `SELECT tipo_registro, determinacion, numero_medicion, nombre, medicion,
                rango_aceptacion, conforme, no_aplica, observaciones
         FROM public.ric37_determinaciones
         WHERE ric37_id = $1
         ORDER BY CASE tipo_registro WHEN 'DETERMINACION' THEN 1 ELSE 2 END,
                  determinacion NULLS LAST, numero_medicion NULLS LAST, id`,
        [d.ric37.id]
      )).rows
    : [];
  d.resumenTecnico = await obtenerResumenTecnicoEquipo(d);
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
  const resumen = d.resumenTecnico;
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
    FECHA_ALTA: resumen.fechaAlta,
    DIAS_DESDE_ALTA: resumen.diasDesdeAlta == null ? 'Sin datos' : String(resumen.diasDesdeAlta) + ' días',
    IPA_VALOR: resumen.ipa && resumen.ipa.valor != null ? Number(resumen.ipa.valor).toFixed(1) + ' / 100' : 'Sin clasificar',
    IPA_RESPALDOS: resumen.ipa && resumen.ipa.respaldo_aplicable === false ? 'Respaldo no aplicable' : String(resumen.ipa ? (resumen.ipa.respaldos ?? 0) : 0) + ' respaldo(s) activo(s)',
    TMF_VALOR: resumen.tmf == null ? 'Sin datos' : Number(resumen.tmf).toFixed(1) + ' días',
    TMF_DETALLE: resumen.tmf == null ? 'No hay datos suficientes de fallas' : 'Correctivos: ' + resumen.tmfCorrectivos + ' · Días fuera de servicio: ' + resumen.diasFuera + ' · Días operativos: ' + resumen.diasOperativos,
    ESTADO_PREVENTIVO: resumen.estadoPreventivo,
    ULTIMO_PREVENTIVO: resumen.ultimoPreventivo,
    PERIODO_PREVENTIVO: esc(resumen.periodo),
    VENCIMIENTO_PREVENTIVO: resumen.vencimiento,
    OBSERVACION_PREVENTIVO: esc(observacionesEtapa1),
    CANTIDAD_CORRECTIVOS: String(resumen.mantenimientos.correctivos),
    CANTIDAD_PREVENTIVOS: String(resumen.mantenimientos.preventivos),
    CANTIDAD_MANTENIMIENTOS: String(resumen.mantenimientos.total),
    REPROCESO_ESTADO: resumen.casosReproceso.length ? 'SÍ' : 'NO',
    REPROCESO_CANTIDAD: String(resumen.casosReproceso.length),
    REPROCESOS: resumen.casosReproceso.length ? '<table class="tabla"><thead><tr><th>Fecha</th><th>RIC01 actual / anterior</th><th>Motivo informado</th><th>Motivo anterior</th></tr></thead><tbody>' + resumen.casosReproceso.map(x => '<tr><td>' + fecha(x.fecha) + '</td><td>#' + esc(x.ric01_id) + ' / #' + esc(x.ric01_anterior_id) + '</td><td>' + esc(x.motivo) + '</td><td>' + esc(x.motivo_anterior) + '</td></tr>').join('') + '</tbody></table>' : '<p>Sin reincidencias registradas.</p>',
    EVENTOS_ADVERSOS: 'No disponible',
    EVENTOS_ADVERSOS_DETALLE: 'El sistema todavía no cuenta con un registro institucional de eventos adversos.',
    EQUIPOS_SIMILARES: String(resumen.equiposSimilares),
    FECHA_USUARIO: fecha(d.mantenimiento_usuario_fecha),
    CONTROLES_USUARIO: tablaMantenimiento(d),
    OBSERVACIONES_USUARIO: esc(d.mantenimiento_usuario_observaciones || ""),
    RIC37: esc("#" + d.ric37.id + " · " + d.ric37.resultado_general + " · " + fecha(d.ric37.fecha)),
    RIC37_DETERMINACIONES: tablaSeguridadElectrica(d.ric37Determinaciones),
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
