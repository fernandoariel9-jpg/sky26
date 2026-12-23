import { obtenerRIC44 } from "./protocolosConsultas.js";
import { generarProtocoloPDF } from "./protocoloPDF.js";

const esc = (v) => String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
const fecha = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString("es-AR");
};
const nombreSeguro = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");

export async function generarRIC44PDF(id) {
  const d = await obtenerRIC44(id);
  const imagen = d.imagen
    ? '<div class="imagen"><img src="' +
      (String(d.imagen).startsWith("data:") ? esc(d.imagen) : "data:image/jpeg;base64," + esc(d.imagen)) +
      '" alt="Fotografía del equipo"></div>'
    : '<div class="sin-imagen">Sin fotografía</div>';
  const variables = {
    FECHA: fecha(d.fecha_registro),
    ID_RIC44: esc(d.id || id),
    DESCRIPCION: esc(d.descripcion || d.descripcion_equipo),
    SERIE: esc(d.numero_serie || d.numero_serie_equipo),
    MARCA_MODELO: esc(d.marca_modelo || d.marca_modelo_equipo),
    AREA: esc(d.area || d.area_equipo),
    SERVICIO: esc(d.servicio || d.servicio_equipo),
    SUB_SERVICIO: esc(d.sub_servicio || d.sub_servicio_equipo),
    ENCARGADO: esc(d.encargado || d.encargado_equipo),
    TECNICO: esc(d.tecnico),
    CRITERIO: esc(d.criterio),
    AMPLIAR: esc(d.ampliar_seleccion),
    DISPOSICION: esc(d.disposicion_final),
    CORRECTIVOS: esc(d.correctivos ?? 0),
    PREVENTIVOS: esc(d.preventivos ?? 0),
    DIAS_FUERA: esc(d.dias_fuera_servicio ?? 0),
    SIMILARES: esc(d.equipos_similares ?? 0),
    OBSERVACIONES: esc(d.observaciones),
    IMAGEN: imagen
  };
  const nombreArchivo = "RIC44_" + nombreSeguro(d.descripcion || d.descripcion_equipo) + "_" +
    nombreSeguro(d.numero_serie || d.numero_serie_equipo) + "_" + id + ".pdf";
  const pdf = await generarProtocoloPDF({ plantilla: "ric44.html", variables, nombreArchivo, formato: "A4", orientacion: "portrait" });
  return { pdf, nombreArchivo };
}