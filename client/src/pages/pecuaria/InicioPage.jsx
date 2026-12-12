import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { puede } from '../../navegacion/menu';
import MangaAbierta from '../../components/MangaAbierta';
import ResumenPage from './ResumenPage';
import { VistaTareas } from './TareasPage';

// Las pestañas del Inicio, según los permisos: Resumen (pecuaria-resumen:VER)
// primero y Objetivos (tareas:VER) después (noche del 12/12).
export function pestanasDeInicio(user) {
  return [puede(user, 'pecuaria-resumen:VER') && 'resumen', puede(user, 'tareas:VER') && 'objetivos'].filter(Boolean);
}

const TEXTO = { objetivos: 'Objetivos', resumen: 'Resumen' };

function Pestanas({ lista, actual }) {
  if (lista.length < 2) return null;
  return (
    <nav aria-label="Inicio" className="mb-3 flex gap-1 rounded-lg bg-suelo-100 p-1 sm:max-w-xs" data-testid="pestanas-inicio">
      {lista.map((clave) => (
        <Link
          key={clave}
          to={clave === lista[0] ? '/pecuaria/inicio' : `/pecuaria/inicio?ver=${clave}`}
          replace
          aria-current={actual === clave ? 'page' : undefined}
          className={`flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium ${
            actual === clave ? 'bg-superficie text-suelo-900 shadow-sm' : 'text-suelo-600 hover:text-suelo-900'
          }`}
        >
          {TEXTO[clave]}
        </Link>
      ))}
    </nav>
  );
}

// Inicio (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §2):
// arriba, la Manga abierta de su estancia ("Manga abierta: 3 lotes, desde las
// 09:40 · Seguir"); después las pestañas que le dan sus permisos: Objetivos y
// Resumen (sin plata para quien no ve el valor: la API no la manda). Con una
// sola, sin pestañas. ?ver=resumen abre el Resumen.
export default function InicioPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const lista = pestanasDeInicio(user);
  const pedida = params.get('ver');
  const actual = lista.includes(pedida) ? pedida : lista[0];
  const arriba = (
    <>
      <MangaAbierta />
      <Pestanas lista={lista} actual={actual} />
    </>
  );
  if (actual === 'resumen') return <ResumenPage arriba={arriba} />;
  return <VistaTareas tipo="OBJETIVO" titulo="Objetivos" arriba={arriba} />;
}
