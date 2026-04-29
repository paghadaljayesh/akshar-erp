const db = require('./index');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

async function seed() {
  // Users
  const existingUser = await db.users.findOne({ username: 'admin' });
  if (!existingUser) {
    const hash = await bcrypt.hash('admin123', 10);
    await db.users.insert([
      { _id: uuidv4(), username: 'admin',    password: hash, role: 'ADMIN',    name: 'Admin User' },
      { _id: uuidv4(), username: 'planner',  password: hash, role: 'PLANNER',  name: 'Production Planner' },
      { _id: uuidv4(), username: 'operator', password: hash, role: 'OPERATOR', name: 'Floor Operator' },
      { _id: uuidv4(), username: 'store',    password: hash, role: 'STORE',    name: 'Store Manager' },
    ]);
    console.log('✓ Users seeded');
  }

  // Products
  const existingProd = await db.products.findOne({});
  if (!existingProd) {
    const products = [
      // Raw Materials
      { _id: 'RM001', product_code: 'RM-CW-001', product_name: 'Copper Wire 0.5mm', product_type: 'RM', category: 'RAW_MATERIAL', uom: 'KG',  std_cost: 850,  reorder_point: 50,  min_stock: 20 },
      { _id: 'RM002', product_code: 'RM-IL-001', product_name: 'Iron Lamination',   product_type: 'RM', category: 'RAW_MATERIAL', uom: 'KG',  std_cost: 120,  reorder_point: 100, min_stock: 50 },
      { _id: 'RM003', product_code: 'RM-CM-001', product_name: 'Commutator',        product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 45,   reorder_point: 200, min_stock: 100 },
      { _id: 'RM004', product_code: 'RM-SH-001', product_name: 'Shaft 8mm',         product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 35,   reorder_point: 200, min_stock: 100 },
      { _id: 'RM005', product_code: 'RM-BB-001', product_name: 'Bobbin (FC)',        product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 12,   reorder_point: 300, min_stock: 100 },
      { _id: 'RM006', product_code: 'RM-IT-001', product_name: 'Insulation Tape',   product_type: 'RM', category: 'RAW_MATERIAL', uom: 'MTR', std_cost: 8,    reorder_point: 500, min_stock: 200 },
      { _id: 'RM007', product_code: 'RM-PG-001', product_name: 'Plastic Granules',  product_type: 'RM', category: 'RAW_MATERIAL', uom: 'KG',  std_cost: 95,   reorder_point: 100, min_stock: 50 },
      { _id: 'RM008', product_code: 'RM-CB-001', product_name: 'Carbon Brushes',    product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 18,   reorder_point: 500, min_stock: 200 },
      { _id: 'RM009', product_code: 'RM-SW-001', product_name: 'Switch Assembly',   product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 65,   reorder_point: 200, min_stock: 100 },
      { _id: 'RM010', product_code: 'RM-CK-001', product_name: 'Chuck Key',         product_type: 'RM', category: 'RAW_MATERIAL', uom: 'PCS', std_cost: 22,   reorder_point: 300, min_stock: 150 },
      // WIP
      { _id: 'WIP001', product_code: 'WIP-ARM-001', product_name: 'Armature Assembly',    product_type: 'WIP', category: 'ARMATURE',   uom: 'PCS', std_cost: 280, reorder_point: 50, min_stock: 20 },
      { _id: 'WIP002', product_code: 'WIP-FC-001',  product_name: 'Field Coil Assembly',  product_type: 'WIP', category: 'FIELD_COIL', uom: 'PCS', std_cost: 95,  reorder_point: 50, min_stock: 20 },
      { _id: 'WIP003', product_code: 'WIP-MLD-001', product_name: 'Molded Housing Set',   product_type: 'WIP', category: 'MOLDING',    uom: 'SET', std_cost: 120, reorder_point: 50, min_stock: 20 },
      // Finished Goods
      { _id: 'FG001', product_code: 'FG-DRILL-10', product_name: 'Power Drill 10mm 500W', product_type: 'FG', category: 'ASSEMBLY', uom: 'PCS', std_cost: 680, reorder_point: 20, min_stock: 10 },
      { _id: 'FG002', product_code: 'FG-DRILL-13', product_name: 'Power Drill 13mm 750W', product_type: 'FG', category: 'ASSEMBLY', uom: 'PCS', std_cost: 850, reorder_point: 15, min_stock: 5  },
    ];
    await db.products.insert(products);
    console.log('✓ Products seeded');

    // Initialize stock
    const stockEntries = products.map(p => ({
      _id: uuidv4(), product_id: p._id, product_code: p.product_code,
      product_name: p.product_name, product_type: p.product_type,
      on_hand: p.product_type === 'RM' ? Math.floor(Math.random() * 200 + 100) :
               p.product_type === 'WIP' ? Math.floor(Math.random() * 50 + 10) : 
               Math.floor(Math.random() * 30 + 5),
      reserved: 0, uom: p.uom, last_updated: new Date()
    }));
    await db.stock.insert(stockEntries);
    console.log('✓ Stock initialized');
  }

  // BOMs
  const existingBOM = await db.bom_headers.findOne({});
  if (!existingBOM) {
    const arm_bom = { _id: 'BOM001', bom_code: 'BOM-ARM-001', product_id: 'WIP001', product_name: 'Armature Assembly', stage: 'ARMATURE', batch_size: 100, version: 'v1.0', is_active: true, approved_by: 'Admin', created_at: new Date() };
    const fc_bom  = { _id: 'BOM002', bom_code: 'BOM-FC-001',  product_id: 'WIP002', product_name: 'Field Coil Assembly', stage: 'FIELD_COIL', batch_size: 100, version: 'v1.0', is_active: true, approved_by: 'Admin', created_at: new Date() };
    const mld_bom = { _id: 'BOM003', bom_code: 'BOM-MLD-001', product_id: 'WIP003', product_name: 'Molded Housing Set', stage: 'MOLDING', batch_size: 100, version: 'v1.0', is_active: true, approved_by: 'Admin', created_at: new Date() };
    const asm_bom = { _id: 'BOM004', bom_code: 'BOM-FG-001',  product_id: 'FG001',  product_name: 'Power Drill 10mm 500W', stage: 'ASSEMBLY', batch_size: 100, version: 'v1.0', is_active: true, approved_by: 'Admin', created_at: new Date() };
    await db.bom_headers.insert([arm_bom, fc_bom, mld_bom, asm_bom]);

    const lines = [
      // Armature BOM
      { _id: uuidv4(), bom_id: 'BOM001', component_id: 'RM001', component_name: 'Copper Wire 0.5mm', uom: 'KG',  qty_per_batch: 2.5,  scrap_pct: 3, line_no: 1 },
      { _id: uuidv4(), bom_id: 'BOM001', component_id: 'RM002', component_name: 'Iron Lamination',   uom: 'KG',  qty_per_batch: 8.0,  scrap_pct: 2, line_no: 2 },
      { _id: uuidv4(), bom_id: 'BOM001', component_id: 'RM003', component_name: 'Commutator',        uom: 'PCS', qty_per_batch: 100,  scrap_pct: 1, line_no: 3 },
      { _id: uuidv4(), bom_id: 'BOM001', component_id: 'RM004', component_name: 'Shaft 8mm',         uom: 'PCS', qty_per_batch: 100,  scrap_pct: 1, line_no: 4 },
      // Field Coil BOM
      { _id: uuidv4(), bom_id: 'BOM002', component_id: 'RM001', component_name: 'Copper Wire 0.5mm', uom: 'KG',  qty_per_batch: 1.2,  scrap_pct: 2, line_no: 1 },
      { _id: uuidv4(), bom_id: 'BOM002', component_id: 'RM005', component_name: 'Bobbin (FC)',        uom: 'PCS', qty_per_batch: 100,  scrap_pct: 1, line_no: 2 },
      { _id: uuidv4(), bom_id: 'BOM002', component_id: 'RM006', component_name: 'Insulation Tape',   uom: 'MTR', qty_per_batch: 50,   scrap_pct: 5, line_no: 3 },
      // Molding BOM
      { _id: uuidv4(), bom_id: 'BOM003', component_id: 'RM007', component_name: 'Plastic Granules',  uom: 'KG',  qty_per_batch: 12.0, scrap_pct: 4, line_no: 1 },
      // Assembly BOM
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'WIP001', component_name: 'Armature Assembly',   uom: 'PCS', qty_per_batch: 100, scrap_pct: 0, line_no: 1 },
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'WIP002', component_name: 'Field Coil Assembly', uom: 'PCS', qty_per_batch: 100, scrap_pct: 0, line_no: 2 },
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'WIP003', component_name: 'Molded Housing Set',  uom: 'SET', qty_per_batch: 100, scrap_pct: 0, line_no: 3 },
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'RM008', component_name: 'Carbon Brushes',       uom: 'PCS', qty_per_batch: 200, scrap_pct: 2, line_no: 4 },
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'RM009', component_name: 'Switch Assembly',      uom: 'PCS', qty_per_batch: 100, scrap_pct: 1, line_no: 5 },
      { _id: uuidv4(), bom_id: 'BOM004', component_id: 'RM010', component_name: 'Chuck Key',            uom: 'PCS', qty_per_batch: 100, scrap_pct: 1, line_no: 6 },
    ];
    await db.bom_lines.insert(lines);
    console.log('✓ BOMs seeded');
  }

  // Customers
  const existingCust = await db.customers.findOne({});
  if (!existingCust) {
    await db.customers.insert([
      { _id: 'CUST001', customer_code: 'C001', name: 'Sharma Tools Pvt Ltd',   gstin: '27AABCS1234A1Z5', city: 'Mumbai',    credit_days: 30, phone: '9876543210' },
      { _id: 'CUST002', customer_code: 'C002', name: 'Gujarat Hardware World', gstin: '24AABCG5678B2Z3', city: 'Ahmedabad', credit_days: 45, phone: '9876543211' },
      { _id: 'CUST003', customer_code: 'C003', name: 'Rajasthan Power Tools',  gstin: '08AABCR9012C3Z1', city: 'Jaipur',    credit_days: 30, phone: '9876543212' },
    ]);
    console.log('✓ Customers seeded');
  }

  // Suppliers
  const existingSupp = await db.suppliers.findOne({});
  if (!existingSupp) {
    await db.suppliers.insert([
      { _id: 'SUPP001', supplier_code: 'S001', name: 'Copper Wire Industries',  gstin: '27AABCW1111A1Z5', city: 'Pune',      lead_days: 7  },
      { _id: 'SUPP002', supplier_code: 'S002', name: 'Metal Parts Co',          gstin: '24AABCM2222B2Z3', city: 'Surat',     lead_days: 5  },
      { _id: 'SUPP003', supplier_code: 'S003', name: 'Polyplex Plastics',       gstin: '08AABCP3333C3Z1', city: 'Vadodara',  lead_days: 10 },
    ]);
    console.log('✓ Suppliers seeded');
  }

  // Workers
  const existingWorker = await db.workers.findOne({});
  if (!existingWorker) {
    await db.workers.insert([
      { _id: 'W001', emp_code: 'EMP001', name: 'Ramesh Patel',   department: 'ARMATURE',   pay_type: 'PIECE_RATE', piece_rate: 2.5, daily_rate: 500 },
      { _id: 'W002', emp_code: 'EMP002', name: 'Suresh Sharma',  department: 'FIELD_COIL', pay_type: 'PIECE_RATE', piece_rate: 2.0, daily_rate: 450 },
      { _id: 'W003', emp_code: 'EMP003', name: 'Mahesh Verma',   department: 'MOLDING',    pay_type: 'FIXED',      piece_rate: 0,   daily_rate: 550 },
      { _id: 'W004', emp_code: 'EMP004', name: 'Dinesh Kumar',   department: 'ASSEMBLY',   pay_type: 'PIECE_RATE', piece_rate: 3.0, daily_rate: 600 },
      { _id: 'W005', emp_code: 'EMP005', name: 'Rakesh Joshi',   department: 'ASSEMBLY',   pay_type: 'PIECE_RATE', piece_rate: 3.0, daily_rate: 600 },
    ]);
    console.log('✓ Workers seeded');
  }

  // Machines
  const existingMachine = await db.machines.findOne({});
  if (!existingMachine) {
    await db.machines.insert([
      { _id: 'MCH001', machine_code: 'WM-01', machine_name: 'Winding Machine 1',    stage: 'ARMATURE',   capacity_per_hr: 20, cost_per_hr: 150 },
      { _id: 'MCH002', machine_code: 'WM-02', machine_name: 'Coil Winding Machine', stage: 'FIELD_COIL', capacity_per_hr: 30, cost_per_hr: 120 },
      { _id: 'MCH003', machine_code: 'IM-01', machine_name: 'Injection Mold M1',    stage: 'MOLDING',    capacity_per_hr: 50, cost_per_hr: 250 },
      { _id: 'MCH004', machine_code: 'AS-01', machine_name: 'Assembly Line 1',      stage: 'ASSEMBLY',   capacity_per_hr: 25, cost_per_hr: 100 },
    ]);
    console.log('✓ Machines seeded');
  }

  console.log('✅ Database ready');
}

module.exports = seed;
