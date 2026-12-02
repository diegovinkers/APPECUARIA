-- CreateEnum
CREATE TYPE "GrupoManejo" AS ENUM ('VIENTRES', 'ENGORDE_HEMBRAS', 'RECRIA', 'DESTETADOS', 'ENGORDE_MACHOS', 'TOROS');

-- AlterEnum
ALTER TYPE "FuenteNacimiento" ADD VALUE 'ANOTADO';

-- AlterTable
ALTER TABLE "categoria" ADD COLUMN     "grupo_manejo" "GrupoManejo",
ADD COLUMN     "linea_dicose" VARCHAR(30);

-- Partidas, fase 2: el grupo de manejo y la línea de DICOSE de arranque de lo
-- ya cargado, por el nombre de la categoría (sin tildes, mayúsculas ni
-- "Wagyu"). Es la misma regla que grupoDeManejo (mezcla.js) y
-- lineaDicosePorNombre (dicose.js), que usan las categorías nuevas. Después
-- cada una se cambia en Configuración.
WITH c AS (
  SELECT id, btrim(regexp_replace(regexp_replace(lower(translate(nombre, 'ÁÉÍÓÚáéíóúÑñ', 'AEIOUaeiouNn')), '\mwagyu\M', ' ', 'g'), '\s+', ' ', 'g')) AS n
  FROM "categoria"
)
UPDATE "categoria" k SET
  "grupo_manejo" = (CASE
    WHEN c.n IN ('vacas', 'vacas de cria', 'vacas cut', 'vaquillonas 1-2', 'vaquillonas +2', 'terneros/as') THEN 'VIENTRES'
    WHEN c.n IN ('vacas invernar', 'vaquillonas 1-2 invernar', 'vaquillonas +2 invernar') THEN 'ENGORDE_HEMBRAS'
    WHEN c.n = 'vaquillonas' THEN 'RECRIA'
    WHEN c.n IN ('terneros', 'terneras') THEN 'DESTETADOS'
    WHEN c.n = 'novillos' OR c.n LIKE 'novillos %' THEN 'ENGORDE_MACHOS'
    WHEN c.n = 'toros' OR c.n LIKE 'toros %' THEN 'TOROS'
  END)::"GrupoManejo",
  "linea_dicose" = CASE
    WHEN c.n LIKE 'toros%' OR c.n = 'toro' THEN 'TOROS'
    WHEN c.n ~ '^vacas (invernar|de invernada)' THEN 'VACAS_INVERNADA'
    WHEN c.n = 'vacas' OR c.n ~ '^vacas (de cria|cut|paridas)' THEN 'VACAS_CRIA'
    WHEN c.n LIKE 'novillos%' AND c.n ~ '\+ ?3' THEN 'NOVILLOS_MAS_3'
    WHEN c.n LIKE 'novillos%' AND c.n ~ '2-3' THEN 'NOVILLOS_2_3'
    WHEN c.n LIKE 'novillos%' AND c.n ~ '1-2' THEN 'NOVILLOS_1_2'
    WHEN c.n LIKE 'vaquillonas%' AND c.n ~ '\+ ?2' THEN 'VAQUILLONAS_MAS_2'
    WHEN c.n LIKE 'vaquillonas%' AND c.n ~ '1-2' THEN 'VAQUILLONAS_1_2'
    WHEN c.n ~ '^terneros( chicos)?$' THEN 'TERNEROS'
    WHEN c.n ~ '^terneras( chicas)?$' THEN 'TERNERAS'
  END
FROM c
WHERE c.id = k.id;
