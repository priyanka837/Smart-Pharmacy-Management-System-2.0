const router   = require('express').Router();
const Medicine = require('../models/Medicine');
const Order    = require('../models/Order');
const User     = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const { sequelize } = require('../models');
const auth     = require('../middleware/auth');

const pharmacyOnly = (req, res, next) => {
  if (req.user.role !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy accounts only' });
  next();
};

function normalizeOrderItems(items) {
  let value = items;
  for (let attempt = 0; attempt < 2 && typeof value === 'string'; attempt += 1) {
    try { value = JSON.parse(value); } catch (_) { return []; }
  }
  return Array.isArray(value) ? value : [];
}

const starterMedicines = [
  { emoji: '💊', name_en: 'Paracetamol 500mg', name_ar: 'باراسيتامول ٥٠٠', name_tr: 'Parasetamol 500mg', desc_en: 'Fast-acting pain and fever relief.', price: 2.50, type: 'Painkillers', image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🩹', name_en: 'Ibuprofen 400mg', name_ar: 'إيبوبروفين ٤٠٠', name_tr: 'İbuprofen 400mg', desc_en: 'Anti-inflammatory relief for pain and swelling.', price: 3.20, type: 'Painkillers', image: 'https://images.unsplash.com/photo-1550572017-4f7c2b37ead7?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🧬', name_en: 'Amoxicillin 500mg', name_ar: 'أموكسيسيلين ٥٠٠', name_tr: 'Amoksisilin 500mg', desc_en: 'Prescription antibiotic.', price: 8.90, type: 'Antibiotics', requiresPrescription: true, image: 'https://images.unsplash.com/photo-1471864190281-a93a3070b6de?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '💉', name_en: 'Azithromycin 250mg', name_ar: 'أزيثروميسين ٢٥٠', name_tr: 'Azitromisin 250mg', desc_en: 'Prescription antibiotic.', price: 12.00, type: 'Antibiotics', requiresPrescription: true, image: 'https://images.unsplash.com/photo-1628771065518-0d82f1938462?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🌟', name_en: 'Vitamin D3 1000IU', name_ar: 'فيتامين د٣ ١٠٠٠', name_tr: 'D3 Vitamini 1000IU', desc_en: 'Supports bone health and immunity.', price: 6.50, type: 'Vitamins', image: 'https://images.unsplash.com/photo-1616671276441-2f2c277b8bf6?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🍊', name_en: 'Vitamin C 1000mg', name_ar: 'فيتامين ج ١٠٠٠', name_tr: 'C Vitamini 1000mg', desc_en: 'Vitamin C supplement.', price: 5.00, type: 'Vitamins', image: 'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🧪', name_en: 'Zinc Picolinate 50mg', name_ar: 'زنك ٥٠ ملغ', name_tr: 'Çinko 50mg', desc_en: 'Zinc supplement.', price: 4.20, type: 'Vitamins', image: 'https://images.unsplash.com/photo-1576671414121-aa2d60f1f46d?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🌿', name_en: 'Ginger Extract', name_ar: 'مستخلص الزنجبيل', name_tr: 'Zencefil Özü', desc_en: 'Ginger herbal supplement.', price: 7.80, type: 'Herbal', image: 'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🍃', name_en: 'Chamomile 400mg', name_ar: 'بابونج ٤٠٠ ملغ', name_tr: 'Papatya 400mg', desc_en: 'Chamomile herbal supplement.', price: 6.00, type: 'Herbal', image: 'https://images.unsplash.com/photo-1611574579564-e7c8ccdab05d?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🌱', name_en: 'Turmeric Extract 500mg', name_ar: 'كركم ٥٠٠ ملغ', name_tr: 'Zerdeçal 500mg', desc_en: 'Turmeric herbal supplement.', price: 5.50, type: 'Herbal', image: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '💛', name_en: 'Omega-3 Fish Oil', name_ar: 'أوميغا-٣', name_tr: 'Omega-3 Balık Yağı', desc_en: 'Omega-3 supplement.', price: 9.00, type: 'Vitamins', image: 'https://images.unsplash.com/photo-1535185384036-28bbc8035f28?auto=format&fit=crop&w=400&h=260&q=80' },
  { emoji: '🔴', name_en: 'Iron 65mg', name_ar: 'حديد ٦٥ ملغ', name_tr: 'Demir 65mg', desc_en: 'Iron supplement.', price: 4.80, type: 'Vitamins', image: 'https://images.unsplash.com/photo-1563213126-a4273aed2016?auto=format&fit=crop&w=400&h=260&q=80' },
].map(medicine => ({ ...medicine, stock: 100, requiresPrescription: medicine.requiresPrescription || false }));

let starterCatalogPromise = null;
async function ensureStarterCatalog(pharmacyId) {
  if (starterCatalogPromise) return starterCatalogPromise;
  const existingCount = await Medicine.countDocuments({ pharmacyId });
  if (existingCount > 0) return;
  if (starterCatalogPromise) return starterCatalogPromise;
  starterCatalogPromise = Promise.all(starterMedicines.map(medicine =>
    Medicine.create({ ...medicine, pharmacyId })
  ));
  try {
    await starterCatalogPromise;
  } finally {
    starterCatalogPromise = null;
  }
}

// GET medicines
router.get('/medicines', async (req, res) => {
  try {
    // Restore the original demo catalog to the first registered pharmacy when it has no inventory.
    const pharmacy = await Pharmacy.findOne({});
    if (pharmacy) await ensureStarterCatalog(pharmacy._id);
    const { type, search } = req.query;
    const query = {};

    if (type && type !== 'All') query.type = type;
    if (search) {
      query.$or = [
        { name_en: { $regex: search, $options: 'i' } },
        { name_ar: { $regex: search, $options: 'i' } },
        { name_tr: { $regex: search, $options: 'i' } },
      ];
    }

    const rows = await Medicine.find(query).sort({ name_en: 1 });
    const pharmacyRows = await Pharmacy.findAll({ attributes: ['id', 'name', 'address'] });
    const pharmacyById = new Map(pharmacyRows.map(row => [Number(row.id), row.get({ plain: true })]));
    // Keep one card per product, but include every pharmacy offer so checkout
    // can route the order to the pharmacy the patient chose.
    const uniqueMedicines = new Map();
    for (const row of rows) {
      const medicine = row.get({ plain: true });
      const normalizedName = String(medicine.name_en || '')
        .normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
      const key = normalizedName || `medicine-${medicine.id}`;
      const current = uniqueMedicines.get(key);
      const stock = Number(medicine.stock || 0);
      const currentStock = Number(current?.stock || 0);
      const price = Number(medicine.price || 0);
      const currentPrice = Number(current?.price || 0);
      const pharmacy = pharmacyById.get(Number(medicine.pharmacyId));
      const offer = medicine.pharmacyId == null ? null : {
        id: Number(medicine.id),
        pharmacyId: Number(medicine.pharmacyId),
        pharmacyName: pharmacy?.name || 'Pharmacy',
        pharmacyAddress: pharmacy?.address || '',
        price,
        stock,
      };

      if (!current) {
        uniqueMedicines.set(key, { ...medicine, pharmacies: offer ? [offer] : [] });
        continue;
      }

      if (offer && !current.pharmacies.some(existing => existing.id === offer.id)) current.pharmacies.push(offer);
      if ((stock > 0 && currentStock <= 0) ||
          ((stock > 0) === (currentStock > 0) && price < currentPrice)) {
        uniqueMedicines.set(key, { ...medicine, pharmacies: current.pharmacies });
      }
    }
    res.json({ medicines: [...uniqueMedicines.values()] });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET medicines owned by the signed-in pharmacy.
router.get('/my/medicines', auth, pharmacyOnly, async (req, res) => {
  try {
    // Do not seed the public starter catalog for every pharmacy account.
    // That created another identical set whenever a new pharmacy opened this page.
    const medicines = await Medicine.find({ pharmacyId: req.user.id }).sort({ name_en: 1 });
    res.json({ medicines });
  } catch (err) {
    console.error('Pharmacy medicines error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST add medicine (pharmacy only)
router.post('/medicines', auth, async (req, res) => {
  try {
    if (req.user.role !== 'pharmacy') return res.status(403).json({ error: 'Pharmacy accounts only' });
    const med = await Medicine.create({ ...req.body, pharmacyId: req.user.id });
    res.status(201).json({ medicine: med });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST place order
router.post('/order', auth, async (req, res) => {
  try {
    if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patients only' });
    const { items, deliveryAddress } = req.body;
    if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'No items in order' });

    const requested = new Map();
    for (const item of items) {
      const medicineId = item?.medicineId;
      const quantity = Math.floor(Number(item?.quantity) || 1);
      if (medicineId == null) return res.status(400).json({ error: 'Medicine ID is required' });
      if (quantity < 1) return res.status(400).json({ error: 'Quantity must be at least 1' });
      const key = String(medicineId);
      requested.set(key, { medicineId, quantity: (requested.get(key)?.quantity || 0) + quantity });
    }

    const result = await sequelize.transaction(async (transaction) => {
      const grouped = new Map();
      let total = 0;

      for (const { medicineId, quantity } of requested.values()) {
        const med = await Medicine.findByPk(medicineId, { transaction, lock: true });
        if (!med) throw Object.assign(new Error('One or more medicines could not be found'), { status: 400 });
        if (Number(med.stock) < quantity) throw Object.assign(new Error(`${med.name_en} is out of stock`), { status: 400 });
        const pharmacyId = med.pharmacyId;
        if (pharmacyId == null) throw Object.assign(new Error(`${med.name_en} is not linked to a pharmacy yet`), { status: 400 });

        await med.update({ stock: Number(med.stock) - quantity }, { transaction });
        const key = String(pharmacyId);
        if (!grouped.has(key)) grouped.set(key, { pharmacyId, items: [], total: 0 });
        const group = grouped.get(key);
        group.items.push({ medicineId: med.id, name: med.name_en, price: med.price, quantity });
        group.total += Number(med.price) * quantity;
        total += Number(med.price) * quantity;
      }

      const createdOrders = [];
      for (const group of grouped.values()) {
        createdOrders.push(await Order.create({
          userId: req.user.id,
          pharmacyId: group.pharmacyId,
          items: group.items,
          total: group.total,
          deliveryAddress: deliveryAddress || '',
          status: 'pending',
        }, { transaction }));
      }
      return { createdOrders, total };
    });

    res.status(201).json({ orders: result.createdOrders, order: result.createdOrders[0], total: result.total, message: 'Order placed successfully!' });
  } catch (err) {
    console.error('Order error:', err.message);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
  }
});

// GET pending orders for the signed-in pharmacy dashboard.
router.get('/orders', auth, pharmacyOnly, async (req, res) => {
  try {
    const list = await Order.find({ pharmacyId: req.user.id }).sort({ createdAt: -1 });
    const orders = await Promise.all(list.map(async row => {
      const order = row.toObject();
      const customer = await User.findById(order.userId);
      return {
        ...order,
        items: normalizeOrderItems(order.items),
        customerName: customer?.name || 'Customer',
        address: order.deliveryAddress || '',
      };
    }));
    res.json({ orders });
  } catch (err) {
    console.error('Pharmacy orders error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

async function updateOrderStatus(req, res, status) {
  try {
    const order = await Order.findOne({ _id: req.params.id, pharmacyId: req.user.id });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'pending') return res.status(409).json({ error: 'Order has already been processed' });
    order.status = status;
    await order.save();
    res.json({ order, message: status === 'confirmed' ? 'Order accepted' : 'Order rejected' });
  } catch (err) {
    console.error('Pharmacy order update error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
}

router.patch('/orders/:id/accept', auth, pharmacyOnly, (req, res) => updateOrderStatus(req, res, 'confirmed'));
router.patch('/orders/:id/reject', auth, pharmacyOnly, (req, res) => updateOrderStatus(req, res, 'cancelled'));

// GET my orders
router.get('/my/orders', auth, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user.id }).sort({ createdAt: -1 });
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
