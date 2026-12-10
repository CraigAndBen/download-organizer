import os from 'node:os';
import path from 'node:path';

// Env overrides exist mainly so tests can point at a temp dir.
export const watchPath =
  process.env.DOWNLOADS_ORGANIZER_PATH ?? path.join(os.homedir(), 'Downloads');

// Kept outside the watch folder so logging never triggers the watcher.
export const logFile =
  process.env.DOWNLOADS_ORGANIZER_LOG ??
  path.join(os.homedir(), '.downloads-organizer', 'organizer.log');

export const FALLBACK_CATEGORY = 'Other';

// Extensions are lowercase, without the leading dot.
export const categories = {
  Images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif', 'ico'],
  Documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'epub'],
  Videos: ['mp4', 'mkv', 'mov', 'avi', 'wmv', 'flv', 'webm', 'm4v', 'mpg', 'mpeg'],
  Audio: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus', 'aiff'],
  Archives: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz', 'iso'],
  Installers: ['exe', 'msi', 'msix', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'apk'],
  Code: ['js', 'mjs', 'ts', 'jsx', 'tsx', 'json', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'rb', 'php',
         'html', 'css', 'sh', 'ps1', 'sql', 'yml', 'yaml', 'xml', 'md'],
};

// In-progress download artifacts (Chrome, Firefox, Safari, generic).
const TEMP_EXTENSIONS = new Set(['crdownload', 'part', 'tmp', 'download', 'partial']);

// Reverse lookup: extension -> category. Duplicates are a config bug, so fail loudly.
export const categoryByExtension = (() => {
  const map = new Map();
  for (const [category, exts] of Object.entries(categories)) {
    for (const ext of exts) {
      if (map.has(ext)) {
        throw new Error(`Extension ".${ext}" is mapped to both ${map.get(ext)} and ${category}`);
      }
      map.set(ext, category);
    }
  }
  return map;
})();

// Only the basename is checked, so a dotted parent directory can't ignore the whole tree.
export function isIgnored(filePath) {
  if (filePath === watchPath) return false;
  const name = path.basename(filePath);
  if (name.startsWith('.')) return true;                 // dotfiles
  if (name.startsWith('~$')) return true;                // Office lock files
  if (name.toLowerCase() === 'desktop.ini') return true; // Windows
  const ext = path.extname(name).slice(1).toLowerCase();
  return TEMP_EXTENSIONS.has(ext);
}

// depth: 0 = only direct children of the watch folder.
export const watcherOptions = {
  ignored: isIgnored,
  depth: 0,
  ignoreInitial: true, // existing files are handled by --sweep
  awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 100 },
};