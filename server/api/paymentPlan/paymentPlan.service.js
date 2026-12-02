const mongoose = require('mongoose');
const PaymentPlanModel = require('./paymentPlan.model');

// Added once for a company that has no payment plans yet
const DEFAULT_PLANS = [
  { name: 'Full Payment (100)', installments: [100] },
  { name: '50:50', installments: [50, 50] },
  { name: '30:70', installments: [30, 70] },
  { name: '30:20:50', installments: [30, 20, 50] },
  { name: '25:25:25:25', installments: [25, 25, 25, 25] },
  { name: '10:90', installments: [10, 90] }
];

const MAX_INSTALLMENTS = 12;

// Accepts [30, 20, 50] or [{ percentage: 30 }, ...]; percentages must add up to 100
const normalizeInstallments = (installments) => {
  if (!Array.isArray(installments) || installments.length === 0) {
    throw new Error('Add at least one installment');
  }
  if (installments.length > MAX_INSTALLMENTS) {
    throw new Error(`A plan can have at most ${MAX_INSTALLMENTS} installments`);
  }
  const normalized = installments.map((item) => {
    const percentage = Number(typeof item === 'object' && item !== null ? item.percentage : item);
    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) {
      throw new Error('Every installment must be between 0 and 100 percent');
    }
    return { percentage: Math.round(percentage * 100) / 100 };
  });
  const total = normalized.reduce((sum, item) => sum + item.percentage, 0);
  if (Math.abs(total - 100) > 0.01) {
    throw new Error(`Installments must add up to 100% (now ${Math.round(total * 100) / 100}%)`);
  }
  return normalized;
};

const toCompanyId = (user) => new mongoose.Types.ObjectId(String(user.companyId));

// Insert the default plans only if this company has never had any plan
const ensureDefaultPlans = async (user) => {
  const companyId = toCompanyId(user);
  const existing = await PaymentPlanModel.countDocuments({ companyId });
  if (existing > 0) return;
  const docs = DEFAULT_PLANS.map((plan) => ({
    name: plan.name,
    installments: normalizeInstallments(plan.installments),
    companyId,
    createdBy: user._id
  }));
  try {
    await PaymentPlanModel.insertMany(docs, { ordered: false });
  } catch (error) {
    // Two requests at the same time: the unique index stops duplicates, nothing to do
    if (error?.code !== 11000 && !error?.writeErrors) throw error;
  }
};

exports.getPaymentPlans = async (user, { includeInactive } = {}) => {
  await ensureDefaultPlans(user);
  const query = { companyId: toCompanyId(user) };
  if (!includeInactive) query.isActive = true;
  return PaymentPlanModel.find(query).sort({ createdAt: 1, _id: 1 }).lean();
};

exports.createPaymentPlan = async (body, user) => {
  const name = String(body?.name || '').trim();
  if (!name) throw new Error('Plan name is required');
  const installments = normalizeInstallments(body?.installments);
  try {
    return await PaymentPlanModel.create({
      name,
      installments,
      isActive: body?.isActive !== false,
      companyId: toCompanyId(user),
      createdBy: user._id
    });
  } catch (error) {
    if (error?.code === 11000) throw new Error('A payment plan with this name already exists');
    throw error;
  }
};

// Edit name / installments or turn a plan on/off. Plans are never deleted.
exports.updatePaymentPlan = async (planId, body, user) => {
  if (!mongoose.Types.ObjectId.isValid(String(planId))) throw new Error('Invalid payment plan id');
  const update = { updatedBy: user._id };
  if (body?.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Plan name is required');
    update.name = name;
  }
  if (body?.installments !== undefined) update.installments = normalizeInstallments(body.installments);
  if (body?.isActive !== undefined) update.isActive = Boolean(body.isActive);
  try {
    const plan = await PaymentPlanModel.findOneAndUpdate(
      { _id: planId, companyId: toCompanyId(user) },
      update,
      { new: true, runValidators: true }
    ).lean();
    if (!plan) throw new Error('Payment plan not found');
    return plan;
  } catch (error) {
    if (error?.code === 11000) throw new Error('A payment plan with this name already exists');
    throw error;
  }
};

exports._internal = { normalizeInstallments, DEFAULT_PLANS };
