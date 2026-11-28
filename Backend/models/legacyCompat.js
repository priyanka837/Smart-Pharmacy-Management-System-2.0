const { Op } = require('sequelize');

function toPlain(row) {
  if (!row) return row;
  const value = row.get({ plain: true });
  value._id = value.id;
  delete value.id;
  return value;
}

function normalizeId(value) {
  for (let depth = 0; value && typeof value === 'object' && depth < 3; depth += 1) {
    value = value.id ?? value._id ?? value.userId ?? value.user_id;
  }
  return value;
}

function likePattern(value) {
  const raw = value instanceof RegExp ? value.source : String(value);
  return `%${raw.replace(/^\^|\$$/g, '').replaceAll('.*', '%').replaceAll('.', '_')}%`;
}

function translateWhere(where = {}) {
  const result = {};
  for (const [rawKey, value] of Object.entries(where || {})) {
    if (rawKey === '$or' || rawKey === '$and') {
      result[rawKey === '$or' ? Op.or : Op.and] = value.map(translateWhere);
      continue;
    }
    const key = rawKey === '_id' ? 'id' : rawKey;
    if (value && typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value) && !(value instanceof RegExp)) {
      const condition = {};
      for (const [operator, operand] of Object.entries(value)) {
        if (operator === '$gt') condition[Op.gt] = operand;
        else if (operator === '$gte') condition[Op.gte] = operand;
        else if (operator === '$lt') condition[Op.lt] = operand;
        else if (operator === '$lte') condition[Op.lte] = operand;
        else if (operator === '$ne') condition[Op.ne] = operand;
        else if (operator === '$in') condition[Op.in] = operand;
        else if (operator === '$nin') condition[Op.notIn] = operand;
        else if (operator === '$regex') condition[Op.like] = likePattern(operand);
      }
      result[key] = Object.keys(condition).length ? condition : value;
    } else if (value instanceof RegExp) {
      result[key] = { [Op.like]: likePattern(value) };
    } else {
      result[key] = value;
    }
  }
  return result;
}

function setPath(object, path, value) {
  const parts = path.split('.');
  let cursor = object;
  while (parts.length > 1) {
    const part = parts.shift();
    cursor[part] = cursor[part] && typeof cursor[part] === 'object' ? cursor[part] : {};
    cursor = cursor[part];
  }
  cursor[parts[0]] = value;
}

function updateValues(row, update = {}) {
  const values = {};
  const base = row ? row.get({ plain: true }) : {};
  const set = update.$set || {};
  for (const [key, value] of Object.entries(set)) {
    if (key.includes('.')) {
      const root = key.split('.')[0];
      const nested = { ...(values[root] || base[root] || {}) };
      setPath(nested, key.split('.').slice(1).join('.'), value);
      values[root] = nested;
    } else values[key] = value;
  }
  for (const [key, value] of Object.entries(update)) {
    if (!key.startsWith('$')) values[key] = value;
  }
  for (const [key, amount] of Object.entries(update.$inc || {})) {
    values[key] = Number(base[key] || 0) + Number(amount);
  }
  for (const [key, item] of Object.entries(update.$pull || {})) {
    values[key] = (base[key] || []).filter(value => value !== item);
  }
  return values;
}

class Query {
  constructor(model, runner, many = false) {
    this.model = model;
    this.runner = runner;
    this.many = many;
    this.order = [];
    this.max = undefined;
    this.populates = [];
    this.asPlain = false;
  }
  sort(spec = {}) {
    this.order = Object.entries(spec).map(([field, direction]) => [field === '_id' ? 'id' : field, Number(direction) < 0 ? 'DESC' : 'ASC']);
    return this;
  }
  limit(value) { this.max = Number(value); return this; }
  select() { return this; }
  lean() { this.asPlain = true; return this; }
  populate(path, fields = '') { this.populates.push({ path, fields }); return this; }
  async exec() {
    const rows = await this.runner({ order: this.order, limit: this.max });
    const list = this.many ? rows : (rows ? [rows] : []);
    const output = [];
    for (const row of list) {
      if (!row) continue;
      let value = this.asPlain || this.populates.length ? toPlain(row) : row;
      for (const item of this.populates) {
        const association = this.model.associations[item.path] || Object.values(this.model.associations).find(entry => entry.foreignKey === item.path);
        if (!association) continue;
        const foreignId = row.getDataValue(item.path);
        const related = foreignId == null ? null : await association.target.findByPk(foreignId);
        let populated = toPlain(related);
        const fields = item.fields.split(/\s+/).filter(Boolean);
        if (populated && fields.length) {
          populated = Object.fromEntries(Object.entries(populated).filter(([key]) => key === '_id' || fields.includes(key)));
        }
        value[item.path] = populated;
      }
      output.push(value);
    }
    return this.many ? output : (output[0] || null);
  }
  then(resolve, reject) { return this.exec().then(resolve, reject); }
  catch(reject) { return this.exec().catch(reject); }
  finally(callback) { return this.exec().finally(callback); }
}

function addLegacyCompatibility(Model) {
  const native = {
    findAll: Model.findAll.bind(Model),
    findOne: Model.findOne.bind(Model),
    findByPk: Model.findByPk.bind(Model),
    create: Model.create.bind(Model),
    destroy: Model.destroy.bind(Model),
    count: Model.count.bind(Model),
    update: Model.update.bind(Model),
  };

  Object.defineProperty(Model.prototype, '_id', { get() { return this.id; }, set(value) { this.id = value; } });
  Model.prototype.toObject = function () { return toPlain(this); };
  Model.prototype.toJSON = function () {
    const value = toPlain(this);
    for (const key of ['password', 'refreshTokens', 'resetToken', 'resetExpires']) delete value[key];
    return value;
  };

  Model.find = filter => new Query(Model, options => native.findAll({ where: translateWhere(filter), ...options }), true);
  Model.findOne = filter => new Query(Model, options => native.findOne({ where: translateWhere(filter), ...options }));
  // Sequelize's native findByPk delegates to this.findOne internally. Since
  // findOne above uses the legacy filter signature, avoid that dispatch and
  // issue a native findOne query directly with an explicit primary-key where.
  Model.findByPk = (id, options = {}) => {
    const key = Model.primaryKeyAttribute || 'id';
    return native.findOne({
      ...options,
      where: { ...(options.where || {}), [key]: normalizeId(id) },
    });
  };
  Model.findById = id => new Query(Model, () => Model.findByPk(id));
  Model.countDocuments = filter => native.count({ where: translateWhere(filter) });
  Model.deleteMany = async filter => ({ deletedCount: await native.destroy({ where: translateWhere(filter) }) });
  Model.updateMany = async (filter, update) => {
    const rows = await native.findAll({ where: translateWhere(filter) });
    for (const row of rows) await row.update(updateValues(row, update));
    return { modifiedCount: rows.length };
  };

  Model.findByIdAndUpdate = (id, update) => new Query(Model, async () => {
    const row = await Model.findByPk(id);
    if (!row) return null;
    await row.update(updateValues(row, update));
    return row;
  });
  Model.findOneAndUpdate = (filter, update, options = {}) => new Query(Model, async () => {
    let row = await native.findOne({ where: translateWhere(filter) });
    if (!row && options.upsert) {
      const base = Object.fromEntries(Object.entries(filter || {}).filter(([, value]) => value == null || typeof value !== 'object'));
      row = await native.create({ ...base, ...updateValues(null, update) });
      return row;
    }
    if (!row) return null;
    await row.update(updateValues(row, update));
    return row;
  });
  Model.findOneAndDelete = async filter => {
    const row = await native.findOne({ where: translateWhere(filter) });
    if (row) await row.destroy();
    return row;
  };
}

module.exports = { addLegacyCompatibility, translateWhere };
