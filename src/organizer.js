import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { watchPath, categoryByExtension, FALLBACK_CATEGORY, isIgnored } from './config.js';
import * as logger from './logger.js';

// Errors from link() that mean "this filesystem can't hard-link"; fall back to copy.
const LINK_FALLBACK_CODES = new Set(['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK']);

export function getCategory(filePath) {
  const ext = path.extname(filePath).slice(1).toLowerCase(); // "README" and "file." -> ''
  return categoryByExtension.get(ext) ?? FALLBACK_CATEGORY;
}

// "a.png" -> "a (1).png", "a (2).png", ...
function candidateName(name, attempt) {
  if (attempt === 0) return name;
  const { name: base, ext } = path.parse(name);
  return `${base} (${attempt})${ext}`;
}

async function exists(p) {
  try {
    await fs.lstat(p); // lstat so broken symlinks count as existing
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

// Non-atomic; only used for dry-run previews.
async function previewDestination(destDir, name) {
  for (let attempt = 0; ; attempt++) {
    const dest = path.join(destDir, candidateName(name, attempt));
    if (!(await exists(dest))) return dest;
  }
}

// fs.rename silently overwrites on every OS, so it can't satisfy "never overwrite".
// link() and COPYFILE_EXCL both fail atomically with EEXIST, which also makes
// concurrent moves of same-named files safe.
async function linkOrCopy(src, dest) {
  try {
    await fs.link(src, dest);
  } catch (err) {
    if (err.code === 'EEXIST' || !LINK_FALLBACK_CODES.has(err.code)) throw err;
    await fs.copyFile(src, dest, constants.COPYFILE_EXCL);
  }
}

async function moveNoClobber(src, destDir, name) {
  for (let attempt = 0; ; attempt++) {
    const dest = path.join(destDir, candidateName(name, attempt));
    try {
      await linkOrCopy(src, dest);
    } catch (err) {
      if (err.code === 'EEXIST') continue;
      throw err;
    }
    try {
      await fs.unlink(src);
    } catch (err) {
      await fs.rm(dest, { force: true }); // roll back so the file stays exactly where it was
      throw err;
    }
    return dest;
  }
}

// Never throws: failures are logged and the file is left in place.
export async function organizeFile(filePath, { dryRun = false } = {}) {
  try {
    const stats = await fs.lstat(filePath);
    if (!stats.isFile()) return null; // skips directories, symlinks, sockets

    const name = path.basename(filePath);
    const destDir = path.join(watchPath, getCategory(filePath));

    if (dryRun) {
      const dest = await previewDestination(destDir, name);
      logger.move(filePath, dest, true);
      return dest;
    }

    await fs.mkdir(destDir, { recursive: true });
    const dest = await moveNoClobber(filePath, destDir, name);
    logger.move(filePath, dest);
    return dest;
  } catch (err) {
    logger.error(`Failed to move "${filePath}": ${err.code ?? ''} ${err.message}`);
    return null;
  }
}

async function isRecentlyModified(filePath, minAgeMs) {
  try {
    const { mtimeMs } = await fs.stat(filePath);
    return Date.now() - mtimeMs < minAgeMs;
  } catch {
    return false;
  }
}

// Organizes files already sitting in the top level. Skips very fresh files
// (likely still downloading, since sweep has no awaitWriteFinish).
export async function sweep({ dryRun = false, minAgeMs = 5000 } = {}) {
  const entries = await fs.readdir(watchPath, { withFileTypes: true });
  let moved = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue; // subfolders are never touched
    const full = path.join(watchPath, entry.name);
    if (isIgnored(full)) continue;
    if (await isRecentlyModified(full, minAgeMs)) {
      logger.warn(`Sweep skipped (modified <${minAgeMs}ms ago): "${full}"`);
      continue;
    }
    if (await organizeFile(full, { dryRun })) moved++;
  }
  logger.info(`Sweep finished: ${moved} file(s) ${dryRun ? 'would be moved' : 'moved'}`);
}