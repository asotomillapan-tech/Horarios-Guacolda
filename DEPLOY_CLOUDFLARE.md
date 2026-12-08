# Despliegue en Cloudflare Workers (Liceo TP Guacolda)

Esta aplicación funciona en **modo abierto con guardado automático en caché local** (`localStorage` + `IndexedDB`), sin necesidad de inicio de sesión con Google ni base de datos externa:

- El frontend compilado (`dist/`) se sirve directamente desde el Edge de Cloudflare con enrutamiento SPA (incluyendo `/privacidad`, `/horarios`, `/profesores`, `/asignaturas`, `/jornada`, `/reportes`).
- Los usuarios pueden descargar horarios individuales por **curso** y por **profesor** en PDF y Excel directamente desde su navegador, además de respaldar o restaurar copias locales en JSON.
- Opcionalmente, `worker.ts` expone `/api/health` y los endpoints de evaluación pedagógica si configuras `GEMINI_API_KEY`.

---

## 1. Variables opcionales en Cloudflare

No se requiere ningún secreto obligatorio para publicar y usar la aplicación completa.

| Variable | Descripción | Obligatoria |
| --- | --- | --- |
| `GEMINI_API_KEY` | Clave de API para la evaluación pedagógica calibrada en Reportes | Opcional |

---

## 2. Despliegue automático desde GitHub (Recomendado)

1. Sube este proyecto a tu repositorio de GitHub.
2. En **Cloudflare Dashboard**, ve a **Workers & Pages → Create → Workers → Import a repository**.
3. Configura:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
4. Lanza el despliegue y verifica `https://<tu-dominio>/api/health` y `https://<tu-dominio>/privacidad`.

---

## 3. Despliegue directo desde terminal (Wrangler CLI)

```bash
npx wrangler login
npm run cf:deploy
```

Para probar en tu equipo con el emulador local de Cloudflare Workers:

```bash
npm run cf:dev
```
