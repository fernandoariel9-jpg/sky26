import pool from "../db.js";

/**
 * Historial de mantenimientos de un equipo.
 *
 * Las relaciones con protocolos preventivos, RIC37 y consumos de stock se realizan mediante ric01_id.
 */
export async function obtenerHistorialEquipo(req, res) {
  const { numero_serie } = req.params;

  try {
    if (!numero_serie) {
      return res.status(400).json({
        error: "Número de serie requerido"
      });
    }

    const result = await pool.query(
      `
      SELECT
        r.id,
        r.fecha,
        r.fecha_comp,
        r.fecha_fin,
        r.fin,
        r.usuario,
        r.solicitado_por,
        r.asignado,
        r.tipo_mantenimiento,
        r.diagnostico,
        r.solucion,
        r.observacion,
        r.calificacion,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', c.id,
                'item_id', c.item_id,
                'codigo', i.codigo,
                'descripcion', i.descripcion,
                'unidad', i.unidad,
                'cantidad', c.cantidad,
                'area', c.area,
                'personal_id', c.personal_id,
                'personal_nombre', c.personal_nombre,
                'observacion', c.observacion
              )
              ORDER BY c.id ASC
            )
            FROM stock_consumos c
            INNER JOIN stock_items i ON i.id = c.item_id
            WHERE c.ric01_id = r.id
          ),
          '[]'::json
        ) AS consumos,
        (
          SELECT json_build_object(
            'id', p.id,
            'ric01_id', p.ric01_id,
            'resultado_general', p.resultado_general,
            'observaciones', p.observaciones,
            'fecha', p.fecha,
            'tecnico', p.tecnico
          )
          FROM ric29 p
          WHERE p.ric01_id = r.id
          ORDER BY p.id DESC
          LIMIT 1
        ) AS ric29,
        (
          SELECT json_build_object(
            'id', a.id,
            'ric01_id', a.ric01_id,
            'resultado_general', a.resultado_general,
            'observaciones', a.observaciones,
            'fecha', a.fecha,
            'tecnico', a.tecnico
          )
          FROM ric10 a
          WHERE a.ric01_id = r.id
          ORDER BY a.id DESC
          LIMIT 1
        ) AS ric10,
        (
          SELECT json_build_object(
            'id', m.id,
            'ric01_id', m.ric01_id,
            'resultado_general', m.resultado_general,
            'observaciones', m.observaciones,
            'fecha', m.fecha,
            'tecnico', m.tecnico
          )
          FROM ric39 m
          WHERE m.ric01_id = r.id
          ORDER BY m.id DESC
          LIMIT 1
        ) AS ric39,
        (
          SELECT json_build_object(
            'id', b.id,
            'ric01_id', b.ric01_id,
            'resultado_general', b.resultado_general,
            'observaciones', b.observaciones,
            'fecha', b.fecha,
            'tecnico', b.tecnico
          )
          FROM ric48 b
          WHERE b.ric01_id = r.id
          ORDER BY b.id DESC
          LIMIT 1
        ) AS ric48,
        (
          SELECT json_build_object(
            'id', c56.id,
            'ric01_id', c56.ric01_id,
            'resultado_general', c56.resultado_general,
            'observaciones', c56.observaciones,
            'fecha', c56.fecha,
            'tecnico', c56.tecnico
          )
          FROM ric56 c56
          WHERE c56.ric01_id = r.id
          ORDER BY c56.id DESC
          LIMIT 1
        ) AS ric56,
        (
          SELECT json_build_object(
            'id', c59.id,
            'ric01_id', c59.ric01_id,
            'resultado_general', c59.resultado_general,
            'observaciones', c59.observaciones,
            'fecha', c59.fecha,
            'tecnico', c59.tecnico
          )
          FROM ric59 c59
          WHERE c59.ric01_id = r.id
          ORDER BY c59.id DESC
          LIMIT 1
        ) AS ric59,
        (
          SELECT json_build_object(
            'id', c64.id,
            'ric01_id', c64.ric01_id,
            'resultado_general', c64.resultado_general,
            'observaciones', c64.observaciones,
            'fecha', c64.fecha,
            'tecnico', c64.tecnico
          )
          FROM ric64 c64
          WHERE c64.ric01_id = r.id
          ORDER BY c64.id DESC
          LIMIT 1
        ) AS ric64,
        (
          SELECT json_build_object(
            'id', c71.id,
            'ric01_id', c71.ric01_id,
            'resultado_general', c71.resultado_general,
            'observaciones', c71.observaciones,
            'fecha', c71.fecha,
            'tecnico', c71.tecnico
          )
          FROM ric71 c71
          WHERE c71.ric01_id = r.id
          ORDER BY c71.id DESC
          LIMIT 1
        ) AS ric71,
        (
          SELECT json_build_object(
            'id', x.id,
            'ric01_id', x.ric01_id,
            'equipo_id', x.equipo_id,
            'numero_serie', x.numero_serie,
            'marca_modelo', x.marca_modelo,
            'area', x.area,
            'servicio', x.servicio,
            'sub_servicio', x.sub_servicio,
            'encargado', x.encargado,
            'fecha', x.fecha,
            'tecnico', x.tecnico,
            'clase', x.clase,
            'tipo_proteccion', x.tipo_proteccion,
            'medicion_tension', x.medicion_tension,
            'medicion_corriente', x.medicion_corriente,
            'resultado_general', x.resultado_general,
            'observaciones', x.observaciones
          )
          FROM ric37 x
          WHERE x.ric01_id = r.id
          ORDER BY x.id DESC
          LIMIT 1
        ) AS ric37
      FROM ric01 r
      WHERE r.numero_serie = $1
      ORDER BY r.fecha DESC
      `,
      [numero_serie]
    );

    const aptitudes = await pool.query(
      `
      SELECT
        a.id,
        a.fecha,
        a.tecnico,
        a.resultado_general,
        a.ric01_id,
        a.mantenimiento_usuario_fecha,
        a.mantenimiento_usuario_observaciones,
        a.personal_id,
        a.mantenimiento_usuario_limpieza_ok,
        a.mantenimiento_usuario_integridad_ok,
        a.mantenimiento_usuario_verificacion_funcional_ok,
        a.mantenimiento_usuario_capacitacion_personal_ok,
        e.ultimo_mant,
        e.periodo,
        (
          SELECT r.resultado_general
          FROM public.ric37 r
          WHERE r.equipo_id = e.id
          ORDER BY r.fecha DESC NULLS LAST, r.id DESC
          LIMIT 1
        ) AS ric37_resultado,
        EXISTS (
          SELECT 1
          FROM public.ric37 r
          JOIN public.ric37_determinaciones rd ON rd.ric37_id = r.id
          WHERE r.equipo_id = e.id
            AND r.id = (
              SELECT r2.id FROM public.ric37 r2
              WHERE r2.equipo_id = e.id
              ORDER BY r2.fecha DESC NULLS LAST, r2.id DESC LIMIT 1
            )
            AND NULLIF(BTRIM(rd.observaciones), '') IS NOT NULL
        ) AS ric37_tiene_observaciones,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'grupo', m.grupo,
                'parametro', m.parametro,
                'valor_nominal', m.valor_nominal,
                'medicion', m.medicion,
                'unidad', m.unidad,
                'rango_aceptacion', m.rango_aceptacion,
                'conforme', m.conforme,
                'observaciones', m.observaciones
              )
              ORDER BY m.grupo, m.orden, m.id
            )
            FROM public.au_cardio_mediciones m
            WHERE m.au_cardio_id = a.id
          ),
          '[]'::json
        ) AS mediciones
      FROM public.au_cardio a
      JOIN public.equipos e ON e.id = a.equipo_id
      WHERE a.numero_serie = $1
      ORDER BY a.fecha DESC NULLS LAST, a.id DESC
      `,
      [numero_serie]
    );

    const historialCompleto = [
      ...result.rows,
      ...aptitudes.rows.map((a) => {
        const esenciales = (a.mediciones || []).filter((m) => m.grupo !== "VERIFICACION_FUNCIONAL");
        const funcionales = (a.mediciones || []).filter((m) => m.grupo === "VERIFICACION_FUNCIONAL");
        const controlesUsuario = [
          a.mantenimiento_usuario_limpieza_ok,
          a.mantenimiento_usuario_integridad_ok,
          a.mantenimiento_usuario_verificacion_funcional_ok,
          a.mantenimiento_usuario_capacitacion_personal_ok
        ];
        const fechaUltimo = a.ultimo_mant ? new Date(a.ultimo_mant) : null;
        const periodo = Number(String(a.periodo || "").replace(",", "."));
        let estadoPreventivo = "PENDIENTE";
        if (fechaUltimo && !Number.isNaN(fechaUltimo.getTime()) && Number.isFinite(periodo) && periodo > 0) {
          fechaUltimo.setDate(fechaUltimo.getDate() + periodo);
          const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
          estadoPreventivo = fechaUltimo < hoy ? "NO CONFORME" : "CONFORME";
        }
        const usuarioNoConforme = controlesUsuario.some((v) => v === false);
        const parametrosNoConformes = esenciales.some((m) => m.conforme === false) ||
          String(a.ric37_resultado || "").trim().toUpperCase() !== "CONFORME";
        const funcionalesNoConformes = funcionales.some((m) => String(m.medicion || "").toUpperCase() === "NO CONFORME");
        const observacionesEtapa2 = Boolean(String(a.mantenimiento_usuario_observaciones || "").trim());
        const observacionesEtapa3 = esenciales.some((m) => String(m.observaciones || "").trim());
        const observacionesEtapa4 = funcionales.some((m) => String(m.observaciones || "").trim());
        return {
          id: `AU-CARDIO-${a.id}`,
          au_cardio_id: a.id,
          es_aptitud_cardio: true,
          fecha: a.fecha,
          fecha_comp: a.fecha,
          fecha_fin: a.fecha,
          fin: true,
          usuario: a.tecnico,
          solicitado_por: a.tecnico,
          asignado: a.tecnico,
          tipo_mantenimiento: "Aptitud de Uso Cardio",
          resultado_general: a.resultado_general,
          ric01_id: a.ric01_id,
          etapas: [
            { nombre: "Resumen técnico", resultado: estadoPreventivo, tiene_observaciones: false },
            { nombre: "Mantenimiento de usuario", resultado: usuarioNoConforme ? "NO CONFORME" : "CONFORME", tiene_observaciones: observacionesEtapa2 },
            { nombre: "Parámetros esenciales", resultado: parametrosNoConformes ? "NO CONFORME" : "CONFORME", tiene_observaciones: observacionesEtapa3, resultado_ric37: String(a.ric37_resultado || "SIN REGISTRO").trim().toUpperCase() },
            { nombre: "Verificación funcional", resultado: funcionalesNoConformes ? "NO CONFORME" : "CONFORME", tiene_observaciones: observacionesEtapa4 }
          ],
          consumos: [],
          mediciones: [],
          ric37: null
        };
      })
    ].sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));

    return res.json(historialCompleto);
  } catch (error) {
    console.error("Error obteniendo historial del equipo:", error);
    return res.status(500).json({
      error: "Error obteniendo historial del equipo"
    });
  }
}

/**
 * Obtiene el detalle completo de un RIC37, incluyendo sus determinaciones.
 */
export async function obtenerDetalleRIC37(req, res) {
  const { id } = req.params;
  const idNumerico = Number(id);

  try {
    if (!Number.isInteger(idNumerico)) {
      return res.status(400).json({
        ok: false,
        error: "ID RIC37 inválido"
      });
    }

    const cabecera = await pool.query(
      `
      SELECT *
      FROM ric37
      WHERE id = $1
      LIMIT 1
      `,
      [idNumerico]
    );

    if (cabecera.rowCount === 0) {
      return res.status(404).json({
        ok: false,
        error: "RIC37 no encontrado"
      });
    }

    const determinaciones = await pool.query(
      `
      SELECT
        id,
        tipo_registro,
        numero_medicion,
        determinacion,
        nombre,
        medicion,
        rango_aceptacion,
        conforme,
        no_aplica,
        observaciones
      FROM ric37_determinaciones
      WHERE ric37_id = $1
      ORDER BY id ASC
      `,
      [idNumerico]
    );

    return res.json({
      ok: true,
      ric37: {
        ...cabecera.rows[0],
        determinaciones: determinaciones.rows
      }
    });
  } catch (error) {
    console.error("Error obteniendo detalle RIC37:", error);
    return res.status(500).json({
      ok: false,
      error: "Error obteniendo detalle RIC37"
    });
  }
}
