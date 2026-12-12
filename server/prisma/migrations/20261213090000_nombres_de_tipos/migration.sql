-- Un solo nombre para cada cosa (cambios de la noche del 12/12, bloque 6):
-- la venta y el nacimiento se llaman igual en el "+", en el formulario y en
-- el Historial. Solo si el nombre sigue siendo el de fábrica: si el jefe lo
-- cambió en Configuración, queda el suyo. No borra nada.
UPDATE "tipo_movimiento" SET "nombre" = 'Venta' WHERE "clave" = 'VENTA' AND "nombre" = 'Venta o faena';
UPDATE "tipo_movimiento" SET "nombre" = 'Nacimiento' WHERE "clave" = 'NACIMIENTO' AND "nombre" = 'Nacimiento / parto';
