// Single source of truth for the upload size limit, shared by the multer
// config in routes/analysis.js and the LIMIT_FILE_SIZE message in
// middleware/errorHandler.js.

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

// Parses MAX_FILE_SIZE (bytes) into a positive integer. Environment variables
// are always strings, so passing them straight to multer is unreliable; any
// missing, non-numeric, or non-positive value falls back to the default.
function getMaxFileSize(raw = process.env.MAX_FILE_SIZE) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_MAX_FILE_SIZE;
  }
  const parsed = Number(String(raw).trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return DEFAULT_MAX_FILE_SIZE;
  }
  return parsed;
}

// Human-readable size, e.g. 10485760 -> "10MB", 1536 -> "1.5KB", 500 -> "500 bytes".
function formatBytes(bytes) {
  const MB = 1024 * 1024;
  const KB = 1024;
  if (bytes >= MB) return `${Number((bytes / MB).toFixed(2))}MB`;
  if (bytes >= KB) return `${Number((bytes / KB).toFixed(2))}KB`;
  return `${bytes} bytes`;
}

module.exports = {
  DEFAULT_MAX_FILE_SIZE,
  getMaxFileSize,
  formatBytes
};
