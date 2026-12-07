import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function isAllowedWebDavUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.use('/api/classify', express.json({ limit: '15mb' }));

  app.post('/api/classify', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
        return;
      }

      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'image/jpeg',
                data: imageBase64,
              },
            },
            {
              text: 'Classify this image strictly as "real" (real-life camera photograph of real people, places, or objects) or "ai" (AI-generated artwork, anime, illustration, CGI, 3D render, or synthetic AI portrait).',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              classification: {
                type: Type.STRING,
                description: 'Must be strictly "real" or "ai".',
              },
            },
            required: ['classification'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      let classification: 'real' | 'ai' = 'ai';
      try {
        const parsed = JSON.parse(rawText) as { classification?: string };
        classification = String(parsed.classification || '').toLowerCase().includes('real')
          ? 'real'
          : 'ai';
      } catch {
        classification = rawText.toLowerCase().includes('real') ? 'real' : 'ai';
      }

      res.json({ classification });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Classification failed';
      res.status(500).json({ error: message });
    }
  });

  app.all('/api/webdav', express.raw({ type: '*/*', limit: '50mb' }), async (req, res) => {
    try {
      const rawTarget =
        (typeof req.query.url === 'string' && req.query.url) ||
        req.header('x-target-url') ||
        '';

      const targetUrl = isAllowedWebDavUrl(rawTarget);
      if (!targetUrl) {
        res.status(400).json({ error: 'Invalid or disallowed WebDAV target URL (HTTPS public host required).' });
        return;
      }

      const davMethod = (req.header('x-dav-method') || req.method || 'GET').toUpperCase();
      const allowedMethods = new Set(['GET', 'HEAD', 'PUT', 'POST', 'DELETE', 'PROPFIND', 'MKCOL', 'OPTIONS']);
      if (!allowedMethods.has(davMethod)) {
        res.status(405).json({ error: `Unsupported WebDAV method: ${davMethod}` });
        return;
      }

      const forwardHeaders: Record<string, string> = {};
      const auth = req.header('authorization');
      if (auth) forwardHeaders['Authorization'] = auth;
      const depth = req.header('depth');
      if (depth) forwardHeaders['Depth'] = depth;
      const contentType = req.header('content-type');
      if (contentType) forwardHeaders['Content-Type'] = contentType;

      const hasBody =
        davMethod !== 'GET' &&
        davMethod !== 'HEAD' &&
        Buffer.isBuffer(req.body) &&
        req.body.length > 0;

      const upstream = await fetch(targetUrl.toString(), {
        method: davMethod,
        headers: forwardHeaders,
        body: hasBody ? new Uint8Array(req.body) : undefined,
      });

      res.status(upstream.status);
      const upstreamType = upstream.headers.get('content-type');
      if (upstreamType) res.setHeader('Content-Type', upstreamType);

      const arrayBuf = await upstream.arrayBuffer();
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'WebDAV proxy request failed';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Velvet Gallery server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
