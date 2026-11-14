const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function parseByteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || !Number.isSafeInteger(size) || size <= 0 || (!match[1] && !match[2])) {
    throw new RangeError('Invalid byte range');
  }
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) throw new RangeError('Invalid byte range');
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
      throw new RangeError('Invalid byte range');
    }
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

function findPdfArgument(args, workingDirectory = null) {
  for (let i = args.length - 1; i >= 0; i--) {
    if (typeof args[i] !== 'string' || args[i].startsWith('-')) continue;
    const value = args[i].replace(/^"(.*)"$/, '$1');
    if (/\.pdf$/i.test(value)) return workingDirectory ? path.resolve(workingDirectory, value) : value;
  }
  return null;
}

function resolveStaticPath(requestPath, roots) {
  let decoded;
  try { decoded = decodeURIComponent(requestPath); } catch { return null; }
  if (/[\\\x00:]/.test(decoded)) return null;
  const segments = decoded.split('/').filter(Boolean);
  const kind = segments.shift();
  const root = kind === 'ui' ? roots.ui : kind === 'pdfjs' ? roots.vendor : null;
  if (!root || !segments.length || segments.some(part => part === '..' || part === '.')) return null;
  const resolvedRoot = path.resolve(root);
  const result = path.resolve(resolvedRoot, ...segments);
  const relative = path.relative(resolvedRoot, result);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return result;
}

class DocumentStore {
  #documents = new Map();

  async register(filePath) {
    if (typeof filePath !== 'string' || !/\.pdf$/i.test(filePath)) {
      throw new Error('请选择 PDF 文件。');
    }
    const resolved = await fs.realpath(path.resolve(filePath));
    const stat = await fs.stat(resolved);
    if (!stat.isFile() || stat.size < 5) throw new Error('这不是可阅读的 PDF 文件。');
    const handle = await fs.open(resolved, 'r');
    try {
      const header = Buffer.alloc(Math.min(1024, stat.size));
      await handle.read(header, 0, header.length, 0);
      if (!header.includes(Buffer.from('%PDF-'))) throw new Error('文件内容不是有效的 PDF。');
    } finally {
      await handle.close();
    }
    const id = randomUUID();
    const info = { id, path: resolved, name: path.basename(resolved), size: stat.size };
    this.#documents.set(id, info);
    while (this.#documents.size > 16) this.#documents.delete(this.#documents.keys().next().value);
    return { id, name: info.name, size: info.size, url: `classroom://app/document/${id}` };
  }

  get(id) { return this.#documents.get(id) || null; }
  release(id) { this.#documents.delete(id); }
}

module.exports = { parseByteRange, findPdfArgument, resolveStaticPath, DocumentStore };
