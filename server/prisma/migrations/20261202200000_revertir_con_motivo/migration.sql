-- Revertir con motivo (fase 4 de las mejoras de diseño, 02/12/2026): por qué
-- se revirtió una operación o se anuló un evento.
ALTER TABLE "evento_movimiento" ADD COLUMN "motivo" VARCHAR(255);
ALTER TABLE "evento_registro" ADD COLUMN "motivo_anulacion" VARCHAR(255);
