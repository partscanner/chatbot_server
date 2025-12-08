/**
 * Mock repository for demo/testing purposes.
 * Generates realistic synthetic data without DB connection.
 */
import dayjs from 'dayjs';

// Seeded random number generator for reproducibility
class SeededRandom {
  private seed: number;

  constructor(seed = 42) {
    this.seed = seed;
  }

  // Simple LCG algorithm
  next(): number {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }

  // Random integer between min and max (inclusive)
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  // Random float between min and max
  float(min: number, max: number): number {
    return this.next() * (max - min) + min;
  }

  // Pick random item from array
  pick<T>(arr: T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  // Pick n unique random items from array
  pickN<T>(arr: T[], n: number): T[] {
    const shuffled = [...arr].sort(() => this.next() - 0.5);
    return shuffled.slice(0, Math.min(n, arr.length));
  }
}

// Sample data for realistic generation
const VEHICLE_MAKES = [
  { make: 'Toyota', models: ['Corolla', 'Camry', 'RAV4', 'Yaris', 'Highlander', 'Prius'] },
  { make: 'Honda', models: ['Civic', 'Accord', 'CR-V', 'HR-V', 'Fit', 'Jazz'] },
  { make: 'Hyundai', models: ['Elantra', 'Sonata', 'Tucson', 'Santa Fe', 'i10', 'i20'] },
  { make: 'Kia', models: ['Sportage', 'Sorento', 'Rio', 'Picanto', 'Ceed', 'Stinger'] },
  { make: 'Mazda', models: ['Mazda3', 'Mazda6', 'CX-5', 'CX-30', 'MX-5', 'CX-3'] },
  { make: 'Nissan', models: ['Qashqai', 'Juke', 'X-Trail', 'Leaf', 'Micra', 'Note'] },
  { make: 'Volkswagen', models: ['Golf', 'Polo', 'Passat', 'Tiguan', 'T-Roc', 'ID.4'] },
  { make: 'Ford', models: ['Focus', 'Fiesta', 'Kuga', 'Puma', 'Mustang', 'EcoSport'] },
  { make: 'Suzuki', models: ['Swift', 'Vitara', 'Jimny', 'Baleno', 'Ignis', 'S-Cross'] },
  { make: 'Mitsubishi', models: ['Outlander', 'ASX', 'Eclipse Cross', 'L200', 'Mirage'] },
  { make: 'Škoda', models: ['Octavia', 'Fabia', 'Superb', 'Kodiaq', 'Karoq', 'Scala'] },
  { make: 'Seat', models: ['Leon', 'Ibiza', 'Arona', 'Ateca', 'Tarraco'] },
  { make: 'Renault', models: ['Clio', 'Megane', 'Captur', 'Kadjar', 'Zoe'] },
  { make: 'Peugeot', models: ['208', '308', '3008', '2008', '5008', '508'] },
  { make: 'Citroën', models: ['C3', 'C4', 'C5 Aircross', 'Berlingo', 'DS3'] },
];

const PART_DESCRIPTIONS = [
  'פנס קדמי ימין',
  'פנס קדמי שמאל',
  'פנס אחורי ימין',
  'פנס אחורי שמאל',
  'מראה צד ימין',
  'מראה צד שמאל',
  'פגוש קדמי',
  'פגוש אחורי',
  'גריל קדמי',
  'מכסה מנוע',
  'דלת קדמית ימין',
  'דלת קדמית שמאל',
  'דלת אחורית ימין',
  'דלת אחורית שמאל',
  'כנף קדמית ימין',
  'כנף קדמית שמאל',
  'רדיאטור',
  'מזגן - קומפרסור',
  'מזגן - קונדנסר',
  'בולם קדמי ימין',
  'בולם קדמי שמאל',
  'בולם אחורי ימין',
  'בולם אחורי שמאל',
  'תושבת מנוע',
  'מצמד',
  'תיבת הילוכים',
  'סטרטר',
  'דינמו',
  'פילטר שמן',
  'פילטר אוויר',
  'רצועת טיימינג',
  'משאבת מים',
  'משאבת הגה',
  'טורבו',
  'צינור פליטה',
  'קטליזטור',
  'גלגל סגסוגת',
  'צמיג',
  'מערכת בלמים',
  'דיסק בלם קדמי',
  'דיסק בלם אחורי',
  'רפידות בלם',
  'כבל יד',
  'מערכת מולטימדיה',
  'לוח שעונים',
  'הגה',
  'מושב נהג',
  'מושב נוסע',
  'חגורת בטיחות',
  'כרית אוויר',
];

const PLATE_PREFIXES = ['12', '23', '34', '45', '56', '67', '78', '89', '90', '01'];

export interface MockMetrics {
  distinctUsersWhoWrote: number;
  reachedHumanHandoff: number;
  usersWithMoreThanOneInbound: number;
  vehiclePartPairs: Array<{
    createdAt: Date;
    plate: string | null;
    vehicleMake: string | null;
    vehicleModel: string | null;
    year: number | null;
    partDescription: string | null;
  }>;
  usersWon: number;
}

export interface MockParams {
  from?: string;
  to?: string;
  limit?: number;
  seed?: number;
}

/**
 * Generate mock metrics that look realistic.
 */
export async function gatherAllMetrics(params: MockParams = {}): Promise<MockMetrics> {
  const rng = new SeededRandom(params.seed ?? 42);

  // Calculate date range
  const startDate = params.from ? dayjs(params.from) : dayjs().subtract(60, 'days');
  const endDate = params.to ? dayjs(params.to) : dayjs();
  const daysDiff = Math.max(1, endDate.diff(startDate, 'days'));

  // Scale factor based on date range (60 days = 1.0)
  const scale = daysDiff / 60;

  // Generate base metrics with realistic ratios
  const distinctUsersWhoWrote = Math.round(rng.int(120, 250) * scale);
  const handoffRatio = rng.float(0.4, 0.65);
  const repeatRatio = rng.float(0.2, 0.35);
  const wonRatio = rng.float(0.1, 0.2);

  const reachedHumanHandoff = Math.round(distinctUsersWhoWrote * handoffRatio);
  const usersWithMoreThanOneInbound = Math.round(distinctUsersWhoWrote * repeatRatio);
  const usersWon = Math.round(distinctUsersWhoWrote * wonRatio);

  // Generate vehicle-part pairs
  const pairsCount = Math.min(
    params.limit ?? 2000,
    Math.round(rng.int(300, 800) * scale)
  );

  const vehiclePartPairs = [];

  for (let i = 0; i < pairsCount; i++) {
    // Random date within range
    const randomDays = rng.int(0, daysDiff);
    const randomHours = rng.int(0, 23);
    const randomMinutes = rng.int(0, 59);
    const createdAt = startDate
      .add(randomDays, 'days')
      .add(randomHours, 'hours')
      .add(randomMinutes, 'minutes')
      .toDate();

    // Random vehicle
    const makeData = rng.pick(VEHICLE_MAKES);
    const model = rng.pick(makeData.models);
    const year = rng.int(2008, 2024);

    // Random plate (70% have plate, 30% null)
    const hasPlate = rng.next() > 0.3;
    const plate = hasPlate
      ? `${rng.pick(PLATE_PREFIXES)}-${rng.int(100, 999)}-${rng.int(10, 99)}`
      : null;

    // Random part
    const partDescription = rng.pick(PART_DESCRIPTIONS);

    vehiclePartPairs.push({
      createdAt,
      plate,
      vehicleMake: makeData.make,
      vehicleModel: model,
      year,
      partDescription,
    });
  }

  // Sort by createdAt descending
  vehiclePartPairs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return {
    distinctUsersWhoWrote,
    reachedHumanHandoff,
    usersWithMoreThanOneInbound,
    vehiclePartPairs,
    usersWon,
  };
}

/**
 * Individual metric functions for consistency with real repository.
 */
export async function countDistinctUsersWhoWrote(params: MockParams = {}): Promise<number> {
  const metrics = await gatherAllMetrics(params);
  return metrics.distinctUsersWhoWrote;
}

export async function countUsersReachedHumanHandoff(params: MockParams = {}): Promise<number> {
  const metrics = await gatherAllMetrics(params);
  return metrics.reachedHumanHandoff;
}

export async function countUsersWithMoreThanOneInbound(params: MockParams = {}): Promise<number> {
  const metrics = await gatherAllMetrics(params);
  return metrics.usersWithMoreThanOneInbound;
}

export async function listVehiclePartPairs(
  params: MockParams = {}
): Promise<MockMetrics['vehiclePartPairs']> {
  const metrics = await gatherAllMetrics(params);
  return metrics.vehiclePartPairs;
}

export async function countUsersWithWonStatus(params: MockParams = {}): Promise<number> {
  const metrics = await gatherAllMetrics(params);
  return metrics.usersWon;
}

