export const POOKIE_WORDS = [
  'pookie', 'cutie', 'patootie', 'jaanu', 'my shona', 'bubu', 'sweetie', 'pookie bear', 'cutu', 'babu',
  'snookums', 'honey bun', 'my pookie', 'laddu', 'cupcake', 'hi cutie', 'munchkin', 'angel', 'pookie pie', 'baby',
];

// Lays the words out in reading order, one letter per cell. Hearts replace every
// gap, because empty cells show up as dark dashes across the skin.
// Rows start at different points of the list so columns never line up.
export function layoutWords(words, cols, rows) {
  const clean = words.map((w) => w.trim()).filter(Boolean);
  const list = clean.length ? clean : POOKIE_WORDS;
  const cells = new Array(cols * rows);
  let w = 0, line = [];
  for (let row = 0; row < rows; row++) {
    line = [];
    w = row * 7;
    while (line.length < cols + 12) line.push(...Array.from(list[w++ % list.length].replace(/\s+/g, '♥')), '♥');
    const shift = (row * 5) % 11;
    for (let c = 0; c < cols; c++) cells[row * cols + c] = line[c + shift];
  }
  return cells;
}
