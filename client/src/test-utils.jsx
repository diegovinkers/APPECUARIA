// Ayudas para los tests del front.
import { DestinoFiltros, PanelFiltrosProvider } from './components/PanelFiltros';

// El texto de un elemento como se ve en la compu con la tabla ancha: sin lo
// que solo aparece en el celular (las segundas líneas con clase md:hidden) ni
// lo que solo aparece si la tabla es angosta (@min-[62rem]:hidden: la tablet,
// o la compu con los filtros abiertos).
export function textoCompu(el) {
  const copia = el.cloneNode(true);
  for (const e of copia.querySelectorAll('[class*="md:hidden"], [class*="@min-[62rem]:hidden"]')) e.remove();
  return copia.textContent;
}

// El texto como se ve en el celular: sin lo que solo aparece de la tablet
// para arriba ("hidden md:..." o "hidden @min-[62rem]:...").
export function textoCelular(el) {
  const copia = el.cloneNode(true);
  for (const e of copia.querySelectorAll('[class*="md:"], [class*="@min-[62rem]:"]')) {
    if (/(^|\s)hidden(\s|$)/.test(e.getAttribute('class') ?? '')) e.remove();
  }
  return copia.textContent;
}

// Para probar una pantalla con filtros: el panel donde se dibujan.
export function ConPanel({ children }) {
  return (
    <PanelFiltrosProvider>
      <DestinoFiltros />
      {children}
    </PanelFiltrosProvider>
  );
}
