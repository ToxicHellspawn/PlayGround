// Inline SVG icon set. Kept dependency-free so the table works offline.

const PATHS = {
  logo: '<path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6l-8-4Z"/><path d="m9 11 2 2 4-5"/>',
  play: '<path d="M8 5v14l11-7L8 5Z"/>',
  pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z"/>',
  bot: '<rect x="4" y="7" width="16" height="12" rx="4"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6M2 12h2m16 0h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  arrowLeft: '<path d="M19 12H5m7-7-7 7 7 7"/>',
  arrowRight: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.36a1.7 1.7 0 0 0-1 .64 1.7 1.7 0 0 0-.36 1.05V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.64 15a1.7 1.7 0 0 0-.64-1 1.7 1.7 0 0 0-1.05-.36H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.6a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.64a1.7 1.7 0 0 0 1-.64 1.7 1.7 0 0 0 .36-1.05V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15.4 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.36 9c.24.35.5.66.64 1 .08.2.13.41.15.63V11a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.66 1Z"/>',
  cards: '<rect x="3" y="7" width="12" height="14" rx="2"/><path d="m9 3 8 2 4 11-6 1"/>',
  library: '<path d="M4 4h5v16H4zM11 4h5v16h-5zM18 5l3 1-3 14-3-1"/>',
  hand: '<path d="M7 11V6a2 2 0 1 1 4 0v5m0-2a2 2 0 1 1 4 0v3m0-2a2 2 0 1 1 4 0v4a7 7 0 0 1-7 7h-1a6 6 0 0 1-4.6-2.2L4 17.5a2 2 0 0 1 2.8-2.8L9 16"/>',
  graveyard: '<path d="M8 10V6a4 4 0 0 1 8 0v4M4 10h16l-1 11H5L4 10Z"/><path d="M10 14v3m4-3v3"/>',
  exile: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
  command: '<path d="M6 3v18M18 3v18M6 8h12M6 16h12M9 5l3 3-3 3M15 19l-3-3 3-3"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="8.5" cy="15.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10m3-8.5c-.6-.9-1.7-1.5-3-1.5-1.7 0-3 1-3 2.5 0 3.5 6 1.5 6 5 0 1.5-1.3 2.5-3 2.5-1.3 0-2.4-.6-3-1.5"/>',
  log: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  sword: '<path d="m14.5 17.5 3 3 3-3-3-3M3 3l7 7m-5 1 4 4M3 3l1-1 5 5-1 1-5-5Z"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z"/>',
  crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 12H5L3 7Z"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-6.5 0-3-2-5.5-4.5-8.5C13 4.5 12 2 12 2S9.5 6 8 9c-1.3 2.6-3 4.2-3 6.5C5 19.3 8 22 12 22Z"/><path d="M12 18c1.7 0 3-1.2 3-2.8 0-1.2-.8-2.2-2-3.7-1 1.5-2 2.5-2 3.7 0 1.6 1.3 2.8 3 2.8Z"/>',
  sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  upload: '<path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v12m0 0 5-5m-5 5-5-5M4 20h16"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/>',
  shuffle: '<path d="M3 7h3c5 0 6 10 11 10h4m0 0-3-3m3 3-3 3M3 17h3c2 0 3.4-1.6 4.7-3.5M14 7.5C15.1 6.6 16.4 6 18 6h3m0 0-3-3m3 3-3 3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m-8 0 1 14h8l1-14M10 11v6m4-6v6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7c2 0 3.7-.6 5.2-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 9-12h-7l1-8Z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4"/><path d="M12 17h.01"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  trophy: '<path d="M8 3h8v6a4 4 0 0 1-8 0V3Z"/><path d="M8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4M12 13v5m-4 3h8"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.1a4 4 0 0 1 0 7.8M22 21a6 6 0 0 0-4-5.7"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2.6"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-7h10v7"/>',
  flag: '<path d="M5 21V4h9l-1 3h6l-2 5 2 5h-7l-1-3H5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  alert: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  attach: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>',
  layers: '<path d="m12 2 10 6-10 6L2 8l10-6Z"/><path d="m2 13 10 6 10-6M2 18l10 6 10-6"/>',
  tap: '<path d="M8 13V6a2 2 0 1 1 4 0v5m0-2a2 2 0 1 1 4 0v3m0-2a2 2 0 1 1 4 0v4a7 7 0 0 1-7 7h-1a6 6 0 0 1-4.6-2.2L4 17.5a2 2 0 0 1 2.8-2.8L9 17"/>',
};

export function icon(name, size = 18, className = '') {
  const path = PATHS[name] || PATHS.sparkles;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function manaIcon(color) {
  return `<span class="ms ms-${String(color).toLowerCase()}">${color}</span>`;
}
