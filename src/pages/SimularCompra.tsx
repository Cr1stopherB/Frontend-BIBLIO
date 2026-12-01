import { useState } from "react";
import type { FormEvent } from "react";
import { API_BASE_URL } from "../config";
import { s } from "../theme";

interface SimularCompraProps {
  authHeaders: () => Record<string, string>;
  notify: (text: string, ok: boolean) => void;
  defaultUser: string;
}

const LIBROS_EJEMPLO = [
  "Clean Code",
  "Spring Boot en Acción",
  "Arquitectura Cloud Native",
  "El Quijote",
  "Cien Años de Soledad",
  "Design Patterns",
];

const generarIdCompra = () => `CMP-${Date.now()}`;

function SimularCompra({
  authHeaders,
  notify,
  defaultUser,
}: SimularCompraProps) {
  const [producto, setProducto] = useState("");
  const [usuario, setUsuario] = useState(defaultUser);
  const [monto, setMonto] = useState("");
  const [compraId, setCompraId] = useState(generarIdCompra);
  const [enviando, setEnviando] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const montoNumero = Number(monto);

    if (!producto.trim()) {
      notify("Indica el producto o libro que se quiere comprar.", false);
      return;
    }

    if (!usuario.trim()) {
      notify("Indica el usuario que realiza la compra.", false);
      return;
    }

    if (!compraId.trim()) {
      notify("El ID de compra no puede estar vacío.", false);
      return;
    }

    if (!Number.isFinite(montoNumero) || montoNumero <= 0) {
      notify("El monto debe ser un número mayor a 0.", false);
      return;
    }

    setEnviando(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/compras/test`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          compraId: compraId.trim(),
          producto: producto.trim(),
          usuario: usuario.trim(),
          monto: montoNumero,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const detalle = data.error || data.message || data.detail;
        notify(
          `No se pudo enviar la compra: HTTP ${res.status}${detalle ? ` (${detalle})` : ""}`,
          false
        );
        return;
      }

      notify("Evento enviado a Kafka correctamente.", true);

      // Dejamos el formulario listo para una nueva simulación.
      setProducto("");
      setMonto("");
      setCompraId(generarIdCompra());
    } catch (error: any) {
      notify(
        `Error de red al enviar la compra: ${error.message}. Verifica que el BFF esté disponible.`,
        false
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section style={s.card}>
      <div style={s.cardHeader}>
        <div>
          <h2 style={s.cardTitle}>Simular una Compra</h2>
          <p style={{ ...s.sectionSubtitle, marginBottom: 0 }}>
            El evento se publica en el tópico <code>compras-topic</code> a través del
            BFF y luego queda registrado en DynamoDB.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div style={s.formGrid}>
          <div>
            <label style={s.label} htmlFor="compra-producto">
              Libro / Producto
            </label>
            <input
              id="compra-producto"
              type="text"
              list="libros-sugeridos"
              placeholder="Ej: Clean Code"
              value={producto}
              onChange={(e) => setProducto(e.target.value)}
              style={s.input}
              required
            />
            <datalist id="libros-sugeridos">
              {LIBROS_EJEMPLO.map((libro) => (
                <option key={libro} value={libro} />
              ))}
            </datalist>
            <p style={s.helpText}>
              Escribe un título o elige uno de los ejemplos sugeridos.
            </p>
          </div>

          <div>
            <label style={s.label} htmlFor="compra-usuario">
              Usuario
            </label>
            <input
              id="compra-usuario"
              type="text"
              placeholder="Ej: cristopher"
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              style={s.input}
              required
            />
            <p style={s.helpText}>Nombre del usuario que realiza la compra.</p>
          </div>
        </div>

        <div style={s.formGrid}>
          <div>
            <label style={s.label} htmlFor="compra-monto">
              Monto ($)
            </label>
            <input
              id="compra-monto"
              type="number"
              min="0.01"
              step="any"
              placeholder="Ej: 25000"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              style={s.input}
              required
            />
            <p style={s.helpText}>Debe ser un número mayor a 0.</p>
          </div>

          <div>
            <label style={s.label} htmlFor="compra-id">
              ID de Compra
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="compra-id"
                type="text"
                value={compraId}
                onChange={(e) => setCompraId(e.target.value)}
                style={{ ...s.input, minWidth: 0 }}
                required
              />
              <button
                type="button"
                onClick={() => setCompraId(generarIdCompra())}
                style={{ ...s.btnOutline, whiteSpace: "nowrap" }}
                title="Generar un ID de compra nuevo"
              >
                Regenerar
              </button>
            </div>
            <p style={s.helpText}>
              Se genera automáticamente como CMP-&lt;timestamp&gt; y puedes editarlo.
            </p>
          </div>
        </div>

        <div style={s.formActions}>
          <button
            type="submit"
            style={{ ...s.btnPrimary, width: "auto" }}
            disabled={enviando}
          >
            {enviando ? "Enviando..." : "Enviar compra a Kafka"}
          </button>
          <span style={{ ...s.helpText, wordBreak: "break-all" }}>
            POST {API_BASE_URL}/api/compras/test
          </span>
        </div>
      </form>
    </section>
  );
}

export default SimularCompra;
