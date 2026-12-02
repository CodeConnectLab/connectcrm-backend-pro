const service = require('./paymentPlan.service');

exports.getPaymentPlans = (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  return service.getPaymentPlans(req.user, { includeInactive })
    .then((result) => responseHandler.success(res, result, 'Payment plans fetched successfully!', 200))
    .catch((error) => responseHandler.error(res, error, error.message, 500));
};

exports.createPaymentPlan = (req, res) => {
  return service.createPaymentPlan(req.body, req.user)
    .then((result) => responseHandler.success(res, result, 'Payment plan created successfully!', 200))
    .catch((error) => responseHandler.error(res, error, error.message, 400));
};

exports.updatePaymentPlan = (req, res) => {
  return service.updatePaymentPlan(req.params.id, req.body, req.user)
    .then((result) => responseHandler.success(res, result, 'Payment plan updated successfully!', 200))
    .catch((error) => responseHandler.error(res, error, error.message, 400));
};
