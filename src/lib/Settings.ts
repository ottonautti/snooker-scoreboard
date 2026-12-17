// SPDX-License-Identifier: AGPL-3.0-or-later

// Player names and who breaks, remembered between matches.

export interface Settings {
  names: string[];
  breaker: number;
}

const KEY: string = 'shootout-settings';

export function default_settings(): Settings {
  return { names: ['Player 1', 'Player 2'], breaker: 0 };
}

export function load_settings(store: Storage): Settings {
  try {
    const s = JSON.parse(store.getItem(KEY));
    if (s && Array.isArray(s.names) && s.names.length === 2 && (s.breaker === 0 || s.breaker === 1))
      return { names: s.names.map(String), breaker: s.breaker };
  } catch (e) {
  }
  return default_settings();
}

export function save_settings(store: Storage, s: Settings): void {
  store.setItem(KEY, JSON.stringify({ names: s.names, breaker: s.breaker }));
}

export function valid_names(names: string[]): boolean {
  const n = names.map((x) => x.trim().toUpperCase());
  return n[0] !== '' && n[1] !== '' && n[0] !== n[1];
}
