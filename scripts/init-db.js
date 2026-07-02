const { Client } = require('pg');

const DB_HOST = '127.0.0.1';
const DB_PORT = 5432;
const DB_USER = 'postgres';
const DB_PASS = '123456';
const DB_NAME = 'in3d';

async function createDatabase() {
  const client = new Client({
    host: DB_HOST, port: DB_PORT,
    user: DB_USER, password: DB_PASS,
    database: 'postgres',
  });
  await client.connect();
  const res = await client.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [DB_NAME]);
  if (res.rowCount === 0) {
    await client.query(`CREATE DATABASE ${DB_NAME}`);
    console.log(`✅ Database "${DB_NAME}" created.`);
  } else {
    console.log(`ℹ️  Database "${DB_NAME}" already exists.`);
  }
  await client.end();
}

async function createTables() {
  const client = new Client({
    host: DB_HOST, port: DB_PORT,
    user: DB_USER, password: DB_PASS,
    database: DB_NAME,
  });
  await client.connect();

  await client.query(`
    -- 1. designers
    CREATE TABLE IF NOT EXISTS designers (
      id               SERIAL PRIMARY KEY,
      makerworld_id    VARCHAR(200) UNIQUE,
      username         VARCHAR(255),
      avatar_url       TEXT,
      is_verified      BOOLEAN DEFAULT FALSE,
      profile_url      TEXT,
      crawled_at       TIMESTAMP DEFAULT NOW()
    );

    -- 2. categories
    CREATE TABLE IF NOT EXISTS categories (
      id           SERIAL PRIMARY KEY,
      name         VARCHAR(255) NOT NULL,
      slug         VARCHAR(255) UNIQUE,
      parent_id    INT REFERENCES categories(id) ON DELETE SET NULL,
      url          TEXT,
      icon_url     TEXT,
      model_count  INT DEFAULT 0,
      position     INT DEFAULT 0
    );

    -- 3. filter_tabs (Home page horizontal tabs)
    CREATE TABLE IF NOT EXISTS filter_tabs (
      id       SERIAL PRIMARY KEY,
      name     VARCHAR(100) NOT NULL,
      slug     VARCHAR(100) UNIQUE,
      icon     VARCHAR(100),
      position INT DEFAULT 0
    );

    -- 4. models
    CREATE TABLE IF NOT EXISTS models (
      id                   SERIAL PRIMARY KEY,
      makerworld_id        VARCHAR(200) UNIQUE,
      title                TEXT,
      description          TEXT,
      category_path        VARCHAR(500),
      designer_id          INT REFERENCES designers(id) ON DELETE SET NULL,
      thumbnail_url        TEXT,
      has_mw_badge         BOOLEAN DEFAULT FALSE,
      print_profile_count  INT DEFAULT 0,
      like_count           INT DEFAULT 0,
      make_count           INT DEFAULT 0,
      comment_count        INT DEFAULT 0,
      boost_count          INT DEFAULT 0,
      download_count       INT DEFAULT 0,
      print_count          INT DEFAULT 0,
      released_at          DATE,
      source_url           TEXT,
      crawled_at           TIMESTAMP DEFAULT NOW(),
      updated_at           TIMESTAMP DEFAULT NOW()
    );

    -- 5. model_categories
    CREATE TABLE IF NOT EXISTS model_categories (
      model_id    INT REFERENCES models(id) ON DELETE CASCADE,
      category_id INT REFERENCES categories(id) ON DELETE CASCADE,
      PRIMARY KEY (model_id, category_id)
    );

    -- 6. model_images
    CREATE TABLE IF NOT EXISTS model_images (
      id        SERIAL PRIMARY KEY,
      model_id  INT REFERENCES models(id) ON DELETE CASCADE,
      url       TEXT NOT NULL,
      position  INT DEFAULT 0,
      is_main   BOOLEAN DEFAULT FALSE
    );

    -- 7. print_profiles
    CREATE TABLE IF NOT EXISTS print_profiles (
      id                   SERIAL PRIMARY KEY,
      model_id             INT REFERENCES models(id) ON DELETE CASCADE,
      name                 TEXT,
      printer_type         VARCHAR(50),
      is_designer_profile  BOOLEAN DEFAULT FALSE,
      print_time_mins      INT,
      plate_count          INT DEFAULT 1,
      rating               NUMERIC(3,1),
      rating_count         INT DEFAULT 0,
      thumbnail_url        TEXT,
      designer_name        VARCHAR(255),
      designer_avatar_url  TEXT,
      position             INT DEFAULT 0
    );
  `);

  // Seed filter tabs
  await client.query(`
    INSERT INTO filter_tabs (name, slug, icon, position) VALUES
      ('For You',            'for-you',              NULL,      1),
      ('Trending',           'trending',             NULL,      2),
      ('World Cup',          'world-cup',            '🌐',      3),
      ('Household',          'household',            NULL,      4),
      ('Toys & Games',       'toys-games',           NULL,      5),
      ('Tools',              'tools',                NULL,      6),
      ('Hobby & DIY',        'hobby-diy',            NULL,      7),
      ('3D Printer',         '3d-printer',           NULL,      8),
      ('Art',                'art',                  NULL,      9),
      ('Miniatures',         'miniatures',           NULL,      10),
      ('Props & Cosplays',   'props-cosplays',       NULL,      11),
      ('Fashion',            'fashion',              NULL,      12),
      ('Generative 3D Model','generative-3d-model',  NULL,      13)
    ON CONFLICT (slug) DO NOTHING;
  `);

  console.log('✅ All tables created and filter_tabs seeded.');
  await client.end();
}

(async () => {
  try {
    await createDatabase();
    await createTables();
    console.log('🎉 Database initialization complete!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
})();
