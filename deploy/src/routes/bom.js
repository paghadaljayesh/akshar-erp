const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// BOM explosion - recursive
async function explodeBOM(bomId, requiredQty) {
  const bom = await db.bom_headers.findOne({ _id: bomId, is_active: true });
  if (!bom) throw new Error(`BOM ${bomId} not found or inactive`);
  const lines = await db.bom_lines.find({ bom_id: bomId });
  lines.sort((a,b) => a.line_no - b.line_no);
  const scaleFactor = requiredQty / bom.batch_size;
  const requirements = [];
  for (const line of lines) {
    const baseQty = line.qty_per_batch * scaleFactor;
    const withScrap = baseQty * (1 + (line.scrap_pct || 0) / 100);
    const component = await db.products.findOne({ _id: line.component_id });
    if (component && component.product_type === 'WIP') {
      // Try to find sub-BOM
      const subBOM = await db.bom_headers.findOne({ product_id: line.component_id, is_active: true });
      if (subBOM) {
        const subReqs = await explodeBOM(subBOM._id, withScrap);
        requirements.push(...subReqs);
        continue;
      }
    }
    const stock = await db.stock.findOne({ product_id: line.component_id });
    requirements.push({
      product_id: line.component_id,
      product_name: line.component_name,
      uom: line.uom,
      required_qty: Math.ceil(withScrap * 100) / 100,
      on_hand: stock?.on_hand || 0,
      sufficient: (stock?.on_hand || 0) >= withScrap,
      shortage: Math.max(0, withScrap - (stock?.on_hand || 0)),
      bom_line_id: line._id
    });
  }
  return requirements;
}

router.get('/', auth, async (req, res) => {
  try {
    const boms = await db.bom_headers.find({}).sort({ created_at: -1 });
    res.json(boms);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const bom = await db.bom_headers.findOne({ _id: req.params.id });
    if (!bom) return res.status(404).json({ error: 'Not found' });
    const lines = await db.bom_lines.find({ bom_id: req.params.id });
    res.json({ ...bom, lines: lines.sort((a,b) => a.line_no - b.line_no) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/', auth, async (req, res) => {
  try {
    const { lines, ...header } = req.body;
    const bom = { _id: uuidv4(), ...header, is_active: true, created_at: new Date() };
    await db.bom_headers.insert(bom);
    if (lines?.length) {
      const bomLines = lines.map((l, i) => ({ _id: uuidv4(), bom_id: bom._id, ...l, line_no: i + 1 }));
      await db.bom_lines.insert(bomLines);
    }
    res.status(201).json(bom);
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const { lines, ...header } = req.body;
    await db.bom_headers.update({ _id: req.params.id }, { $set: header });
    if (lines) {
      await db.bom_lines.remove({ bom_id: req.params.id }, { multi: true });
      const bomLines = lines.map((l, i) => ({ _id: uuidv4(), bom_id: req.params.id, ...l, line_no: i + 1 }));
      if (bomLines.length) await db.bom_lines.insert(bomLines);
    }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/explode', auth, async (req, res) => {
  try {
    const { qty = 100 } = req.body;
    const requirements = await explodeBOM(req.params.id, Number(qty));
    const canProduce = requirements.every(r => r.sufficient);
    res.json({ requirements, canProduce, qty });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = { router, explodeBOM };
