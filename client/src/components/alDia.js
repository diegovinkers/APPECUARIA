// Datos al día (bloque 8 de la noche del 12/12): los textos de cada celda.
// Lo que no se anota hace tres semanas o más (el servidor lo marca
// `atrasado`) va en gris: sin rojo, sin castigo.
import { formatFecha } from './pecuaria';

const ddmm = (iso) => formatFecha(iso).slice(0, 5);

// Hace cuántos días se anotó: "Hoy", "Ayer", "Hace 5 días", "Hace 3 semanas".
export function textoHace(dias) {
  if (dias == null) return 'Sin anotar';
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Ayer';
  if (dias < 14) return `Hace ${dias} días`;
  return `Hace ${Math.floor(dias / 7)} semanas`;
}

// Las tres celdas de una estancia: { principal, debajo, atrasado }.
export function celdasDeEstancia({ pasto, lluvia, recuento }) {
  return {
    pasto: {
      principal: `${pasto.semana} de ${pasto.potreros}`,
      debajo: pasto.atrasado ? textoHace(pasto.dias) : `${pasto.mes} en el mes`,
      atrasado: pasto.atrasado,
    },
    lluvia: {
      principal: textoHace(lluvia.dias),
      debajo: lluvia.ultima ? ddmm(lluvia.ultima) : '',
      atrasado: lluvia.atrasado,
    },
    recuento: {
      principal: recuento.lotes ? `${recuento.contados} de ${recuento.lotes}` : 'Sin lotes',
      debajo: recuento.atrasado ? textoHace(recuento.dias) : 'lotes',
      atrasado: recuento.atrasado,
    },
  };
}

// "Semana del 07/12 al 13/12".
export const textoSemana = (semana) => (semana ? `Semana del ${ddmm(semana.desde)} al ${ddmm(semana.hasta)}` : '');
