import fs from 'node:fs';
import path from 'node:path';
import { getQueryParams, sendJson } from '../lib/http.js';
import { getLocalUploadPath } from '../lib/sqlite-adapter.js';

const MIME_BY_EXT = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
};

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  const query = getQueryParams(req);
  const filePath = getLocalUploadPath(query.file);
  if (!filePath || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { error: 'Media not found' });
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(fs.readFileSync(filePath));
}
