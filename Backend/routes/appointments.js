const router = require('express').Router();
const auth = require('../middleware/auth');
const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');

router.use(auth);

function numericId(value) {
  for (let depth = 0; value && typeof value === 'object' && depth < 3; depth += 1) {
    value = value.id ?? value._id ?? value.userId ?? value.user_id;
  }
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function ownsAppointment(appointment, user) {
  if (user.role === 'patient') return Number(appointment.patientId) === Number(user.id);
  if (user.role === 'doctor') return Number(appointment.doctorId) === Number(user.id);
  return false;
}

// Patients see their appointments; doctors see appointments assigned to them.
router.get('/', async (req, res) => {
  try {
    let where;
    if (req.user.role === 'patient') where = { patientId: req.user.id };
    else if (req.user.role === 'doctor') where = { doctorId: req.user.id };
    else return res.status(403).json({ error: 'Patients or doctors only' });

    const appointments = await Appointment.findAll({
      where,
      order: [['date', 'DESC'], ['time', 'DESC']],
    });
    res.json({ appointments });
  } catch (err) {
    console.error('Appointment list error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// Book an appointment using the MySQL-backed Sequelize models.
router.post('/', async (req, res) => {
  try {
    if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patients only' });

    const {
      doctorId, doctorName: submittedName = '', specialty: submittedSpec = '',
      date, time, type = 'video', notes = '',
    } = req.body;
    if (!date || !time) return res.status(400).json({ error: 'date and time required' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Invalid date' });
    if (!['video', 'voice', 'in_person'].includes(type)) return res.status(400).json({ error: 'Invalid appointment type' });

    let doctor = null;
    const numericDoctorId = numericId(doctorId);
    if (numericDoctorId) {
      doctor = await Doctor.findByPk(numericDoctorId);
      if (doctor && submittedName && doctor.name.toLowerCase() !== submittedName.toLowerCase()) doctor = null;
    }
    if (!doctor && submittedName) {
      // findOne is provided by the legacy compatibility layer and expects a
      // plain filter, not Sequelize's { where: ... } options object.
      doctor = await Doctor.findOne({ name: submittedName });
    }

    const patientId = numericId(req.user.id);
    if (!patientId) return res.status(401).json({ error: 'Invalid patient id' });
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });
    const savedDoctorId = numericId(doctor.id);
    if (!savedDoctorId) return res.status(500).json({ error: 'Invalid doctor record' });

    const appointment = await Appointment.create({
      patientId,
      patientName: req.body.patientName || '',
      doctorId: savedDoctorId,
      doctorName: doctor.name,
      specialty: doctor.specialty_en || submittedSpec,
      date,
      time,
      type,
      notes,
      fee: doctor.fee || 0,
      status: 'confirmed',
    });

    res.status(201).json({ appointment });
  } catch (err) {
    console.error('Appointment create error:', err.stack || err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const appointment = await Appointment.findByPk(req.params.id);
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    if (!ownsAppointment(appointment, req.user)) return res.status(403).json({ error: 'Forbidden' });
    res.json({ appointment });
  } catch (err) {
    console.error('Appointment lookup error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/:id/report', async (req, res) => {
  try {
    const appointment = await Appointment.findByPk(req.params.id);
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    if (!ownsAppointment(appointment, req.user)) return res.status(403).json({ error: 'Forbidden' });
    res.json({ appointment, report: appointment.report || {} });
  } catch (err) {
    console.error('Appointment report lookup error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/:id/report', async (req, res) => {
  try {
    if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Doctors only' });
    const appointment = await Appointment.findOne({ where: { id: req.params.id, doctorId: req.user.id } });
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    appointment.report = {
      ...(appointment.report || {}),
      diagnosis: req.body.diagnosis || '',
      doctorNotes: req.body.doctorNotes || '',
      recommendations: req.body.recommendations || [],
      medications: req.body.medications || [],
    };
    appointment.status = 'completed';
    await appointment.save();
    res.json({ appointment });
  } catch (err) {
    console.error('Appointment report update error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/:id/rate', async (req, res) => {
  try {
    if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patients only' });
    const rating = Number(req.body.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating 1–5 required' });
    const appointment = await Appointment.findOne({ where: { id: req.params.id, patientId: req.user.id } });
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    appointment.report = { ...(appointment.report || {}), rating };
    await appointment.save();
    res.json({ appointment });
  } catch (err) {
    console.error('Appointment rating error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/:id/reschedule', async (req, res) => {
  try {
    if (req.user.role !== 'patient') return res.status(403).json({ error: 'Patients only' });
    const { date, time } = req.body;
    if (!date || !time) return res.status(400).json({ error: 'date and time required' });
    const appointment = await Appointment.findOne({ where: { id: req.params.id, patientId: req.user.id } });
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    appointment.date = date;
    appointment.time = time;
    appointment.status = 'confirmed';
    await appointment.save();
    res.json({ appointment });
  } catch (err) {
    console.error('Appointment reschedule error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/:id/cancel', async (req, res) => {
  try {
    const where = req.user.role === 'patient'
      ? { id: req.params.id, patientId: req.user.id }
      : req.user.role === 'doctor'
        ? { id: req.params.id, doctorId: req.user.id }
        : null;
    if (!where) return res.status(403).json({ error: 'Patients or doctors only' });
    const appointment = await Appointment.findOne({ where });
    if (!appointment) return res.status(404).json({ error: 'Not found' });
    appointment.status = 'cancelled';
    await appointment.save();
    res.json({ appointment });
  } catch (err) {
    console.error('Appointment cancellation error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
