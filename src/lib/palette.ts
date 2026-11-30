// Lighting modes: blue / silver / white only. They recolor the map itself.
export type ModeName = 'night' | 'dusk' | 'dawn' | 'day';
export type Mode = ModeName | 'now';
export type Pal = Record<string, any>;
export const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const MPAL: Record<ModeName, Pal> = {
  night: { space: '#0B0E1C', fog: '#16233f', high: '#1d3560', land: '#203950', water: '#0d1629', park: '#1d3549', building: '#28445f', road: '#2d4866', roadMajor: '#3a5a80', admin0: '#5a7aa3', admin1: '#34506f', glow: '#62BCFF', glowA: .22, label: '#92A9CF', labelMajor: '#D5E3F8', halo: '#0B0E1C', gain: 1, ring: 0 },
  dusk:  { space: '#05070f', fog: '#0f1a31', high: '#14284a', land: '#1a3047', water: '#080f1f', park: '#182d42', building: '#213a52', road: '#26405d', roadMajor: '#335275', admin0: '#4d6d96', admin1: '#2c4766', glow: '#62BCFF', glowA: .3, label: '#8aa2c8', labelMajor: '#cddcf3', halo: '#05070f', gain: 1.15, ring: 0 },
  dawn:  { space: '#111a2e', fog: '#8ea6c8', high: '#3c557c', land: '#324c6b', water: '#1c2b46', park: '#2f4866', building: '#3d5878', road: '#4b6890', roadMajor: '#6683ab', admin0: '#a9bdd9', admin1: '#5b7598', glow: '#d8e6f8', glowA: .25, label: '#c3d3ec', labelMajor: '#F0F3FA', halo: '#1a2742', gain: .95, ring: .25 },
  day:   { space: '#1b2e4e', fog: '#a9c2e2', high: '#5a7fae', land: '#46689a', water: '#2a4470', park: '#42638f', building: '#56789f', road: '#6f8fb8', roadMajor: '#8fadd2', admin0: '#c3d6ee', admin1: '#7d9bc2', glow: '#eaf3ff', glowA: .2, label: '#e3ecf9', labelMajor: '#ffffff', halo: '#24406a', gain: .9, ring: .45 },
};
export const MODES: [Mode, string][] = [['now', 'Now'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']];
export function nowMode(): ModeName {
  try {
    const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const south = /^(Australia|Antarctica|Pacific\/Auckland|Pacific\/Fiji|America\/(Argentina|Sao_Paulo|Santiago|Montevideo|Asuncion|La_Paz|Lima)|Africa\/(Johannesburg|Maputo|Harare|Windhoek|Gaborone|Lusaka|Maseru|Mbabane)|Indian\/(Mauritius|Reunion|Antananarivo))/.test(tz);
    const doy = (d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 864e5;
    let sw = Math.cos(2 * Math.PI * (doy - 172) / 365) * 1.5; if (south) sw = -sw;
    const rise = 6 - sw, set = 18 + sw;
    if (h >= rise - .75 && h < rise + 1.25) return 'dawn';
    if (h >= rise + 1.25 && h < set - 1) return 'day';
    if (h >= set - 1 && h < set + .9) return 'dusk';
    return 'night';
  } catch { return 'night'; }
}
export const resolveMode = (m: Mode): ModeName => (m === 'now' ? nowMode() : m);
export function mixPal(a: Pal, b: Pal, t: number): Pal {
  const o: Pal = {};
  for (const k in b) {
    if (typeof b[k] === 'string') { const x = hex(a[k]), y = hex(b[k]); o[k] = '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
    else o[k] = a[k] + (b[k] - a[k]) * t;
  }
  return o;
}
export const ICONS: Record<ModeName, string> = {
  night: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  dusk: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 7v3M5.6 10.6l1.6 1.6M18.4 10.6l-1.6 1.6"/><path d="M9 21h6"/>',
  dawn: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v4M9.5 6.5L12 4l2.5 2.5"/>',
  day: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
};
