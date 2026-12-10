#!/usr/bin/env node
import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import chokidar from 'chokidar';
import { watchPath, watcherOptions } from './config.js';
import { organizeFile, sweep } from './organizer.js';
import * as logger from './logger.js';

const USAGE = `Usage: node src/index.js [options]

  --dry-run   Log what would happen; move nothing
  --sweep     Organize files already in the folder, then keep watching
  --once      With --sweep: exit after the sweep instead of watching
  -h, --help  Show this help`;

function readFlags() {
  try {
    const { values } = parseArgs({
      options: {
        'dry-run': { type: 'boolean', default: false },
        sweep: { type: 'boolean', default: false },
        once: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
      strict: true,
    });
    if (values.once && !values.sweep) throw new Error('--once requires --sweep');
    return values;
  } catch (err) {
    console.error(`${err.message}\n\n${USAGE}`);
    process.exit(1);
  }
}

async function main() {
  const flags = readFlags();
  if (flags.help) return console.log(USAGE);
  const dryRun = flags['dry-run'];

  const stat = await fs.stat(watchPath).catch(() => null);
  if (!stat?.isDirectory()) {
    logger.error(`Watch path is not a directory: ${watchPath}`);
    await logger.flush();
    process.exit(1);
  }

  logger.info(`Starting on "${watchPath}"${dryRun ? ' [dry run]' : ''}`);

  if (flags.sweep) {
    await sweep({ dryRun });
    if (flags.once) return logger.flush();
  }

  const watcher = chokidar.watch(watchPath, watcherOptions);
  // Only 'add': directory events are deliberately never handled.
  watcher.on('add', (filePath) => organizeFile(filePath, { dryRun })); // never rejects
  watcher.on('error', (err) => logger.error(`Watcher error: ${err.message}`));
  watcher.on('ready', () => logger.info('Watching for new files...'));

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      logger.info(`${signal} received, shutting down`);
      await watcher.close();
      await logger.flush();
      process.exit(0);
    });
  }
}

main().catch(async (err) => {
  logger.error(`Fatal: ${err.stack ?? err.message}`);
  await logger.flush();
  process.exit(1);
});