import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { abrirBorrador, borrarBorrador, cerrarBorrador, guardarBorrador, leerBorrador } from '../borrador';

// La persona (sin el proveedor, como en algunos tests: nadie, y no se guarda nada).
function useUsuarioId() {
  try {
    return useAuth()?.user?.id ?? null;
  } catch {
    return null;
  }
}

// Lo que hay que volver a poner en la pantalla: solo si se llegó con "Seguir"
// (state.borrador) y el borrador es de esta misma pantalla. Se lee una vez.
export function useBorradorARestaurar() {
  const usuarioId = useUsuarioId();
  const location = useLocation();
  const [inicial] = useState(() => {
    if (!location.state?.borrador) return null;
    const b = leerBorrador(usuarioId);
    return b && b.ruta === location.pathname + location.search ? b.estado : null;
  });
  return inicial;
}

// Guarda lo que se está cargando (11/12, borrador.js).
//   tipo, titulo: qué es ("Mover animales · Lote 26-07"), para el cartel.
//   estado: lo cargado (solo datos simples: texto, números, listas).
//   listo: la pantalla ya cargó lo suyo. Lo que hay en ese momento es el punto
//     de partida: se guarda recién cuando algo cambia (abrir y salir no deja borrador).
// Devuelve `inicial` (lo que hay que volver a poner, o null) y `borrar()`, que
// se llama al cancelar y al confirmar.
export default function useBorrador({ tipo, titulo, estado, listo = true }) {
  const usuarioId = useUsuarioId();
  const location = useLocation();
  const inicial = useBorradorARestaurar();
  const token = useRef(null);
  if (!token.current) token.current = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // El punto de partida (texto del estado). null = se guarda siempre (se siguió un borrador).
  const base = useRef(undefined);
  const seguido = useRef(Boolean(inicial));
  const json = JSON.stringify(estado);
  const ruta = location.pathname + location.search;

  // Mientras la pantalla está abierta, el borrador es suyo (no se pregunta).
  useEffect(() => {
    const t = token.current;
    abrirBorrador(t);
    return () => cerrarBorrador(t);
  }, []);

  useEffect(() => {
    if (!listo || usuarioId == null) return;
    if (base.current === undefined) base.current = seguido.current ? null : json;
    if (base.current !== null && json === base.current) {
      // Volvió a como arrancó: no queda nada sin terminar.
      borrarBorrador(usuarioId, token.current);
      return;
    }
    guardarBorrador(usuarioId, { ruta, tipo, titulo, estado: JSON.parse(json), guardado: Date.now(), token: token.current });
    // `estado` va como texto (json): así no se guarda en cada vuelta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, listo, usuarioId, ruta, tipo, titulo]);

  // Cancelar o confirmar: se borra, y lo próximo que quede en la pantalla
  // pasa a ser el punto de partida (si se empieza "otro igual", se vuelve a
  // guardar recién cuando se cambia algo).
  const borrar = useCallback(() => {
    base.current = undefined;
    seguido.current = false;
    borrarBorrador(usuarioId, token.current);
  }, [usuarioId]);

  return { inicial, borrar };
}
