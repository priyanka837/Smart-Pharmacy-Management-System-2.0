const jwt = require('jsonwebtoken');

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = header.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Tokens issued before the MySQL migration may use a different id key.
    // Normalize it once so pharmacy and patient routes always receive req.user.id.
    let id = decoded.id ?? decoded._id ?? decoded.userId ?? decoded.user_id ?? decoded.sub
      ?? decoded.user?.id ?? decoded.user?._id ?? decoded.pharmacyId ?? decoded.doctorId;
    // Some legacy tokens stored the database key as an object, e.g. { id: 3 }.
    // Unwrap those shapes before passing the value to MySQL/Sequelize.
    for (let depth = 0; id && typeof id === 'object' && depth < 3; depth += 1) {
      id = id.id ?? id._id ?? id.userId ?? id.user_id;
    }
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId < 1) {
      return res.status(401).json({ error: 'Invalid token: user id is missing or invalid' });
    }
    req.user = { ...decoded, id: numericId };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};
