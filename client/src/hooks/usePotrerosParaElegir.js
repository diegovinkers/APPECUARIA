import { useMemo } from 'react';
import usePotreros from './usePotreros';
import { useRaza } from '../context/RazaContext';
import { paraElegir } from '../components/razas';

// Para las pantallas que eligen potreros o lotes (el "+", Mover, Anotar
// evento, Registrar, Procesos): con el filtro de raza de arriba, solo los
// potreros de esa raza y los vacíos, con sus lotes de esa raza (04/12). Lo que
// no se ve no se toca. Mismos argumentos que usePotreros.
export default function usePotrerosParaElegir(...args) {
  const { raza } = useRaza();
  const { potreros, errors } = usePotreros(...args);
  const filtrados = useMemo(() => paraElegir(potreros, raza), [potreros, raza]);
  return { potreros: filtrados, errors };
}
