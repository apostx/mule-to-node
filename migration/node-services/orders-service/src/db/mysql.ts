import mysql, { Pool } from 'mysql2/promise';
import { config } from '../config';

export interface MysqlConnectionInfo {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

let pool: Pool | undefined;

export function createPool(conn: MysqlConnectionInfo): Pool {
  return mysql.createPool({
    host: conn.host,
    port: conn.port,
    user: conn.user,
    password: conn.password,
    database: conn.database,
    waitForConnections: true,
    connectionLimit: 10,
  });
}

export function getPool(): Pool {
  if (!pool) {
    pool = createPool({
      host: config.MYSQL_HOST,
      port: config.MYSQL_PORT,
      user: config.MYSQL_USER,
      password: config.MYSQL_PASSWORD,
      database: config.MYSQL_DB,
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
