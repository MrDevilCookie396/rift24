// Biome definitions + mapping battlefield -> biome. Colours are sRGB hex, converted by THREE.Color.
export const BIOMES = {
  highland: { name: 'Magical highland', sky: { top: '#070b2e', mid: '#2c2f7a', hor: '#8d6fc4', sun: '#cfd8ff', sunSize: .9992, clouds: .25, stars: 1 }, sunDir: [-.45, .55, -.6], sunCol: '#b9c4ff', sunI: 1.9, hemi: ['#8e95e8', '#2b2140', 1.15], fog: ['#4a4290', .0092],
    ground: { grass: '#2f6b5c', grass2: '#4a8a66', rock: '#54506e', sand: '#77708f', snow: '#c9d4ff', snowLine: 9 }, grass: { n: 1, a: '#3f8f78', b: '#8fd0b0' }, trees: { n: .16, leaf: '#2e6a78', leaf2: '#6a4aa8' }, motes: '#8fe8ff', aurora: 1, floating: 1, ruins: 0, water: null, birds: 6, rays: .5, grade: [.96, .98, 1.1], sat: 1.12, exposure: 1.12, cloudSea: -9 },
  cliffs: { name: 'Sea cliffs', sky: { top: '#1b3a78', mid: '#6d6fb0', hor: '#ffb070', sun: '#ffd9a0', sunSize: .9985, clouds: .75, stars: 0 }, sunDir: [-.7, .3, -.62], skySun: [-.36, .07, -.93], sunCol: '#ffc58a', sunI: 2.6, hemi: ['#a9bce8', '#5a4034', .95], fog: ['#d8977c', .0058],
    ground: { grass: '#5f7a32', grass2: '#93913f', rock: '#806253', sand: '#d5ad7c', snow: '#f4e2d0', snowLine: 99 }, grass: { n: .9, a: '#778a33', b: '#e0c268' }, trees: { n: .14, leaf: '#4c6b36', leaf2: '#8a7a30' }, motes: '#ffd9a0', aurora: 0, floating: 0, ruins: .25, water: { level: -5.2, deep: '#0d3550', shallow: '#2e8f92' }, birds: 14, rays: .9, grade: [1.08, 1.0, .93], sat: 1.1, exposure: 1.05 },
  valley: { name: 'Ruin arena valley', sky: { top: '#2b6cc4', mid: '#7fb6e6', hor: '#e9efd8', sun: '#fff4d0', sunSize: .9990, clouds: .5, stars: 0 }, sunDir: [.5, .66, -.5], sunCol: '#fff0cf', sunI: 2.7, hemi: ['#b8d4ff', '#3d4a28', 1.0], fog: ['#a9c7c0', .0066],
    ground: { grass: '#3f7331', grass2: '#7a9a3a', rock: '#7b776a', sand: '#b9a983', snow: '#eef4f4', snowLine: 17 }, grass: { n: 1, a: '#4f8a2e', b: '#b6d25a' }, trees: { n: 1, leaf: '#2f6a32', leaf2: '#7f9a34' }, motes: '#fff2b0', aurora: 0, floating: 0, ruins: 1, water: { level: -2.3, deep: '#10484a', shallow: '#48a89a' }, birds: 11, rays: 1, grade: [1.02, 1.02, .97], sat: 1.08, exposure: 1.0, leaves: 1, falls: 1 },
};
const RULES = [
  [/peak|targon|sigil|storm|cosmic|vista|vortex|void|star|spire|nexus|hillock|frozen|roost|threshold|papertree|bandle|dreaming|altar|dais|spring|candlelit/i, 'highland'],
  [/bay|ripper|reaver|zaun|warren|alley|market|forge|fortified|rakel|hideout|bar\b|sand|waste|tomb|minefield|rockfall|raiders|sunken|heisho|trapping/i, 'cliffs'],
  [/grove|monastery|temple|arena|plaza|pit|amphitheater|memorial|monument|hall|library|academy|conservatory|garden|valley|brush|vault|camp|sanctum|lair|treasure|recital|seat|hunters|lab|obelisk|navori/i, 'valley'],
];
const DOMAIN = { Mind: 'highland', Chaos: 'highland', Body: 'valley', Calm: 'valley', Fury: 'cliffs', Order: 'cliffs' };
export function biomeFor(info) {
  if (!info) return 'valley'; const n = String(info.name || '');
  for (const [re, b] of RULES) if (re.test(n)) return b;
  return DOMAIN[(info.domains || [])[0]] || 'valley';
}
