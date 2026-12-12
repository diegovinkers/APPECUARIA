import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { puede, veDatosAlDia } from '../../navegacion/menu';
import MangaAbierta from '../../components/MangaAbierta';
import DatosAlDia from '../../components/DatosAlDia';
import ResumenPage from './ResumenPage';
import { VistaTareas } from './TareasPage';
import { PestanasLink } from './comun';

// Las pestañas del Inicio, según los permisos: Resumen (pecuaria-resumen:VER)
// primero (noche del 12/12) y después Objetivos (tareas:VER) o, para quien
// configura Pecuaria (el jefe pecuario), Datos al día (bloque 8): ese ve los
// Objetivos en Tareas.
export function pestanasDeInicio(user) {
  const segunda = veDatosAlDia(user) ? 'datos' : puede(user, 'tareas:VER') && 'objetivos';
  return [puede(user, 'pecuaria-resumen:VER') && 'resumen', segunda].filter(Boolean);
}

const TEXTO = { objetivos: 'Objetivos', resumen: 'Resumen', datos: 'Datos al día' };

// Inicio (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §2):
// arriba, la Manga abierta de su estancia ("Manga abierta: 3 lotes, desde las
// 09:40 · Seguir"); después las pestañas que le dan sus permisos. Con una
// sola, sin pestañas. ?ver=<clave> abre la que no es la primera.
export default function InicioPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const lista = pestanasDeInicio(user);
  const pedida = params.get('ver');
  const actual = lista.includes(pedida) ? pedida : lista[0];
  const arriba = (
    <>
      <MangaAbierta />
      <PestanasLink
        etiqueta="Inicio"
        testId="pestanas-inicio"
        actual={actual}
        items={lista.map((clave) => ({ clave, texto: TEXTO[clave], to: clave === lista[0] ? '/pecuaria/inicio' : `/pecuaria/inicio?ver=${clave}` }))}
      />
    </>
  );
  if (actual === 'resumen') return <ResumenPage arriba={arriba} />;
  if (actual === 'datos') {
    return (
      <main className="w-full px-4 pb-32 pt-5 sm:pt-8 lg:px-6 lg:pb-10">
        {arriba}
        <DatosAlDia />
      </main>
    );
  }
  return <VistaTareas tipo="OBJETIVO" titulo="Objetivos" arriba={arriba} />;
}
