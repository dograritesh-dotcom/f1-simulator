'use strict';

// Normalized [x, y] waypoints in 0..1 space. Rendered via Catmull-Rom spline.
// Each track is drawn clockwise from the start/finish line.
const TRACK_DATA = {

  monza: {
    name: 'Autodromo Nazionale Monza',
    country: 'Italy',
    flag: '🇮🇹',
    length: 5.793,
    laps: 53,
    corners: 11,
    type: 'Power Circuit',
    blurb: 'The Temple of Speed! Monza is famous for its long straights and slipstreaming battles. Low downforce is the key here.',
    // Approx track outline — elongated oval with 3 chicanes
    pts: [
      [0.15,0.18],[0.30,0.16],[0.50,0.15],[0.68,0.14],[0.80,0.14],
      // Chicane 1 (Variante del Rettifilo)
      [0.83,0.14],[0.85,0.17],[0.83,0.21],[0.85,0.25],[0.84,0.28],
      // Curva Grande sweep down
      [0.85,0.38],[0.84,0.50],[0.80,0.62],[0.72,0.72],
      // Roggia chicane
      [0.66,0.77],[0.68,0.82],[0.64,0.86],[0.62,0.90],
      // Lesmo 1 & 2
      [0.55,0.93],[0.44,0.93],[0.34,0.90],[0.26,0.82],[0.21,0.72],
      // Ascari chicane
      [0.19,0.60],[0.20,0.50],[0.19,0.42],[0.21,0.35],[0.19,0.28],
      [0.21,0.22],[0.19,0.17],
      // Parabolica back to start
      [0.15,0.18],
    ],
    cornerMarkers: [
      { t:0.10, num:1,  name:'Variante del Rettifilo' },
      { t:0.19, num:3,  name:'Curva Grande' },
      { t:0.32, num:4,  name:'Variante della Roggia' },
      { t:0.42, num:6,  name:'Lesmo 1' },
      { t:0.47, num:7,  name:'Lesmo 2' },
      { t:0.57, num:8,  name:'Variante Ascari' },
      { t:0.78, num:11, name:'Parabolica' },
    ],
    drs: [{ s:0.0, e:0.09 }, { s:0.72, e:0.80 }],
    braking: [{ s:0.08, e:0.12 }, { s:0.30, e:0.34 }, { s:0.55, e:0.59 }],
    speedProfile: [320,280,220,310,200,280,200,280,200,260,200,300,310,320],
  },

  monaco: {
    name: 'Circuit de Monaco',
    country: 'Monaco',
    flag: '🇲🇨',
    length: 3.337,
    laps: 78,
    corners: 19,
    type: 'Street Circuit',
    blurb: 'The jewel of the calendar! Monaco demands perfection — one mistake and the wall is waiting. Maximum downforce, brave driver.',
    pts: [
      // Start/finish going right
      [0.68,0.80],[0.76,0.73],[0.80,0.62],[0.78,0.50],
      // Uphill Beau Rivage → Casino
      [0.72,0.38],[0.62,0.28],[0.50,0.24],[0.40,0.28],
      // Mirabeau → Grand Hotel hairpin
      [0.30,0.38],[0.24,0.50],[0.20,0.63],
      [0.22,0.75],[0.28,0.82],[0.36,0.86],
      // Portier → Tunnel
      [0.46,0.88],[0.56,0.90],[0.68,0.90],[0.80,0.88],
      // Chicane + Tabac
      [0.85,0.82],[0.82,0.76],[0.76,0.76],
      // Swimming pool section
      [0.74,0.82],[0.72,0.88],[0.68,0.88],[0.66,0.82],[0.68,0.80],
    ],
    cornerMarkers: [
      { t:0.06, num:1,  name:'Sainte Dévote' },
      { t:0.18, num:5,  name:'Casino Square' },
      { t:0.28, num:8,  name:'Mirabeau' },
      { t:0.35, num:10, name:'Grand Hôtel Hairpin' },
      { t:0.45, num:12, name:'Portier' },
      { t:0.57, num:13, name:'Tunnel Exit' },
      { t:0.63, num:14, name:'Nouvelle Chicane' },
      { t:0.70, num:15, name:'Tabac' },
      { t:0.78, num:17, name:'La Rascasse' },
      { t:0.86, num:19, name:'Anthony Noghes' },
    ],
    drs: [{ s:0.0, e:0.05 }, { s:0.52, e:0.60 }],
    braking: [{ s:0.05, e:0.09 }, { s:0.27, e:0.31 }, { s:0.60, e:0.64 }],
    speedProfile: [280,240,160,200,120,160,120,100,120,180,240,200,180,160,180,160,160,140,160],
  },

  silverstone: {
    name: 'Silverstone Circuit',
    country: 'United Kingdom',
    flag: '🇬🇧',
    length: 5.891,
    laps: 52,
    corners: 18,
    type: 'High-Speed',
    blurb: 'Home of the British Grand Prix! Fast sweeping corners test tyre wear like nowhere else. Copse and Maggotts are iconic.',
    pts: [
      // Start/finish straight
      [0.25,0.72],[0.40,0.72],[0.55,0.72],
      // Copse (fast right)
      [0.66,0.70],[0.72,0.64],[0.74,0.56],
      // Maggotts/Becketts/Chapel S-bends
      [0.72,0.46],[0.68,0.38],[0.72,0.30],[0.76,0.24],[0.72,0.18],
      [0.66,0.14],[0.58,0.14],[0.50,0.16],
      // Hangar straight
      [0.40,0.20],[0.28,0.22],
      // Stowe → Vale → Club
      [0.18,0.26],[0.14,0.34],[0.14,0.44],
      [0.18,0.54],[0.16,0.62],[0.18,0.70],[0.25,0.72],
    ],
    cornerMarkers: [
      { t:0.12, num:1,  name:'Copse' },
      { t:0.20, num:3,  name:'Maggotts' },
      { t:0.26, num:5,  name:'Becketts' },
      { t:0.32, num:6,  name:'Chapel' },
      { t:0.56, num:9,  name:'Stowe' },
      { t:0.66, num:13, name:'Vale' },
      { t:0.73, num:15, name:'Club' },
      { t:0.83, num:17, name:'Abbey' },
      { t:0.92, num:18, name:'Village' },
    ],
    drs: [{ s:0.0, e:0.10 }, { s:0.40, e:0.54 }],
    braking: [{ s:0.10, e:0.14 }, { s:0.54, e:0.58 }, { s:0.64, e:0.68 }],
    speedProfile: [300,280,260,240,200,220,240,280,300,260,220,200,240,260,280,280,260,240],
  },

  spa: {
    name: 'Circuit de Spa-Francorchamps',
    country: 'Belgium',
    flag: '🇧🇪',
    length: 7.004,
    laps: 44,
    corners: 20,
    type: 'Classic Circuit',
    blurb: 'Spa has everything — fast corners, tight hairpins, and the famous Eau Rouge hill climb. Weather can change in minutes!',
    pts: [
      // Start/finish to La Source hairpin
      [0.25,0.30],[0.40,0.28],[0.55,0.26],[0.68,0.25],
      [0.75,0.28],[0.78,0.36],[0.72,0.42],[0.65,0.44],
      // Eau Rouge / Raidillon climb
      [0.56,0.42],[0.50,0.38],[0.46,0.32],[0.44,0.26],
      [0.44,0.18],[0.48,0.12],[0.55,0.10],[0.64,0.10],
      // Kemmel straight & Les Combes
      [0.74,0.12],[0.80,0.14],[0.82,0.20],[0.80,0.28],
      // Pouhon
      [0.75,0.38],[0.70,0.48],[0.68,0.58],[0.70,0.66],
      // Stavelot → Blanchimont
      [0.64,0.72],[0.54,0.76],[0.42,0.76],
      [0.30,0.72],[0.20,0.64],[0.18,0.54],[0.20,0.44],
      // Bus Stop chicane back to start
      [0.22,0.36],[0.20,0.30],[0.25,0.30],
    ],
    cornerMarkers: [
      { t:0.12, num:1,  name:'La Source' },
      { t:0.22, num:3,  name:'Eau Rouge' },
      { t:0.28, num:4,  name:'Raidillon' },
      { t:0.42, num:7,  name:'Les Combes' },
      { t:0.55, num:10, name:'Pouhon' },
      { t:0.68, num:14, name:'Stavelot' },
      { t:0.78, num:17, name:'Blanchimont' },
      { t:0.90, num:19, name:'Bus Stop Chicane' },
    ],
    drs: [{ s:0.0, e:0.11 }, { s:0.36, e:0.42 }],
    braking: [{ s:0.11, e:0.14 }, { s:0.40, e:0.44 }, { s:0.86, e:0.90 }],
    speedProfile: [330,120,150,200,280,320,200,240,200,180,200,240,280,300,260,280,310,320,200,160],
  },

  suzuka: {
    name: 'Suzuka International Racing Course',
    country: 'Japan',
    flag: '🇯🇵',
    length: 5.807,
    laps: 53,
    corners: 18,
    type: 'Figure-8 Classic',
    blurb: 'Suzuka is unique — a figure-of-eight layout! The Esses, Degner, 130R… drivers love it. Get the balance perfect here.',
    pts: [
      // Start/finish
      [0.30,0.82],[0.44,0.82],[0.56,0.82],
      // First corner sweep right
      [0.66,0.80],[0.72,0.74],[0.74,0.64],
      // S-curves (Esses)
      [0.72,0.54],[0.66,0.46],[0.70,0.38],[0.74,0.30],[0.70,0.22],
      // Degner curves & hairpin
      [0.62,0.16],[0.52,0.14],[0.44,0.16],[0.40,0.24],[0.42,0.34],
      // Cross-over point (the figure-8 bridge)
      [0.44,0.44],[0.42,0.54],
      // Spoon curve
      [0.36,0.62],[0.26,0.64],[0.18,0.60],[0.16,0.50],
      // 130R
      [0.18,0.40],[0.22,0.30],[0.24,0.22],
      // Casio Triangle chicane
      [0.24,0.30],[0.22,0.38],[0.24,0.50],
      // Back straight to start
      [0.24,0.64],[0.26,0.76],[0.30,0.82],
    ],
    cornerMarkers: [
      { t:0.10, num:1,  name:'First Curve' },
      { t:0.20, num:3,  name:'The Esses' },
      { t:0.34, num:7,  name:'Degner 1' },
      { t:0.40, num:9,  name:'Hairpin' },
      { t:0.52, num:11, name:'Spoon Curve' },
      { t:0.64, num:14, name:'130R' },
      { t:0.70, num:16, name:'Casio Triangle' },
    ],
    drs: [{ s:0.0, e:0.08 }, { s:0.80, e:0.92 }],
    braking: [{ s:0.08, e:0.12 }, { s:0.38, e:0.42 }, { s:0.68, e:0.72 }],
    speedProfile: [300,240,200,220,200,220,240,180,200,240,200,180,240,280,300,200,200,280],
  },

  singapore: {
    name: 'Marina Bay Street Circuit',
    country: 'Singapore',
    flag: '🇸🇬',
    length: 4.940,
    laps: 62,
    corners: 23,
    type: 'Night Street Circuit',
    blurb: 'The only night race! Singapore is the slowest circuit — bumpy streets, concrete walls, and no room for error under the lights.',
    pts: [
      // Start/finish straight
      [0.52,0.20],[0.66,0.20],[0.74,0.22],[0.78,0.28],
      // Turn 1-5 complex
      [0.78,0.36],[0.74,0.42],[0.68,0.44],[0.62,0.42],
      [0.56,0.36],[0.52,0.30],[0.48,0.36],
      // Long right-hand section
      [0.44,0.44],[0.40,0.54],[0.38,0.64],[0.38,0.74],
      // Bottom of circuit
      [0.42,0.82],[0.50,0.86],[0.58,0.86],
      // Right side going back up
      [0.66,0.82],[0.72,0.74],[0.76,0.64],[0.76,0.54],
      [0.74,0.44],[0.68,0.38],
      // Top section
      [0.62,0.34],[0.58,0.28],[0.56,0.20],
    ],
    cornerMarkers: [
      { t:0.08,  num:1,  name:'Turn 1' },
      { t:0.18,  num:5,  name:'Andersen Bridge' },
      { t:0.28,  num:7,  name:'Turn 7' },
      { t:0.40,  num:10, name:'Raffles Boulevard' },
      { t:0.54,  num:13, name:'Turn 13' },
      { t:0.65,  num:16, name:'Turn 16' },
      { t:0.78,  num:18, name:'Republic Blvd' },
      { t:0.88,  num:20, name:'Esplanade Drive' },
    ],
    drs: [{ s:0.0, e:0.06 }, { s:0.54, e:0.62 }],
    braking: [{ s:0.06, e:0.10 }, { s:0.27, e:0.31 }, { s:0.62, e:0.66 }],
    speedProfile: [290,180,140,160,140,160,140,120,140,160,140,160,180,140,160,180,200,160,140,160,140,120,140],
  },

  hungaroring: {
    name: 'Hungaroring',
    country: 'Hungary',
    flag: '🇭🇺',
    length: 4.381,
    laps: 70,
    corners: 14,
    type: 'Twisty Circuit',
    blurb: 'Monaco of the East! The Hungaroring is very tight and twisty with only one real overtaking spot. Qualifying here is everything.',
    pts: [
      [0.28,0.32],[0.42,0.30],[0.56,0.28],[0.68,0.28],
      // T1 tight right
      [0.74,0.32],[0.76,0.40],[0.72,0.48],
      // S-section
      [0.66,0.54],[0.58,0.56],[0.50,0.52],[0.44,0.46],
      [0.40,0.54],[0.38,0.62],[0.40,0.70],
      // Long right hander
      [0.46,0.76],[0.54,0.80],[0.62,0.80],[0.70,0.76],
      [0.74,0.68],[0.74,0.58],
      // Back section
      [0.68,0.50],[0.60,0.44],[0.50,0.40],[0.40,0.38],
      [0.32,0.36],[0.26,0.34],[0.28,0.32],
    ],
    cornerMarkers: [
      { t:0.10, num:1,  name:'Turn 1' },
      { t:0.20, num:2,  name:'Turn 2' },
      { t:0.30, num:4,  name:'Turn 4' },
      { t:0.40, num:6,  name:'Turn 6' },
      { t:0.52, num:8,  name:'Turn 8' },
      { t:0.64, num:11, name:'Turn 11' },
      { t:0.76, num:12, name:'Turn 12' },
      { t:0.88, num:14, name:'Turn 14' },
    ],
    drs: [{ s:0.0, e:0.08 }],
    braking: [{ s:0.08, e:0.12 }, { s:0.38, e:0.42 }, { s:0.60, e:0.64 }],
    speedProfile: [290,180,160,180,160,180,160,140,160,180,180,160,160,200],
  },

  bahrain: {
    name: 'Bahrain International Circuit',
    country: 'Bahrain',
    flag: '🇧🇭',
    length: 5.412,
    laps: 57,
    corners: 15,
    type: 'Desert Circuit',
    blurb: 'Under the floodlights of the desert! Bahrain opens the season most years. Medium downforce, hot track, heavy tyre wear.',
    pts: [
      // Pit straight
      [0.20,0.35],[0.36,0.33],[0.52,0.32],[0.65,0.32],
      // Turn 1-2 complex
      [0.74,0.34],[0.78,0.42],[0.74,0.50],[0.66,0.54],
      // Turn 3-4
      [0.58,0.50],[0.52,0.46],[0.48,0.40],[0.50,0.32],
      // Straight to hairpin (T10)
      [0.54,0.24],[0.64,0.20],[0.74,0.22],[0.78,0.30],[0.76,0.40],
      // Through 11-12-13
      [0.72,0.50],[0.66,0.60],[0.58,0.66],[0.48,0.68],
      [0.38,0.66],[0.28,0.62],[0.20,0.54],
      // Turn 14-15 back to start
      [0.16,0.46],[0.16,0.38],[0.20,0.35],
    ],
    cornerMarkers: [
      { t:0.10, num:1,  name:'Turn 1' },
      { t:0.16, num:2,  name:'Turn 2' },
      { t:0.24, num:4,  name:'Turn 4' },
      { t:0.36, num:6,  name:'Turn 6' },
      { t:0.48, num:10, name:'Hairpin' },
      { t:0.60, num:11, name:'Turn 11' },
      { t:0.72, num:13, name:'Turn 13' },
      { t:0.86, num:14, name:'Turn 14' },
      { t:0.94, num:15, name:'Turn 15' },
    ],
    drs: [{ s:0.0, e:0.08 }, { s:0.44, e:0.52 }],
    braking: [{ s:0.08, e:0.12 }, { s:0.30, e:0.34 }, { s:0.48, e:0.52 }],
    speedProfile: [315,190,200,260,280,200,220,240,200,140,200,240,220,200,260],
  },
};

// F1 car components for the school panel
const F1_SCHOOL = [
  {
    id: 'chassis',
    name: 'Chassis',
    emoji: '🦴',
    color: '#888',
    tagline: "The car's skeleton",
    description: "The strong backbone that supports the driver and engine, like the car's skeleton. Made from super-strong carbon fibre — lighter than aluminium but stronger than steel!",
    funFact: '🔬 A Formula 1 chassis weighs less than 80kg — that\'s lighter than most people!',
    svgHighlight: 'chassis',
  },
  {
    id: 'frontwing',
    name: 'Front Wing',
    emoji: '🪁',
    color: '#0090ff',
    tagline: 'Steers air, grips corners',
    description: "Helps steer the car by pushing air down for grip on turns. The front wing also sends air around the tyres so everything behind it gets clean, smooth air. It slices the air first!",
    funFact: '💨 The front wing generates up to 200kg of downforce at top speed — like having a baby elephant sit on the nose!',
    svgHighlight: 'frontwing',
  },
  {
    id: 'rearwing',
    name: 'Rear Wing',
    emoji: '🪂',
    color: '#e10600',
    tagline: 'Pushes air back for grip',
    description: "Creates downforce by directing air backward, like a fan in reverse. The DRS (Drag Reduction System) can open the rear wing flat on straights to go faster!",
    funFact: '🏎️ Without the rear wing, an F1 car going 200km/h could literally take off like an aeroplane!',
    svgHighlight: 'rearwing',
  },
  {
    id: 'wheels',
    name: 'Wheels & Axles',
    emoji: '🔄',
    color: '#ffd700',
    tagline: 'Roll at incredible speed',
    description: "Four wheels on rods (axles) that let the car roll super-fast! F1 tyres are made from special rubber compounds — some are soft for speed, some are hard to last longer.",
    funFact: '🌡️ F1 tyres reach 110°C (230°F) during a race — hotter than boiling water! That\'s what makes them grip.',
    svgHighlight: 'wheels',
  },
  {
    id: 'sidepods',
    name: 'Nose & Side Pods',
    emoji: '🛡️',
    color: '#00d66b',
    tagline: 'Cuts drag, cools the engine',
    description: "Aerodynamic covers that reduce drag and cool the engine. The side pods have radiators inside — like the car's cooling system. Air goes in through the opening and carries heat away.",
    funFact: '🌬️ The radiators in side pods cool 1000°C exhaust gases. Without them the engine would melt in seconds!',
    svgHighlight: 'sidepods',
  },
  {
    id: 'diffuser',
    name: 'Diffuser',
    emoji: '🌀',
    color: '#ff8c00',
    tagline: "The floor's vacuum cleaner",
    description: "Imagine the car's belly is like a vacuum cleaner sucking it down! The diffuser is the wide, fan-shaped part at the back bottom — it speeds up air leaving from under the car, making low-pressure magic that pushes the car onto the track for better turns. No wings needed!",
    funFact: '⚡ A well-tuned diffuser can generate MORE downforce than both wings combined — pure magic!',
    svgHighlight: 'diffuser',
  },
];
