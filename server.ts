import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isValidGeminiApiKey,
  runEvaluateRequest,
  runEvaluateSchedule,
} from "./server/decisions.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Handle malformed JSON payloads gracefully for API routes
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({ error: "Cuerpo JSON malformado." });
        return;
      }
      next(err);
    }
  );

  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      mode: "open-local-cache",
      geminiConfigured: isValidGeminiApiKey(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/decisions/evaluate-schedule", async (req, res) => {
    const result = await runEvaluateSchedule(
      req.body,
      process.env.GEMINI_API_KEY
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(result.status).json(result.body);
  });

  app.post("/api/decisions/evaluate-request", async (req, res) => {
    const result = await runEvaluateRequest(
      req.body,
      process.env.GEMINI_API_KEY
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(result.status).json(result.body);
  });

  // Always return JSON 404 for unknown API paths instead of SPA HTML
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "Ruta API no encontrada." });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });

    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith(".") && !url.startsWith("/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Horarios Liceo TP Guacolda escuchando en http://0.0.0.0:${PORT}`
    );
  });
}

startServer();
