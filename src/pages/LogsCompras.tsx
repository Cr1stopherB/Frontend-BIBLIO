import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE_URL } from "../config";
import { s } from "../theme";

interface LogsComprasProps {
  authHeaders: () => Record<string, string>;
  notify: (text: string, ok: boolean) => void;
}

type LogRow = Record<string, unknown>;

const CLAVES_FECHA = [
  "fecha",
  "timestamp",
  "createdat",
  "created_at",
  "fechahora",
  "fecha_hora",
  "fechacompra",
  "fecha_compra",
  "date",
  "time",
];

// La Lambda guarda el evento de Kafka dentro de la propiedad "evento".
// Estas claves se aplanan para que sus campos se vean como columnas.
const CLAVES_ANIDADAS = [
  "evento",
  "payload",
  "body",
  "data",
  "detalle",
  "registro",
];

const ORDEN_COLUMNAS = [
  "compraid",
  "compra_id",
  "id",
  "producto",
  "usuario",
  "monto",
  "fecha",
  "timestamp",
  "createdat",
  "created_at",
];

/** Devuelve el objeto anidado, ya sea como objeto o como string JSON. */
function objetoAnidado(valor: unknown): LogRow | null {
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    return valor as LogRow;
  }

  if (typeof valor === "string") {
    try {
      const parseado = JSON.parse(valor);
      if (parseado && typeof parseado === "object" && !Array.isArray(parseado)) {
        return parseado as LogRow;
      }
    } catch {
      // No era JSON: se deja como texto normal.
    }
  }

  return null;
}

/** Aplana un nivel los objetos anidados (por ejemplo, "evento"). */
function aplanarLog(log: LogRow): LogRow {
  const resultado: LogRow = {};

  for (const [clave, valor] of Object.entries(log)) {
    const anidado = CLAVES_ANIDADAS.includes(clave.toLowerCase())
      ? objetoAnidado(valor)
      : null;

    if (anidado) {
      Object.entries(anidado).forEach(([subClave, subValor]) => {
        if (!(subClave in resultado)) {
          resultado[subClave] = subValor;
        }
      });
    } else {
      resultado[clave] = valor;
    }
  }

  return resultado;
}

/** Convierte la respuesta del BFF en una lista de registros. */
function normalizarLogs(data: unknown): LogRow[] {
  if (Array.isArray(data)) {
    return data
      .filter((item): item is LogRow => !!item && typeof item === "object")
      .map(aplanarLog);
  }

  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of [
      "logs",
      "items",
      "Items",
      "data",
      "registros",
      "records",
      "result",
      "results",
      "compras",
      "body",
    ]) {
      if (Array.isArray(obj[key])) {
        return normalizarLogs(obj[key]);
      }
    }
    return [aplanarLog(obj)];
  }

  return [];
}

function esClaveFecha(clave: string): boolean {
  const nombre = clave.toLowerCase();
  return (
    CLAVES_FECHA.includes(nombre) ||
    nombre.includes("fecha") ||
    nombre.includes("timestamp") ||
    nombre.includes("date") ||
    nombre === "time"
  );
}

/** Busca una fecha/timestamp en el registro y la devuelve en milisegundos. */
function fechaEnMillis(valor: unknown): number {
  if (typeof valor === "number" && Number.isFinite(valor)) {
    return valor < 1e12 ? valor * 1000 : valor;
  }

  if (typeof valor === "string") {
    const texto = valor.trim();
    if (!texto) return 0;

    if (/^\d+$/.test(texto) && texto.length >= 10) {
      const numero = Number(texto);
      return numero < 1e12 ? numero * 1000 : numero;
    }

    const parseada = Date.parse(texto);
    return Number.isNaN(parseada) ? 0 : parseada;
  }

  return 0;
}

function obtenerFecha(log: LogRow): number {
  for (const [clave, valor] of Object.entries(log)) {
    if (esClaveFecha(clave)) {
      const millis = fechaEnMillis(valor);
      if (millis > 0) return millis;
    }
  }
  return 0;
}

function formatearColumna(clave: string): string {
  return clave
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^\w/, (letra) => letra.toUpperCase());
}

function esColumnaMono(clave: string): boolean {
  return /id|fecha|timestamp|date|time/i.test(clave);
}

function formatearValor(clave: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") {
    return "—";
  }

  if (typeof valor === "object") {
    try {
      return JSON.stringify(valor);
    } catch {
      return String(valor);
    }
  }

  if (typeof valor === "number" && /monto|precio|total/i.test(clave)) {
    return valor.toLocaleString("es-CL");
  }

  if (esClaveFecha(clave)) {
    const millis = fechaEnMillis(valor);
    if (millis > 0) {
      return new Date(millis).toLocaleString("es-CL");
    }
  }

  return String(valor);
}

function LogsCompras({ authHeaders, notify }: LogsComprasProps) {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ultimaActualizacion, setUltimaActualizacion] = useState<Date | null>(
    null
  );

  const cargarLogs = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/compras/logs`, {
        headers: authHeaders(),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      setLogs(normalizarLogs(data));
      setUltimaActualizacion(new Date());
    } catch (e: any) {
      setLogs([]);
      setError(
        `No se pudieron cargar los logs desde DynamoDB: ${e.message}. Verifica que el BFF esté disponible.`
      );
      notify(
        `No se pudieron cargar los logs desde DynamoDB: ${e.message}`,
        false
      );
    } finally {
      setCargando(false);
    }
  }, [authHeaders, notify]);

  useEffect(() => {
    cargarLogs();
  }, [cargarLogs]);

  const actualizarLogs = () => {
    setCargando(true);
    setError(null);
    cargarLogs();
  };

  // Los registros más recientes primero (si traen fecha/timestamp).
  const logsOrdenados = useMemo(
    () => [...logs].sort((a, b) => obtenerFecha(b) - obtenerFecha(a)),
    [logs]
  );

  // Columnas dinámicas: unión de las propiedades de todos los registros.
  const columnas = useMemo(() => {
    const encontradas = new Set<string>();
    logsOrdenados.forEach((log) => {
      Object.keys(log).forEach((clave) => encontradas.add(clave));
    });

    return Array.from(encontradas).sort((a, b) => {
      const posicionA = ORDEN_COLUMNAS.indexOf(a.toLowerCase());
      const posicionB = ORDEN_COLUMNAS.indexOf(b.toLowerCase());

      if (posicionA === -1 && posicionB === -1) {
        return a.localeCompare(b);
      }
      if (posicionA === -1) return 1;
      if (posicionB === -1) return -1;
      return posicionA - posicionB;
    });
  }, [logsOrdenados]);

  return (
    <section style={s.card}>
      <div style={s.cardHeader}>
        <div>
          <h2 style={s.cardTitle}>Registros de Compras</h2>
          <p style={{ ...s.sectionSubtitle, marginBottom: 0 }}>
            {logs.length} registro{logs.length === 1 ? "" : "s"}
            {ultimaActualizacion
              ? ` · Última actualización: ${ultimaActualizacion.toLocaleTimeString("es-CL")}`
              : ""}
          </p>
        </div>

        <button
          onClick={actualizarLogs}
          style={s.btnOutline}
          disabled={cargando}
          type="button"
        >
          {cargando ? "Actualizando..." : "Actualizar Logs"}
        </button>
      </div>

      {error && (
        <div style={{ ...s.alert, ...s.alertErr, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {cargando && logs.length === 0 ? (
        <div style={s.loadingState}>
          <div style={s.spinnerInline} />
          Cargando logs desde DynamoDB...
        </div>
      ) : error ? (
        <p style={s.emptyState}>
          No hay registros para mostrar. Intenta actualizar los logs nuevamente.
        </p>
      ) : logsOrdenados.length === 0 ? (
        <p style={s.emptyState}>
          No hay registros en DynamoDB todavía. Envía una compra desde la
          pestaña «Simular Compra» y luego pulsa «Actualizar Logs».
        </p>
      ) : (
        <div style={s.tableScroll}>
          <table style={s.table}>
            <thead>
              <tr>
                {columnas.map((columna) => (
                  <th key={columna} style={s.th}>
                    {formatearColumna(columna)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logsOrdenados.map((log, indice) => (
                <tr
                  key={String(
                    log.compraId ?? log.compra_id ?? log.id ?? indice
                  )}
                  style={indice % 2 === 0 ? s.trEven : s.trOdd}
                >
                  {columnas.map((columna) => (
                    <td
                      key={columna}
                      style={
                        esColumnaMono(columna)
                          ? { ...s.td, ...s.logId }
                          : s.td
                      }
                    >
                      {formatearValor(columna, log[columna])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default LogsCompras;
