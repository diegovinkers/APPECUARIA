-- Nombres de lote sin potrero (diseño 2026-12-01-nombres-de-lote-y-ficha):
-- lo ya cargado pasa a "Lote N" (raíces numeradas en el orden en que se
-- crearon) y "Lote N-a", "Lote N-b"… (las partes, con el número de su raíz y
-- la letra en el orden en que se crearon dentro de la familia). El nombre de
-- antes queda en nombre_anterior. Solo toca lo que todavía no se renombró.
--
-- Todo va en un solo bloque (DO): Prisma corre cada sentencia del archivo por
-- separado, así que si una fallaba, las de antes quedaban hechas (se probó con
-- una copia de producción: los lotes quedaban con el nombre provisorio). Un
-- bloque es una sola sentencia: si algo falla, no cambia nada.
DO $migracion$
BEGIN
  -- 1. Las raíces: el número por orden de creación.
  UPDATE "lote" AS l SET "numero" = r.n
  FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "id") AS n FROM "lote" WHERE "raiz_id" IS NULL) AS r
  WHERE l."id" = r."id" AND l."nombre_anterior" IS NULL;

  -- 2. Las partes: el número de su raíz.
  UPDATE "lote" AS p SET "numero" = raiz."numero"
  FROM "lote" AS raiz
  WHERE p."raiz_id" = raiz."id" AND p."nombre_anterior" IS NULL;

  -- 3. Los nombres, en dos pasadas: el nombre es único por estancia y se
  -- controla fila por fila, así que si uno ya se llamaba "Lote 5" a mano, el
  -- que pasa a "Lote 5" chocaría con él antes de que lo renombren. Primero
  -- todos a un nombre provisorio (y el de antes guardado), después el final.
  UPDATE "lote" SET "nombre_anterior" = "nombre", "nombre" = '¤' || "id"
  WHERE "nombre_anterior" IS NULL;

  -- Las partes: la letra por orden de creación.
  UPDATE "lote" AS l SET
    "nombre" = CASE
      WHEN l."raiz_id" IS NULL THEN 'Lote ' || l."numero"
      ELSE 'Lote ' || l."numero" || '-' || (CASE WHEN x.n <= 26 THEN chr(96 + x.n::int) ELSE chr(96 + ((x.n - 1) / 26)::int) || chr(97 + ((x.n - 1) % 26)::int) END)
    END
  FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "raiz_id" ORDER BY "id") AS n FROM "lote") AS x
  WHERE l."id" = x."id" AND l."nombre" = '¤' || l."id";

  -- 4. Los lotes nuevos siguen después del número más alto.
  PERFORM setval(pg_get_serial_sequence('"lote"', 'numero'), GREATEST((SELECT COALESCE(MAX("numero"), 0) FROM "lote"), 1), (SELECT COUNT(*) > 0 FROM "lote"));
END
$migracion$;
