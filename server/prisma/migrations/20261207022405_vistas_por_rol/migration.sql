-- CreateEnum
CREATE TYPE "TipoTarea" AS ENUM ('OBJETIVO', 'TAREA');

-- CreateEnum
CREATE TYPE "EstadoTarea" AS ENUM ('PENDIENTE', 'HECHA');

-- CreateTable
CREATE TABLE "tarea" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoTarea" NOT NULL DEFAULT 'TAREA',
    "titulo" VARCHAR(120) NOT NULL,
    "campo_id" INTEGER NOT NULL,
    "potrero_id" INTEGER,
    "fecha" DATE NOT NULL,
    "estado" "EstadoTarea" NOT NULL DEFAULT 'PENDIENTE',
    "hecha_en" TIMESTAMPTZ(3),
    "hecha_por_id" INTEGER,
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tarea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tarea_campo_id_estado_fecha_idx" ON "tarea"("campo_id", "estado", "fecha");

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_potrero_id_fkey" FOREIGN KEY ("potrero_id") REFERENCES "potrero"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_hecha_por_id_fkey" FOREIGN KEY ("hecha_por_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Vistas por rol (06/12, docs/superpowers/plans/2026-12-06-vistas-por-rol.md):
-- tres módulos nuevos con solo sus acciones. El seed los crea en una base
-- vacía; acá se crean para las bases que ya andan.
INSERT INTO "modulo" ("clave", "nombre", "orden", "es_administracion", "activo") VALUES
  ('pecuaria-resumen', 'Pecuaria: Resumen del dueño', 6, false, true),
  ('pecuaria-valor', 'Pecuaria: valor en USD', 7, false, true),
  ('tareas', 'Objetivos y tareas', 8, false, true)
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "permiso" ("modulo_id", "accion")
SELECT m."id", a."accion"::"Accion"
FROM "modulo" m
JOIN (VALUES
  ('pecuaria-resumen', 'VER'),
  ('pecuaria-valor', 'VER'),
  ('tareas', 'VER'), ('tareas', 'CREAR'), ('tareas', 'EDITAR'), ('tareas', 'ANULAR')
) AS a("clave", "accion") ON a."clave" = m."clave"
ON CONFLICT ("modulo_id", "accion") DO NOTHING;

-- Que nadie vea distinto que ayer: el Resumen y el valor, a los roles que hoy
-- ven el valor (la regla provisoria del 06/12: EDITAR de Pecuaria, o VER sin
-- CREAR). Tareas: ver y marcar hechas a quien registra (CREAR); todo a quien
-- además configura (EDITAR).
WITH tiene AS (
  SELECT rp."rol_id", p."accion"
  FROM "rol_permiso" rp
  JOIN "permiso" p ON p."id" = rp."permiso_id"
  JOIN "modulo" m ON m."id" = p."modulo_id"
  WHERE m."clave" = 'pecuaria'
),
roles AS (
  SELECT r."id",
    EXISTS (SELECT 1 FROM tiene t WHERE t."rol_id" = r."id" AND t."accion" = 'VER') AS ver,
    EXISTS (SELECT 1 FROM tiene t WHERE t."rol_id" = r."id" AND t."accion" = 'CREAR') AS crear,
    EXISTS (SELECT 1 FROM tiene t WHERE t."rol_id" = r."id" AND t."accion" = 'EDITAR') AS editar
  FROM "rol" r
),
dar AS (
  SELECT r."id" AS rol_id, x."clave", x."accion"
  FROM roles r
  CROSS JOIN (VALUES ('pecuaria-resumen', 'VER'), ('pecuaria-valor', 'VER')) AS x("clave", "accion")
  WHERE r.editar OR (r.ver AND NOT r.crear)
  UNION ALL
  SELECT r."id", 'tareas', x."accion"
  FROM roles r
  CROSS JOIN (VALUES ('VER'), ('EDITAR')) AS x("accion")
  WHERE r.crear OR r.editar
  UNION ALL
  SELECT r."id", 'tareas', x."accion"
  FROM roles r
  CROSS JOIN (VALUES ('CREAR'), ('ANULAR')) AS x("accion")
  WHERE r.editar
)
INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT DISTINCT d.rol_id, p."id"
FROM dar d
JOIN "modulo" m ON m."clave" = d."clave"
JOIN "permiso" p ON p."modulo_id" = m."id" AND p."accion" = d."accion"::"Accion"
ON CONFLICT DO NOTHING;
