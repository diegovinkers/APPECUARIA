-- Operaciones y la Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md).
-- Solo los valores nuevos de los enums: PostgreSQL no deja usar un valor
-- nuevo en la misma transacción que lo crea, y la migración siguiente lo usa
-- en el índice único parcial de la Manga.

-- CreateEnum
CREATE TYPE "EstadoOperacion" AS ENUM ('ABIERTA', 'CERRADA');

-- AlterEnum
ALTER TYPE "TipoEvento" ADD VALUE 'SIMPLE';
ALTER TYPE "TipoEvento" ADD VALUE 'MANGA';

-- AlterEnum
ALTER TYPE "TipoPotrero" ADD VALUE 'MANGA';
