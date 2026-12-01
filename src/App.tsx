import { useAuth } from "react-oidc-context";
import { useState, useEffect, useCallback } from "react";
import { API_BASE_URL } from "./config";
import { s } from "./theme";
import SimularCompra from "./pages/SimularCompra";
import LogsCompras from "./pages/LogsCompras";

interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  availableCopies: number;
}

type View = "catalogo" | "agregar" | "simular-compra" | "logs-compras";

const VIEW_PATHS: Record<View, string> = {
  catalogo: "/",
  agregar: "/agregar",
  "simular-compra": "/simular-compra",
  "logs-compras": "/logs-compras",
};

const VIEW_TITLES: Record<View, string> = {
  catalogo: "Catálogo de Libros",
  agregar: "Nuevo Libro",
  "simular-compra": "Simular Compra",
  "logs-compras": "Logs DynamoDB",
};

function viewFromPath(pathname: string): View {
  if (pathname.startsWith("/simular-compra")) return "simular-compra";
  if (pathname.startsWith("/logs-compras")) return "logs-compras";
  if (pathname.startsWith("/agregar")) return "agregar";
  return "catalogo";
}

const API_URL = API_BASE_URL;

function App() {
  const auth = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [loadingAdd, setLoadingAdd] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; ok: boolean } | null>(null);

  // Control de vistas (Catálogo / Agregar / Compras)
  const [activeTab, setActiveTab] = useState<View>(() =>
    viewFromPath(window.location.pathname)
  );

  // Estado del formulario de agregar libro
  const [newBook, setNewBook] = useState({
    titulo: "",
    autor: "",
    categoria: "",
    copias: 1,
  });

  // ──────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────
  const authHeaders = useCallback((): Record<string, string> => {
    const token = auth.user?.id_token || auth.user?.access_token;
    return {
      "Content-Type": "application/json",
      "x-api-secret": "HolaMundo123",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [auth.user]);

  const notify = useCallback((text: string, ok: boolean) => {
    setActionMsg({ text, ok });
    setTimeout(() => setActionMsg(null), 4000);
  }, []);

  // Navegación simple sin dependencias: actualiza la URL y el estado de la vista.
  const navigate = useCallback((view: View) => {
    setActiveTab(view);
    const path = VIEW_PATHS[view];
    if (window.location.pathname !== path) {
      window.history.pushState({ view }, "", path);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () =>
      setActiveTab(viewFromPath(window.location.pathname));

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const fetchBooks = useCallback(async () => {
    setLoadingBooks(true);
    try {
      const res = await fetch(`${API_URL}/api/books`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rawData = await res.json();

      const mappedBooks: Book[] = rawData.map((item: any, index: number) => {
        const b = item.book || item.libro || item;
        return {
          id: String(b.id || b._id || b.id_libro || index + 1),
          title: b.titulo || b.title || b.nombre || "Sin título registrado",
          author: b.autor || b.author || b.writer || "Autor desconocido",
          isbn: b.isbn || b.ISBN || b.categoria || "N/A",
          availableCopies: Number(
            b.copias ?? b.availableCopies ?? b.available_copies ?? b.stock ?? 0
          ),
        };
      });

      setBooks(mappedBooks);
    } catch (e: any) {
      notify(`Error al cargar libros: ${e.message}`, false);
    } finally {
      setLoadingBooks(false);
    }
  }, [authHeaders, notify]);

  useEffect(() => {
    if (auth.isAuthenticated) fetchBooks();
  }, [auth.isAuthenticated, fetchBooks]);

  // ──────────────────────────────────────────────
  // Agregar Libro (POST /api/books)
  // ──────────────────────────────────────────────
  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBook.titulo || !newBook.autor) {
      notify("Por favor completa al menos el título y el autor.", false);
      return;
    }

    setLoadingAdd(true);
    try {
      const res = await fetch(`${API_URL}/api/books`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          titulo: newBook.titulo,
          autor: newBook.autor,
          categoria: newBook.categoria || "General",
          copias: Number(newBook.copias) || 1,
        }),
      });

      if (res.ok || res.status === 201) {
        notify("¡Libro agregado exitosamente a la base de datos!", true);
        setNewBook({ titulo: "", autor: "", categoria: "", copias: 1 });
        setActiveTab("catalogo");
        fetchBooks();
      } else {
        const errJson = await res.json().catch(() => ({}));
        notify(`Error al agregar libro: HTTP ${res.status} (${errJson.message || 'Error'})`, false);
      }
    } catch (e: any) {
      notify(`Error de red al agregar libro: ${e.message}`, false);
    } finally {
      setLoadingAdd(false);
    }
  };

  const deleteBook = async (id: string | number) => {
    if (!id) return;
    try {
      const res = await fetch(`${API_URL}/api/books/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 204 || res.ok) {
        notify("Libro eliminado.", true);
        fetchBooks();
      } else {
        notify(`Error al eliminar: HTTP ${res.status}`, false);
      }
    } catch (e: any) {
      notify(`Error de red: ${e.message}`, false);
    }
  };

  const probarHealth = async () => {
    try {
      const res = await fetch(`${API_URL}/api/health`);
      if (res.ok) {
        notify("Health Check Exitoso (HTTP 200). Conexión correcta con API Gateway.", true);
      } else {
        notify(`Health Check falló: HTTP ${res.status}`, false);
      }
    } catch (e: any) {
      notify(`Error de conexión en Health Check: ${e.message}`, false);
    }
  };

  const generarInforme = async () => {
    setLoadingReport(true);
    try {
      const healthRes = await fetch(`${API_URL}/api/health`);
      if (!healthRes.ok) {
        throw new Error(`Health Check falló con HTTP ${healthRes.status}`);
      }

      const userEmail =
        auth.user?.profile?.email ||
        auth.user?.profile?.["preferred_username"] ||
        "admin@biblionexus.com";

      const userId = auth.user?.profile?.sub || "usr-001";

      const reportRes = await fetch(`${API_URL}/api/reports`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          type: "informe",
          username: userEmail,
          userId: userId,
        }),
      });

      if (reportRes.ok) {
        notify("Informe solicitado exitosamente. Iniciando flujo SNS - SQS - Lambda.", true);
      } else {
        const errJson = await reportRes.json().catch(() => ({}));
        notify(`Error al solicitar informe: HTTP ${reportRes.status} (${errJson.error || errJson.message || 'Error'})`, false);
      }
    } catch (e: any) {
      notify(`Error en el proceso: ${e.message}`, false);
    } finally {
      setLoadingReport(false);
    }
  };

  // ──────────────────────────────────────────────
  // Vistas de Sesión
  // ──────────────────────────────────────────────
  if (auth.isLoading) {
    return (
      <div style={s.center}>
        <div style={{ ...s.card, ...s.loginCard }}>
          <div style={s.spinner} />
          <p style={{ margin: 0, color: "#94a3b8" }}>Cargando sesión...</p>
        </div>
      </div>
    );
  }

  if (auth.error) {
    return (
      <div style={s.center}>
        <div style={{ ...s.card, ...s.loginCard }}>
          <h3 style={{ color: "#f87171", margin: "0 0 8px" }}>Error de autenticación</h3>
          <p style={{ color: "#94a3b8", margin: "0 0 16px" }}>{auth.error.message}</p>
          <button onClick={() => auth.signinRedirect()} style={s.btnPrimary}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (auth.isAuthenticated) {
    const groups = (auth.user?.profile["cognito:groups"] as string[]) ?? [];
    const email = auth.user?.profile.email as string;
    const isAdmin = groups.includes("Admin");
    const isColaborador = groups.includes("Colaborador");
    const canCreate = isAdmin || isColaborador;
    const canModify = isAdmin;

    const roleLabel = isAdmin
      ? "Administrador"
      : isColaborador
        ? "Colaborador"
        : "Cliente";

    return (
      <div style={s.shell}>
        {/* Sidebar */}
        <aside style={s.sidebar}>
          <div style={s.brand}>
            <div style={s.brandMark}>B</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>BiblioNexus</div>
              <div style={{ fontSize: 11, color: "#64748b", letterSpacing: 1 }}>
                BIBLIOTECA DIGITAL
              </div>
            </div>
          </div>

          <nav style={{ flex: 1, marginTop: 20 }}>
            <div
              onClick={() => navigate("catalogo")}
              style={activeTab === "catalogo" ? s.navActive : s.navItem}
            >
              Catálogo
            </div>
            {canCreate && (
              <div
                onClick={() => navigate("agregar")}
                style={activeTab === "agregar" ? s.navActive : s.navItem}
              >
                Agregar libro
              </div>
            )}

            <div style={s.navSection}>Compras</div>
            <div
              onClick={() => navigate("simular-compra")}
              style={activeTab === "simular-compra" ? s.navActive : s.navItem}
            >
              Simular Compra
            </div>
            <div
              onClick={() => navigate("logs-compras")}
              style={activeTab === "logs-compras" ? s.navActive : s.navItem}
            >
              Logs DynamoDB
            </div>
          </nav>

          <div style={s.sidebarFooter}>
            <div style={s.avatar}>{email?.[0]?.toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={s.sidebarEmail}>{email}</div>
              <div style={{ fontSize: 11, color: "#64748b" }}>{roleLabel}</div>
            </div>
            <button
              onClick={() => auth.removeUser()}
              style={s.iconBtn}
              title="Cerrar sesión"
            >
              X
            </button>
          </div>
        </aside>

        {/* Main */}
        <main style={s.main}>
          <header style={s.topbar}>
            <div>
              <h1 style={s.pageTitle}>{VIEW_TITLES[activeTab]}</h1>
              <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>
                {activeTab === "simular-compra"
                  ? "Envía una compra de prueba al tópico compras-topic a través del BFF."
                  : activeTab === "logs-compras"
                    ? "Consulta los registros almacenados en la tabla LogsCompras de DynamoDB."
                    : isAdmin
                      ? "Acceso total: puede ver, agregar, editar y eliminar libros."
                      : isColaborador
                        ? "Puede ver y agregar libros."
                        : "Solo lectura. Consulta el catálogo disponible."}
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={s.roleBadge}>{roleLabel}</span>

              <button onClick={probarHealth} style={s.btnHealth}>
                Probar Health
              </button>

              <button
                onClick={generarInforme}
                style={s.btnReport}
                disabled={loadingReport}
              >
                {loadingReport ? "Generando..." : "Generar Informe"}
              </button>

              {activeTab === "catalogo" && (
                <button onClick={fetchBooks} style={s.btnOutline} disabled={loadingBooks}>
                  {loadingBooks ? "Actualizando..." : "Actualizar"}
                </button>
              )}
            </div>
          </header>

          {/* Notificación */}
          {actionMsg && (
            <div style={{ ...s.alert, ...(actionMsg.ok ? s.alertOk : s.alertErr) }}>
              {actionMsg.text}
            </div>
          )}

          {/* Tab 1: Tabla de Libros */}
          {activeTab === "catalogo" && (
            <section style={s.card}>
              {loadingBooks && books.length === 0 ? (
                <p style={{ color: "#64748b", textAlign: "center", padding: 32 }}>
                  Cargando libros...
                </p>
              ) : books.length === 0 ? (
                <p style={{ color: "#64748b", textAlign: "center", padding: 32 }}>
                  No hay libros disponibles.
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={s.table}>
                    <thead>
                      <tr>
                        <th style={s.th}>Título</th>
                        <th style={s.th}>Autor</th>
                        <th style={s.th}>Categoría / ISBN</th>
                        <th style={s.th}>Copias</th>
                        {canModify && <th style={s.th}>Acciones</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {books.map((book, i) => (
                        <tr key={book.id || i} style={i % 2 === 0 ? s.trEven : s.trOdd}>
                          <td style={s.td}>{book.title}</td>
                          <td style={s.td}>{book.author}</td>
                          <td style={{ ...s.td, ...s.tdMono }}>{book.isbn}</td>
                          <td style={{ ...s.td, textAlign: "center" }}>
                            <span
                              style={{
                                ...s.copiesBadge,
                                ...(book.availableCopies === 0 ? s.copiesZero : {}),
                              }}
                            >
                              {book.availableCopies}
                            </span>
                          </td>
                          {canModify && (
                            <td style={s.td}>
                              <button
                                onClick={() => deleteBook(book.id)}
                                style={s.btnDanger}
                              >
                                Eliminar
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Tab 2: Formulario Agregar Libro */}
          {activeTab === "agregar" && canCreate && (
            <section style={s.card}>
              <h2 style={{ fontSize: 18, margin: "0 0 16px", color: "#f8fafc" }}>
                Registrar un Nuevo Libro
              </h2>
              <form onSubmit={handleAddBook} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label style={s.label}>Título</label>
                  <input
                    type="text"
                    placeholder="Ej: Cien Años de Soledad"
                    value={newBook.titulo}
                    onChange={(e) => setNewBook({ ...newBook, titulo: e.target.value })}
                    style={s.input}
                    required
                  />
                </div>

                <div>
                  <label style={s.label}>Autor</label>
                  <input
                    type="text"
                    placeholder="Ej: Gabriel García Márquez"
                    value={newBook.autor}
                    onChange={(e) => setNewBook({ ...newBook, autor: e.target.value })}
                    style={s.input}
                    required
                  />
                </div>

                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={s.label}>Categoría / ISBN</label>
                    <input
                      type="text"
                      placeholder="Ej: Novela"
                      value={newBook.categoria}
                      onChange={(e) => setNewBook({ ...newBook, categoria: e.target.value })}
                      style={s.input}
                    />
                  </div>
                  <div style={{ width: 120 }}>
                    <label style={s.label}>Copias</label>
                    <input
                      type="number"
                      min="1"
                      value={newBook.copias}
                      onChange={(e) => setNewBook({ ...newBook, copias: Number(e.target.value) })}
                      style={s.input}
                      required
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                  <button type="submit" style={s.btnPrimary} disabled={loadingAdd}>
                    {loadingAdd ? "Guardando..." : "Guardar Libro"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("catalogo")}
                    style={s.btnOutline}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </section>
          )}

          {activeTab === "agregar" && !canCreate && (
            <section style={s.card}>
              <p style={s.emptyState}>
                No tienes permisos para agregar libros. Vuelve al catálogo para
                continuar.
              </p>
            </section>
          )}

          {/* Tab 3: Simular Compra */}
          {activeTab === "simular-compra" && (
            <SimularCompra
              authHeaders={authHeaders}
              notify={notify}
              defaultUser="cristopher"
            />
          )}

          {/* Tab 4: Logs DynamoDB */}
          {activeTab === "logs-compras" && (
            <LogsCompras authHeaders={authHeaders} notify={notify} />
          )}

          {/* Panel Admin */}
          {isAdmin && (
            <section style={{ ...s.card, ...s.adminCard }}>
              <h3 style={{ color: "#fca5a5", margin: "0 0 8px", fontSize: 15 }}>
                Panel Administrador
              </h3>
              <p style={{ fontSize: 13, color: "#fecaca", margin: 0 }}>
                Solo los miembros del grupo Admin en Cognito ven esta sección. Desde aquí puede gestionar usuarios y configurar el sistema.
              </p>
            </section>
          )}
        </main>
      </div>
    );
  }

  return (
    <div style={s.center}>
      <div style={{ ...s.card, ...s.loginCard }}>
        <div style={s.brandMark}>B</div>
        <h2 style={{ margin: "16px 0 6px", color: "#f1f5f9", fontSize: 22 }}>
          BiblioNexus
        </h2>
        <p style={{ color: "#94a3b8", marginBottom: 24, fontSize: 14 }}>
          Sistema de gestión de biblioteca. Accede con tu cuenta de AWS Cognito.
        </p>
        <button onClick={() => auth.signinRedirect()} style={s.btnPrimary}>
          Iniciar sesión
        </button>
      </div>
    </div>
  );
}

export default App;
