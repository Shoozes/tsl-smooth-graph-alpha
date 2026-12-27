// Graph colors use sRGB. Adapters that expect linear values convert at the
// renderer boundary, keeping the canvas overlay and HTML swatches in sync.
export const themes = [
  {
    id: 'aurora', name: 'Aurora',
    bg: 0x090e17, panel: 0x101822, raised: 0x192431, border: 0x344455,
    text: 0xf1f6fc, muted: 0xabbcd0, accent: 0x67efce, onAccent: 0x05251f, focus: 0x9cfff3,
    backdrop: 0x080f19, link: 0x638eb8, selected: 0xffb278,
    nodes: [0x61ead0, 0x91b5ff, 0xff966b, 0xc897ff, 0xffd26a, 0x5bdfff, 0xff7ba1, 0xb2ee7b]
  },
  {
    id: 'ember', name: 'Ember',
    bg: 0x160e0e, panel: 0x211615, raised: 0x32211f, border: 0x583934,
    text: 0xfff4e8, muted: 0xd8b9af, accent: 0xffa365, onAccent: 0x301306, focus: 0xffd69b,
    backdrop: 0x170e10, link: 0xc27859, selected: 0xffdd88,
    nodes: [0xff9868, 0xffd573, 0xff6e85, 0xca97ff, 0xffbc92, 0xf08055, 0xf892b3, 0xffeaab]
  },
  {
    id: 'iris', name: 'Iris',
    bg: 0x100c1e, panel: 0x1a142b, raised: 0x29213f, border: 0x504269,
    text: 0xf6f2ff, muted: 0xc9bcde, accent: 0xd0abff, onAccent: 0x23113b, focus: 0xf1dbff,
    backdrop: 0x0f0921, link: 0xa97fe1, selected: 0x8af5f3,
    nodes: [0xca9aff, 0xff91cf, 0x779aff, 0x72edee, 0xffc189, 0x9873ff, 0xfc71a8, 0xe1bdff]
  },
  {
    id: 'daylight', name: 'Daylight', light: true,
    bg: 0xf3f6f9, panel: 0xffffff, raised: 0xeaf0f5, border: 0xb9c9d7,
    text: 0x152a3b, muted: 0x465c71, accent: 0x006963, onAccent: 0xffffff, focus: 0x0e54bc,
    backdrop: 0xf5f8fb, link: 0x547896, selected: 0xad400b,
    nodes: [0x007567, 0x2e54b4, 0xbc4915, 0x853eb1, 0x955608, 0x006b92, 0xb42367, 0x427016]
  }
];

export const hex = color => '#' + color.toString(16).padStart(6, '0');
export const findTheme = id => themes.find(theme => theme.id === id);
export const tintColor = (theme, tint) => theme.nodes[tint] ?? theme[tint];

// The renderer reads packed channels as linear RGB. Reuse one conversion
// object per host, including when applying a palette to a large graph.
export function paletteLinear(THREE) {
  const color = new THREE.Color();
  return srgb => color.setHex(srgb).getHex(THREE.LinearSRGBColorSpace);
}
