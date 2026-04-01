const AuditLog = require('../models/AuditLog');

const audit = (action, entity) => async (req, res, next) => {
  const original = res.json.bind(res);
  res.json = async (data) => {
    if (res.statusCode < 400 && req.user) {
      try {
        await AuditLog.create({
          user: req.user._id,
          action,
          entity,
          entityId: req.params?.id || data?._id || null,
          details: { method: req.method, path: req.path },
          ip: req.ip,
        });
      } catch {}
    }
    return original(data);
  };
  next();
};

module.exports = audit;
