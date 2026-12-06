# Despliegue en Cloudflare Workers (Liceo TP Guacolda)

Esta aplicación está configurada para desplegarse como una aplicación **full-stack en Cloudflare Workers con Static Assets**:
- El frontend compilado (`dist/`) se sirve directamente desde el Edge de Cloudflare con enrutamiento SPA.
- Todas las rutas de API (`/api/*`) y el callback de Google OAuth (`/auth/google/callback`) se ejecutan en `worker.ts`, conectándose a **Turso Cloud** mediante `@libsql/client/web`.

---

## 1. Secretos obligatorios en Cloudflare

Configura las siguientes variables como **Secrets** (nunca en texto plano en el repositorio):

| Variable | Descripción | Obligatoria |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | URL de tu base de datos Turso (`libsql://...turso.io`) | Sí |
| `TURSO_AUTH_TOKEN` | Token de autenticación de Turso | Sí |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth 2.0 de Google Cloud | Sí (para login Google) |
| `GOOGLE_CLIENT_SECRET` | Secreto de cliente OAuth 2.0 de Google Cloud | Sí (para login Google) |
| `GEMINI_API_KEY` | Clave de API para la evaluación calibrada de horarios | Opcional |
| `SESSION_SECRET` | Clave aleatoria para firmar el parámetro `state` de OAuth | Recomendada |
| `APP_URL` | Dominio público final (ej. `https://horarios.liceoguacolda.cl`). Si se omite, el Worker detecta automáticamente el dominio actual. | Opcional |

---

## 2. Opción A: Despliegue automático desde GitHub (Recomendado)

1. Sube este proyecto a un repositorio de GitHub.
2. En el panel de **Cloudflare Dashboard**, ve a **Workers & Pages → Create → Workers → Import a repository**.
3. Selecciona tu repositorio y configura:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
4. En **Settings → Variables and Secrets**, agrega los secretos de la tabla anterior.
5. Guarda y lanza el despliegue. Cloudflare publicará la app en `https://horarios-liceo-guacolda.<tu-subdominio>.workers.dev` (o en el dominio propio que conectes).

---

## 3. Opción B: Despliegue directo desde la terminal (Wrangler CLI)

```bash
# 1. Inicia sesión en tu cuenta de Cloudflare
npx wrangler login

# 2. Carga los secretos en Cloudflare
npx wrangler secret put TURSO_DATABASE_URL
npx wrangler secret put TURSO_AUTH_TOKEN
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put SESSION_SECRET

# 3. Compila y despliega a producción
npm run cf:deploy
```

Para probar en tu equipo con el emulador local de Cloudflare Workers:
1. Copia `.dev.vars.example` a `.dev.vars` y completa tus credenciales.
2. Ejecuta `npm run cf:dev`.

---

## 4. Autorizar el callback en Google Cloud Console

Para que el inicio de sesión con Google funcione en tu dominio de Cloudflare, entra a **Google Cloud Console → APIs & Services → Credentials → tu cliente OAuth 2.0** y agrega en **Authorized redirect URIs**:

```text
https://horarios-liceo-guacolda.<tu-subdominio>.workers.dev/auth/google/callback
```

Si luego agregas un dominio personalizado (por ejemplo `https://horarios.liceoguacolda.cl`), agrega también:

```text
https://horarios.liceoguacolda.cl/auth/google/callback
```

Y verifica que el endpoint de salud responda correctamente en `https://<tu-dominio>/api/health`.
