import { useAuth } from '../context/AuthContext';
import { puede, veValor } from '../navegacion/menu';

// const puedo = usePuede(); puedo('pecuaria:ANULAR') → muestra o no el botón.
// Es comodidad visual: quien controla de verdad es la API.
export default function usePuede() {
  const { user } = useAuth();
  return (requiere) => puede(user, requiere);
}

// ¿Ve el valor en USD? (navegacion/menu.js: veValor). Sin sesión a mano (un
// test de una pantalla suelta), sí.
export function useVeValor() {
  try {
    return veValor(useAuth().user);
  } catch {
    return true;
  }
}
