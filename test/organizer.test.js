import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Env must be set before the modules are imported.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dlo-'));
const logPath = path.join(os.tmpdir(), `dlo-${process.pid}.log`);
process.env.DOWNLOADS_ORGANIZER_PATH = root;
process.env.DOWNLOADS_ORGANIZER_LOG = logPath;

const { isIgnored } = await import('../src/config.js');
const { organizeFile, sweep, getCategory } = await import('../src/organizer.js');

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
  await fs.rm(logPath, { force: true });
});

const write = async (rel, content = 'x') => {
  const p = path.join(root, rel);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, content);
  return p;
};

test('isIgnored', () => {
  for (const n of ['.DS_Store', 'foo.CRDOWNLOAD', '~$report.docx', 'a.part', 'desktop.ini']) {
    assert.equal(isIgnored(path.join(root, n)), true, n);
  }
  for (const n of ['part', 'photo.jpg', 'README']) {
    assert.equal(isIgnored(path.join(root, n)), false, n);
  }
  assert.equal(isIgnored(root), false);
});

test('getCategory', () => {
  assert.equal(getCategory('IMG_1.JPG'), 'Images');
  assert.equal(getCategory('README'), 'Other');
  assert.equal(getCategory('file.'), 'Other');
  assert.equal(getCategory('a.tar.gz'), 'Archives');
});

test('moves into category folder', async () => {
  const src = await write('photo.png');
  await organizeFile(src);
  await assert.rejects(fs.access(src));
  await fs.access(path.join(root, 'Images', 'photo.png'));
});

test('conflict: renames and never overwrites', async () => {
  await write('Documents/a.pdf', 'old');
  const src = await write('a.pdf', 'new');
  await organizeFile(src);
  assert.equal(await fs.readFile(path.join(root, 'Documents', 'a.pdf'), 'utf8'), 'old');
  assert.equal(await fs.readFile(path.join(root, 'Documents', 'a (1).pdf'), 'utf8'), 'new');
});

test('dry-run moves nothing', async () => {
  const src = await write('song.mp3');
  await organizeFile(src, { dryRun: true });
  await fs.access(src);
  await assert.rejects(fs.access(path.join(root, 'Audio')));
});

test('sweep leaves subfolders alone', async () => {
  const inner = await write('Stuff/inner.jpg');
  await write('loose.zip');
  await sweep({ minAgeMs: 0 });
  await fs.access(inner);
  await fs.access(path.join(root, 'Archives', 'loose.zip'));
});

test('failure leaves file in place', async () => {
  await write('Videos', 'i am a file, not a dir'); // blocks mkdir of the category
  const src = await write('clip.mp4');
  assert.equal(await organizeFile(src), null);
  await fs.access(src);
});