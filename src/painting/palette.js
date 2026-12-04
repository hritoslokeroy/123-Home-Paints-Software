const shades = {
  Neutrals: [
    ['Chalk White', '#F7F4EB'], ['Soft Linen', '#EDE6D8'], ['Oat Milk', '#DED1BE'], ['Dune', '#C8B5A0'],
    ['Mushroom', '#AB9B8A'], ['Pebble', '#A19B93'], ['Smoked Taupe', '#7D7065'], ['Graphite', '#555753'],
  ],
  Greens: [
    ['Mint Haze', '#D6E3D7'], ['Soft Sage', '#A6B593'], ['Eucalyptus', '#8DAA99'], ['Olive Grove', '#90906C'],
    ['Fern', '#697D59'], ['Coastal Teal', '#507B74'], ['Woodland', '#4B614C'], ['Pine Shade', '#384C43'],
  ],
  Blues: [
    ['Sea Salt', '#DCE6E8'], ['Pale Sky', '#C4D5E4'], ['Rainwashed Blue', '#A6BECF'], ['Blue Mist', '#849EAF'],
    ['Harbour', '#627D96'], ['Slate Blue', '#526780'], ['Ink Blue', '#394D68'], ['Midnight', '#2E3C51'],
  ],
  Warms: [
    ['Vanilla Cream', '#F2E5C7'], ['Apricot Wash', '#EED5BE'], ['Sandstone', '#DCC398'], ['Honey Ochre', '#C6A063'],
    ['Pink Clay', '#CB9D90'], ['Desert Rose', '#B88177'], ['Terracotta', '#AB6954'], ['Red Earth', '#854F47'],
  ],
  Purples: [
    ['Lavender Veil', '#E3DCEB'], ['Lilac Mist', '#CFC5DA'], ['Dusty Mauve', '#AD9AAC'], ['Heather', '#9984A1'],
    ['Mulberry', '#765A70'], ['Deep Plum', '#624C64'],
  ],
};

export const colourFamilies = ['All', ...Object.keys(shades)];
export const paintColours = Object.entries(shades).flatMap(([family, colours]) => colours.map(([name, hex]) => ({ name, hex, family })));
export const demoColour = paintColours.find(colour => colour.name === 'Soft Sage');
