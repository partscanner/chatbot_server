import 'dotenv/config';
import mongoose from 'mongoose';

/**
 * Reusable Mongoose connector for CLI scripts and services.
 * Throws a descriptive error if MONGODB_URI is missing.
 */
export async function connectMongo(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      '[DB] MONGODB_URI environment variable is not set. ' +
        'Please add it to your .env file.'
    );
  }

  // Reuse existing connection if already open
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri);
  console.log('[DB] Connected');

  return mongoose;
}

