export type ThemePreference = 'system' | 'light' | 'dark';

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  nickname: string | null; // opțional, unic, litere mici
  bio: string | null;
  email: string;
  theme: ThemePreference;
  isGuest: boolean;
};

/** Ce se poate modifica din Edit profile. */
export type ProfileInput = {
  firstName: string;
  lastName: string;
  nickname: string;
  bio: string;
  email: string;
};

export type Duration = '1h' | '2h' | '3h+';

export type Interest = 'architecture' | 'history' | 'coffee' | 'parks' | 'art' | 'food';

export type Coord = { latitude: number; longitude: number };

export type City = {
  id: string;
  name: string;
  country?: string; // cod ISO, ex. "RO"
  coord: Coord; // centrul orașului
};

export type StartPoint = {
  id: string;
  label: string;
  isGps?: boolean;
  coord?: Coord; // lipsește pentru GPS (se ia la generare)
};

export type WalkPreferences = {
  city: City;
  duration: Duration;
  interests: Interest[];
  start: StartPoint;
};

export type Stop = {
  id: string;
  name: string;
  blurb: string;
  coord: Coord;
  visitMinutes: number; // cât stai la oprire
  kind?: string; // tipul din OpenStreetMap ("cafe", "museum"…), la rutele generate
};

// Drumul dintre două opriri consecutive (stops[i] → stops[i + 1]).
export type Leg = {
  walkMinutes: number;
  meters: number;
};

// Forma pe care o va întoarce și backend-ul.
// Ordinea din `stops` ESTE ordinea de parcurgere (o alege cine creează ruta).
export type Route = {
  id: string;
  title: string;
  duration: Duration;
  pace: string;
  stops: Stop[];
  legs: Leg[]; // stops.length - 1 elemente
  path: Coord[]; // linia de desenat pe hartă (pe străzi, dacă `streets`)
  streets?: boolean; // true = legs și path vin de la motorul de rutare, nu din estimare
  waypoints?: Coord[]; // punctul de pe stradă de lângă fiecare oprire (cu `streets`)
  totalMinutes: number; // opriri + mers
  distanceKm: number;
  tags?: string[]; // interesele pentru care a fost făcută (ex. Architecture, History)
};

// Povestea unui loc (Place story).
export type PlaceStory = {
  category: string;
  area: string;
  story: string;
  tip: string;
  source?: 'wikipedia' | 'osm' | 'ai'; // scrisă de Rovi (după Wikipedia, după datele OSM sau fără surse); lipsește la cele scrise de noi
};
