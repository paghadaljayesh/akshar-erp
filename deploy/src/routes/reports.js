const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// Cost sheets
router.get('/cost-sheets', auth, async (req, res) => {
  try {
    const { stage, batch_id } = req.query;
    let q = {};
    if (stage) q.stage = stage;
    if (batch_id) q.batch_id = batch_id;
    const sheets = await db.cost_sheets.find(q).sort({ created_at: -1 });
    res.json(sheets);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Dashboard KPIs
router.get('/dashboard', auth, async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const [batches, allStock, orders, dispatches, costSheets] = await Promise.all([
      db.batches.find({}),
      db.stock.find({}),
      db.prod_orders.find({}),
      db.dispatch.find({}),
      db.cost_sheets.find({}),
    ]);

    const todayBatches = batches.filter(b => b.batch_date === today);
    const totalProduced = todayBatches.reduce((s, b) => s + (b.good_qty || 0), 0);
    const totalRejected = todayBatches.reduce((s, b) => s + (b.rejected_qty || 0), 0);

    const products = await db.products.find({});
    const prodMap = {};
    products.forEach(p => { prodMap[p._id] = p; });

    const stockValue = allStock.reduce((s, st) => {
      const p = prodMap[st.product_id] || {};
      return s + (st.on_hand * (p.std_cost || 0));
    }, 0);

    const lowStockCount = allStock.filter(s => {
      const p = prodMap[s.product_id] || {};
      return s.on_hand <= (p.reorder_point || 0);
    }).length;

    const stageBreakdown = ['ARMATURE', 'FIELD_COIL', 'MOLDING', 'ASSEMBLY'].map(stage => {
      const stageBatches = batches.filter(b => b.stage === stage);
      return { stage, total_batches: stageBatches.length, produced: stageBatches.reduce((s, b) => s + (b.good_qty || 0), 0), rejected: stageBatches.reduce((s, b) => s + (b.rejected_qty || 0), 0) };
    });

    // Last 7 days production
    const trend = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const ds = d.toISOString().split('T')[0];
      const db_batches = batches.filter(b => b.batch_date === ds);
      trend.push({ date: ds, produced: db_batches.reduce((s, b) => s + (b.good_qty || 0), 0), rejected: db_batches.reduce((s, b) => s + (b.rejected_qty || 0), 0) });
    }

    res.json({
      today: { produced: totalProduced, rejected: totalRejected, batches: todayBatches.length, rejection_rate: totalProduced + totalRejected > 0 ? ((totalRejected / (totalProduced + totalRejected)) * 100).toFixed(1) : 0 },
      stock: { total_value: Math.round(stockValue), low_stock_alerts: lowStockCount, total_skus: allStock.length },
      orders: { total: orders.length, planned: orders.filter(o => o.status === 'PLANNED').length, in_progress: orders.filter(o => o.status === 'IN_PROGRESS').length, completed: orders.filter(o => o.status === 'COMPLETED').length },
      dispatches: { total: dispatches.length, pending: dispatches.filter(d => d.status === 'PENDING').length, dispatched: dispatches.filter(d => d.status === 'DISPATCHED').length },
      stage_breakdown: stageBreakdown,
      production_trend: trend,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Masters: workers, machines, customers, suppliers
router.get('/workers', auth, async (req, res) => { try { res.json(await db.workers.find({})); } catch (e) { res.status(500).json({ error: e.message }); } });
router.post('/workers', auth, async (req, res) => { try { const w = { _id: uuidv4(), ...req.body, created_at: new Date() }; await db.workers.insert(w); res.status(201).json(w); } catch (e) { res.status(400).json({ error: e.message }); } });
router.put('/workers/:id', auth, async (req, res) => { try { await db.workers.update({ _id: req.params.id }, { $set: req.body }); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: e.message }); } });

router.get('/machines', auth, async (req, res) => { try { res.json(await db.machines.find({})); } catch (e) { res.status(500).json({ error: e.message }); } });
router.post('/machines', auth, async (req, res) => { try { const m = { _id: uuidv4(), ...req.body, created_at: new Date() }; await db.machines.insert(m); res.status(201).json(m); } catch (e) { res.status(400).json({ error: e.message }); } });

router.get('/customers', auth, async (req, res) => { try { res.json(await db.customers.find({})); } catch (e) { res.status(500).json({ error: e.message }); } });
router.post('/customers', auth, async (req, res) => { try { const c = { _id: uuidv4(), ...req.body, created_at: new Date() }; await db.customers.insert(c); res.status(201).json(c); } catch (e) { res.status(400).json({ error: e.message }); } });

router.get('/suppliers', auth, async (req, res) => { try { res.json(await db.suppliers.find({})); } catch (e) { res.status(500).json({ error: e.message }); } });
router.post('/suppliers', auth, async (req, res) => { try { const s = { _id: uuidv4(), ...req.body, created_at: new Date() }; await db.suppliers.insert(s); res.status(201).json(s); } catch (e) { res.status(400).json({ error: e.message }); } });

module.exports = router;
