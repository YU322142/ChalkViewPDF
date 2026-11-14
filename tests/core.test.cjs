const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let core = {};
try { core = require('../app/core.cjs'); } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

test('document byte ranges include exactly the requested bytes', () => {
  assert.equal(typeof core.parseByteRange, 'function', 'byte-range boundary is not implemented');
  assert.deepEqual(core.parseByteRange('bytes=10-19', 100), { start: 10, end: 19 });
  assert.deepEqual(core.parseByteRange('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(core.parseByteRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(core.parseByteRange('bytes=0-999', 100), { start: 0, end: 99 });
  assert.equal(core.parseByteRange(null, 100), null);
});

test('invalid or multiple ranges are rejected instead of reading outside the document', () => {
  assert.equal(typeof core.parseByteRange, 'function', 'byte-range boundary is not implemented');
  for (const header of ['bytes=100-', 'bytes=20-10', 'bytes=-0', 'bytes=0-1,4-8', 'items=0-9', 'bytes=a-b']) {
    assert.throws(() => core.parseByteRange(header, 100), /range/i, header);
  }
  assert.throws(() => core.parseByteRange('bytes=0-', 0), /range/i);
});

test('associated-file arguments preserve Chinese names, spaces and drive paths', () => {
  assert.equal(typeof core.findPdfArgument, 'function', 'PDF argument parsing is not implemented');
  assert.equal(core.findPdfArgument(['app.exe', '--flag', '"D:\\课件 资料\\第一课.PDF"']), 'D:\\课件 资料\\第一课.PDF');
  assert.equal(core.findPdfArgument(['app.exe', '--user-data-dir=x.pdf', 'notes.txt']), null);
  assert.equal(core.findPdfArgument(['app.exe', 'a.pdf', 'b.pdf']), 'b.pdf');
});

test('second-instance relative files resolve in the launching directory', () => {
  const directory = path.resolve('qa', 'another teaching folder');
  assert.equal(core.findPdfArgument(['app.exe', 'lesson.pdf'], directory), path.join(directory, 'lesson.pdf'));
});

test('static protocol paths cannot reach parent directories or expose the main process code', () => {
  assert.equal(typeof core.resolveStaticPath, 'function', 'static asset boundary is not implemented');
  const roots = { ui: path.resolve('ui'), vendor: path.resolve('vendor/pdfjs') };
  assert.equal(core.resolveStaticPath('/ui/customize.js', roots), path.join(roots.ui, 'customize.js'));
  assert.equal(core.resolveStaticPath('/pdfjs/web/viewer.mjs', roots), path.join(roots.vendor, 'web', 'viewer.mjs'));
  for (const request of ['/app/main.cjs', '/ui/../app/main.cjs', '/ui/%2e%2e/app/main.cjs', '/ui/%5c..%5cmain.cjs', '/ui/a%00b', '/ui/%ZZ']) {
    assert.equal(core.resolveStaticPath(request, roots), null, request);
  }
});

test('only readable PDF files are registered and exposed through opaque document identifiers', async () => {
  assert.equal(typeof core.DocumentStore, 'function', 'document registry is not implemented');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'classroom-pdf-core-'));
  const pdf = path.join(folder, '中文 课件.pdf');
  fs.writeFileSync(pdf, '%PDF-1.7\nfixture');
  fs.writeFileSync(path.join(folder, 'fake.pdf'), 'not a PDF');
  const store = new core.DocumentStore();
  try {
    const descriptor = await store.register(pdf);
    assert.equal(descriptor.name, '中文 课件.pdf');
    assert.match(descriptor.id, /^[a-f0-9-]{36}$/);
    assert.equal(descriptor.url, `classroom://app/document/${descriptor.id}`);
    assert.equal(descriptor.path, undefined);
    assert.equal(fs.readFileSync(store.get(descriptor.id).path, 'utf8'), '%PDF-1.7\nfixture');
    assert.equal(store.get('unknown'), null);
    await assert.rejects(() => store.register(path.join(folder, 'missing.pdf')));
    await assert.rejects(() => store.register(path.join(folder, 'fake.pdf')), /PDF/);
    await assert.rejects(() => store.register(__filename), /PDF/);
    store.release(descriptor.id);
    assert.equal(store.get(descriptor.id), null);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
