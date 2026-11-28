const { DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');
const { sequelize } = require('../config/sequelize');
const { addLegacyCompatibility } = require('./legacyCompat');

function define(name, attributes, extra = {}) {
  const Model = sequelize.define(name, {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    ...attributes,
  }, { ...extra, timestamps: true });
  addLegacyCompatibility(Model);
  return Model;
}

function passwordHooks(Model) {
  Model.beforeCreate(async row => {
    if (row.password && !row.password.startsWith('$2')) row.password = await bcrypt.hash(row.password, 12);
  });
  Model.beforeUpdate(async row => {
    if (row.changed('password') && row.password && !row.password.startsWith('$2')) row.password = await bcrypt.hash(row.password, 12);
  });
  Model.prototype.comparePassword = function (candidate) { return bcrypt.compare(candidate, this.password); };
}

const User = define('User', {
  name: { type: DataTypes.STRING(160), allowNull: false },
  email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
  password: { type: DataTypes.STRING(255), allowNull: false },
  role: { type: DataTypes.ENUM('patient', 'admin'), allowNull: false, defaultValue: 'patient' },
  lang: { type: DataTypes.ENUM('en', 'ar', 'tr'), allowNull: false, defaultValue: 'en' },
  avatar: { type: DataTypes.TEXT, allowNull: true }, phone: DataTypes.STRING(80), city: DataTypes.STRING(160), address: DataTypes.TEXT,
  gender: { type: DataTypes.ENUM('male', 'female', 'other', ''), defaultValue: '' }, dateOfBirth: DataTypes.DATE,
  emergencyContacts: DataTypes.JSON, emailVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  refreshTokens: DataTypes.JSON, resetToken: DataTypes.STRING(255), resetExpires: DataTypes.DATE,
}, { tableName: 'users', hooks: { beforeValidate(row) { row.emergencyContacts ||= []; row.refreshTokens ||= []; } } });
passwordHooks(User);

const Doctor = define('Doctor', {
  name: { type: DataTypes.STRING(160), allowNull: false }, email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
  password: { type: DataTypes.STRING(255), allowNull: false }, specialty_en: { type: DataTypes.STRING(160), allowNull: false },
  specialty_ar: DataTypes.STRING(160), specialty_tr: DataTypes.STRING(160), specialty_key: { type: DataTypes.STRING(80), defaultValue: 'General' },
  bio_en: DataTypes.TEXT, bio_ar: DataTypes.TEXT, bio_tr: DataTypes.TEXT, rating: { type: DataTypes.FLOAT, defaultValue: 4.5 },
  reviewCount: { type: DataTypes.INTEGER, defaultValue: 0 }, patients: { type: DataTypes.INTEGER, defaultValue: 0 },
  exp_years: { type: DataTypes.INTEGER, defaultValue: 1 }, fee: { type: DataTypes.FLOAT, defaultValue: 50 },
  emoji: DataTypes.STRING(32), color: DataTypes.STRING(20), avatar: DataTypes.TEXT,
  available: { type: DataTypes.BOOLEAN, defaultValue: true }, slots: DataTypes.JSON,
  refreshTokens: DataTypes.JSON,
  role: { type: DataTypes.STRING(20), defaultValue: 'doctor' }, verified: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { tableName: 'doctors', hooks: { beforeValidate(row) { row.slots ||= ['09:00','10:00','11:00','14:00','15:00','16:00']; row.refreshTokens ||= []; } } });
passwordHooks(Doctor);

const Pharmacy = define('Pharmacy', {
  name: { type: DataTypes.STRING(180), allowNull: false }, email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
  password: { type: DataTypes.STRING(255), allowNull: false }, address: { type: DataTypes.TEXT, allowNull: false },
  phone: DataTypes.STRING(80), rating: { type: DataTypes.FLOAT, defaultValue: 4 }, openHours: { type: DataTypes.STRING(120), defaultValue: '9AM-9PM' },
  delivery: { type: DataTypes.BOOLEAN, defaultValue: true }, deliveryTime: { type: DataTypes.STRING(80), defaultValue: '3-5 hours' },
  refreshTokens: DataTypes.JSON,
  role: { type: DataTypes.STRING(20), defaultValue: 'pharmacy' }, verified: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { tableName: 'pharmacies', hooks: { beforeValidate(row) { row.refreshTokens ||= []; } } });
passwordHooks(Pharmacy);

const Appointment = define('Appointment', {
  patientId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false }, patientName: DataTypes.STRING(160),
  doctorId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true }, doctorName: DataTypes.STRING(160), specialty: DataTypes.STRING(160),
  date: { type: DataTypes.DATEONLY, allowNull: false }, time: { type: DataTypes.STRING(40), allowNull: false },
  status: { type: DataTypes.ENUM('pending','confirmed','cancelled','completed'), defaultValue: 'confirmed' },
  type: { type: DataTypes.ENUM('video','voice','in_person'), defaultValue: 'video' }, notes: DataTypes.TEXT,
  fee: { type: DataTypes.FLOAT, defaultValue: 0 }, report: DataTypes.JSON,
}, { tableName: 'appointments', hooks: { beforeValidate(row) { row.report ||= { diagnosis: '', doctorNotes: '', recommendations: [], medications: [], rating: null }; } } });

const Medicine = define('Medicine', {
  emoji: { type: DataTypes.STRING(32), defaultValue: '💊' }, name_en: { type: DataTypes.STRING(200), allowNull: false },
  name_ar: DataTypes.STRING(200), name_tr: DataTypes.STRING(200), desc_en: DataTypes.TEXT, desc_ar: DataTypes.TEXT, desc_tr: DataTypes.TEXT,
  price: { type: DataTypes.FLOAT, allowNull: false }, type: { type: DataTypes.ENUM('Painkillers','Antibiotics','Vitamins','Herbal','Other'), defaultValue: 'Other' },
  stock: { type: DataTypes.INTEGER, defaultValue: 100 }, requiresPrescription: { type: DataTypes.BOOLEAN, defaultValue: false },
  image: DataTypes.TEXT, pharmacyId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
}, { tableName: 'medicines' });

const Order = define('Order', {
  userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  pharmacyId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  items: { type: DataTypes.JSON, allowNull: false },
  total: { type: DataTypes.FLOAT, allowNull: false }, status: { type: DataTypes.ENUM('pending','confirmed','shipped','delivered','cancelled'), defaultValue: 'confirmed' },
  deliveryAddress: DataTypes.TEXT,
}, { tableName: 'orders' });

const Reminder = define('Reminder', {
  userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false }, medicineName: { type: DataTypes.STRING(200), allowNull: false },
  emoji: { type: DataTypes.STRING(32), defaultValue: '💊' }, color: { type: DataTypes.STRING(20), defaultValue: '#e8f4ff' },
  detail_en: DataTypes.STRING(255), detail_ar: DataTypes.STRING(255), detail_tr: DataTypes.STRING(255), times: DataTypes.JSON,
  active: { type: DataTypes.BOOLEAN, defaultValue: true },
}, { tableName: 'reminders', hooks: { beforeValidate(row) { row.times ||= ['08:00 AM']; } } });

const ChatMessage = define('ChatMessage', {
  userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false }, role: { type: DataTypes.ENUM('user','model'), allowNull: false },
  text: { type: DataTypes.TEXT('long'), allowNull: false }, lang: { type: DataTypes.ENUM('en','ar','tr'), defaultValue: 'en' },
}, { tableName: 'chat_messages' });

const HealthProfile = define('HealthProfile', {
  userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, unique: true }, bloodType: DataTypes.STRING(4), height: DataTypes.FLOAT,
  weight: DataTypes.FLOAT, heartRate: DataTypes.FLOAT, bloodPressure: DataTypes.STRING(40), glucose: DataTypes.FLOAT,
  temperature: DataTypes.FLOAT, allergies: DataTypes.JSON, conditions: DataTypes.JSON, medications: DataTypes.JSON,
}, { tableName: 'health_profiles', hooks: { beforeValidate(row) { row.allergies ||= []; row.conditions ||= []; row.medications ||= []; } } });

const Notification = define('Notification', {
  userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false }, type: { type: DataTypes.ENUM('reminder','appointment','order','system'), defaultValue: 'system' },
  title: { type: DataTypes.STRING(200), allowNull: false }, body: DataTypes.TEXT, read: { type: DataTypes.BOOLEAN, defaultValue: false }, meta: DataTypes.JSON,
}, { tableName: 'notifications', hooks: { beforeValidate(row) { row.meta ||= {}; } } });

const Subscription = define('Subscription', {
  patientId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false }, doctorId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  doctorName: DataTypes.STRING(160), doctorSpecialty: DataTypes.STRING(160),
  plan: { type: DataTypes.ENUM('monthly','quarterly','yearly'), defaultValue: 'monthly' },
  status: { type: DataTypes.ENUM('active','expired','cancelled'), defaultValue: 'active' },
  startDate: { type: DataTypes.DATE, allowNull: false }, endDate: { type: DataTypes.DATE, allowNull: false },
  totalSessions: { type: DataTypes.INTEGER, defaultValue: 4 }, usedSessions: { type: DataTypes.INTEGER, defaultValue: 0 }, price: { type: DataTypes.FLOAT, defaultValue: 0 },
}, { tableName: 'subscriptions' });

Appointment.belongsTo(User, { foreignKey: 'patientId', as: 'patient', constraints: false });
Appointment.belongsTo(Doctor, { foreignKey: 'doctorId', as: 'doctor', constraints: false });
Order.belongsTo(User, { foreignKey: 'userId', as: 'user', constraints: false });
Order.belongsTo(Pharmacy, { foreignKey: 'pharmacyId', as: 'pharmacy', constraints: false });
Medicine.belongsTo(Pharmacy, { foreignKey: 'pharmacyId', as: 'pharmacy', constraints: false });

module.exports = { sequelize, User, Doctor, Pharmacy, Appointment, Medicine, Order, Reminder, ChatMessage, HealthProfile, Notification, Subscription };
