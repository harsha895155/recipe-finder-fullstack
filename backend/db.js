const { readFile } = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Pool } = require('pg');
let connection;

function configure(client) {
  connection = client;
}
function connect() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL.');
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Expected PostgreSQL URL.');
  const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if (process.env.NODE_ENV === 'production' && local) throw new Error('Production database must be explicitly configured.');
  for (const key of ['sslmode','ssl','sslcert','sslkey','sslrootcert','uselibpqcompat']) url.searchParams.delete(key);
  const ca = /(^|\.)supabase\.com$|(^|\.)supabase\.co$/.test(url.hostname)
    ? readFileSync(join(__dirname,'certs/supabase-ca.pem'),'utf8') : undefined;
  configure(new Pool({
    connectionString:url.toString(), ssl:local?false:{rejectUnauthorized:true,servername:url.hostname,...(ca?{ca}:{})},
    max:5, connectionTimeoutMillis:5000, statement_timeout:5000, query_timeout:6000
  }));
  connection.on('error', () => console.error('A PostgreSQL connection closed unexpectedly.'));
}

function query(sql, params = []) {
  if (!connection) throw new Error('Database not configured.');
  return connection.query(sql, params);
}
async function migrate() {
  for (const file of ['001_recipe_finder.sql','002_recipe_cooked.sql','003_recipe_planning.sql','004_avatar_storage.sql']) {
    const sql = await readFile(join(__dirname,'sql',file),'utf8');
    if (typeof connection.exec === 'function') await connection.exec(sql);
    else await connection.query(sql);
  }
}
async function close() {
  if (connection?.end) await connection.end();
  else if(connection?.close) await connection.close();
  connection=undefined;
}
module.exports = { configure, connect, query, migrate, close };
