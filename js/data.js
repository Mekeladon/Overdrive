// ===== Overdrive Football — static league data =====
'use strict';

const DATA = {
  leagueName: 'Overdrive Football League',
  leagueAbbr: 'OFL',
  bowlName: 'Overdrive Bowl',
  startYear: 2027,

  conferences: {
    WFC: { name: 'Western Football Conference', abbr: 'WFC' },
    EFC: { name: 'Eastern Football Conference', abbr: 'EFC' },
  },

  divisions: ['East', 'North', 'South', 'West'],

  // Cities are flavor text only — edit freely.
  teams: [
    { name: 'Rebels',     city: 'Phoenix',       abbr: 'REB', conf: 'WFC', div: 'South', c1: '#c8102e', c2: '#0b1f3a' },
    { name: 'Admirals',   city: 'San Diego',     abbr: 'ADM', conf: 'WFC', div: 'West', c1: '#14284b', c2: '#d4a72c' },
    { name: 'Storm',      city: 'Portland',      abbr: 'STM', conf: 'WFC', div: 'North', c1: '#3c5a78', c2: '#f2d530' },
    { name: 'Force',      city: 'Denver',        abbr: 'FRC', conf: 'WFC', div: 'North', c1: '#0f8b8d', c2: '#161616' },
    { name: 'Warriors',   city: 'Salt Lake',     abbr: 'WAR', conf: 'WFC', div: 'North', c1: '#6d1a36', c2: '#f0b323' },
    { name: 'Megalodons', city: 'San Francisco', abbr: 'MEG', conf: 'WFC', div: 'West', c1: '#1e6fb8', c2: '#9aa8b6' },
    { name: 'Vipers',     city: 'Miami',         abbr: 'VIP', conf: 'EFC', div: 'South', c1: '#4fae2a', c2: '#151515' },
    { name: 'Spartans',   city: 'Detroit',       abbr: 'SPA', conf: 'EFC', div: 'North', c1: '#b86b25', c2: '#2a1a10' },
    { name: 'Royals',     city: 'Charlotte',     abbr: 'ROY', conf: 'EFC', div: 'South', c1: '#5a2d91', c2: '#e8c547' },
    { name: 'Pharaohs',   city: 'Memphis',       abbr: 'PHA', conf: 'EFC', div: 'West', c1: '#d9a520', c2: '#1f3a93' },
    { name: 'Knights',    city: 'Boston',        abbr: 'KNI', conf: 'EFC', div: 'East', c1: '#1f5e3a', c2: '#c4ccd4' },
    { name: 'Dragons',    city: 'New York',      abbr: 'DRG', conf: 'EFC', div: 'East', c1: '#d1462f', c2: '#1a1a1a' },
    // Expansion teams. New teams always go at the end: a team's place in this list is its id in saved leagues.
    { name: 'Scorpions',  city: 'El Paso',       abbr: 'SCO', conf: 'WFC', div: 'South', c1: '#d9c08f', c2: '#15120e' },
    { name: 'Volcanoes',  city: 'Honolulu',      abbr: 'VOL', conf: 'WFC', div: 'West', c1: '#ff7414', c2: '#2c2b31' },
    { name: 'Mammoths',   city: 'Buffalo',       abbr: 'MAM', conf: 'EFC', div: 'East', c1: '#5f3d24', c2: '#a6dcf2' },
    { name: 'Sentinels',  city: 'Philadelphia',  abbr: 'SEN', conf: 'EFC', div: 'East', c1: '#b3bcc7', c2: '#c4161c' },
    { name: 'Sabertooths', city: 'Los Angeles',   abbr: 'SAB', conf: 'WFC', div: 'West', c1: '#f7d716', c2: '#141414' },
    { name: 'Sasquatch',   city: 'Seattle',       abbr: 'SAS', conf: 'WFC', div: 'North', c1: '#66742c', c2: '#dcbb86' },
    { name: 'Matadors',    city: 'San Antonio',   abbr: 'MAT', conf: 'WFC', div: 'South', c1: '#e8318a', c2: '#f7cf4d' },
    { name: 'Meteors',     city: 'Houston',       abbr: 'MET', conf: 'WFC', div: 'South', c1: '#34259c', c2: '#2fd0ee' },
    { name: 'Marshals',    city: 'Dallas',        abbr: 'MAR', conf: 'WFC', div: 'East', c1: '#f1e4c3', c2: '#a2441c' },
    { name: 'Minotaurs',   city: 'Kansas City',   abbr: 'MTR', conf: 'WFC', div: 'East', c1: '#1c1a1d', c2: '#e11d28' },
    { name: 'Glaciers',    city: 'Minneapolis',   abbr: 'GLA', conf: 'WFC', div: 'East', c1: '#bfe5f5', c2: '#133060' },
    { name: 'Twisters',    city: 'Oklahoma City', abbr: 'TWI', conf: 'WFC', div: 'East', c1: '#62cfaa', c2: '#2d3338' },
    { name: 'Vultures',    city: 'Cleveland',     abbr: 'VUL', conf: 'EFC', div: 'North', c1: '#a8421c', c2: '#2b2b30' },
    { name: 'Rhinos',      city: 'Pittsburgh',    abbr: 'RHI', conf: 'EFC', div: 'North', c1: '#4c565f', c2: '#a6e22e' },
    { name: 'Timberjacks', city: 'Toronto',       abbr: 'TIM', conf: 'EFC', div: 'North', c1: '#9c1b20', c2: '#101010' },
    { name: 'Firebirds',   city: 'Atlanta',       abbr: 'FIR', conf: 'EFC', div: 'South', c1: '#ff2b14', c2: '#ffd21f' },
    { name: 'Crocodiles',  city: 'New Orleans',   abbr: 'CRO', conf: 'EFC', div: 'South', c1: '#008f5b', c2: '#5d2586' },
    { name: 'Griffins',    city: 'Chicago',       abbr: 'GRI', conf: 'EFC', div: 'West', c1: '#63b4e8', c2: '#cf1f30' },
    { name: 'Outlaws',     city: 'Nashville',     abbr: 'OUT', conf: 'EFC', div: 'West', c1: '#13161a', c2: '#1fcac3' },
    { name: 'Jackals',     city: 'Indianapolis',  abbr: 'JAC', conf: 'EFC', div: 'West', c1: '#f4f4f4', c2: '#151515', check: true },
  ],

  // Roster template: how many players each team keeps at each position, and how many start.
  positions: {
    QB: { name: 'Quarterback',     roster: 2, start: 1, nums: [1, 19],  side: 'O' },
    RB: { name: 'Running Back',    roster: 3, start: 1, nums: [20, 39], side: 'O' },
    WR: { name: 'Wide Receiver',   roster: 5, start: 3, nums: [10, 19, 80, 89], side: 'O' },
    TE: { name: 'Tight End',       roster: 2, start: 1, nums: [80, 89, 40, 49], side: 'O' },
    OL: { name: 'Offensive Line',  roster: 7, start: 5, nums: [60, 79], side: 'O' },
    DL: { name: 'Defensive Line',  roster: 6, start: 4, nums: [90, 99, 70, 79], side: 'D' },
    LB: { name: 'Linebacker',      roster: 4, start: 3, nums: [50, 59, 40, 49], side: 'D' },
    CB: { name: 'Cornerback',      roster: 4, start: 2, nums: [20, 39], side: 'D' },
    S:  { name: 'Safety',          roster: 3, start: 2, nums: [20, 49], side: 'D' },
    K:  { name: 'Kicker',          roster: 1, start: 1, nums: [1, 19],  side: 'ST' },
    P:  { name: 'Punter',          roster: 1, start: 1, nums: [1, 19],  side: 'ST' },
  },
  posOrder: ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P'],
  rosterMax: 44,

  attrNames: {
    spd: 'Speed', str: 'Strength', agi: 'Agility', thp: 'Throw Power', tha: 'Throw Accuracy',
    cat: 'Catching', blk: 'Blocking', tkl: 'Tackling', cov: 'Coverage', kpw: 'Kick Power', kac: 'Kick Accuracy',
    sta: 'Stamina',
  },
  // Stamina is not part of OVR. It controls how fast a player tires while sprinting.
  staAdj: { QB: 0, RB: 5, WR: 5, TE: 0, OL: -3, DL: -5, LB: 2, CB: 5, S: 3, K: -12, P: -12 },
  // Attribute weights that make up each position's overall rating
  ovrWeights: {
    QB: { tha: 0.45, thp: 0.3, spd: 0.1, agi: 0.15 },
    RB: { spd: 0.35, agi: 0.3, str: 0.2, cat: 0.15 },
    WR: { spd: 0.35, cat: 0.4, agi: 0.25 },
    TE: { cat: 0.35, blk: 0.35, str: 0.15, spd: 0.15 },
    OL: { blk: 0.6, str: 0.4 },
    DL: { str: 0.4, tkl: 0.3, spd: 0.2, agi: 0.1 },
    LB: { tkl: 0.4, str: 0.2, spd: 0.2, cov: 0.2 },
    CB: { cov: 0.45, spd: 0.35, agi: 0.2 },
    S:  { cov: 0.35, tkl: 0.3, spd: 0.35 },
    K:  { kpw: 0.5, kac: 0.5 },
    P:  { kpw: 0.6, kac: 0.4 },
  },
  // Offsets from a player's quality level for non-core attributes
  attrOffsets: {
    QB: { str: -15, cat: -30, blk: -40, tkl: -50, cov: -50, kpw: -45, kac: -45 },
    RB: { thp: -40, tha: -45, blk: -15, tkl: -40, cov: -45, kpw: -50, kac: -50 },
    WR: { str: -20, thp: -40, tha: -45, blk: -25, tkl: -45, cov: -35, kpw: -50, kac: -50 },
    TE: { agi: -10, thp: -45, tha: -50, tkl: -40, cov: -45, kpw: -50, kac: -50 },
    OL: { spd: -30, agi: -20, thp: -55, tha: -55, cat: -45, tkl: -35, cov: -55, kpw: -55, kac: -55 },
    DL: { thp: -55, tha: -55, cat: -45, blk: -20, cov: -40, kpw: -55, kac: -55 },
    LB: { agi: -5, thp: -55, tha: -55, cat: -25, blk: -25, kpw: -55, kac: -55 },
    CB: { str: -20, thp: -55, tha: -55, cat: -15, blk: -40, tkl: -15, kpw: -55, kac: -55 },
    S:  { str: -10, agi: -5, thp: -55, tha: -55, cat: -20, blk: -35, kpw: -55, kac: -55 },
    K:  { spd: -30, str: -35, agi: -30, thp: -40, tha: -45, cat: -45, blk: -55, tkl: -55, cov: -55 },
    P:  { spd: -30, str: -30, agi: -30, thp: -35, tha: -40, cat: -45, blk: -55, tkl: -55, cov: -55 },
  },
  sizes: { // [heightInches min,max], [weight min,max]
    QB: [[73, 78], [205, 235]], RB: [[68, 73], [195, 230]], WR: [[69, 77], [175, 215]],
    TE: [[75, 79], [240, 265]], OL: [[75, 80], [295, 340]], DL: [[74, 79], [270, 320]],
    LB: [[72, 76], [225, 250]], CB: [[69, 74], [180, 200]], S: [[70, 75], [195, 215]],
    K: [[69, 75], [180, 210]], P: [[71, 76], [195, 220]],
  },

  collegeConfs: {
    'Pacific Union':     ['Sierra Pacific', 'Cascade', 'Redwood', 'Evergreen', 'Harbor City', 'Golden Coast'],
    'Mountain Six':      ['Big Sky', 'Canyon State', 'Mesa', 'Desert Sun', 'Summit', 'Iron Valley'],
    'Heartland Ten':     ['Northern Plains', 'Great Lakes', 'Prairie A&M', 'Heartland', 'Midland', 'Thunder Bay'],
    'Southern Alliance': ['Bayou State', 'Magnolia State', 'Gulf Coast', 'Ozark', 'Lone Star Poly', 'Sun Coast'],
    'Atlantic League':   ['Tidewater', 'Hudson Valley', 'Keystone', 'Capital City', 'Pine Barrens', 'Granite State Tech'],
    'Coastal Athletic':  ['Coastal Tech', 'Blue Ridge', 'Bluegrass', 'Appalachian Tech', 'Twin Rivers', 'Ridgeview State'],
  },

  firstNames: [
    'Aaron', 'Adrian', 'Alex', 'Andre', 'Anthony', 'Antonio', 'Austin', 'Bennett', 'Blake', 'Brandon', 'Brady', 'Brent',
    'Brian', 'Bryce', 'Caleb', 'Calvin', 'Cameron', 'Carlos', 'Carter', 'Chase', 'Chris', 'Cole', 'Colin', 'Connor',
    'Corey', 'Curtis', 'Dakota', 'Damien', 'Dante', 'Darius', 'Darnell', 'David', 'Dawson', 'Deandre', 'Demetrius',
    'Derek', 'Devin', 'Devonte', 'Dominic', 'Drew', 'Dylan', 'Eddie', 'Elijah', 'Eli', 'Emmanuel', 'Eric', 'Ethan',
    'Evan', 'Felix', 'Gabe', 'Garrett', 'Grant', 'Greg', 'Hayden', 'Hunter', 'Isaac', 'Isaiah', 'Jabari', 'Jace',
    'Jackson', 'Jalen', 'Jamal', 'Jamison', 'Jared', 'Jason', 'Javier', 'Jaylen', 'Jerome', 'Jesse', 'Joel', 'Jordan',
    'Josh', 'Julian', 'Justin', 'Kade', 'Kareem', 'Keenan', 'Keith', 'Kendall', 'Kevin', 'Kobe', 'Kyle', 'Lamar',
    'Landon', 'Lance', 'Leon', 'Logan', 'Lucas', 'Luis', 'Malik', 'Marcus', 'Mario', 'Mason', 'Matt', 'Micah',
    'Miles', 'Nate', 'Nico', 'Noah', 'Omar', 'Owen', 'Parker', 'Preston', 'Quentin', 'Quincy', 'Rashad', 'Reggie',
    'Riley', 'Roman', 'Ryan', 'Sam', 'Seth', 'Shane', 'Spencer', 'Terrell', 'Theo', 'Tony', 'Travis', 'Trent',
    'Trey', 'Tristan', 'Ty', 'Tyler', 'Tyrone', 'Victor', 'Wade', 'Wes', 'Xavier', 'Zach', 'Zion', 'Kai', 'Mateo',
    'Rafael', 'Tobias', 'Desmond', 'Cedric', 'Rodney', 'Vince', 'Brock', 'Colt', 'Dion', 'Ezra', 'Fletcher',
  ],
  lastNames: [
    'Adams', 'Alexander', 'Allen', 'Anderson', 'Armstrong', 'Bailey', 'Baker', 'Banks', 'Barnes', 'Bell', 'Bennett',
    'Booker', 'Bradley', 'Brooks', 'Brown', 'Bryant', 'Burke', 'Butler', 'Caldwell', 'Campbell', 'Carter', 'Castillo',
    'Chambers', 'Chapman', 'Clark', 'Coleman', 'Collins', 'Cooper', 'Cox', 'Crawford', 'Cruz', 'Daniels', 'Davis',
    'Dawson', 'Dixon', 'Douglas', 'Duncan', 'Edwards', 'Ellis', 'Evans', 'Fields', 'Fisher', 'Fleming', 'Flores',
    'Ford', 'Foster', 'Fox', 'Franklin', 'Freeman', 'Garcia', 'Gardner', 'Gibson', 'Gordon', 'Graham', 'Grant',
    'Graves', 'Gray', 'Green', 'Griffin', 'Hall', 'Hamilton', 'Harper', 'Harris', 'Hart', 'Hayes', 'Henderson',
    'Hill', 'Holland', 'Holmes', 'Howard', 'Hudson', 'Hughes', 'Hunt', 'Jackson', 'James', 'Jenkins', 'Johnson',
    'Jones', 'Jordan', 'Keller', 'Kelly', 'Kennedy', 'King', 'Knight', 'Lane', 'Lawson', 'Lee', 'Lewis', 'Lopez',
    'Lowe', 'Marshall', 'Martin', 'Martinez', 'Mason', 'Matthews', 'McCoy', 'McDaniel', 'Miller', 'Mills', 'Mitchell',
    'Moore', 'Morales', 'Morgan', 'Morris', 'Murphy', 'Murray', 'Nelson', 'Nichols', 'Norris', 'Owens', 'Palmer',
    'Parker', 'Patterson', 'Payne', 'Perry', 'Peters', 'Phillips', 'Pierce', 'Porter', 'Powell', 'Price', 'Ramirez',
    'Ramsey', 'Reed', 'Reyes', 'Reynolds', 'Rhodes', 'Rice', 'Richards', 'Riley', 'Rivera', 'Roberts', 'Robinson',
    'Rodgers', 'Rogers', 'Ross', 'Russell', 'Sanders', 'Scott', 'Shaw', 'Simmons', 'Sims', 'Smith', 'Spencer',
    'Stanley', 'Stephens', 'Stewart', 'Stone', 'Sullivan', 'Taylor', 'Thomas', 'Thompson', 'Torres', 'Tucker',
    'Turner', 'Vaughn', 'Wade', 'Walker', 'Wallace', 'Ward', 'Warren', 'Washington', 'Watkins', 'Watson', 'Webb',
    'Wells', 'West', 'Wheeler', 'White', 'Wilkins', 'Williams', 'Willis', 'Wilson', 'Wood', 'Woods', 'Wright',
    'Young', 'Okafor', 'Nakamura', 'Fontenot', 'Delgado', 'Kowalski', 'Lindqvist', 'Mahoney', 'Tuilagi', 'Ivanov',
    'Abernathy', 'Blackwood', 'Castellano', 'Dunleavy', 'Everhart', 'Galloway', 'Hollister', 'Ingram', 'Jefferson',
    'Kingsley', 'Langford', 'Mercer', 'Northcutt', 'Oakley', 'Prescott', 'Quarles', 'Redding', 'Salazar', 'Thornton',
  ],

  hometowns: [
    'Austin, TX', 'Mobile, AL', 'Fresno, CA', 'Tampa, FL', 'Akron, OH', 'Tulsa, OK', 'Macon, GA', 'Boise, ID',
    'Omaha, NE', 'Toledo, OH', 'Baton Rouge, LA', 'Columbia, SC', 'Raleigh, NC', 'Eugene, OR', 'Tucson, AZ',
    'El Paso, TX', 'Spokane, WA', 'Knoxville, TN', 'Lexington, KY', 'Wichita, KS', 'Little Rock, AR', 'Jackson, MS',
    'Richmond, VA', 'Pittsburgh, PA', 'Newark, NJ', 'Hartford, CT', 'Buffalo, NY', 'Gary, IN', 'Flint, MI',
    'Madison, WI', 'Des Moines, IA', 'Sioux Falls, SD', 'Reno, NV', 'Albuquerque, NM', 'Honolulu, HI',
    'Anchorage, AK', 'Savannah, GA', 'Orlando, FL', 'Houston, TX', 'Long Beach, CA', 'Oakland, CA', 'Compton, CA',
    'Chicago, IL', 'St. Louis, MO', 'Cleveland, OH', 'Baltimore, MD', 'Memphis, TN', 'Shreveport, LA', 'Dallas, TX',
  ],
};

DATA.colleges = [];
for (const conf in DATA.collegeConfs) {
  for (const c of DATA.collegeConfs[conf]) DATA.colleges.push({ name: c, conf });
}
