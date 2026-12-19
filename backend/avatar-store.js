const { randomUUID } = require('node:crypto');
const db = require('./db');
const { MAX_BYTES } = require('./avatar-content');
const { HttpError } = require('./middleware/errors');
const PREFIX = 'managed/day31/';
const BUCKET = 'recipe-avatar-private';
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const unavailable = () => new HttpError(503, 'AVATAR_STORAGE_UNAVAILABLE', 'Avatar storage is temporarily unavailable.');

function createBucketAdapter(env, fetchImpl = fetch) {
  const { AVATAR_SUPABASE_URL: supplied, AVATAR_SUPABASE_PUBLISHABLE_KEY: key,
    AVATAR_SUPABASE_MACHINE_EMAIL: email, AVATAR_SUPABASE_MACHINE_PASSWORD: password,
    AVATAR_SUPABASE_MACHINE_ID: uid } = env;
  let origin;
  try {
    const url = new URL(supplied);
    if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) ||
      url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash ||
      !key?.startsWith('sb_publishable_') || !email || !password || !UUID.test(uid || '')) throw new Error();
    origin = url.origin;
  } catch { throw unavailable(); }
  let auth = null;
  let pending = null;
  async function send(path, options) {
    try {
      return await fetchImpl(origin + path, { ...options, redirect:'error', signal:AbortSignal.timeout(10_000) });
    } catch { throw unavailable(); }
  }
  async function signIn(previous) {
    let response;
    if (previous?.refresh) {
      response = await send('/auth/v1/token?grant_type=refresh_token', {
        method:'POST', headers:{apikey:key,'Content-Type':'application/json'},
        body:JSON.stringify({ refresh_token:previous.refresh }),
      });
    }
    if (!response?.ok) {
      response = await send('/auth/v1/token?grant_type=password', {
        method:'POST', headers:{apikey:key,'Content-Type':'application/json'},
        body:JSON.stringify({email,password}),
      });
    }
    if (!response.ok) throw unavailable();
    const data = await response.json().catch(() => null);
    if (!data || data.user?.id !== uid || typeof data.access_token !== 'string' ||
       typeof data.refresh_token !== 'string' || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw unavailable();
    const session = { access:data.access_token, refresh:data.refresh_token, expires:Date.now()+data.expires_in*1000 };
    auth = session;
    return session;
  }
  function session(forceFrom) {
    if (auth && auth !== forceFrom && auth.expires > Date.now() + 20_000) return Promise.resolve(auth);
    if (!pending) pending = signIn(auth).finally(() => { pending = null; });
    return pending;
  }
  async function storage(path, options) {
    const perform = identity => send('/storage/v1/object/' + path, {
      ...options, headers:{...options.headers,apikey:key,Authorization:'Bearer '+identity.access},
    });
    const identity = await session();
    const result = await perform(identity);
    return result.status === 401 ? perform(await session(identity)) : result;
  }
  function checkedPath(object) {
    if (!object.startsWith(PREFIX)) throw unavailable();
    const [owner, revision, ...rest] = object.slice(PREFIX.length).split('/');
    if (!UUID.test(owner || '') || !UUID.test(revision || '') || rest.length) throw unavailable();
    return object;
  }
  return {
    async put(object, image) {
      const result = await storage(BUCKET+'/'+checkedPath(object), {
        method:'POST', headers:{'Content-Type':image.mediaType,'x-upsert':'false'}, body:image.bytes,
      });
      if (!result.ok) throw unavailable();
    },
    async get(object) {
      const result = await storage('authenticated/'+BUCKET+'/'+checkedPath(object), {method:'GET'});
      if (!result.ok || !result.body || Number(result.headers.get('content-length')) > MAX_BYTES) throw unavailable();
      const chunks = [];
      let total=0;
      try {
        for await (const chunk of result.body) {
          total += chunk.length;
          if (total > MAX_BYTES) throw unavailable();
          chunks.push(chunk);
        }
      } catch { throw unavailable(); }
      return Buffer.concat(chunks);
    },
    async delete(objects) {
      const result = await storage(BUCKET, {method:'DELETE',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({prefixes:objects.map(checkedPath)})});
      if (!result.ok) throw unavailable();
    },
  };
}

function createPostgresStore() {
  return {
    async get(owner) {
      const {rows:[row]}=await db.query('SELECT media_type,contents FROM recipe_finder.avatar_bytes WHERE user_id=$1',[owner]);
      return row?{mediaType:row.media_type,bytes:Buffer.from(row.contents)}:null;
    },
    async put(owner, image) {
      await db.query(`INSERT INTO recipe_finder.avatar_bytes(user_id,media_type,contents) VALUES($1,$2,$3)
        ON CONFLICT (user_id) DO UPDATE SET media_type=EXCLUDED.media_type,contents=EXCLUDED.contents`,
        [owner,image.mediaType,image.bytes]);
    },
    async remove(owner) {
      await db.query('DELETE FROM recipe_finder.avatar_bytes WHERE user_id=$1',[owner]);
    },
  };
}
function createRemoteStore(bucket) {
  async function reap(owner) {
    // Only previously retired immutable keys or abandoned staged keys are candidates.
    // An upload request itself is bounded far below the staging lease.
    try {
      const {rows} = await db.query(`
        SELECT object_key FROM recipe_finder.avatar_uploads WHERE user_id=$1 AND started_at < now()-interval '1 hour'
        UNION SELECT unnest(retired) FROM recipe_finder.avatar_profiles WHERE user_id=$1
        LIMIT 20`, [owner]);
      if (!rows.length) return;
      const keys = rows.map(row=>row.object_key);
      await bucket.delete(keys);
      await db.query(`WITH pending AS (
          DELETE FROM recipe_finder.avatar_uploads WHERE user_id=$1 AND object_key=ANY($2::text[])
        )
        UPDATE recipe_finder.avatar_profiles SET retired=ARRAY(
          SELECT key FROM unnest(retired) AS key WHERE NOT (key = ANY($2::text[]))) WHERE user_id=$1`,[owner,keys]);
    } catch {
      // Keep the durable queue. A later avatar access retries; never log storage credentials or paths.
    }
  }
  return {
    async get(owner) {
      const {rows:[row]} = await db.query('SELECT object_key,media_type FROM recipe_finder.avatar_profiles WHERE user_id=$1',[owner]);
      if (!row?.object_key) { await reap(owner); return null; }
      try {
        const bytes=await bucket.get(row.object_key);
        await reap(owner);
        return {bytes, mediaType:row.media_type};
      } catch (error) {
        // A concurrent replacement can retire this object between lookup and read. Read the new pointer once.
        const {rows:[latest]} = await db.query('SELECT object_key,media_type FROM recipe_finder.avatar_profiles WHERE user_id=$1',[owner]);
        if (!latest?.object_key) return null;
        if (latest.object_key === row.object_key) throw error;
        return {bytes:await bucket.get(latest.object_key),mediaType:latest.media_type};
      }
    },
    async put(owner,image) {
      const object = PREFIX + owner + '/' + randomUUID();
      await db.query('INSERT INTO recipe_finder.avatar_uploads(object_key,user_id) VALUES($1,$2)',[object,owner]);
      await bucket.put(object,image);
      const activated = await db.query(`WITH staged AS (
          DELETE FROM recipe_finder.avatar_uploads WHERE user_id=$1 AND object_key=$2
          RETURNING user_id, object_key
        )
        INSERT INTO recipe_finder.avatar_profiles AS profile(user_id,object_key,media_type)
        SELECT user_id, object_key, $3 FROM staged
        ON CONFLICT(user_id) DO UPDATE SET
          retired = CASE WHEN profile.object_key IS NULL THEN profile.retired
                          ELSE array_append(profile.retired, profile.object_key) END,
          object_key = EXCLUDED.object_key, media_type = EXCLUDED.media_type`, [owner,object,image.mediaType]);
      if ((activated.rowCount ?? activated.affectedRows) !== 1) throw unavailable();
      await reap(owner);
    },
    async remove(owner) {
      await db.query(`UPDATE recipe_finder.avatar_profiles SET retired=array_append(retired,object_key),
        object_key=NULL, media_type=NULL WHERE user_id=$1 AND object_key IS NOT NULL`, [owner]);
      await reap(owner);
    },
  };
}

let cached;
function store() {
  const driver = process.env.AVATAR_STORAGE_DRIVER;
  if (driver === 'postgres') return createPostgresStore();
  if (driver === 'supabase') return cached ??= createRemoteStore(createBucketAdapter(process.env));
  throw unavailable();
}
module.exports = { store, createRemoteStore, createBucketAdapter };
