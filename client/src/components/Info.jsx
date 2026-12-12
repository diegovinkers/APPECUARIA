import { useId, useState } from 'react';

// El "ⓘ" que se abre (cambios de la noche del 12/12): en pantalla, como mucho
// una línea; lo que haga falta explicar va acá, cerrado hasta que se toca.
//   etiqueta: lo que lee el lector de pantalla ("Cómo se calcula").
// Info: el botón y, al tocarlo, el texto debajo (dentro de un párrafo).
// BotonInfo + TextoInfo: para poner el botón en un lugar (un título) y el
// texto en otro (debajo del título).

export function BotonInfo({ abierto, onClick, etiqueta = 'Más información', controla, className = '' }) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      aria-expanded={abierto}
      aria-controls={controla}
      onClick={onClick}
      className={`-my-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full align-middle text-base font-normal normal-case tracking-normal text-campo-700 hover:bg-suelo-200/70 ${className}`}
      data-testid="info"
    >
      ⓘ
    </button>
  );
}

export function TextoInfo({ id, children }) {
  return (
    <span id={id} role="note" className="mt-1 block rounded-md bg-suelo-100 px-3 py-2 text-sm font-normal normal-case tracking-normal text-suelo-800" data-testid="info-texto">
      {children}
    </span>
  );
}

export function useInfo() {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  return { abierto, id, alternar: () => setAbierto((a) => !a) };
}

export default function Info({ children, etiqueta = 'Más información', className = '' }) {
  const { abierto, id, alternar } = useInfo();
  return (
    <>
      <BotonInfo abierto={abierto} onClick={alternar} etiqueta={etiqueta} controla={id} className={className} />
      {abierto && <TextoInfo id={id}>{children}</TextoInfo>}
    </>
  );
}
