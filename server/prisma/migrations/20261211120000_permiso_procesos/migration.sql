-- Procesos: el capataz mira, no carga (11/12,
-- docs/superpowers/prompts/2026-12-11-cambios-sabado.md §4). Un módulo propio
-- con dos acciones: VER (la página Procesos) y CREAR (empezar un proceso y
-- cargar sus pasos, también los eventos de reproducción que se cuelgan de uno).
-- El seed lo crea en una base vacía; acá, para las bases que ya andan.
INSERT INTO "modulo" ("clave", "nombre", "orden", "es_administracion", "activo") VALUES
  ('pecuaria-procesos', 'Pecuaria: Procesos', 9, false, true)
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "permiso" ("modulo_id", "accion")
SELECT m."id", a."accion"::"Accion"
FROM "modulo" m
JOIN (VALUES ('pecuaria-procesos', 'VER'), ('pecuaria-procesos', 'CREAR')) AS a("clave", "accion") ON a."clave" = m."clave"
ON CONFLICT ("modulo_id", "accion") DO NOTHING;

-- Quién lo tiene de arranque: ver y cargar, quien configura Pecuaria (EDITAR:
-- el jefe y el encargado); solo ver, quien mira sin registrar (VER sin CREAR:
-- Dirección). El capataz (registra sin configurar), nada: los procesos los
-- sigue en la ficha del potrero y del lote.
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
  SELECT r."id" AS rol_id, x."accion"
  FROM roles r
  CROSS JOIN (VALUES ('VER'), ('CREAR')) AS x("accion")
  WHERE r.editar
  UNION ALL
  SELECT r."id", 'VER'
  FROM roles r
  WHERE r.ver AND NOT r.crear
)
INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT DISTINCT d.rol_id, p."id"
FROM dar d
JOIN "modulo" m ON m."clave" = 'pecuaria-procesos'
JOIN "permiso" p ON p."modulo_id" = m."id" AND p."accion" = d."accion"::"Accion"
ON CONFLICT DO NOTHING;
