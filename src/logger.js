import fs from 'node:fs/promises';
import path from 'node:path';
import { logFile } from './config.js';

// Writes are chained so lines land in order and never interleave.
let queue = Promise.resolve();

function writeToFile(line) {
  queue = queue
    .then(async () => {
      await fs.mkdir(path.dirname(logFile), { recursive: true });
      await fs.appendFile(logFile, line + '\n');
    })
    .catch((err) => console.error(`[logger] cannot write ${logFile}: ${err.message}`));
}

function log(level, message) {
  const line = `${new Date().toISOString()} [${level}] ${message}`;
  (level === 'ERROR' ? console.error : console.log)(line);
  writeToFile(line);
}

export const info = (msg) => log('INFO', msg);
export const warn = (msg) => log('WARN', msg);
export const error = (msg) => log('ERROR', msg);

export function move(source, destination, dryRun = false) {
  log('INFO', `${dryRun ? '[DRY-RUN] ' : ''}MOVE "${source}" -> "${destination}"`);
}

// Await before process.exit so the last lines aren't lost.
export const flush = () => queue;