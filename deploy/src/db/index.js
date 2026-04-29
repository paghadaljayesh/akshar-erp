const Datastore = require('nedb-promises');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '../../data');
if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });

const db = {
  users:        Datastore.create({ filename: path.join(DB_DIR, 'users.db'),        autoload: true }),
  products:     Datastore.create({ filename: path.join(DB_DIR, 'products.db'),     autoload: true }),
  bom_headers:  Datastore.create({ filename: path.join(DB_DIR, 'bom_headers.db'),  autoload: true }),
  bom_lines:    Datastore.create({ filename: path.join(DB_DIR, 'bom_lines.db'),    autoload: true }),
  stock:        Datastore.create({ filename: path.join(DB_DIR, 'stock.db'),        autoload: true }),
  stock_ledger: Datastore.create({ filename: path.join(DB_DIR, 'stock_ledger.db'), autoload: true }),
  prod_orders:  Datastore.create({ filename: path.join(DB_DIR, 'prod_orders.db'),  autoload: true }),
  batches:      Datastore.create({ filename: path.join(DB_DIR, 'batches.db'),      autoload: true }),
  consumption:  Datastore.create({ filename: path.join(DB_DIR, 'consumption.db'),  autoload: true }),
  workers:      Datastore.create({ filename: path.join(DB_DIR, 'workers.db'),      autoload: true }),
  worker_entries: Datastore.create({ filename: path.join(DB_DIR, 'worker_entries.db'), autoload: true }),
  qc:           Datastore.create({ filename: path.join(DB_DIR, 'qc.db'),           autoload: true }),
  customers:    Datastore.create({ filename: path.join(DB_DIR, 'customers.db'),    autoload: true }),
  suppliers:    Datastore.create({ filename: path.join(DB_DIR, 'suppliers.db'),    autoload: true }),
  sales_orders: Datastore.create({ filename: path.join(DB_DIR, 'sales_orders.db'), autoload: true }),
  dispatch:     Datastore.create({ filename: path.join(DB_DIR, 'dispatch.db'),     autoload: true }),
  cost_sheets:  Datastore.create({ filename: path.join(DB_DIR, 'cost_sheets.db'),  autoload: true }),
  grn:          Datastore.create({ filename: path.join(DB_DIR, 'grn.db'),          autoload: true }),
  machines:     Datastore.create({ filename: path.join(DB_DIR, 'machines.db'),     autoload: true }),
};

// Ensure indexes
db.products.ensureIndex({ fieldName: 'product_code', unique: true });
db.users.ensureIndex({ fieldName: 'username', unique: true });
db.stock.ensureIndex({ fieldName: 'product_id', unique: true });

module.exports = db;
