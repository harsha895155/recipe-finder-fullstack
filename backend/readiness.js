// A tiny shared schema probe keeps startup and dependency readiness in sync.
function checkRecipes(db) {
  return db.query('SELECT id,cooked,planned_date,priority FROM recipe_finder.recipes LIMIT 1');
}
async function checkAvatar(db, driver) {
  if (driver === 'postgres') {
    await db.query('SELECT user_id FROM recipe_finder.avatar_bytes LIMIT 1');
  }
}
async function checkReadiness(db, driver) {
  await checkRecipes(db);
  await checkAvatar(db, driver);
}
module.exports = { checkRecipes, checkAvatar, checkReadiness };
