# API de licencias en Cloudflare (Worker + D1)

Reemplaza a Supabase. Las respuestas son las mismas que daban las Edge Functions
`activate` y `validate`, así que la app funciona igual.
**Cloudflare D1 no pausa la base de datos por inactividad**, así que ya no necesitas un script keep-alive.

Plan gratis: 100.000 peticiones/día al Worker, 5 GB en D1. Sobra para esto.

---

## Paso 1 · Exportar las licencias de Supabase

En Supabase → **SQL Editor**, ejecuta esto. Devuelve **una sola celda** con todos los `INSERT` listos para D1:

```sql
-- Genera los INSERT con las columnas que tenga tu tabla, sean cuales sean
select string_agg(stmt, E'\n') as sql from (
  select 'INSERT INTO licenses (' || string_agg(quote_ident(key), ', ' order by ord) || ') VALUES (' ||
         string_agg(
           case json_typeof(value)
             when 'null'    then 'NULL'
             when 'boolean' then case when value::text = 'true' then '1' else '0' end
             when 'number'  then value::text
             else quote_literal(value #>> '{}')
           end, ', ' order by ord) || ');' as stmt
  from (select row_number() over () as rn, row_to_json(l) as j from licenses l) r,
       json_each(r.j) with ordinality as e(key, value, ord)
  group by rn
) t;
```

Copia el resultado completo y guárdalo como `worker/import.sql`. **No lo subas a GitHub**: tiene los códigos y
los tokens. Ya está en `.gitignore`.

> Si al importar en D1 sale `table licenses has no column named X`, tu tabla tiene columnas
> extra: agrégalas en D1 con `ALTER TABLE licenses ADD COLUMN X TEXT;` y vuelve a importar.

---

## Paso 2 · Crear la base de datos y el Worker

Necesitas una cuenta gratis en https://dash.cloudflare.com y Node.js instalado.

```bash
cd worker
npx wrangler login
npx wrangler d1 create clientes-apps
```

El último comando imprime un `database_id`. Pégalo en `wrangler.toml` (reemplaza `REEMPLAZAR_CON_DATABASE_ID`).

```bash
npx wrangler d1 migrations apply clientes-apps --remote
npx wrangler d1 execute clientes-apps --remote --file=import.sql
npx wrangler deploy
```

`deploy` imprime la URL del Worker, por ejemplo `https://calculadora-auth.TU-SUBDOMINIO.workers.dev`.

Comprueba que responde:

```bash
curl https://calculadora-auth.TU-SUBDOMINIO.workers.dev/health
```

Debe responder `{"ok":true}`.

Para comprobar que se importaron todas las licencias:

```bash
npx wrangler d1 execute clientes-apps --remote --command "SELECT COUNT(*) FROM licenses"
```

---

## Paso 3 · Apuntar la app al Worker

En la raíz del repo, reemplaza el marcador por tu subdominio real:

```bash
grep -rl "calculadora-auth.REEMPLAZAR.workers.dev" --include=*.html --include=*.js . | xargs sed -i 's/calculadora-auth.REEMPLAZAR.workers.dev/calculadora-auth.TU-SUBDOMINIO.workers.dev/g'
```

(En macOS usa `sed -i ''` en vez de `sed -i`.) Haz commit y publica en GitHub Pages.

Las versiones de caché de `sw.js` e `ios/sw.js` ya están subidas, así que las apps instaladas
descargan la versión nueva la próxima vez que se abren con internet.

---

## Paso 4 · Apagar Supabase (cuando todo funcione)

Espera unos días a que los usuarios abran la app y se actualicen. Mientras tanto, si revocas a alguien,
revócalo **en los dos sitios**. Después puedes pausar o borrar el proyecto de Supabase y quitar el script keep-alive.

---

## Administrar licencias

Desde el panel de Cloudflare: **Storage & Databases → D1 → clientes-apps → Console**,
o con `npx wrangler d1 execute clientes-apps --remote --command "..."`.

Crear un código nuevo (se genera solo, formato `MF-XXXX-XXXX-XXXX`):

```sql
INSERT INTO licenses ("APP") VALUES ('calculadora') RETURNING code;
```

Revocar un acceso (cualquier `status` distinto de `active` bloquea la app):

```sql
UPDATE licenses SET status = 'revoked' WHERE code = 'MF-XXXX-XXXX-XXXX';
```

Liberar un código para usarlo en otro dispositivo:

```sql
UPDATE licenses SET device_id = NULL, session_token = NULL, is_activated = 0 WHERE code = 'MF-XXXX-XXXX-XXXX';
```

Ver todas las licencias:

```sql
SELECT code, "APP", status, is_activated, activated_at, last_opened, "numero asignado" FROM licenses ORDER BY activated_at DESC;
```

## Probar en local

```bash
npx wrangler d1 migrations apply clientes-apps --local
npx wrangler d1 execute clientes-apps --local --command "INSERT INTO licenses DEFAULT VALUES RETURNING code"
npx wrangler dev
```
