const { Pool } = require('pg');

const pool = new Pool({
  connectionString: 'postgres://postgres:123456@127.0.0.1:5432/in3d',
  max: 10,
  idleTimeoutMillis: 30000,
});

module.exports = pool;
