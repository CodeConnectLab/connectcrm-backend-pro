'use strict';

const express = require('express'),
  controller = require('./paymentPlan.controller'),
  auth = require('../auth/auth.service'),
  router = express.Router(),
  usersVersion = '/v1';

// List plans (booking form + settings). Any logged-in user can read.
router.get(usersVersion + '/payment-plans',
  auth.isAuthenticated({}),
  controller.getPaymentPlans);

// Create / edit / turn on-off: Super Admin only
router.post(usersVersion + '/payment-plans',
  auth.isAuthenticated({ adminOnly: true }),
  controller.createPaymentPlan);

router.put(usersVersion + '/payment-plans/:id',
  auth.isAuthenticated({ adminOnly: true }),
  controller.updatePaymentPlan);

module.exports = router;
