// Small oil paintings for a living-room wall. Each one is drawn simply, then gone over with a brush: thousands of
// short strokes, each in the colour it finds under it, big ones first and fine ones where there is detail.
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const W = 330, H = 410;

function blob(x, color, pts) { x.fillStyle = color; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); }
function oval(x, color, cx, cy, rx, ry, turn = 0) { x.fillStyle = color; x.beginPath(); x.ellipse(cx, cy, rx, ry, turn, 0, 7); x.fill(); }
function line(x, color, w, pts) { x.strokeStyle = color; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); }
function fade(x, a, b, y0 = 0, y1 = H) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, y0, W, y1 - y0); }

const SUBJECTS = {
  // a white house with a red roof among fields
  casa(x, r) {
    fade(x, '#7fb2d6', '#f3e3bf', 0, 220);
    for (const [a, b, s] of [[80, 70, 1], [230, 50, 1.2], [160, 115, .8]]) for (let i = 0; i < 6; i++) oval(x, '#fbf6ea', a + (i - 3) * 16 * s, b + r() * 10, 22 * s, 12 * s);
    blob(x, '#8fa9a0', [[0, 205], [70, 165], [150, 200], [240, 155], [330, 195], [330, 250], [0, 250]]);
    blob(x, '#9fb35a', [[0, 225], [120, 205], [330, 230], [330, 410], [0, 410]]); blob(x, '#d9b24c', [[0, 265], [330, 240], [330, 300], [0, 330]]); blob(x, '#6f9444', [[0, 325], [330, 295], [330, 410], [0, 410]]);
    blob(x, '#e3cfa0', [[178, 290], [200, 290], [235, 410], [130, 410]]);
    blob(x, '#f7f1e2', [[95, 195], [205, 195], [205, 292], [95, 292]]); blob(x, '#d8cdb8', [[205, 195], [255, 205], [255, 286], [205, 292]]);
    blob(x, '#b5482f', [[82, 200], [112, 146], [220, 146], [212, 200]]); blob(x, '#8c3524', [[220, 146], [266, 206], [212, 200]]); blob(x, '#a9674a', [[185, 122], [202, 122], [202, 155], [185, 155]]);
    blob(x, '#5a3a26', [[168, 238], [192, 238], [192, 291], [168, 291]]); for (const a of [110, 138]) { blob(x, '#3d6480', [[a, 222], [a + 18, 222], [a + 18, 250], [a, 250]]); line(x, '#f7f1e2', 2, [[a + 9, 222], [a + 9, 250]]); }
    line(x, '#5d4128', 9, [[290, 300], [288, 215]]); for (let i = 0; i < 16; i++) oval(x, ['#3f6b35', '#5a8740', '#2f5530'][i % 3], 288 + (r() - .5) * 62, 195 + (r() - .5) * 84, 19, 17);
    for (let i = 0; i < 44; i++) oval(x, ['#d2402f', '#f1d35a', '#f6f0e4'][i % 3], r() * W, 345 + r() * 62, 3.4, 3.4);
  },
  // a bicycle leaning on a sunny wall
  bici(x, r) {
    fade(x, '#e8b765', '#d8954f', 0, 320); fade(x, '#b9a58a', '#8d7a63', 320, H);
    for (let i = 0; i < 16; i++) { x.globalAlpha = .28; oval(x, i % 2 ? '#f3d08d' : '#b8743c', r() * W, r() * 300, 30 + r() * 30, 9); } x.globalAlpha = 1;
    blob(x, '#3f7a86', [[205, 40], [290, 40], [290, 150], [205, 150]]); blob(x, '#26505a', [[245, 40], [250, 40], [250, 150], [245, 150]]); blob(x, '#8a5a35', [[196, 150], [300, 150], [300, 164], [196, 164]]);
    for (let i = 0; i < 26; i++) oval(x, ['#c8392e', '#e56a4f', '#4d7d3c', '#3a6331'][i % 4], 204 + r() * 90, 136 + r() * 20, 6, 6);
    x.globalAlpha = .4; oval(x, '#4a3828', 165, 350, 140, 12); x.globalAlpha = 1;
    const A = [88, 290], B = [246, 290], R = 56;
    for (const [cx, cy] of [A, B]) { x.lineWidth = 7; x.strokeStyle = '#2c2723'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke(); for (let i = 0; i < 9; i++) line(x, '#efe3cc', 1.3, [[cx + Math.cos(i * .7) * R, cy + Math.sin(i * .7) * R], [cx - Math.cos(i * .7) * R, cy - Math.sin(i * .7) * R]]); }
    const seat = [126, 200], crank = [158, 292], head = [220, 204];
    for (const p of [[A, crank], [A, [131, 212]], [crank, seat], [[131, 214], head], [crank, [224, 222]], [head, B]]) line(x, '#c0302a', 8, p);
    line(x, '#c0302a', 7, [head, [214, 176]]); line(x, '#3a2a20', 7, [[196, 172], [214, 174], [240, 180], [238, 194]]); line(x, '#5a3a26', 13, [[106, 196], [146, 194]]); oval(x, '#3a2f28', ...crank, 13, 13); line(x, '#3a2f28', 6, [[144, 312], [172, 272]]);
    blob(x, '#c79a5b', [[222, 196], [274, 196], [266, 234], [230, 234]]); for (let i = 0; i < 14; i++) oval(x, ['#f3efe2', '#e9c445', '#7da24d'][i % 3], 226 + r() * 46, 180 + r() * 16, 8, 8);
  },
  // Jesus, as in the old portraits: long hair, a beard, a white tunic and a red cloak, light behind the head
  jesus(x) {
    fade(x, '#4a3a28', '#2a2019'); const g = x.createRadialGradient(165, 150, 20, 165, 150, 150); g.addColorStop(0, '#f6dc94'); g.addColorStop(.55, 'rgba(206,150,70,.75)'); g.addColorStop(1, 'rgba(74,58,40,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.lineWidth = 4; x.strokeStyle = '#f8e6ae'; x.beginPath(); x.arc(165, 145, 100, 0, 7); x.stroke();
    blob(x, '#4b2d1b', [[110, 120], [120, 76], [165, 56], [210, 76], [220, 120], [232, 200], [236, 275], [195, 290], [135, 290], [94, 275], [98, 200]]);
    blob(x, '#efe7d6', [[60, 410], [72, 318], [128, 278], [165, 300], [202, 278], [258, 318], [270, 410]]); blob(x, '#c99a78', [[142, 225], [188, 225], [192, 278], [165, 304], [138, 278]]);
    blob(x, '#a3322b', [[0, 410], [20, 330], [96, 284], [132, 300], [112, 410]]); blob(x, '#7c231f', [[270, 410], [250, 340], [226, 290], [310, 330], [330, 410]]); line(x, '#c9b99c', 3, [[150, 330], [156, 410]]); line(x, '#c9b99c', 3, [[190, 325], [184, 410]]);
    oval(x, '#dcae8a', 165, 158, 42, 62); x.globalAlpha = .35; oval(x, '#9a6244', 192, 165, 16, 48); x.globalAlpha = 1;
    blob(x, '#5a3620', [[126, 172], [140, 192], [165, 186], [190, 192], [204, 172], [198, 218], [165, 246], [132, 218]]); line(x, '#5a3620', 6, [[144, 192], [165, 185], [186, 192]]); oval(x, '#a85c4a', 165, 200, 12, 4);
    blob(x, '#5b3822', [[120, 150], [126, 100], [165, 72], [165, 90], [138, 112], [128, 165]]); blob(x, '#4b2d1b', [[210, 150], [204, 100], [165, 72], [165, 90], [192, 112], [202, 165]]);
    for (const s of [-1, 1]) { line(x, '#4b2d1b', 4, [[165 + s * 28, 136], [165 + s * 12, 134]]); oval(x, '#f3ead8', 165 + s * 19, 149, 9, 5); oval(x, '#4a3220', 165 + s * 19, 149, 4.4, 4.6); line(x, '#6b432b', 2.4, [[165 + s * 29, 148], [165 + s * 19, 143], [165 + s * 10, 149]]); }
    line(x, '#b98362', 5, [[167, 146], [171, 174], [160, 178]]); line(x, '#f0cba8', 4, [[163, 142], [164, 170]]);
  },
  // an ancient book, open, beside a candle
  libro(x) {
    fade(x, '#3b2c22', '#5a4030'); const g = x.createRadialGradient(250, 130, 8, 250, 150, 210); g.addColorStop(0, 'rgba(255,214,130,.95)'); g.addColorStop(.4, 'rgba(210,140,60,.5)'); g.addColorStop(1, 'rgba(60,40,28,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    blob(x, '#7a4a2a', [[0, 300], [330, 285], [330, 410], [0, 410]]); blob(x, '#93603a', [[0, 300], [330, 285], [330, 300], [0, 316]]);
    blob(x, '#f1e3bd', [[238, 175], [264, 175], [266, 285], [236, 285]]); oval(x, '#b98a3a', 251, 290, 36, 10); oval(x, '#ffdf8a', 251, 146, 9, 23); oval(x, '#fff8df', 251, 153, 4, 12); line(x, '#3a2a20', 2, [[251, 176], [251, 166]]);
    blob(x, '#5a2a1c', [[18, 290], [118, 270], [226, 296], [234, 350], [122, 372], [14, 348]]);
    blob(x, '#ead6a6', [[26, 280], [76, 262], [121, 280], [121, 356], [74, 338], [22, 340]]); blob(x, '#f5e7c0', [[121, 280], [168, 266], [222, 288], [228, 342], [172, 338], [121, 356]]); line(x, '#8a6a42', 4, [[121, 280], [121, 356]]);
    for (let i = 0; i < 6; i++) { line(x, '#7a5a3a', 2.4, [[38, 287 + i * 9], [76, 276 + i * 10], [110, 290 + i * 10]]); if (i) line(x, '#7a5a3a', 2.4, [[134, 290 + i * 10], [168, 278 + i * 10], [208, 293 + i * 8]]); }
    blob(x, '#b3342a', [[132, 280], [150, 275], [152, 296], [134, 300]]); blob(x, '#b3342a', [[118, 354], [126, 354], [130, 392], [122, 386], [114, 393]]);
    blob(x, '#6d3424', [[30, 236], [150, 226], [152, 252], [32, 262]]); blob(x, '#e5d2a6', [[150, 228], [158, 230], [158, 250], [152, 252]]); for (const a of [50, 126]) line(x, '#c79a45', 4, [[a, 235], [a + 2, 260]]);
  },
  // a bowl of fruit on a table
  fruta(x) {
    fade(x, '#5b6f64', '#3c4d47'); blob(x, '#b98452', [[0, 270], [330, 262], [330, 410], [0, 410]]); blob(x, '#f0e8d6', [[40, 300], [250, 288], [300, 410], [20, 410]]);
    x.globalAlpha = .4; oval(x, '#5a3c26', 172, 336, 118, 15); x.globalAlpha = 1;
    for (const [a, b, s, c, l] of [[118, 214, 37, '#c23a2c', '#e8806a'], [212, 212, 38, '#e58a2b', '#f7bd6c'], [165, 190, 39, '#d9b637', '#f5e08a'], [150, 232, 33, '#7f9c3e', '#b7cd72'], [196, 236, 31, '#b93228', '#e07262']]) { oval(x, c, a, b, s, s); x.globalAlpha = .75; oval(x, l, a - s * .3, b - s * .35, s * .42, s * .34); x.globalAlpha = 1; line(x, '#4a3420', 4, [[a + 3, b - s + 3], [a + 8, b - s - 9]]); }
    for (let i = 0; i < 17; i++) { const a = 244 + (i % 4) * 14 - Math.floor(i / 4) * 2, b = 224 + Math.floor(i / 4) * 16; oval(x, '#54305f', a, b, 9, 9); oval(x, '#9a74a6', a - 3, b - 3, 3, 3); }
    blob(x, '#3f6f8e', [[66, 240], [264, 240], [232, 316], [198, 334], [132, 334], [98, 316]]); blob(x, '#6b9bb5', [[66, 240], [264, 240], [260, 252], [70, 252]]); line(x, '#eaf0ea', 4, [[88, 282], [130, 292], [200, 292], [242, 282]]);
  },
};
export const PAINTINGS = Object.keys(SUBJECTS);

export function painting(name, x, seed = 7) {
  const r = rng(seed * 97 + 5);
  SUBJECTS[name](x, r);
  const src = x.getImageData(0, 0, W, H).data, at = (a, b) => { const i = (Math.min(H - 1, Math.max(0, b | 0)) * W + Math.min(W - 1, Math.max(0, a | 0))) * 4; return [src[i], src[i + 1], src[i + 2]]; };
  const grey = (a, b) => { const c = at(a, b); return c[0] * .3 + c[1] * .59 + c[2] * .11; };
  x.lineCap = 'round';
  for (const [n, len, w, alpha] of [[2600, 15, 6.5, .8], [5200, 8, 3.2, .8], [6500, 4.5, 1.7, .85]]) for (let i = 0; i < n; i++) {
    const a = r() * W, b = r() * H, gx = grey(a + 3, b) - grey(a - 3, b), gy = grey(a, b + 3) - grey(a, b - 3), edge = Math.hypot(gx, gy);
    if (w > 4 && edge > 16) continue;                                  // no broad strokes across an outline
    if (w < 2 && edge < 8 && r() < .5) continue;
    const turn = edge > 6 ? Math.atan2(gy, gx) + Math.PI / 2 : Math.sin(a * .013 + seed) + Math.cos(b * .011) * .8, k = (r() - .5) * 26, c = at(a, b).map(v => Math.max(0, Math.min(255, v + k)) | 0), l = len * (.6 + r() * .7) / 2 * (edge > 16 ? .6 : 1);
    x.globalAlpha = alpha; x.strokeStyle = `rgb(${c})`; x.lineWidth = w * (.7 + r() * .6);
    x.beginPath(); x.moveTo(a - Math.cos(turn) * l, b - Math.sin(turn) * l); x.lineTo(a + Math.cos(turn) * l, b + Math.sin(turn) * l); x.stroke();
  }
  x.globalAlpha = 1;
}
export const SIZE = [W, H];
