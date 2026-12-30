// Six days, one goddess, one old taxi. Original story and characters.
// Only words live here: what happens in each mission is in game.js, in the methods m1 to m6.
//
// DAYS      the days of the festival
// LINES     the dialogue. m1 is said at the start of mission 1; m1b, m1c and so on come later in it,
//           and m3w when you win the race. Each line is [who, what they say]
// MISSIONS  the six jobs, in order
// To change what people say, edit the text in LINES. Names must match the cast in game.js.
/** The day names. MISSIONS points into this list with its day number. */
export const DAYS = ['Mahalaya', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Dashami'];
/** Dialogue, as lists of [speaker, text]. game.js shows them with talk(). */
export const LINES = {
  m1: [
    ['Haru Kaku', 'You drive like your father. That is not praise.'],
    [
      'Haru Kaku',
      'She was built in 1962, and I have driven her since 1987. On Dashami night her permit ends. Twenty rounds of paint, and then the scrapyard.',
    ],
    [
      'Haru Kaku',
      'So. One last Puja. My niece Mini is on the Delhi train. Fetch her from Howrah, and bring my taxi back with four doors.',
    ],
  ],
  m1b: [
    ['Mini', 'You are not Kaku.'],
    ['Mini', 'Never mind. Take the bridge. I have been dreaming about that bridge for three years.'],
  ],
  m1c: [
    ['Mini', 'Smell that? Shiuli flowers and diesel. I am home.'],
    ['Mini', 'Oh. Is this the pandal? Why is half of it still bamboo?'],
    ['Haru Kaku', 'Because the committee is twenty thousand rupees short. That is why.'],
  ],
  m2: [
    [
      'Shefali-di',
      'Five clay cups. Five clerks at Writers’ Building. They have the committee’s permit under a paperweight.',
    ],
    ['Shefali-di', 'The road has holes. The cups have no lids. Think about that before you use the brake.'],
  ],
  m2c: [
    ['Boro Babu', 'Hot. And full. In thirty years nobody has brought me a full cup.'],
    ['Boro Babu', 'Here is your permit. I signed it. Do not tell anyone I was quick about it.'],
  ],
  m3: [
    ['Montu', 'Nice museum piece. Does it come with a guide?'],
    [
      'Montu',
      'My club has a pandal shaped like a rocket. Yours has a tarpaulin. Race me round the Maidan. Five thousand says the rocket wins.',
    ],
    ['Mini', 'Take the five thousand.'],
  ],
  m3w: [['Montu', 'The gear slipped. Also the sun was in my eyes. Also, here is your money.']],
  m4: [
    [
      'Nimai Pal',
      'Forty days I have worked on her. This morning I painted the eyes. After that, she is looking at you.',
    ],
    ['Nimai Pal', 'River clay and straw. She will not forgive a pothole, and I will not forgive you.'],
  ],
  m4c: [
    ['Haru Kaku', 'Slowly. Slowly! There.'],
    ['Mini', 'Everybody has stopped talking. Have you noticed?'],
  ],
  m5: [
    ['Mini', 'Ashtami, and the dhakis are stuck in the rain in three different places. No drums, no Puja.'],
    ['Mini', 'Pick them up before evening. And turn on the wipers. Do we have wipers?'],
  ],
  m5c: [['Dhaki Bishu', 'We played in the back seat all the way. Your left door is a very good drum.']],
  m6: [
    ['Haru Kaku', 'Dashami. She goes back to the river tonight, and at midnight so does my permit.'],
    ['Haru Kaku', 'Walk her to the ghat. Do not hurry. Nobody ever wants to arrive.'],
  ],
  m6c: [
    ['Haru Kaku', 'Asche bochhor abar hobe. Next year, again.'],
    [
      'Mini',
      'About next year. The committee voted. The theme of the pandal is one yellow taxi. The real one. On a stage, with lights.',
    ],
    ['Haru Kaku', 'A stage?'],
    [
      'Mini',
      'She will need a driver to start the engine every evening. It is a legal requirement. I wrote it.',
    ],
  ],
};
/**
 * The six missions.
 * id: the method in game.js and the opening lines above. t, bn: title in English and Bengali.
 * day: number in DAYS, from 0. h: hour of the day it starts, so 16.2 is just after four.
 * who: the person to talk to. sum: the line under the title.
 */
export const MISSIONS = [
  {
    id: 'm1',
    t: 'The Delhi Train',
    bn: 'দিল্লির ট্রেন',
    day: 0,
    h: 7.1,
    who: 'Haru Kaku',
    sum: 'Fetch Mini from Howrah Station',
  },
  {
    id: 'm2',
    t: 'Five Cups, No Lids',
    bn: 'পাঁচ ভাঁড় চা',
    day: 1,
    h: 10.2,
    who: 'Shefali-di',
    sum: 'Carry hot tea to Writers’ Building',
  },
  {
    id: 'm3',
    t: 'Round the Maidan',
    bn: 'ময়দানের বাজি',
    day: 2,
    h: 16.2,
    who: 'Montu',
    sum: 'Race Montu’s blue car',
  },
  {
    id: 'm4',
    t: 'Ma Comes Home',
    bn: 'মা আসছেন',
    day: 3,
    h: 8.3,
    who: 'Nimai Pal',
    sum: 'Drive the goddess from Kumortuli',
  },
  {
    id: 'm5',
    t: 'Drummers in the Rain',
    bn: 'বৃষ্টিতে ঢাক',
    day: 4,
    h: 15.2,
    who: 'Mini',
    sum: 'Collect three dhakis in a storm',
  },
  {
    id: 'm6',
    t: 'The River Takes Her Back',
    bn: 'বিসর্জন',
    day: 5,
    h: 18.7,
    who: 'Haru Kaku',
    sum: 'Walk her to the ghat',
  },
];
