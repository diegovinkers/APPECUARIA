-- Clima con MET Norway (cambios del sábado §9, 11/12/2026).
-- Coordenadas de cada estancia (los feedlots no llevan) y la lluvia prevista
-- de cada día, al lado de lo que se anota en lectura_lluvia. La lluvia
-- prevista nunca se muestra: solo decide si se hace la pregunta del clima.

-- AlterTable
ALTER TABLE "campo" ADD COLUMN     "latitud" DECIMAL(9,6),
ADD COLUMN     "longitud" DECIMAL(9,6);

-- CreateTable
CREATE TABLE "lluvia_prevista" (
    "id" SERIAL NOT NULL,
    "campo_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "mm" DECIMAL(5,1) NOT NULL,
    "horas" INTEGER NOT NULL,
    "fuente" VARCHAR(30) NOT NULL DEFAULT 'MET_NORWAY',
    "consultado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lluvia_prevista_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lluvia_prevista_campo_id_fecha_key" ON "lluvia_prevista"("campo_id", "fecha");

-- AddForeignKey
ALTER TABLE "lluvia_prevista" ADD CONSTRAINT "lluvia_prevista_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- El umbral para preguntar (supuesto: 2 mm; se edita en Configuración).
INSERT INTO "parametro" ("clave", "valor", "descripcion", "actualizado_en")
VALUES ('CLIMA_UMBRAL_MM', 2, 'Clima: si lo previsto para ayer llega a estos milímetros, se pregunta si llovió', CURRENT_TIMESTAMP)
ON CONFLICT ("clave") DO NOTHING;
