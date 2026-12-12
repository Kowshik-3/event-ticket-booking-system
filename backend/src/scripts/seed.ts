import 'dotenv/config';
import { loadConfig } from '../config';
import { openDatabase } from '../db/connection';
import { systemClock } from '../domain/clock';
import { seedDatabase } from './seedData';

/** `npm run seed`: creates the first admin (from ADMIN_EMAIL / ADMIN_PASSWORD) and sample events. */
function main() {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = process.env.ADMIN_NAME?.trim() || 'Box Office';

  if (!email || !email.includes('@')) {
    console.error('ADMIN_EMAIL is missing or invalid. Set it in backend/.env (see .env.example).');
    process.exit(1);
  }
  if (password.length < 8 || password.length > 128) {
    console.error('ADMIN_PASSWORD must be 8-128 characters. Set it in backend/.env (see .env.example).');
    process.exit(1);
  }

  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  try {
    const result = seedDatabase(db, systemClock, { email, password, name });
    console.log(result.adminCreated ? `Admin ${email} created.` : `Admin ${email} already exists, left unchanged.`);
    console.log(`Events created: ${result.eventsCreated.join(', ') || 'none'}`);
    if (result.eventsSkipped.length) {
      console.log(`Events already present (skipped): ${result.eventsSkipped.join(', ')}`);
    }
  } finally {
    db.close();
  }
}

main();
