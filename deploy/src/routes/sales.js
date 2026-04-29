const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');
const { postLedger } = require('./stock');

// Sales Orders
router.get('/orders', auth, async (req, res) => {
  try {
    const orders = await db.sales_orders.find({}).sort({ created_at: -1 });
    res.json(orders);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/orders', auth, async (req, res) => {
  try {
    const so_number = `SO-${Date.now()}`;
    const order = { _id: uuidv4(), so_number, ...req.body, status: 'CONFIRMED', created_by: req.user.name, created_at: new Date() };
    await db.sales_orders.insert(order);
    res.status(201).json(order);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/orders/:id', auth, async (req, res) => {
  try {
    await db.sales_orders.update({ _id: req.params.id }, { $set: req.body });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Dispatch
router.get('/dispatch', auth, async (req, res) => {
  try {
    const dispatches = await db.dispatch.find({}).sort({ created_at: -1 });
    res.json(dispatches);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/dispatch/:id', auth, async (req, res) => {
  try {
    const d = await db.dispatch.findOne({ _id: req.params.id });
    if (!d) return res.status(404).json({ error: 'Not found' });
    // Batch traceability
    const traces = [];
    for (const item of (d.items || [])) {
      const ledger = await db.stock_ledger.find({ batch_no: item.batch_no });
      traces.push({ ...item, ledger_entries: ledger });
    }
    res.json({ ...d, traces });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/dispatch', auth, async (req, res) => {
  try {
    const { so_id, customer_id, items, vehicle_no, transporter, lr_number } = req.body;
    const dispatch_number = `DISP-${Date.now()}`;
    // Check stock for each item
    for (const item of items) {
      const stock = await db.stock.findOne({ product_id: item.product_id });
      if (!stock || stock.on_hand < item.qty) {
        return res.status(400).json({ error: `Insufficient stock for ${item.product_name}. Available: ${stock?.on_hand || 0}` });
      }
    }
    const dispatch = { _id: uuidv4(), dispatch_number, so_id, customer_id, items, vehicle_no, transporter, lr_number, status: 'PENDING', created_by: req.user.name, created_at: new Date() };
    await db.dispatch.insert(dispatch);
    res.status(201).json(dispatch);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/dispatch/:id/confirm', auth, async (req, res) => {
  try {
    const dispatch = await db.dispatch.findOne({ _id: req.params.id });
    if (!dispatch) return res.status(404).json({ error: 'Not found' });
    if (dispatch.status !== 'PENDING') return res.status(400).json({ error: 'Already confirmed' });
    // Deduct FG stock
    for (const item of dispatch.items) {
      await postLedger({ product_id: item.product_id, type: 'DISPATCH', ref_id: dispatch._id, ref_no: dispatch.dispatch_number, batch_no: item.batch_no, qty_out: item.qty, unit_cost: item.unit_price || 0, created_by: req.user.name, remarks: `Dispatched to customer` });
    }
    await db.dispatch.update({ _id: req.params.id }, { $set: { status: 'DISPATCHED', dispatched_at: new Date(), dispatched_by: req.user.name } });
    if (dispatch.so_id) await db.sales_orders.update({ _id: dispatch.so_id }, { $set: { status: 'DISPATCHED' } });
    res.json({ ok: true, dispatch_number: dispatch.dispatch_number });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
