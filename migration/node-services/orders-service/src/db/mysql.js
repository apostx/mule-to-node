const mysql = require('mysql2/promise');

let pool;

function createPool(config) {
  return mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    waitForConnections: true,
    connectionLimit: 10,
  });
}

function getPool() {
  if (!pool) {
    pool = createPool({
      host: process.env.MYSQL_HOST || 'localhost',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || 'appuser',
      password: process.env.MYSQL_PASSWORD || 'apppass',
      database: process.env.MYSQL_DB || 'orders_db',
    });
  }
  return pool;
}

function setPool(p) {
  pool = p;
}

function resetPool() {
  pool = undefined;
}

module.exports = { getPool, setPool, resetPool, createPool };
