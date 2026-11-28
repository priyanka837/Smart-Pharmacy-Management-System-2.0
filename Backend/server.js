require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const connectDB = require('./config/database');
const Doctor = require('./models/Doctor');

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));

// API routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/doctors', require('./routes/doctors'));
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/pharmacy', require('./routes/pharmacy'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/reminders', require('./routes/reminders'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/users', require('./routes/users'));
app.use('/api/subscriptions', require('./routes/subscriptions'));
app.use('/api/upload', require('./routes/upload'));

// Frontend pages
const frontendPath = path.join(__dirname, '..', 'Frontend');
app.use(express.static(frontendPath));

app.get('/', (req, res) => {
  res.redirect('/app/');
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(frontendPath, 'admin', 'index.html'));
});

app.get('/doctor', (req, res) => {
  res.sendFile(path.join(frontendPath, 'doctor', 'index.html'));
});

app.get('/pharmacy', (req, res) => {
  res.sendFile(path.join(frontendPath, 'pharmacy', 'index.html'));
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;

const demoDoctors = [
  { name: 'Dr. Ahmed Hassan', specialty_en: 'General Practice', specialty_ar: 'طب عام', specialty_tr: 'Genel Pratik', specialty_key: 'General', rating: 4.9, patients: 1200, exp_years: 12, fee: 30, emoji: '👨‍⚕️', color: '#e8f4ff' },
  { name: 'Dr. Sara Al-Noor', specialty_en: 'Cardiologist', specialty_ar: 'طب القلب', specialty_tr: 'Kardiyoloji', specialty_key: 'Cardiology', rating: 4.8, patients: 980, exp_years: 15, fee: 55, emoji: '👩‍⚕️', color: '#ffe8e8' },
  { name: 'Dr. Karim Yilmaz', specialty_en: 'Pediatrician', specialty_ar: 'طب الأطفال', specialty_tr: 'Pediatri', specialty_key: 'Pediatrics', rating: 4.7, patients: 2100, exp_years: 10, fee: 35, emoji: '👨‍⚕️', color: '#e8fff0' },
  { name: 'Dr. Lina Farhat', specialty_en: 'Dermatologist', specialty_ar: 'طب الجلدية', specialty_tr: 'Dermatoloji', specialty_key: 'Dermatology', rating: 4.9, patients: 1500, exp_years: 9, fee: 40, emoji: '👩‍⚕️', color: '#fff8e8' },
  { name: 'Dr. Omar Khalil', specialty_en: 'Ophthalmologist', specialty_ar: 'طب العيون', specialty_tr: 'Göz Hastalıkları', specialty_key: 'Eye Care', rating: 4.6, patients: 890, exp_years: 18, fee: 45, emoji: '👨‍⚕️', color: '#f0e8ff' },
  { name: 'Dr. Nour Bakri', specialty_en: 'General Practice', specialty_ar: 'طب عام', specialty_tr: 'Genel Pratik', specialty_key: 'General', rating: 4.8, patients: 760, exp_years: 7, fee: 25, emoji: '👩‍⚕️', color: '#e8f4ff' },
  { name: 'Dr. Tariq Mansour', specialty_en: 'Cardiologist', specialty_ar: 'طب القلب', specialty_tr: 'Kardiyoloji', specialty_key: 'Cardiology', rating: 4.7, patients: 1100, exp_years: 20, fee: 60, emoji: '👨‍⚕️', color: '#ffe8e8' },
  { name: 'Dr. Hana Demir', specialty_en: 'Pediatrician', specialty_ar: 'طب الأطفال', specialty_tr: 'Pediatri', specialty_key: 'Pediatrics', rating: 4.9, patients: 1800, exp_years: 11, fee: 35, emoji: '👩‍⚕️', color: '#e8fff0' },
  { name: 'Dr. Sami Nasser', specialty_en: 'Dermatologist', specialty_ar: 'طب الجلدية', specialty_tr: 'Dermatoloji', specialty_key: 'Dermatology', rating: 4.5, patients: 640, exp_years: 6, fee: 38, emoji: '👨‍⚕️', color: '#fff8e8' },
  { name: 'Dr. Rima Tawfiq', specialty_en: 'Ophthalmologist', specialty_ar: 'طب العيون', specialty_tr: 'Göz Hastalıkları', specialty_key: 'Eye Care', rating: 4.8, patients: 970, exp_years: 14, fee: 42, emoji: '👩‍⚕️', color: '#f0e8ff' },
];

async function seedDemoDoctors() {
  if (process.env.NODE_ENV === 'production') return;

  let created = 0;
  for (const doctor of demoDoctors) {
    const existing = await Doctor.findOne({ name: doctor.name });
    if (existing) continue;

    const emailName = doctor.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    await Doctor.create({
      ...doctor,
      email: `demo.${emailName}@medisphere.local`,
      password: crypto.randomBytes(32).toString('hex'),
      verified: true,
      available: true,
    });
    created += 1;
  }

  if (created) console.log(`🌱 Added ${created} demo doctors for local development`);
}

connectDB()
  .then(async () => {
    await seedDemoDoctors();
    app.listen(PORT, () => {
      console.log(`MediSphere server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Could not start server:', error.message);
    process.exit(1);
  });
