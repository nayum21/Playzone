const zlib = require('zlib');

/**
 * Lightweight zero-dependency gzip compression middleware using Node's built-in zlib.
 * Compresses JSON/text responses >= 1024 bytes when the client accepts gzip.
 */
function compression({ threshold = 1024 } = {}) {
  return (req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding) || req.method === 'HEAD') {
      return next();
    }

    const originalJson = res.json.bind(res);
    const originalSend = res.send.bind(res);

    function sendCompressed(body, contentType) {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return originalSend(body);
      }

      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
      if (buffer.length < threshold) {
        if (contentType && !res.getHeader('Content-Type')) {
          res.setHeader('Content-Type', contentType);
        }
        return originalSend(buffer);
      }

      return zlib.gzip(buffer, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
        if (err || compressed.length >= buffer.length) {
          if (contentType && !res.getHeader('Content-Type')) {
            res.setHeader('Content-Type', contentType);
          }
          return originalSend(buffer);
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        if (contentType && !res.getHeader('Content-Type')) {
          res.setHeader('Content-Type', contentType);
        }
        return res.end(compressed);
      });
    }

    res.json = (data) => {
      const payload = JSON.stringify(data);
      return sendCompressed(payload, 'application/json; charset=utf-8');
    };

    res.send = (body) => {
      if (typeof body === 'string') {
        return sendCompressed(body, res.getHeader('Content-Type') || 'text/html; charset=utf-8');
      }
      if (Buffer.isBuffer(body)) {
        return sendCompressed(body, res.getHeader('Content-Type'));
      }
      return originalSend(body);
    };

    return next();
  };
}

module.exports = compression;
