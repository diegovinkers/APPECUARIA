import { useEstanciaOpcional } from '../context/EstanciaContext';
import { useAuth } from '../context/AuthContext';
import { puede } from '../navegacion/menu';
import { direccionDe } from '../components/feedlotCampo';

// Al feedlot / Sacar a campo (07/12): const dir = useFeedlotCampo();
// dir(campoId) → 'ENTRADA' (estancia con feedlot), 'SALIDA' (feedlot con
// estancia) o null (sin pareja, o quien no registra). Las dos puntas tienen que
// estar entre las estancias del usuario. Sin proveedores (un test de una
// pantalla suelta), siempre null.
export default function useFeedlotCampo() {
  const estancia = useEstanciaOpcional();
  let registra = false;
  try {
    registra = puede(useAuth().user, 'pecuaria:CREAR');
  } catch {
    registra = false;
  }
  return (campoId) => (registra ? direccionDe(estancia?.campos, campoId) : null);
}
