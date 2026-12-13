// The campaign: three battlefields the banner company must cross before
// dusk. Each map teaches one idea — hold the crossing, fight through
// cover, then break a fortified keep yard. Rows use terrain.js codes.

export const MAPS = [
  {
    name: 'I · The Ford at Low Water',
    objective: 'Rout the raiders',
    intro: 'Raiders hold the far bank. Cross by the bridge or wade the '
      + 'shallows — but a unit mid-stream is an easy target. Put Bram on '
      + 'the bridge and let the river narrow their numbers.',
    rows: [
      '....f..w.f..',
      '..f....w.f..',
      '....h..w....',
      ',,,,,,bb,,,,',
      '...f...w.f..',
      '.f.....s....',
      '....h..w.f..',
      '..f....w....',
      '.....f.w.h..',
    ],
    allies: [
      ['knight', 'Bram', 1, 4], ['archer', 'Sella', 0, 2],
      ['mage', 'Odric', 0, 6], ['cleric', 'Miren', 1, 6],
    ],
    foes: [
      ['raider', 'Raider', 9, 3], ['raider', 'Raider', 10, 5],
      ['slinger', 'Slinger', 11, 2], ['raider', 'Raider', 9, 6],
      ['slinger', 'Slinger', 10, 7],
    ],
  },
  {
    name: 'II · The Ruined Mill',
    objective: 'Clear the mill yard',
    intro: 'The mill burned years ago; its walls still stop arrows. '
      + 'Fight from the ruins, mind the hexer — she strips armour before '
      + 'the brute arrives. Kill her first if you can reach her.',
    rows: [
      '.ff...rr..f.',
      '.f..h.rr....',
      '....rr..hh..',
      '..f.rr....f.',
      '....,,..rr..',
      '.hh.,,.rr.f.',
      '....,,......',
      '.f..,,..ff..',
      '....,,....h.',
    ],
    allies: [
      ['knight', 'Bram', 1, 7], ['archer', 'Sella', 0, 5],
      ['mage', 'Odric', 1, 8], ['cleric', 'Miren', 2, 7],
    ],
    foes: [
      ['raider', 'Raider', 8, 2], ['raider', 'Raider', 10, 4],
      ['slinger', 'Slinger', 11, 1], ['hexer', 'Hexer', 9, 1],
      ['brute', 'Brute', 10, 6], ['raider', 'Raider', 7, 5],
    ],
  },
  {
    name: 'III · The Bell Keep Yard',
    objective: 'Break the keep guard',
    intro: 'Last light, last gate. The keep guard fights from hills and '
      + 'ruins with a brute on the road. Spend your abilities early — '
      + 'there is no fourth battlefield to save them for.',
    rows: [
      'hh..f....ff.',
      'h...rr..f...',
      '..f.rr...h..',
      '....,,,,....',
      '.f..,,,,.rr.',
      '....,,,,.rr.',
      '..h.,,,,....',
      '.ff.,,,,..f.',
      '....,,,,..hh',
    ],
    allies: [
      ['knight', 'Bram', 1, 4], ['archer', 'Sella', 0, 2],
      ['mage', 'Odric', 0, 6], ['cleric', 'Miren', 1, 6],
    ],
    foes: [
      ['brute', 'Brute', 8, 4], ['raider', 'Raider', 7, 2],
      ['raider', 'Raider', 7, 6], ['hexer', 'Hexer', 10, 3],
      ['slinger', 'Slinger', 11, 1],
      ['hexer', 'Hexer', 10, 6],
    ],
  },
];

// Between battles the company catches its breath: pick one boon.
export const BOONS = [
  { id: 'feast', title: '🍖 Field Feast', text: 'Everyone heals 14 HP before the next battle.' },
  { id: 'whetstone', title: '⚔ Whetstones', text: 'Every weapon is honed: +2 attack for the whole company.' },
  { id: 'plating', title: '🛡 Salvaged Plating', text: '+6 max HP and +1 defence for everyone.' },
  { id: 'boots', title: '🥾 Marching Boots', text: '+1 movement for everyone. Positioning wins battles.' },
  { id: 'banner', title: '🚩 New Banner', text: 'Abilities recharge 1 turn faster; everyone heals 6 HP.' },
];
