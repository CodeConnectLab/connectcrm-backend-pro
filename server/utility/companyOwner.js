const mongoose = require('mongoose');
const CompanyModel = require('../api/company/company.model');
const UserModel = require('../api/user/user.model');

const idOf = (value) => String(value?._id || value || '');

// The company owner is the person who registered the company (company.createdBy).
// Older companies without that field fall back to the first Super Admin created.
exports.isCompanyOwner = async (user) => {
  try {
    const userId = idOf(user?._id);
    const companyId = idOf(user?.companyId);
    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(companyId)) {
      return false;
    }

    const company = await CompanyModel.findById(companyId).select('createdBy').lean();
    if (company?.createdBy) return idOf(company.createdBy) === userId;

    const firstAdmin = await UserModel.findOne({ companyId, role: 'Super Admin' })
      .sort({ createdAt: 1 })
      .select('_id')
      .lean();
    return !!firstAdmin && idOf(firstAdmin._id) === userId;
  } catch (error) {
    return false;
  }
};
