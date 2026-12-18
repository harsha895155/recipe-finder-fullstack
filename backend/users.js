const { randomUUID } = require('node:crypto');
const db = require('./db');
async function create({ name, email, passwordHash }) {
  const { rows } = await db.query(
    'INSERT INTO recipe_finder.users (id,name,email,password_hash) VALUES ($1,$2,$3,$4) RETURNING id AS _id,name,email,role',
    [randomUUID(),name,email,passwordHash]
  );
  return rows[0];
}
async function byEmail(email) {
  const { rows } = await db.query(
    'SELECT id AS _id,name,email,role,password_hash AS "passwordHash" FROM recipe_finder.users WHERE email=$1',[email]
  );
  return rows[0];
}
async function byId(id) {
  const { rows } = await db.query(
    'SELECT id AS _id,name,email,role FROM recipe_finder.users WHERE id=$1',[id]
  );
  return rows[0];
}
module.exports={create,byEmail,byId};
