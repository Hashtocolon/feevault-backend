const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();
const { ensureAdminSchema } = require('./adminSchemaInit');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('⚠️ WARNING: DATABASE_URL is not set in environment or .env file!');
}

const isLocalhost = connectionString && (connectionString.includes('localhost') || connectionString.includes('127.0.0.1'));
const useSSL = isLocalhost ? false : { rejectUnauthorized: false };

const pool = new Pool({
  connectionString,
  ssl: useSSL,
});

async function initDatabase() {
  if (!connectionString) return;

  let client;
  try {
    client = await pool.connect();
    console.log('✅ Connected to Neon PostgreSQL database successfully!');

    const checkRes = await client.query("SELECT to_regclass('public.users');");
    const tableExists = checkRes.rows[0].to_regclass !== null;

    if (!tableExists) {
      console.log('⚠️ Tables not found. Executing schema.sql...');
      const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
      await client.query(schemaSql);
      console.log('🎉 Base PostgreSQL schema initialized!');
    }
  } catch (err) {
    console.error('❌ PostgreSQL connection/initialization error:', err.message);
  } finally {
    if (client) client.release();
  }

  try {
    await ensureAdminSchema(pool);
  } catch (err) {
    console.error('❌ Admin schema migration error:', err.message);
  }
}

const ready = initDatabase();

module.exports = {
  pool,
  ready,
  query: (text, params) => pool.query(text, params),
};
