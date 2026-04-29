const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

router.get('/', auth, async (req, res) => {
  try {
    const { type, category, search } = req.query;
    let query = {};
    if (type) query.product_type = type;
    if (category) query.category = category;
    let products = await db.products.find(query).sort({ product_code: 1 });
    if (search) products = products.filter(p => p.product_name.toLowerCase().includes(search.toLowerCase()) || p.product_code.toLowerCase().includes(search.toLowerCase()));
    // Attach current stock
    const stockAll = await db.stock.find({});
    const stockMap = {};
    stockAll.forEach(s => { stockMap[s.product_id] = s.on_hand; });
    products = products.map(p => ({ ...p, on_hand: stockMap[p._id] || 0 }));
    res.json(products);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const product = await db.products.findOne({ _id: req.params.id });
    if (!product) return res.status(404).json({ error: 'Not found' });
    const stock = await db.stock.findOne({ product_id: req.params.id });
    res.json({ ...product, on_hand: stock?.on_hand || 0 });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', auth, async (req, res) => {
  try {
    const p = { _id: uuidv4(), ...req.body, created_at: new Date() };
    await db.products.insert(p);
    await db.stock.insert({ _id: uuidv4(), product_id: p._id, product_code: p.product_code, product_name: p.product_name, product_type: p.product_type, on_hand: 0, reserved: 0, uom: p.uom, last_updated: new Date() });
    res.status(201).json(p);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', auth, async (req, res) => {
  try {
    await db.products.update({ _id: req.params.id }, { $set: req.body });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
