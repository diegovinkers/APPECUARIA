// Íconos de línea (estilo Tabler, MIT), dibujados a mano para no sumar una
// librería. Heredan el color del texto.
const TRAZOS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  cerrar: 'M18 6 6 18M6 6l12 12',
  mas: 'M12 5v14M5 12h14',
  derecha: 'm9 6 6 6-6 6',
  izquierda: 'm15 6-6 6 6 6',
  atras: 'M5 12h14M5 12l6 6M5 12l6-6',
  abajo: 'm6 9 6 6 6-6',
  achicar: 'm11 7-5 5 5 5M17 7l-5 5 5 5',
  agrandar: 'm7 7 5 5-5 5M13 7l5 5-5 5',
  resumen:
    'M3 13a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM15 9a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM9 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z',
  potreros: 'M4 21V7l2-3 2 3v14M16 21V7l2-3 2 3v14M8 9h8M8 15h8',
  movimientos: 'M7 10h14l-4-4M17 14H3l4 4',
  registro: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1M9 8h6M9 12h6M9 16h4',
  // Un corral (feedlot, 07/12): la cerca.
  feedlot: 'M3 9h18M3 15h18M5 5v14M12 5v14M19 5v14',
  traslado: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  multiple: 'M4 6h12l-3-3M20 12H8l3 3M4 18h12l-3-3',
  pecuaria: 'M12 10a6 6 0 0 0-6-6H3v2a6 6 0 0 0 6 6h3M12 14a6 6 0 0 1 6-6h3v1a6 6 0 0 1-6 6h-3M12 20V10',
  parcelas: 'M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3zM9 4v13M15 7v13',
  importar: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 9l5-5 5 5M12 4v12',
  configuracion: 'M4 6h8M16 6h4M14 4v4M4 12h2M10 12h10M8 10v4M4 18h11M19 18h1M17 16v4',
  usuarios:
    'M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85',
  roles: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7zM9 12l2 2 4-4',
  perfil: 'M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2',
  salir: 'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3M18 15l3-3',
  entrada: 'M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M21 12H8l3-3M11 15l-3-3',
  categoria:
    'M6.5 7.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0M3 6v5.17a2 2 0 0 0 .59 1.42l7.71 7.71a2.41 2.41 0 0 0 3.41 0l5.59-5.59a2.41 2.41 0 0 0 0-3.41l-7.71-7.71A2 2 0 0 0 11.17 3H6a3 3 0 0 0-3 3',
  correccion: 'M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16v4M13.5 6.5l4 4',
  buscar: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M21 21l-6-6',
  // El embudo de los filtros (06/12, la flechita del borde).
  filtro: 'M4 5h16l-6 7.5V18l-4 2v-7.5z',
  // Eventos (20/11).
  eventos:
    'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2 2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2M9 14l2 2 4-4',
  pesada: 'M7 20h10M6 6l6-1 6 1M12 3v17M9 12 6 6l-3 6a3 3 0 0 0 6 0M21 12l-3-6-3 6a3 3 0 0 0 6 0',
  recuento: 'M5 9h14M5 15h14M11 4 7 20M17 4l-4 16',
  destete: 'M10 3h4M12 3v2M9 7h6l1 3v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9zM8 13h8',
  vacuna: 'M17 3l4 4M19 5l-4.5 4.5M11.5 6.5l6 6M16.5 11.5 10 18H6v-4l6.5-6.5M7.5 12.5 9 14M10.5 9.5 12 11M3 21l3-3',
  // Los eventos que no tenían ícono (fase 5 del diseño, 02/12): mismo trazo.
  ecografia: 'M3 5h18v11H3zM8 20h8M12 16v4M6 11h2l2-3 2 6 2-3h4',
  aborto: 'M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11zM9 14h6',
  finServicio: 'M5 21V4M5 4h11l-2 4 2 4H5',
  caravana: 'M8 3h8l2 5v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8zM10.5 7.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M9 14h6M9 17h4',
  castracion: 'M4 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M4 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9.1 8.5 20 18M9.1 15.5 20 6',
  alimentacion: 'M3 10h18l-2 7H5zM7 17v3M17 17v3M8 7l1-3M12 7V3M16 7l-1-3',
  entore: 'M4 5c0 3 2 5 4 5M20 5c0 3-2 5-4 5M8 10h8v5a4 4 0 0 1-8 0zM10 13.5h.01M14 13.5h.01M11 17h2',
  inseminacion: 'M18 3l3 3M19.5 4.5 13 11M11 9l4 4M14 12l-7.5 7.5a2.12 2.12 0 0 1-3-3L11 9',
  embriones: 'M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M8.5 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0M11.5 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  tratamiento: 'M4 7h16v12H4zM9 7V5h6v2M12 10v6M9 13h6',
  check: 'M5 12l5 5L20 7',
  // Avisos al superadmin (11/12): una campana.
  campana: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9M10 20a2 2 0 0 0 4 0',
  // Objetivos y tareas (06/12): una tablilla con un tilde.
  tareas: 'M9 3h6v3H9zM8 4.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1h-2M9 14l2 2 4-4',
  // Pasto de los potreros (26/11): unas matas de pasto sobre el suelo.
  lluvia: 'M7 16a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a3.5 3.5 0 0 1 0 7M8 19l-1 2M12 19l-1 2M16 19l-1 2',
  pasto: 'M3 20h18M6 20c0-4-1-7-3-9M8 20c0-5 1-9 4-12M12 20c0-6 1-10 0-14M16 20c0-4 1-7 4-9M14 20c1-5 3-8 6-10',
  // Procesos (23/11): un ciclo.
  procesos: 'M20 12a8 8 0 0 1-13.7 5.7M4 12a8 8 0 0 1 13.7-5.7M18 3v3.5h-3.5M6 21v-3.5h3.5',
  // Tema claro / oscuro (24/11), en la barra de arriba del celular.
  sol: 'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M3 12h1M20 12h1M12 3v1M12 20v1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7',
  luna: 'M12 3h.39a7.5 7.5 0 0 0 7.92 12.45A9 9 0 1 1 12 3z',
  // Mostrar / ocultar la contraseña (21/11).
  // Historial (25/11): revertir un movimiento y anular un evento, sin la palabra.
  deshacer: 'M9 14l-4-4 4-4M5 10h11a4 4 0 1 1 0 8h-1',
  anular: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M5.7 5.7l12.6 12.6',
  ojo: 'M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M21 12c-2.4 4-5.4 6-9 6s-6.6-2-9-6c2.4-4 5.4-6 9-6s6.6 2 9 6',
  // Tirar para actualizar (27/11): una flecha en círculo.
  actualizar: 'M19.9 13a8 8 0 1 1-2.2-6.9M20 4v5h-5',
  // El asistente (27/11): globo de chat con cara, y el avión de papel de enviar.
  asistente: 'M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9.5 9h.01M14.5 9h.01M9.5 13a3.5 3.5 0 0 0 5 0',
  // La voz del asistente (30/11): las rayitas (modo voz), el parlante y parar.
  ondas: 'M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4',
  parlante: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  parar: 'M7 7h10v10H7z',
  // Borrar una conversación del asistente (30/11).
  papelera: 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3',
  enviar: 'M10 14 21 3M21 3l-6.5 18a.55.55 0 0 1-1 0L10 14l-7-3.5a.55.55 0 0 1 0-1z',
  ojoTachado:
    'M10.59 10.59a2 2 0 0 0 2.83 2.83M16.68 16.67A8.7 8.7 0 0 1 12 18c-3.6 0-6.6-2-9-6 1.27-2.12 2.71-3.68 4.32-4.67M10.18 6.18A9 9 0 0 1 12 6c3.6 0 6.6 2 9 6-.67 1.11-1.38 2.07-2.14 2.87M3 3l18 18',
};

// grosor: el ancho del trazo (por defecto 1,8; más fino donde el ícono va chico).
export default function Icono({ nombre, className = 'h-5 w-5', grosor = 1.8 }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={grosor} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" data-icono={nombre}>
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
