import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use((req, res, next) => {
  let pathname = req.path;
  try {
    pathname = decodeURIComponent(req.path);
  } catch {
    return res.status(400).send('Bad request');
  }
  if (
    pathname.startsWith('/.') ||
    pathname === '/server.js' ||
    pathname === '/package.json' ||
    pathname === '/package-lock.json' ||
    pathname === '/metadata.json' ||
    pathname.endsWith('.bsdesign')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(__dirname, {
  extensions: ['html']
}));

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
