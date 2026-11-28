const mysql = require('mysql2/promise');
const { sequelize } = require('../models');

async function connectDB() {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || 'root';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = process.env.MYSQL_DATABASE || 'medisphere';

  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('MYSQL_DATABASE may contain only letters, numbers, and underscores.');
  }

  const connection = await mysql.createConnection({ host, port, user, password });
  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await connection.end();

  await sequelize.authenticate();
  await sequelize.sync();
  // Add the pharmacy ownership column to databases created before the MySQL migration.
  const [orderColumns] = await sequelize.query("SHOW COLUMNS FROM `orders` LIKE 'pharmacyId'");
  if (orderColumns.length === 0) {
    await sequelize.query('ALTER TABLE `orders` ADD COLUMN `pharmacyId` INT UNSIGNED NULL AFTER `userId`');
  }
  for (const table of ['doctors', 'pharmacies']) {
    const [columns] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE 'refreshTokens'`);
    if (columns.length === 0) {
      await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`refreshTokens\` JSON NULL`);
    }
  }
  console.log(`✅ MySQL connected: ${host}:${port}/${database}`);
}

module.exports = connectDB;
