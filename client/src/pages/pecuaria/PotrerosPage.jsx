import { useEstancia } from '../../context/EstanciaContext';
import usePotreros from '../../hooks/usePotreros';
import { ErrorList } from '../../components/ui';
import PotrerosLista, { EsqueletoPotreros } from '../../components/PotrerosLista';
import CorralesLista from '../../components/CorralesLista';
import { PantallaTabla, SinEstancia } from './comun';
import usePuede from '../../hooks/usePuede';

// Los potreros de la estancia con su uso, cabezas, lotes y carga, con filtros.
// Con "Todas las estancias", los de todas, cada uno con la sigla de su
// estancia (pedido de Diego, 19/11). Tocar un potrero abre su ficha. La
// pantalla no scrollea: solo la tabla.
// Sin título ni estancia arriba (pedido de Diego, 24/11): la estancia ya está
// en la barra de arriba y la pantalla, marcada en la de abajo. Tampoco está
// "+ Corral". Abajo de la tabla (cerca del pulgar), el buscador y el botón
// de los filtros (PotrerosLista).
// En un feedlot (o "Todos los feedlots"), la tabla de Corrales (25/11): días
// de encierre, peso de hoy, ganancia diaria y cm de comedero, sin hectáreas.
export default function PotrerosPage() {
  const { campoId, todas, grupo, esFeedlot } = useEstancia();
  // Con la Manga primera de cada estancia, si tiene animales (operaciones, fase 4).
  const { potreros, errors } = usePotreros(campoId, todas, grupo, { conManga: !esFeedlot });
  // Agregar un potrero (07/12): el + al lado de los filtros, para quien
  // configura (09/12: el capataz registra, pero no crea potreros).
  const puedo = usePuede();
  const agregar = puedo('pecuaria:EDITAR') ? '/pecuaria/potreros/nuevo' : null;

  return (
    <PantallaTabla>
      <ErrorList errors={errors} />
      {!campoId && !todas && <SinEstancia />}
      {(campoId || todas) && !potreros && !errors.length && <EsqueletoPotreros />}
      {potreros && (esFeedlot ? <CorralesLista potreros={potreros} todas={todas} /> : <PotrerosLista potreros={potreros} todas={todas} agregar={agregar} />)}
    </PantallaTabla>
  );
}
