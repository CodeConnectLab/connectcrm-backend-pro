const mongoose = require('mongoose');

// Payment plan = how the Total (TSP) of a booking is split, e.g. 30:20:50
const InstallmentSchema = new mongoose.Schema({
  percentage: {
    type: Number,
    required: true,
    min: 0.01,
    max: 100
  }
}, { _id: false });

const PaymentPlanSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Plan name is required'],
    trim: true
  },
  installments: {
    type: [InstallmentSchema],
    default: []
  },
  isActive: {
    type: Boolean,
    default: true
  },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'company',
    required: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, { timestamps: true });

// One plan name per company
PaymentPlanSchema.index({ companyId: 1, name: 1 }, { unique: true });

const PaymentPlan = mongoose.models.PaymentPlan || mongoose.model('PaymentPlan', PaymentPlanSchema);

module.exports = PaymentPlan;
