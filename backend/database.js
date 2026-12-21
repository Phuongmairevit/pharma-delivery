const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

// Database file nằm ở thư mục gốc dự án
const DB_PATH = path.join(__dirname, '..', 'pharma.db');

let db = null;

async function initDatabase() {
  const SQL = await initSqlJs();

  // Load existing database or create new
  try {
    if (fs.existsSync(DB_PATH)) {
      const fileBuffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }
  } catch (err) {
    console.log('Creating new database...');
    db = new SQL.Database();
  }

  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      address TEXT,
      lat REAL,
      lng REAL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS pharmacies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      is_open INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      pharmacy_id INTEGER,
      medicine_list TEXT NOT NULL,
      note TEXT,
      patient_lat REAL NOT NULL,
      patient_lng REAL NOT NULL,
      patient_address TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      total_price REAL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      accepted_at TEXT,
      delivered_at TEXT
    )
  `);

  // Add sample pharmacies (TP.HCM)
  const samplePharmacies = [
    { phone: '0901111111', name: 'Nhà thuốc An Khang', password: '123456', address: '123 Nguyễn Văn Linh, Q.7, TP.HCM', lat: 10.7319, lng: 106.7219 },
    { phone: '0902222222', name: 'Nhà thuốc Long Châu', password: '123456', address: '456 Lê Văn Việt, Q.9, TP.HCM', lat: 10.8481, lng: 106.7834 },
    { phone: '0903333333', name: 'Nhà thuốc Pharmacity', password: '123456', address: '789 Cách Mạng Tháng 8, Q.3, TP.HCM', lat: 10.7867, lng: 106.6603 },
  ];

  for (const p of samplePharmacies) {
    try {
      const existing = db.exec(`SELECT id FROM pharmacies WHERE phone = '${p.phone}'`);
      if (existing.length === 0 || existing[0].values.length === 0) {
        const hashedPassword = bcrypt.hashSync(p.password, 10);
        db.run(`INSERT INTO pharmacies (phone, name, password, address, lat, lng) VALUES (?, ?, ?, ?, ?, ?)`,
          [p.phone, p.name, hashedPassword, p.address, p.lat, p.lng]);
      }
    } catch (err) {
      // Ignore duplicate errors
    }
  }

  saveDatabase();
  console.log('Database initialized!');

  return db;
}

function saveDatabase() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }
}

function getDb() {
  return db;
}

// Helper functions to make queries easier
function run(sql, params = []) {
  db.run(sql, params);
  saveDatabase();
  return { lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0].values[0][0] };
}

function get(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row;
  }
  stmt.free();
  return null;
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

module.exports = {
  initDatabase,
  getDb,
  saveDatabase,
  run,
  get,
  all
};
