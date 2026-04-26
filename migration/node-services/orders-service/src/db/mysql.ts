import mysql, { Pool } from 'mysql2/promise';

export interface MysqlConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

let pool: Pool | undefined;

export function createPool(config: MysqlConfig): Pool {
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

export function getPool(): Pool {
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

export function setPool(p: Pool): void {
  pool = p;
}

export function resetPool(): void {
  pool = undefined;
}
