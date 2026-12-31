import http from 'node:http';
import { readFile } from 'node:fs/promises';

/*
  OVERBLIK
  ----------
  Denne server:
  1) Serverer web-siden (index.html)
  2) Gemmer/henter aktuelle sensor-data (temperatur/fugtighed)
  3) Fortolker dansk tekst/stemme til en farve via Ollama
*/

// Serverens port
const PORT = 3000;

// Navnet paa den lokale Ollama-model
const MODEL = 'qwen2.5:0.5b';

/*
  Faste farveprofiler (RGB) som klient/ESP32 kan bruge direkte.
  Lysstyrken er sat lavt (40) for bloedere output.
*/
const colorValues = {
  red: { red: 40, green: 0, blue: 0 },
  green: { red: 0, green: 40, blue: 0 },
  blue: { red: 0, green: 0, blue: 40 },
  off: { red: 0, green: 0, blue: 0 }
};

// Runtime-state i hukommelsen (nulstilles ved restart)
let rgb = colorValues.off;
let sensor = null;

/*
  Hjaelpefunktion til ens JSON-svar.
  no-store bruges saa live-data ikke caches i browser/proxy.
*/
function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

/*
  Laeser request-body og parser JSON.
  Har en simpel max-stoerrelse for at undgaa meget store payloads.
*/
async function jsonBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new Error('Request er for stor');
  }
  return JSON.parse(body || '{}');
}

/*
  Sender dansk kommando til Ollama og faar en farvenoegle tilbage.
  Tilladte svar: red | green | blue | off | unknown
*/
async function interpret(text) {
  const response = await fetch('http://127.0.0.1:11434/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      // Tving modellen til et lille, sikkert JSON-format
      format: {
        type: 'object',
        properties: { color: { type: 'string', enum: ['red','green','blue','off','unknown'] } },
        required: ['color'],
        additionalProperties: false
      },
      prompt: `Du oversaetter en dansk stemmekommando til EN af disse vaerdier: red, green, blue, off, unknown.
red=roed, green=groen, blue=blaa, off=sluk. Hvis der ikke er en klar farvekommando, skal du svare unknown.
Returner kun JSON. Kommando: ${JSON.stringify(text)}`
    }),
    signal: AbortSignal.timeout(60000)
  });

  // Stop hvis Ollama svarer med fejlstatus
  if (!response.ok) throw new Error(`Ollama svarede HTTP ${response.status}`);

  // Ollama returnerer model-output som tekst i envelope.response
  const envelope = await response.json();
  const data = JSON.parse(envelope.response);

  // Defensive check: farven skal vaere en af de tilladte vaerdier
  if (!data || !['red','green','blue','off','unknown'].includes(data.color)) {
    throw new Error('Modellen returnerede en ugyldig farve');
  }
  return data.color;
}

/*
  Hovedserverens endpoints:
  GET  /            -> index.html
  GET  /api/rgb     -> nuvaerende RGB-state
  GET  /api/sensor  -> seneste sensor-data
  POST /api/sensor  -> opdater sensor-data
  POST /api/speak   -> fortolk kommando og opdater farve
*/
const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;

    // Server frontend
    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(await readFile(new URL('./index.html', import.meta.url)));
      return;
    }

    // Returner aktuel RGB-vaerdi
    if (req.method === 'GET' && path === '/api/rgb') return send(res, 200, rgb);

    // Returner seneste sensor-maaling
    if (req.method === 'GET' && path === '/api/sensor') return send(res, 200, sensor);

    // Modtag sensor-data fra enhed
    if (req.method === 'POST' && path === '/api/sensor') {
      const data = await jsonBody(req);

      // Input-validering: begge skal vaere gyldige tal
      if (!Number.isFinite(data.temperature) || !Number.isFinite(data.humidity)) {
        return send(res, 400, { error: 'Ugyldige sensorvaerdier' });
      }

      // Gem kun seneste maaling
      sensor = { temperature: data.temperature, humidity: data.humidity };
      return send(res, 200, { ok: true });
    }

    // Modtag tekst/stemmekommando
    if (req.method === 'POST' && path === '/api/speak') {
      const data = await jsonBody(req);

      // Enkel validering af tekstinput
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 250) {
        return send(res, 400, { error: 'Skriv eller sig en kort kommando' });
      }

      // Fortolk tekst til farve med modellen
      const color = await interpret(data.text);

      // unknown = ingen tydelig farvekommando
      if (color === 'unknown') return send(res, 422, { error: 'Sig roed, groen, blaa eller sluk' });

      // Opdater global RGB-state
      rgb = colorValues[color];

      // Praktisk log til demo/undervisning
      console.log('Kommando:', data.text, '=>', color, rgb);

      // Returner baade farvenavn og konkrete RGB-tal
      return send(res, 200, { color, rgb });
    }

    // Fallback for ukendt endpoint
    return send(res, 404, { error: 'Endpoint findes ikke' });
  } catch (error) {
    // Samlet fejlhaandtering
    console.error(error);
    return send(res, 500, { error: `Fejl: ${error.message}` });
  }
});

// 0.0.0.0 goer serveren tilgaengelig fra baade localhost og LAN
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Aabn http://localhost:${PORT}`);
  console.log(`ESP32 bruger http://DIN-PC-IP:${PORT}/api/rgb`);
});
