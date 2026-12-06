import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getRazas } from '../api/pecuaria';
import { razasConocidas, razaSegunLista, razaValida, setRazasConocidas } from '../components/razas';
import { useAuth } from './AuthContext';

// El filtro de raza de toda la app (04/12, pedido de Diego): Todos (null),
// General ('GENERAL') o Raza (hoy 'WAGYU'; con más de una raza, 'RAZA' o una
// suelta). Como la estancia, vale en todas las pantallas que muestran ganado.
// Lo cambian el botón de la barra de arriba y la tarjeta partida del Resumen:
// los dos leen de acá, así que siempre dicen lo mismo.
//
// 05/12 (Diego): por defecto Todos, y lo elegido se mantiene mientras dure la
// sesión iniciada (aunque se cierre y se abra la app). Al salir, o si la
// sesión venció, vuelve a Todos. La lista de razas sale del servidor.
const CLAVE = 'sapsa.raza';

function leerGuardada() {
  try {
    return razaValida(localStorage.getItem(CLAVE));
  } catch {
    return null;
  }
}

function guardar(valor) {
  try {
    if (valor) localStorage.setItem(CLAVE, valor);
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: vuelve a Todos al recargar.
  }
}

const RazaContext = createContext(null);

// La sesión, si hay AuthProvider (en un test de una pantalla suelta, no hay o
// está reemplazada): null si no se puede leer.
function useSesion() {
  try {
    return useAuth();
  } catch {
    return null;
  }
}

export function RazaProvider({ children }) {
  const auth = useSesion();
  const user = auth?.user;
  const sinSesion = auth?.loading === false && !user;
  const [raza, setEstado] = useState(leerGuardada);
  const [razas, setRazas] = useState(razasConocidas);

  // Salió (o la sesión venció): el filtro vuelve a Todos.
  useEffect(() => {
    if (!sinSesion) return;
    setEstado(null);
    guardar(null);
  }, [sinSesion]);

  // La lista de razas, de los datos (Configuración → Razas).
  const recargarRazas = useCallback(async () => {
    try {
      const { data } = await getRazas();
      if (!Array.isArray(data) || !data.length) return;
      setRazasConocidas(data);
      setRazas(data);
      setEstado((actual) => {
        const acomodada = razaSegunLista(actual, data);
        if (acomodada !== actual) guardar(acomodada);
        return acomodada;
      });
    } catch {
      // Sin la lista (servidor viejo o sin permiso): queda la de hoy.
    }
  }, []);

  useEffect(() => {
    if (user) recargarRazas();
  }, [user, recargarRazas]);

  const value = useMemo(() => {
    function setRaza(valor) {
      const nueva = razaValida(valor);
      setEstado(nueva);
      guardar(nueva);
    }
    return { raza, setRaza, razas, recargarRazas };
  }, [raza, razas, recargarRazas]);
  return <RazaContext.Provider value={value}>{children}</RazaContext.Provider>;
}

// Fuera del proveedor (tests de un componente suelto): Todos, sin poder cambiar.
const SIN_PROVEEDOR = { raza: null, setRaza: () => {}, razas: null, recargarRazas: () => {} };

export function useRaza() {
  return useContext(RazaContext) ?? SIN_PROVEEDOR;
}
