import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { veInicioDoble } from '../navegacion/menu';

// Vistas por rol (06/12): quien ve el Resumen (lo del dueño) y Tareas (lo del
// capataz), el encargado, los tiene en "Inicio" con estas dos pestañas.
function useUsuario() {
  try {
    return useAuth().user;
  } catch {
    return null; // una pantalla suelta en un test, sin sesión
  }
}

export default function PestanasInicio({ actual }) {
  const user = useUsuario();
  if (!veInicioDoble(user)) return null;
  const pestana = (clave, texto, ruta) => (
    <Link
      to={ruta}
      aria-current={actual === clave ? 'page' : undefined}
      className={`flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium ${
        actual === clave ? 'bg-superficie text-suelo-900 shadow-sm' : 'text-suelo-600 hover:text-suelo-900'
      }`}
    >
      {texto}
    </Link>
  );
  return (
    <nav aria-label="Inicio" className="mb-3 flex gap-1 rounded-lg bg-suelo-100 p-1 sm:max-w-xs" data-testid="pestanas-inicio">
      {pestana('resumen', 'Resumen', '/pecuaria/resumen')}
      {pestana('tareas', 'Tareas', '/pecuaria/tareas')}
    </nav>
  );
}
