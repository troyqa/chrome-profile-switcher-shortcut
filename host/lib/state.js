import fs from 'node:fs';
import path from 'node:path';
import { configDir } from './paths.js';

const EMPTY = () => ({ tokens: {}, mru: [] });

function stateFile() {
  return path.join(configDir(), 'state.json');
}

export function loadState() {
  try {
    return { ...EMPTY(), ...JSON.parse(fs.readFileSync(stateFile(), 'utf8')) };
  } catch {
    return EMPTY();
  }
}

/** Read-modify-write with an atomic rename; several host processes share this file. */
export function updateState(mutate) {
  const state = loadState();
  mutate(state);
  const file = stateFile();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
  return state;
}
