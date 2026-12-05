import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getOpcionesCategoria } from '../api/pecuaria';
import { razasConocidas, razaSegunLista, razaValida, setRazasConocidas } from '../components/razas';
import { AuthContext } from './AuthContext';

// El filtro de raza de toda la app (04/12, pedido de Diego): Todos (null),
// General ('GENERAL') o Raza (hoy 'WAGYU'; con más de una raza, 'RAZA' o una
// suelta). Como la estancia, vale en todas las pantallas que muestran ganado.
// Lo cambian el botón de la barra de arriba y la tarjeta partida del Resumen:
// los dos leen de acá, así que siempre dicen lo mismo.
//
// 05/12: por defecto Todos. Lo elegido se mantiene mientras se navega (y si
// se recarga la página), pero al abrir la app de nuevo vuelve a Todos
// (sessionStorage). La lista de razas sale del servidor.
const CLAVE = 'sapsa.raza';

function leerGuardada() {
  try {
    return razaValida(sessionStorage.getItem(CLAVE));
  } catch {
    return null;
  }
}

function guardar(valor) {
  try {
    if (valor) sessionStorage.setItem(CLAVE, valor);
    else sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: vuelve a Todos al recargar.
  }
}

const RazaContext = createContext(null);

export function RazaProvider({ children }) {
  // Sin AuthProvider (tests de una pantalla suelta): sin usuario, la lista de hoy.
  const user = useContext(AuthContext)?.user;
  const [raza, setEstado] = useState(leerGuardada);
  const [razas, setRazas] = useState(razasConocidas);

  // La lista de razas, de los datos (Configuración → Categorías).
  useEffect(() => {
    if (!user) return undefined;
    let vivo = true;
    getOpcionesCategoria()
      .then(({ data }) => {
        if (!vivo || !data?.razas?.length) return;
        setRazasConocidas(data.razas);
        setRazas(data.razas);
        setEstado((actual) => {
          const acomodada = razaSegunLista(actual, data.razas);
          if (acomodada !== actual) guardar(acomodada);
          return acomodada;
        });
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [user]);

  const value = useMemo(() => {
    function setRaza(valor) {
      const nueva = razaValida(valor);
      setEstado(nueva);
      guardar(nueva);
    }
    return { raza, setRaza, razas };
  }, [raza, razas]);
  return <RazaContext.Provider value={value}>{children}</RazaContext.Provider>;
}

// Fuera del proveedor (tests de un componente suelto): Todos, sin poder cambiar.
const SIN_PROVEEDOR = { raza: null, setRaza: () => {}, razas: null };

export function useRaza() {
  return useContext(RazaContext) ?? SIN_PROVEEDOR;
}
