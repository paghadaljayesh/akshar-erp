const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

async function postLedger({ product_id, type, ref_id, ref_no, batch_no, qty_in, qty_out, unit_cost, created_by, remarks }) {
  const stock = await db.stock.findOne({ product_id });
  const prev = stock?.on_hand || 0;
  const balance = prev + (qty_in || 0) - (qty_out || 0);
  await db.stock.update({ product_id }, { $set: { on_hand: balance, last_updated: new Date() } });
  await db.stock_ledger.insert({
    _id: uuidv4(), product_id, transaction_type: type,
    reference_id: ref_id, reference_no: ref_no, batch_no,
    qty_in: qty_in || 0, qty_out: qty_out || 0, balance_qty: balance,
    unit_cost: unit_cost || 0, total_cost: (unit_cost || 0) * (qty_in || qty_out || 0),
    created_by, remarks, created_at: new Date()
  });
  return balance;
}

router.get('/', auth, async (req, res) => {
  try {
    const { type, low } = req.query;
    let stocks = await db.stock.find({});
    const products = await db.products.find({});
    const prodMap = {};
    products.forEach(p => { prodMap[p._id] = p; });
    stocks = stocks.map(s => {
      const p = prodMap[s.product_id] || {};
      return { ...s, reorder_point: p.reorder_point || 0, min_stock: p.min_stock || 0, std_cost: p.std_cost || 0, status: s.on_hand <= (p.min_stock || 0) ? 'CRITICAL' : s.on_hand <= (p.reorder_point || 0) ? 'LOW' : 'OK' };
    });
    if (type) stocks = stocks.filter(s => s.product_type === type);
    if (low === '1') stocks = stocks.filter(s => s.status !== 'OK');
    res.json(stocks);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/ledger/:productId', auth, async (req, res) => {
  try {
    const entries = await db.stock_ledger.find({ product_id: req.params.productId }).sort({ created_at: -1 }).limit(50);
    res.json(entries);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/batch/:batchNo', auth, async (req, res) => {
  try {
    const entries = await db.stock_ledger.find({ batch_no: req.params.batchNo }).sort({ created_at: 1 });
    res.json(entries);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/adjust', auth, async (req, res) => {
  try {
    const { product_id, qty_in, qty_out, reason, unit_cost } = req.body;
    if (!product_id || (!qty_in && !qty_out)) return res.status(400).json({ error: 'product_id and qty required' });
    const balance = await postLedger({ product_id, type: 'ADJUSTMENT', qty_in, qty_out, unit_cost, created_by: req.user.name, remarks: reason });
    res.json({ ok: true, balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GRN (Goods Receipt Note)
router.post('/grn', auth, async (req, res) => {
  try {
    const { supplier_id, items, invoice_no } = req.body;
    const grn_no = `GRN-${Date.now()}`;
    const grn = { _id: uuidv4(), grn_number: grn_no, supplier_id, invoice_no, received_date: new Date(), items, created_by: req.user.name, created_at: new Date() };
    await db.grn.insert(grn);
    for (const item of items) {
      await postLedger({ product_id: item.product_id, type: 'GRN', ref_id: grn._id, ref_no: grn_no, batch_no: item.batch_no, qty_in: item.qty_accepted, unit_cost: item.unit_cost, created_by: req.user.name, remarks: `GRN from supplier` });
    }
    res.status(201).json(grn);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/grn', auth, async (req, res) => {
  try {
    const grns = await db.grn.find({}).sort({ created_at: -1 });
    res.json(grns);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = { router, postLedger };
