import { createContext, useContext, useMemo, useState } from 'react';
import { razaValida } from '../components/razas';

// El filtro de raza de toda la app (04/12, pedido de Diego): Todo (null),
// General ('GENERAL') o Raza ('WAGYU'). Como la estancia, vale en todas las
// pantallas que muestran ganado (Resumen, Potreros, la ficha del potrero e
// Historial) y se recuerda en este celular. Lo cambian el botón T / G / R de
// la barra de arriba y la tarjeta partida del Resumen: los dos leen de acá,
// así que siempre dicen lo mismo.
const CLAVE = 'sapsa.raza';

function leerGuardada() {
  try {
    return razaValida(localStorage.getItem(CLAVE));
  } catch {
    return null;
  }
}

const RazaContext = createContext(null);

export function RazaProvider({ children }) {
  const [raza, setEstado] = useState(leerGuardada);

  const value = useMemo(() => {
    function setRaza(valor) {
      const nueva = razaValida(valor);
      setEstado(nueva);
      try {
        if (nueva) localStorage.setItem(CLAVE, nueva);
        else localStorage.removeItem(CLAVE);
      } catch {
        // Sin almacenamiento: vuelve a Todo la próxima vez.
      }
    }
    return { raza, setRaza };
  }, [raza]);
  return <RazaContext.Provider value={value}>{children}</RazaContext.Provider>;
}

// Fuera del proveedor (tests de un componente suelto): Todo, sin poder cambiar.
const SIN_PROVEEDOR = { raza: null, setRaza: () => {} };

export function useRaza() {
  return useContext(RazaContext) ?? SIN_PROVEEDOR;
}
