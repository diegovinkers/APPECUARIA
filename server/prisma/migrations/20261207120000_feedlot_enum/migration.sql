-- Del campo al feedlot y del feedlot al campo
-- (docs/superpowers/specs/2026-12-07-feedlot-y-campo-design.md).
-- Solo el valor nuevo del enum: PostgreSQL no deja usar un valor nuevo en la
-- misma transacción que lo crea.

-- AlterEnum
ALTER TYPE "TipoEvento" ADD VALUE 'FEEDLOT' BEFORE 'PROCESO';
