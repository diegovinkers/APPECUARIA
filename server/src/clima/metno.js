// MET Norway, Locationforecast 2.0 (https://api.met.no/weatherapi/locationforecast/2.0/documentation).
// Gratis también para empresas, con sus condiciones (https://api.met.no/doc/TermsOfService):
// - un User-Agent que diga qué app es y un contacto (CLIMA_USER_AGENT, nunca en el código);
// - coordenadas con 4 decimales como mucho;
// - pocas consultas (acá, una por día y estancia);
// - dar crédito a la fuente (CC BY 4.0): "Datos del clima: MET Norway" en Configuración.
const URL_BASE = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const ZONA = 'America/Montevideo';
const ESPERA_MS = 20_000;

// 4 decimales (~11 m): lo que piden; más no sirve y les rompe el caché.
const cuatro = (n) => Number(Number(n).toFixed(4));

export const urlPronostico = (latitud, longitud) => `${URL_BASE}?lat=${cuatro(latitud)}&lon=${cuatro(longitud)}`;

// El día (AAAA-MM-DD) de Montevideo en que cae una hora UTC.
export const diaEnMontevideo = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: ZONA });

// Pide el pronóstico. Tira un error con un mensaje corto si algo sale mal
// (el que llama lo anota y sigue: sin dato, se pregunta todos los días).
export async function pedirPronostico({ latitud, longitud, userAgent, fetch = globalThis.fetch }) {
  if (!userAgent) throw new Error('Falta CLIMA_USER_AGENT');
  const respuesta = await fetch(urlPronostico(latitud, longitud), {
    headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!respuesta.ok) throw new Error(`MET Norway contestó ${respuesta.status}`);
  return respuesta.json();
}

// Los milímetros previstos para un día de Montevideo: la suma de las horas de
// ese día que trae el pronóstico. Donde hay dato de una hora, ese; más
// adelante el pronóstico viene de a 6 horas y se cuenta la parte del bloque
// que cae en el día. horas: cuántas horas del día quedaron cubiertas (si se
// pidió a media mañana, las de la madrugada ya no vienen).
export function lluviaDelDia(pronostico, fecha) {
  const serie = pronostico?.properties?.timeseries;
  if (!Array.isArray(serie)) throw new Error('El pronóstico no trae la serie de horas');
  const cubiertas = new Set();
  let mm = 0;
  for (const punto of serie) {
    const inicio = new Date(punto.time).getTime();
    if (Number.isNaN(inicio)) continue;
    const una = punto.data?.next_1_hours?.details?.precipitation_amount;
    const seis = punto.data?.next_6_hours?.details?.precipitation_amount;
    const [bloque, valor] = una != null ? [1, una] : seis != null ? [6, seis] : [0, null];
    if (!bloque) continue;
    let enElDia = 0;
    for (let h = 0; h < bloque; h++) {
      const hora = inicio + h * 3_600_000;
      if (cubiertas.has(hora) || diaEnMontevideo(hora) !== fecha) continue;
      cubiertas.add(hora);
      enElDia++;
    }
    mm += (Number(valor) * enElDia) / bloque;
  }
  return { mm: Math.round(mm * 10) / 10, horas: cubiertas.size };
}
