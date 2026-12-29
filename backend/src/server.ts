import path from 'node:path';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT ?? 4000);
const DB_PATH = process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'quickbasket.db');

const { app } = createApp({ dbPath: DB_PATH, seed: true, enableTimerSweep: true });

app.listen(PORT, () => {
  console.log(`QuickBasket API listening on http://localhost:${PORT} (DB: ${DB_PATH})`);
});
