-- AlterTable
ALTER TABLE "asistente_conversacion" ADD COLUMN     "titulo" VARCHAR(80);

-- Las conversaciones que ya existen: el título es su primera pregunta (recortada).
UPDATE "asistente_conversacion" c
SET "titulo" = left((
  SELECT q."pregunta" FROM "asistente_consulta" q
  WHERE q."conversacion_id" = c."id" AND q."pregunta" IS NOT NULL
  ORDER BY q."id" LIMIT 1
), 60)
WHERE c."titulo" IS NULL;
