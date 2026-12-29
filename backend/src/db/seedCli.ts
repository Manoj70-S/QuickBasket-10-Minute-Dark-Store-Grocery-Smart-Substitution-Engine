import path from 'node:path';
import { openDatabase } from './database.js';
import { seedDatabase } from './seed.js';
import { SystemClock } from '../domain/clock.js';

const dbPath = process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'quickbasket.db');
const db = openDatabase(dbPath);
seedDatabase(db, new SystemClock());
db.close();
console.log(`Seeded QuickBasket database at ${dbPath}`);
