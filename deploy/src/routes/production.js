const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');
const { explodeBOM } = require('./bom');
const { postLedger } = require('./stock');

// Generate batch number
async function nextBatchNo(stage) {
  const prefix = { ARMATURE: 'ARM', FIELD_COIL: 'FC', MOLDING: 'MLD', ASSEMBLY: 'ASM' }[stage] || 'PROD';
  const count = await db.batches.count({});
  return `${prefix}-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
}

// --- Production Orders ---
router.get('/orders', auth, async (req, res) => {
  try {
    const { stage, status } = req.query;
    let q = {};
    if (stage) q.stage = stage;
    if (status) q.status = status;
    const orders = await db.prod_orders.find(q).sort({ created_at: -1 });
    res.json(orders);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/orders', auth, async (req, res) => {
  try {
    const { product_id, bom_id, stage, planned_qty, planned_start, planned_end, machine_id, so_id } = req.body;
    if (!bom_id) return res.status(400).json({ error: 'BOM required to create production order' });
    const bom = await db.bom_headers.findOne({ _id: bom_id, is_active: true });
    if (!bom) return res.status(400).json({ error: 'BOM not found or inactive' });
    const order_number = `PO-${Date.now()}`;
    const order = { _id: uuidv4(), order_number, product_id, bom_id, stage, planned_qty: Number(planned_qty), produced_qty: 0, rejected_qty: 0, planned_start, planned_end, machine_id, so_id, status: 'PLANNED', created_by: req.user.name, created_at: new Date() };
    await db.prod_orders.insert(order);
    res.status(201).json(order);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/orders/:id/release', auth, async (req, res) => {
  try {
    const order = await db.prod_orders.findOne({ _id: req.params.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    // Check material availability
    const requirements = await explodeBOM(order.bom_id, order.planned_qty);
    const shortages = requirements.filter(r => !r.sufficient);
    if (shortages.length > 0) {
      return res.status(400).json({ error: 'Material shortage', shortages, canRelease: false });
    }
    await db.prod_orders.update({ _id: req.params.id }, { $set: { status: 'RELEASED', released_at: new Date(), released_by: req.user.name } });
    res.json({ ok: true, requirements });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/orders/:id', auth, async (req, res) => {
  try {
    await db.prod_orders.update({ _id: req.params.id }, { $set: req.body });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- Batches ---
router.get('/batches', auth, async (req, res) => {
  try {
    const { stage, status, order_id } = req.query;
    let q = {};
    if (stage) q.stage = stage;
    if (status) q.status = status;
    if (order_id) q.prod_order_id = order_id;
    const batches = await db.batches.find(q).sort({ created_at: -1 });
    res.json(batches);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/batches', auth, async (req, res) => {
  try {
    const { prod_order_id, batch_qty, machine_id, shift } = req.body;
    const order = await db.prod_orders.findOne({ _id: prod_order_id });
    if (!order) return res.status(404).json({ error: 'Production order not found' });
    if (!['RELEASED', 'IN_PROGRESS'].includes(order.status)) {
      return res.status(400).json({ error: 'Order must be RELEASED before creating batches' });
    }
    const batch_number = await nextBatchNo(order.stage);
    const batch = {
      _id: uuidv4(), batch_number, prod_order_id, product_id: order.product_id,
      product_name: req.body.product_name || '', stage: order.stage,
      batch_qty: Number(batch_qty), good_qty: 0, rejected_qty: 0, rework_qty: 0,
      machine_id, shift, batch_date: new Date().toISOString().split('T')[0],
      start_time: new Date(), status: 'IN_PROGRESS',
      created_by: req.user.name, created_at: new Date()
    };
    await db.batches.insert(batch);
    await db.prod_orders.update({ _id: prod_order_id }, { $set: { status: 'IN_PROGRESS', actual_start: new Date() } });
    res.status(201).json(batch);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/batches/:id/complete', auth, async (req, res) => {
  try {
    const { good_qty, rejected_qty, consumptions } = req.body;
    const batch = await db.batches.findOne({ _id: req.params.id });
    if (!batch) return res.status(404).json({ error: 'Batch not found' });
    const order = await db.prod_orders.findOne({ _id: batch.prod_order_id });

    // Process material consumption
    if (consumptions?.length) {
      for (const c of consumptions) {
        await postLedger({ product_id: c.product_id, type: 'PRODUCTION_OUT', ref_id: batch._id, ref_no: batch.batch_number, batch_no: batch.batch_number, qty_out: c.actual_qty, unit_cost: c.unit_cost || 0, created_by: req.user.name, remarks: `Consumed in ${batch.batch_number}` });
        await db.consumption.insert({ _id: uuidv4(), batch_id: batch._id, product_id: c.product_id, product_name: c.product_name, planned_qty: c.planned_qty, actual_qty: c.actual_qty, unit_cost: c.unit_cost || 0 });
      }
    }

    // Add WIP/FG to stock
    await postLedger({ product_id: batch.product_id, type: 'PRODUCTION_IN', ref_id: batch._id, ref_no: batch.batch_number, batch_no: batch.batch_number, qty_in: Number(good_qty), unit_cost: order?.std_cost || 0, created_by: req.user.name, remarks: `Produced in ${batch.batch_number}` });

    await db.batches.update({ _id: req.params.id }, { $set: { good_qty: Number(good_qty), rejected_qty: Number(rejected_qty || 0), end_time: new Date(), status: 'QC_PENDING' } });
    await db.prod_orders.update({ _id: batch.prod_order_id }, { $inc: { produced_qty: Number(good_qty), rejected_qty: Number(rejected_qty || 0) } });

    // Auto-calculate cost
    await calculateBatchCost(req.params.id, batch, good_qty, rejected_qty, consumptions);
    res.json({ ok: true, batch_number: batch.batch_number });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Cost calculation
async function calculateBatchCost(batchId, batch, good_qty, rejected_qty, consumptions) {
  let rm_cost = 0;
  if (consumptions?.length) {
    rm_cost = consumptions.reduce((sum, c) => sum + (c.actual_qty * (c.unit_cost || 0)), 0);
  }
  // Labour cost from worker entries
  const entries = await db.worker_entries.find({ batch_id: batchId });
  let labour_cost = 0;
  for (const e of entries) {
    const worker = await db.workers.findOne({ _id: e.worker_id });
    if (worker) {
      if (worker.pay_type === 'PIECE_RATE') labour_cost += (e.qty_produced || 0) * (worker.piece_rate || 0);
      else labour_cost += (e.hours_worked || 8) * ((worker.daily_rate || 0) / 8);
    }
  }
  // Machine cost
  let machine_cost = 0;
  const batchDoc = await db.batches.findOne({ _id: batchId });
  if (batchDoc?.machine_id && batchDoc.start_time && batchDoc.end_time) {
    const machine = await db.machines.findOne({ _id: batchDoc.machine_id });
    if (machine) {
      const hrs = (new Date(batchDoc.end_time) - new Date(batchDoc.start_time)) / 3600000;
      machine_cost = hrs * (machine.cost_per_hr || 0);
    }
  }
  const overhead_cost = (rm_cost + labour_cost) * 0.15;
  const total_cost = rm_cost + labour_cost + machine_cost + overhead_cost;
  const qty = Number(good_qty) || 1;
  await db.cost_sheets.remove({ batch_id: batchId }, { multi: true });
  await db.cost_sheets.insert({ _id: uuidv4(), batch_id: batchId, product_id: batch.product_id, batch_number: batch.batch_number, stage: batch.stage, batch_qty: qty, rm_cost, labour_cost, machine_cost, overhead_cost, rejection_cost: 0, total_cost, cost_per_unit: total_cost / qty, created_at: new Date() });
}

// Worker entries
router.post('/worker-entry', auth, async (req, res) => {
  try {
    const entry = { _id: uuidv4(), ...req.body, created_by: req.user.name, created_at: new Date() };
    await db.worker_entries.insert(entry);
    res.status(201).json(entry);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/worker-entries', auth, async (req, res) => {
  try {
    const { batch_id, worker_id, date } = req.query;
    let q = {};
    if (batch_id) q.batch_id = batch_id;
    if (worker_id) q.worker_id = worker_id;
    const entries = await db.worker_entries.find(q).sort({ created_at: -1 });
    res.json(entries);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// QC
router.post('/qc', auth, async (req, res) => {
  try {
    const { batch_id, passed_qty, failed_qty, disposition, remarks, inspector_name } = req.body;
    const qc = { _id: uuidv4(), batch_id, passed_qty, failed_qty, disposition, remarks, inspector_name, inspection_date: new Date(), created_by: req.user.name, created_at: new Date() };
    await db.qc.insert(qc);
    const newStatus = disposition === 'ACCEPT' ? 'QC_PASSED' : disposition === 'REJECT' ? 'QC_FAILED' : 'QC_PENDING';
    await db.batches.update({ _id: batch_id }, { $set: { status: newStatus, qc_result: disposition } });
    res.status(201).json(qc);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/daily-report', auth, async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const batches = await db.batches.find({ batch_date: today });
    const summary = {};
    for (const b of batches) {
      if (!summary[b.stage]) summary[b.stage] = { stage: b.stage, batches: 0, produced: 0, rejected: 0 };
      summary[b.stage].batches++;
      summary[b.stage].produced += b.good_qty || 0;
      summary[b.stage].rejected += b.rejected_qty || 0;
    }
    res.json({ date: today, summary: Object.values(summary), total_batches: batches.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
