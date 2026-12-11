import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { EstanciaProvider } from './context/EstanciaContext';
import { RazaProvider } from './context/RazaContext';
import { TemaProvider } from './context/TemaContext';
import AvisosApp from './components/AvisosApp';
import Marco from './components/Marco';
import ProtectedRoute from './components/ProtectedRoute';
import CambiarPasswordPage from './pages/CambiarPasswordPage';
import ConfiguracionPecuariaPage from './pages/ConfiguracionPecuariaPage';
import HomePage from './pages/HomePage';
import ImportarPlanillaPage from './pages/ImportarPlanillaPage';
import LoginPage from './pages/LoginPage';
import LotePage from './pages/LotePage';
import MoverPage from './pages/MoverPage';
import PotreroPage from './pages/PotreroPage';
import ProfilePage from './pages/ProfilePage';
import RegistrarPage from './pages/RegistrarPage';
import RolesPage from './pages/RolesPage';
import UsersPage from './pages/UsersPage';
import AvisosPage from './pages/AvisosPage';
import { SOLO_SUPERADMIN } from './navegacion/menu';
import RegistroPage from './pages/pecuaria/RegistroPage';
import HistorialDetallePage from './pages/pecuaria/HistorialDetallePage';
import MoverEntreCamposPage from './pages/pecuaria/MoverEntreCamposPage';
import FeedlotCampoPage from './pages/pecuaria/FeedlotCampoPage';
import PotreroNuevoPage from './pages/pecuaria/PotreroNuevoPage';
import MovimientoMultiplePage from './pages/pecuaria/MovimientoMultiplePage';
import EventoPage from './pages/pecuaria/EventoPage';
import PastoPage from './pages/pecuaria/PastoPage';
import LluviaPage from './pages/pecuaria/LluviaPage';
import ProcesoPage from './pages/pecuaria/ProcesoPage';
import { RedirigirOperaciones } from './pages/pecuaria/OperacionesPage';
import ProcesosPage from './pages/pecuaria/ProcesosPage';
import OperacionPage from './pages/pecuaria/OperacionPage';
import ProcesoEtapaPage from './pages/pecuaria/ProcesoEtapaPage';
import NuevoProcesoPage from './pages/pecuaria/NuevoProcesoPage';
import PotrerosPage from './pages/pecuaria/PotrerosPage';
import TareasPage from './pages/pecuaria/TareasPage';
import InicioPage from './pages/pecuaria/InicioPage';
import { RedirigirA, RedirigirPecuaria } from './pages/pecuaria/comun';

// No hay página de registro: los usuarios los crea un administrador.
// Marco pone las barras y el panel (docs/DECISIONES.md §11).
export default function App() {
  return (
    <TemaProvider>
      <AuthProvider>
        <EstanciaProvider>
          <RazaProvider>
            <BrowserRouter>
              <AvisosApp />
              <Routes>
                <Route element={<Marco />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/login" element={<LoginPage />} />

                  {/* Cualquier usuario con sesión */}
                  <Route element={<ProtectedRoute />}>
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/cambiar-password" element={<CambiarPasswordPage />} />
                  </Route>

                  {/* Cada grupo pide su permiso (el mismo que la API; docs/DECISIONES.md §11). */}
                  <Route element={<ProtectedRoute permiso="pecuaria:VER" />}>
                    <Route path="/pecuaria" element={<RedirigirPecuaria />} />
                    <Route path="/pecuaria/potreros" element={<PotrerosPage />} />
                    <Route path="/pecuaria/historial" element={<RegistroPage />} />
                    {/* El detalle de una fila de Historial (fase 4 del diseño, 02/12). */}
                    <Route path="/pecuaria/historial/operacion/:id" element={<HistorialDetallePage />} />
                    <Route path="/pecuaria/historial/carga/:grupoId" element={<HistorialDetallePage />} />
                    {/* "Registro" pasó a llamarse "Historial" (25/11): la dirección vieja sigue andando. */}
                    <Route path="/pecuaria/registro" element={<RedirigirA ruta="/pecuaria/historial" />} />
                    {/* Operaciones (11/12) ya no está en la barra de abajo: las abiertas van en Inicio y
                        la lista es una pestaña de Historial. La dirección vieja redirige. */}
                    <Route path="/pecuaria/operaciones" element={<RedirigirOperaciones />} />
                    <Route path="/pecuaria/operaciones/:id" element={<OperacionPage />} />
                    {/* La dirección vieja (antes de las pestañas, 20/11) sigue andando. */}
                    <Route path="/pecuaria/movimientos" element={<RedirigirA ruta="/pecuaria/historial" />} />
                    <Route path="/pecuaria/potreros/:id" element={<PotreroPage />} />
                    <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
                    {/* La ficha de un proceso: el capataz la mira (desde la ficha del potrero o del lote). */}
                    <Route path="/pecuaria/procesos/:id" element={<ProcesoPage />} />
                  </Route>
                  {/* Procesos (11/12): su propia página, para quien los ve. */}
                  <Route element={<ProtectedRoute permiso="pecuaria-procesos:VER" />}>
                    <Route path="/pecuaria/procesos" element={<ProcesosPage />} />
                  </Route>
                  {/* Inicio (11/12): las pestañas Objetivos (tareas:VER) y Resumen
                      (pecuaria-resumen:VER), según lo que tenga. El Resumen es su pestaña. */}
                  <Route element={<ProtectedRoute permiso={['tareas:VER', 'pecuaria-resumen:VER']} />}>
                    <Route path="/pecuaria/inicio" element={<InicioPage />} />
                    <Route path="/pecuaria/resumen" element={<RedirigirA ruta="/pecuaria/inicio" agregar={{ ver: 'resumen' }} />} />
                  </Route>
                  <Route element={<ProtectedRoute permiso="tareas:VER" />}>
                    <Route path="/pecuaria/tareas" element={<TareasPage />} />
                  </Route>
                  <Route element={<ProtectedRoute permiso="pecuaria:CREAR" />}>
                    <Route path="/pecuaria/mover" element={<MoverPage />} />
                    <Route path="/pecuaria/registrar" element={<RegistrarPage />} />
                    <Route path="/pecuaria/mover-entre-campos" element={<MoverEntreCamposPage />} />
                    <Route path="/pecuaria/al-feedlot" element={<FeedlotCampoPage />} />
                    <Route path="/pecuaria/sacar-a-campo" element={<FeedlotCampoPage />} />
                    <Route path="/pecuaria/movimiento-multiple" element={<MovimientoMultiplePage />} />
                    {/* Eventos (pesada, vacuna...): el camino de 4 pasos. */}
                    <Route path="/pecuaria/eventos/nuevo" element={<EventoPage />} />
                    <Route path="/pecuaria/pasto/nuevo" element={<PastoPage />} />
                    <Route path="/pecuaria/lluvia/nueva" element={<LluviaPage />} />
                    {/* Empezar procesos y cargar sus pasos: además, pecuaria-procesos:CREAR (11/12; el capataz no). */}
                    <Route element={<ProtectedRoute permiso="pecuaria-procesos:CREAR" />}>
                      <Route path="/pecuaria/procesos/nuevo" element={<NuevoProcesoPage />} />
                      <Route path="/pecuaria/procesos/:id/etapa/:etapa" element={<ProcesoEtapaPage />} />
                      {/* Otra tanda que entra al servicio (fase 6): la misma pantalla de empezar. */}
                      <Route path="/pecuaria/procesos/:id/tanda" element={<NuevoProcesoPage />} />
                    </Route>
                  </Route>
                  <Route element={<ProtectedRoute permiso="pecuaria:EDITAR" />}>
                    <Route path="/pecuaria/importar" element={<ImportarPlanillaPage />} />
                    <Route path="/pecuaria/configuracion" element={<ConfiguracionPecuariaPage />} />
                    {/* Agregar un potrero a una estancia (07/12): es configurar, no lo hace el capataz (09/12). */}
                    <Route path="/pecuaria/potreros/nuevo" element={<PotreroNuevoPage />} />
                  </Route>
                  <Route element={<ProtectedRoute permiso="usuarios:VER" />}>
                    <Route path="/users" element={<UsersPage />} />
                  </Route>
                  <Route element={<ProtectedRoute permiso="roles:VER" />}>
                    <Route path="/roles" element={<RolesPage />} />
                  </Route>
                  {/* Las anulaciones y reversiones de todos (11/12): solo el superadmin. */}
                  <Route element={<ProtectedRoute permiso={SOLO_SUPERADMIN} />}>
                    <Route path="/avisos" element={<AvisosPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </RazaProvider>
        </EstanciaProvider>
      </AuthProvider>
    </TemaProvider>
  );
}
