-- CreateEnum
CREATE TYPE "Raza" AS ENUM ('GENERAL', 'WAGYU');

-- AlterTable
ALTER TABLE "categoria" ADD COLUMN     "raza" "Raza" NOT NULL DEFAULT 'GENERAL';

-- La raza de lo ya cargado, por el nombre: las que dicen "Wagyu" (sin
-- mayúsculas) son Wagyu; el resto queda General. Es la misma regla que
-- razaPorNombre (razas.js), que usan las categorías nuevas.
UPDATE "categoria" SET "raza" = 'WAGYU' WHERE lower("nombre") ~ '\mwagyu\M';
