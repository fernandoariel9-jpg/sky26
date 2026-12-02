// -----------------------------------------------------
// historialConsultas.js
// Consultas SQL para el historial de equipos
// -----------------------------------------------------

import pool from "../db.js";

// -----------------------------------------------------
// Obtiene la información general del equipo
// -----------------------------------------------------

export async function obtenerEquipo(numeroSerie) {

    const result = await pool.query(
        `
        SELECT
            id,
            descripcion,
            marca_modelo,
            numero_serie,
            estado,
            servicio,
            area,
            sub_servicio,
            ultimo_mant,
            imagen
        FROM equipos
        WHERE numero_serie = $1
        `,
        [numeroSerie]
    );

    if (result.rows.length === 0) {
        throw new Error("Equipo no encontrado");
    }

    return result.rows[0];

}

// -----------------------------------------------------
// Historial completo del equipo
// Incluye consumos/repuestos asociados a cada RIC01
// -----------------------------------------------------

export async function obtenerHistorial(numeroSerie) {

    const result = await pool.query(
        `
        SELECT
            r.id,
            r.fecha,
            r.fecha_comp,
            r.fecha_fin,
            r.tipo_mantenimiento,
            r.diagnostico,
            r.solucion,
            r.observacion,
            r.usuario,
            r.asignado,
            r.solicitado_por,
            r.fin,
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
            ) AS consumos
        FROM ric01 r
        WHERE r.numero_serie = $1
        ORDER BY r.fecha DESC
        `,
        [numeroSerie]
    );

    const aptitudes = await pool.query(
        `
        SELECT id, fecha, tecnico, resultado_general, mantenimiento_usuario_observaciones
        FROM public.au_cardio
        WHERE numero_serie = $1
        ORDER BY fecha DESC NULLS LAST, id DESC
        `,
        [numeroSerie]
    );

    const historialCompleto = [
        ...result.rows,
        ...aptitudes.rows.map((a) => ({
            id: `AU-CARDIO-${a.id}`,
            fecha: a.fecha,
            fecha_comp: a.fecha,
            fecha_fin: a.fecha,
            tipo_mantenimiento: "Aptitud de Uso Cardio",
            diagnostico: "Evaluación de aptitud de uso del cardiodesfibrilador",
            solucion: `Resultado general: ${a.resultado_general || "Sin resultado"}`,
            observacion: a.mantenimiento_usuario_observaciones || "",
            usuario: a.tecnico,
            asignado: a.tecnico,
            solicitado_por: a.tecnico,
            fin: true,
            consumos: [],
            es_aptitud_cardio: true,
            resultado_general: a.resultado_general
        }))
    ].sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));

    return historialCompleto;

}

// -----------------------------------------------------
// Resumen estadístico ampliado
// -----------------------------------------------------

export async function obtenerResumen(numeroSerie) {

    const result = await pool.query(
        `
        SELECT

            COUNT(*)::int AS total,

            COALESCE(
                SUM(
                    CASE
                        WHEN tipo_mantenimiento='Correctivo'
                        THEN 1 ELSE 0
                    END
                ),0
            )::int AS correctivos,

            COALESCE(
                SUM(
                    CASE
                        WHEN tipo_mantenimiento='Preventivo'
                        THEN 1 ELSE 0
                    END
                ),0
            )::int AS preventivos,

            COALESCE(
                SUM(
                    CASE
                        WHEN tipo_mantenimiento IN
                        ('Calibración','Calibracion')
                        THEN 1 ELSE 0
                    END
                ),0
            )::int AS calibraciones,

            COALESCE(
                SUM(
                    CASE
                        WHEN tipo_mantenimiento IN
                        ('Instalación','Instalacion')
                        THEN 1 ELSE 0
                    END
                ),0
            )::int AS instalaciones,

            MIN(fecha) AS primer_mantenimiento,

            MAX(fecha) AS ultima_intervencion,

            ROUND(

                AVG(

                    CASE

                        WHEN fecha_fin IS NOT NULL

                        THEN EXTRACT(EPOCH FROM (fecha_fin-fecha))/86400

                    END

                ),

                1

            ) AS promedio_reparacion_dias,

            COALESCE(

    SUM(

        CASE

            WHEN tipo_mantenimiento = 'Correctivo'
             AND fecha_fin IS NOT NULL

            THEN (fecha_fin::date - fecha::date)

            WHEN tipo_mantenimiento = 'Correctivo'
             AND fecha_fin IS NULL

            THEN (CURRENT_DATE - fecha::date)

            ELSE 0

        END

    ),

    0

)::int AS dias_fuera_servicio

        FROM ric01

        WHERE numero_serie=$1
        `,
        [numeroSerie]
    );

    return result.rows[0];

}
// -----------------------------------------------------
// Devuelve todos los datos juntos
// -----------------------------------------------------

export async function obtenerDatosEquipo(numeroSerie) {

    const [
        equipo,
        historial,
        resumen
    ] = await Promise.all([

        obtenerEquipo(numeroSerie),

        obtenerHistorial(numeroSerie),

        obtenerResumen(numeroSerie)

    ]);

    return {

        equipo,

        historial,

        resumen

    };

}
