const UserModel = require('./user.model')
const {
  getHashedPassword,
  generateSalt,
  generatePassword,
  generateCompanyCode
} = require('../../utility/util')
const verificationTokensService = require('../verificationTokens/verificationTokens.service')
const { USER_ROLES } = require('../../config/constants')
const activityService = require('../activity/activity.service')
const { isCompanyOwner } = require('../../utility/companyOwner');
const authService = require('../auth/auth.service')
const userModel = require('./user.model')
const companyModel =require('../company/company.model')
const checkPermission = require('../../utility/permissionCheck')
// const fs = require('fs')
const fs = require('fs').promises;
//
const AWS = require('aws-sdk')
const { getPresignedUrl } = require('../../helpers/aws-s3.helper')
const { error } = require('console')
const userRoles = require('../../config/constants/userRoles')
const { getDescendantRoles } = require('../../config/constants/roleHierarchyMap')
const { getSubordinateHierarchy } = require('../../utility/getAllSubordinateUserIds')
const { uploadToS3 } = require('../../helpers/aws-s3.helper');
///

/**
 * To create User
 * @author Dev Team
 */


const checkExistingUser = async (email, phone) => {
  // Check email if provided
  if (email) {
    const existingUserEmail = await userModel.findOne({ email: email.toLowerCase() });
    if (existingUserEmail) {
      const error = new Error('Email already registered');
      // error.code = 409;
      // error.field = 'email';
      throw error;
    }
  }

  // Check phone if provided
  if (phone) {
    const existingUserPhone = await userModel.findOne({ phone });
    if (existingUserPhone) {
      const error = new Error('Phone number already registered');
      // error.code = 409;
      // error.field = 'phone';
      throw error;
    }
  }
};

////////  creat Admin With Company
exports.createAdminWithCompany = async ({companyData, userData, ipaddress},user) => {   
  const session = await companyModel.startSession();
  session.startTransaction();
  try {
    // Validate user data before starting transaction
    await checkExistingUser(userData.email, userData.phone);
    // Generate company code
    const companyCode = await generateCompanyCode();

    // Create company
    const company = await companyModel.create([{
      ...companyData,
      code: companyCode,
      status: 'active',
      subscription: {
        plan: 'free',
        startDate: new Date(),
        endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days trial
        status: 'trial'
      }
    }], { session });
    // Generate password hash
    const hashSalt = generateSalt();
    const hashedPassword = getHashedPassword(userData.password, hashSalt);
    // Create admin user
    const user = await userModel.create([{
      ...userData,
      companyId: company[0]._id,
      role: USER_ROLES.SUPER_ADMIN,
      hashedPassword,
      hashSalt,
      isEmailVerified: false,
      isMobileVerified: false,
      isActive: true,
      ipaddress,
      isPrime: false,
    }], { session });

    // Update company with created by
    await companyModel.findByIdAndUpdate(
      company[0]._id,
      { createdBy: user[0]._id },
      { session }
    );
    // Generate tokens
    let { token, refreshToken } = await authService.generateToken(user[0])            
    await session.commitTransaction(); 
    const responseData = {
      company:  company[0],
      user: {
        id: user[0]._id,
        name: user[0].name,
        email: user[0].email,
        phone: user[0].phone,
        role: user[0].role,
        isActive:user[0].isActive,
        isPrime: user[0].isPrime,
        isEmailVerified:user[0].isEmailVerified,
        isMobileVerified:user[0].isMobileVerified,
        profilePic:'https://crm.codeconnect.in/',
      },
      token: token.token,
      refreshToken: refreshToken.token
    };
    return responseData;
  } catch (error) {
    return Promise.reject(error)
  }
}

exports.createSupportUser = async (res,{ name, email, role, password, phone, isActive, assignedTL,
  assignedSRPORTFOLIOMANAGER,
  assignedPORTFOLIOMANAGER,
  assignedASPORTFOLIOMANAGER,
  assignedSRBDE,
  assignedBDE,
  assignedAD, assignedAGM, assignedGM,
  assignedAVP, assignedVP, assignedVertical, bookingStatus, leadViewRoles }, user) => {
  try {
    let emailExists = await UserModel.find({ email }).lean()

     if (emailExists.length){
          return res.status(500).json({ message: 'Email already exists!', error:true });
        }
    // if (emailExists.length) throw 'Email already exists!'
    let phoneExists = await UserModel.find({ phone }).lean()
    // if (phoneExists.length) throw 'Phone already exists!'
    if (phoneExists.length){
          return res.status(500).json({ message: 'Phone already exists!', error:true });
        }
    let randPassword = password || generatePassword()
    let userSalt = generateSalt()
    let createdUser = await UserModel.create({
      name,
      email,
      role: role,
      phone,
      assignedTL,
      assignedSRPORTFOLIOMANAGER,
      assignedPORTFOLIOMANAGER,
      assignedASPORTFOLIOMANAGER,
      assignedSRBDE,
      assignedBDE,

      assignedAD,
      assignedAGM,
      assignedGM,
      assignedAVP,
      assignedVP,
      bookingStatus: bookingStatus,
      assignedVertical,
      // Sales Coordinator: which roles' leads this user can view (empty = none)
      ...(role === userRoles.SALES_COORDINATOR && { leadViewRoles: Array.isArray(leadViewRoles) ? leadViewRoles : [] }),
      isActive,
      hashedPassword: getHashedPassword(randPassword, userSalt),
      passowrdExpiry: new Date(new Date().setDate(new Date().getDate() + 10)),
      hashSalt: userSalt,
      companyId: user.companyId
      // activities: activityService.getActivityForRole(USER_ROLES.SUPPORT_ADMIN)
    })
    return {
      name: createdUser.name,
      email: createdUser.email,
      role: createdUser.role,
      _id: createdUser._id,
      phone: createdUser.phone,
      isActive: createdUser.isActive,
      bookingStatus: createdUser.bookingStatus,
      isPrime: createdUser.isPrime,
      isEmailVerified: createdUser.isEmailVerified,
      isMobileVerified: createdUser.isMobileVerified,
      profilePic: 'https://crm.codeconnect.in/',
    }
  } catch (error) {
    return Promise.reject(error)
  }
}



exports.findOne = (query) => {
  return UserModel.findOne(query)
}

exports.userMe = async (user) => {
  const me = await UserModel.findById(user._id).select({
    hashedPassword: 0,
    passowrdExpiry: 0,
    otp: 0,
    otpExpiry: 0,
    activities: 0,
    hashSalt: 0,
    __v: 0
  })
  if (!me) return me
  // tells the apps whether to show owner-only actions (e.g. removing a booking)
  return { ...me.toObject(), isCompanyOwner: await isCompanyOwner(me) }
}

exports.updateMe= async ({name,bio},user)=>{
   const data={name,bio}
   return UserModel.findByIdAndUpdate(user._id,{$set:data},{new:true,
    select: '-hashedPassword -hashSalt -otp -otpExpiry -resetPasswordToken'});
}

exports.updateDepartment = async (contentId, { name, bio, isActive,
  assignedSRPORTFOLIOMANAGER, assignedPORTFOLIOMANAGER, assignedASPORTFOLIOMANAGER, assignedSRBDE, assignedBDE,
  assignedTL, assignedAD,
  assignedAGM, assignedGM, assignedAVP,
  assignedVP, assignedVertical, password, email, phone, bookingStatus, role, leadViewRoles }, user) => {
  try {
    // First check if user exists
    const existingUser = await UserModel.findById(contentId);
    if (!existingUser) {
      throw new Error('User not found');
    }

    // Check email uniqueness only if email is being updated
    if (email && email !== existingUser.email) {
      const emailExists = await UserModel.findOne({
        email,
        _id: { $ne: contentId }  // Exclude current user from check
      }).lean();

      if (emailExists) {
        throw new Error('Email already exists for another user!');
      }
    }

    // Check phone uniqueness only if phone is being updated
    if (phone && phone !== existingUser.phone) {
      const phoneExists = await UserModel.findOne({
        phone,
        _id: { $ne: contentId }  // Exclude current user from check
      }).lean();

      if (phoneExists) {
        throw new Error('Phone number already exists for another user!');
      }
    }

    // ---- Role (designation) change: validate & compute hierarchy migration ----
    const roleChanged = !!role && role !== existingUser.role;
    let roleUnset = {};
    let reportMigration = null;
    if (roleChanged) {
      const { ROLE_SEQUENCE, SUPERVISOR_FIELD_MAP } = require('../../config/constants/roleHierarchyMap');
      const protectedRoles = [userRoles.SUPER_ADMIN, 'Support Admin', 'Support'];

      if (!ROLE_SEQUENCE.includes(role) || role === userRoles.SUPER_ADMIN) {
        throw new Error('Invalid role');
      }
      if (protectedRoles.includes(existingUser.role)) {
        throw new Error('Role of this user cannot be changed');
      }
      if (String(existingUser._id) === String(user._id)) {
        throw new Error('You cannot change your own role');
      }
      if (String(existingUser.companyId) !== String(user.companyId)) {
        throw new Error('User not found');
      }

      const newIdx = ROLE_SEQUENCE.indexOf(role);
      const oldField = SUPERVISOR_FIELD_MAP[existingUser.role];
      const newField = SUPERVISOR_FIELD_MAP[role];

      // 1) Team members of this user: their pointer (assigned<OldRole>) must move to assigned<NewRole>
      if (oldField) {
        const reports = await UserModel.find({ [oldField]: contentId }, '_id role').lean();
        if (reports.length > 0) {
          if (!newField) {
            throw new Error('This user has team members. Reassign them before changing role to Employee.');
          }
          const invalid = reports.find((r) => ROLE_SEQUENCE.indexOf(r.role) <= newIdx);
          if (invalid) {
            throw new Error('New role must be higher than all of its team members. Reassign team members first.');
          }
          const conflict = await UserModel.countDocuments({
            _id: { $in: reports.map((r) => r._id) },
            [newField]: { $exists: true, $nin: [null, contentId, existingUser._id] }
          });
          if (conflict > 0) {
            throw new Error('Some team members are already assigned to another user of the new role. Reassign them first.');
          }
          reportMigration = { ids: reports.map((r) => r._id), oldField, newField };
        }
      }

      // 2) This user's own superiors: keep only superiors who are still above the new role
      Object.entries(SUPERVISOR_FIELD_MAP).forEach(([supRole, field]) => {
        if (ROLE_SEQUENCE.indexOf(supRole) >= newIdx) {
          roleUnset[field] = '';
        }
      });
    }

    // Prepare update data
    const updateData = {
      ...(roleChanged && { role }),
      ...(name && { name }),
      ...(bio && { bio }),
      ...(isActive !== undefined && { isActive }),
      ...(bookingStatus !== undefined && { bookingStatus }),
      ...(assignedSRPORTFOLIOMANAGER && { assignedSRPORTFOLIOMANAGER }),
      ...(assignedPORTFOLIOMANAGER && { assignedPORTFOLIOMANAGER }),
      ...(assignedASPORTFOLIOMANAGER && { assignedASPORTFOLIOMANAGER }),
      ...(assignedSRBDE && { assignedSRBDE }),
      ...(assignedBDE && { assignedBDE }),
      ...(assignedTL && { assignedTL }),
      ...(assignedAD && { assignedAD }),
      ...(assignedAGM && { assignedAGM }),
      ...(assignedGM && { assignedGM }),
      ...(assignedAVP && { assignedAVP }),
      ...(assignedVP && { assignedVP }),
      ...(assignedVertical && { assignedVertical }),
      ...(email && { email }),
      ...(phone && { phone }),
      // only meaningful for a Sales Coordinator
      ...(existingUser.role === userRoles.SALES_COORDINATOR && Array.isArray(leadViewRoles) && { leadViewRoles })
    };

    // Handle password update if provided
    if (password) {
      const userSalt = generateSalt();
      updateData.hashedPassword = getHashedPassword(password, userSalt);
      updateData.hashSalt = userSalt;
      updateData.passwordExpiry = new Date(new Date().setDate(new Date().getDate() + 10));
    }

    // Don't unset a superior field that is being set in this same request
    Object.keys(roleUnset).forEach((f) => { if (updateData[f] !== undefined) delete roleUnset[f]; });
    const updateOps = { $set: updateData };
    if (Object.keys(roleUnset).length > 0) updateOps.$unset = roleUnset;

    // Update user with validated fields using contentId
    const updatedUser = await UserModel.findByIdAndUpdate(
      contentId,  // Using contentId instead of user._id
      updateOps,
      {
        new: true,
        select: '-hashedPassword -hashSalt -otp -otpExpiry -resetPasswordToken',
        runValidators: true
      }
    );

    if (!updatedUser) {
      throw new Error('Error updating user');
    }

    // Move team members' supervisor pointer to the new role's field so hierarchy/lead access stays intact
    if (reportMigration) {
      await UserModel.updateMany(
        { _id: { $in: reportMigration.ids } },
        { $set: { [reportMigration.newField]: contentId }, $unset: { [reportMigration.oldField]: '' } }
      );
    }

    return updatedUser;

  } catch (error) {
    throw error.message || 'Error updating user';
  }
};

exports.updateProfileImg = async (data, user) => {
  try {    

    const fileBuffer = await fs.readFile(data.filePath)
    const fileObj = {   
      originalname: data.originalName,  
      buffer: fileBuffer,
      mimetype: 'image/png'
    }
    const s3Upload = await uploadToS3(fileObj ,folder='profile-image')
    const uplode = { profilePic: s3Upload.url }   

    const userdata= UserModel.findByIdAndUpdate(
      user._id,
      { $set: uplode },
      { new: true,
        select: '-hashedPassword -hashSalt -otp -otpExpiry -resetPasswordToken'
       }
    )
  
     // Optionally cleanup the local file
     try {
      await fs.unlink(data.filePath);
    } catch (cleanupError) {
      console.error('Error cleaning up local file:', cleanupError);
      // Don't throw error for cleanup failures
    }
   return userdata;

  } catch (error) {
    return Promise.reject(error)
  }
}

exports.updateOne = async (
  userId,
  { firstName, lastName, phone, isActive }
) => {
  return UserModel.findOneAndUpdate(
    {
      _id: userId
    },
    {
      firstName,
      lastName,
      phone,
      isActive
    }
  )
}





exports.updateProfile = async (userId, updateObj) => {
  try {
    let user = await userModel.findById(userId)

    let userProfile = user.profile
   // console.log("updateObj",updateObj)
    for (let profileItem of userProfile) {
      // console.log(updateObj[profileItem.profileKey], profileItem.profileKey)
      if (updateObj[profileItem.profileKey]) {
        profileItem.response.value = updateObj[profileItem.profileKey].value
        profileItem.response.responseType =
          updateObj[profileItem.profileKey].responseType

          if (profileItem.profileKey === 'name') {
            user.name = updateObj[profileItem.profileKey].value[0]
          }
      }
    }

    return user.save()
  } catch (error) {
    return Promise.reject(error)
  }
}


//////// update company detail
exports.updateCompanyDetails = async (updateData, user) => {
  try {
    // Find existing company
    const existingCompany = await companyModel.findOne({
      _id: user.companyId,
      deleted: false
    });

    if (!existingCompany) {
      const error = new Error('Company not found');
      error.status = 404;
      return Promise.reject(error);
    }

    // Prepare update data
    const finalUpdateData = {
      ...updateData,
      settings: updateData.settings ? {
        dateFormat: updateData.settings.dateFormat || existingCompany.settings.dateFormat,
        timezone: updateData.settings.timezone || existingCompany.settings.timezone,
        currency: updateData.settings.currency || existingCompany.settings.currency,
        language: updateData.settings.language || existingCompany.settings.language,
        fiscalYearStart: updateData.settings.fiscalYearStart || existingCompany.settings.fiscalYearStart
      } : existingCompany.settings,
      subscription: updateData.subscription ? {
        plan: updateData.subscription.plan || existingCompany.subscription.plan,
        startDate: updateData.subscription.startDate || existingCompany.subscription.startDate,
        endDate: updateData.subscription.endDate || existingCompany.subscription.endDate,
        status: updateData.subscription.status || existingCompany.subscription.status,
        features: updateData.subscription.features || existingCompany.subscription.features
      } : existingCompany.subscription,
      primaryContact: updateData.primaryContact ? {
        name: updateData.primaryContact.name,
        email: updateData.primaryContact.email,
        phone: updateData.primaryContact.phone
      } : existingCompany.primaryContact,
      updatedBy: user._id,
      updatedAt: new Date()
    };

    // Remove undefined fields
    Object.keys(finalUpdateData).forEach(key => 
      finalUpdateData[key] === undefined && delete finalUpdateData[key]
    );

    // Update company
    return await companyModel.findOneAndUpdate(
      {
        _id: user.companyId,
        deleted: false
      },
      {
        $set: finalUpdateData
      },
      {
        new: true,
        runValidators: true
      }
    );

  } catch (error) {
    if (error.isJoi) {
      error.message = error.details[0].message;
    }
    return Promise.reject(error);
  }
};




/////////// update device token 
exports.updateDeviceToken = async({fcmWebToken, fcmMobileToken}, user) => {
  try {
      const finalUpdateData = {
          fcmWebToken,
          fcmMobileToken
      };

      const data= await UserModel.findOneAndUpdate(
          {
              _id: user?._id, // Find user by ID
              companyId: user?.companyId, // Ensure it's under the correct company
          },
          {
              $set: finalUpdateData // Update the FCM tokens
          },
          {
              new: true, // Return the updated document
              runValidators: true // Ensure validation rules are applied
          }
      );
        return {message:'Device Token update successful!'} 
  } catch (error) {
      return Promise.reject(error); // Return rejected promise on error
  }
};

/////////// get User Tree
// Role Hierarchy
const ROLE_HIERARCHY = [
  'USER', 'BDE', 'SR_BDE','AS_PORTFOLIO_MANAGER','PORTFOLIO_MANAGER','SR_PORTFOLIO_MANAGER', 'TEAM_ADMIN', 'AGM', 'GM', 'AVP', 'VP', 'AD', 'VERTICAL'
];
///https://connectcrm-frontend-pro.vercel.app/booking/add-booking
exports.getUserTree = async (userId, user) => {
       console.log()
  try { 
    const user = await UserModel.findById(userId);
    if (!user) {
      return { message: 'User not found' };
    }
    const hierarchy = {};
    let currentUser = user;
    let currentRoleIndex = ROLE_HIERARCHY.indexOf(currentUser.role);
    while (currentRoleIndex < ROLE_HIERARCHY.length - 1) {
      const nextRole = ROLE_HIERARCHY[currentRoleIndex + 1];

      if (currentUser[`assigned${nextRole}`]) {
        const nextUser = await UserModel.findById(currentUser[`assigned${nextRole}`]);
        hierarchy[nextRole] = nextUser ? { id: nextUser._id, name: nextUser.name } : null;
        currentUser = nextUser;
      }

      currentRoleIndex++;
    }

    return hierarchy ;
  } catch (error) {
    console.error('Error fetching hierarchy:', error);
    throw new Error('Internal server error');
  }
}

// Overview for the Sales Coordinator: flat list of the permitted employees with their lead counts
const getCoordinatorOverview = async (user) => {
  const { getPermittedAgentIds } = require('../../middleware/salesCoordinator');
  const { buildLeadStatsMap } = require('../../utility/getAllSubordinateUserIds');
  const ids = await getPermittedAgentIds(user);
  const people = await UserModel.find({ _id: { $in: ids } }, '_id name role').sort({ name: 1 }).lean();
  const statsMap = (await buildLeadStatsMap({ companyId: user.companyId, userIds: ids })) || {};
  const zero = { totalAssigned: 0, followUp: 0, closed: 0, lost: 0 };
  const hierarchy = people.map((p) => ({
    _id: p._id,
    name: p.name,
    role: p.role,
    totalSubordinates: 0,
    children: [],
    leadStats: statsMap[String(p._id)] || { ...zero }
  }));
  const counts = {};
  people.forEach((p) => { counts[p.role] = (counts[p.role] || 0) + 1; });
  const total = hierarchy.reduce(
    (acc, n) => ({
      totalAssigned: acc.totalAssigned + n.leadStats.totalAssigned,
      followUp: acc.followUp + n.leadStats.followUp,
      closed: acc.closed + n.leadStats.closed,
      lost: acc.lost + n.leadStats.lost
    }),
    { ...zero }
  );
  return {
    user: { _id: user._id, name: user.name, role: user.role, companyId: user.companyId },
    descendantRoles: user.leadViewRoles || [],
    totalSubordinates: people.length,
    summaryByRole: Object.keys(counts).map((role) => ({ role, count: counts[role] })),
    hierarchy,
    leadStats: total
  };
};

exports.getSubordinatesOverview = async (user) => {
  try {
    const currentUser = await UserModel.findById(user._id)
      .select('_id name role companyId')
      .lean();

    if (!currentUser) {
      throw new Error('User not found');
    }

    // Sales Coordinator: no reporting line; the "team" is every employee of the roles granted to it
    if (currentUser.role === userRoles.SALES_COORDINATOR) {
      return await getCoordinatorOverview(user);
    }

    const hierarchyData = await getSubordinateHierarchy({
      userId: currentUser._id,
      role: currentUser.role,
      companyId: currentUser.companyId,
    });

    return {
      user: currentUser,
      descendantRoles: getDescendantRoles(currentUser.role),
      ...hierarchyData
    };
  } catch (error) {
    return Promise.reject(error);
  }
};

//////////  user list

exports.listUsers = async ({ }, user) => {
  if (user.role == userRoles.SUPER_ADMIN) {
    return UserModel.find(
      {
        companyId:user.companyId
      },  // Empty filter to get all users                "_id": "67543db20b51b00959c6eb3b",
      {
        name: 1,
        email: 1,
        role: 1,
        assignedTL: 1,
        assignedSRPORTFOLIOMANAGER: 1,
        assignedPORTFOLIOMANAGER: 1,
        assignedASPORTFOLIOMANAGER: 1,
        assignedSRBDE: 1,
        assignedBDE: 1,
        assignedAD:1,
        assignedAGM:1,
        assignedGM:1,
        assignedAVP:1,
        assignedVP:1,
        assignedVertical:1,
        bookingStatus:1,
        leadViewRoles:1,
        companyId: 1,
        phone: 1,
        isEmailVerified: 1,
        isMobileVerified: 1,
        isActive: 1,
        deleted: 1,
        createdAt: 1,
      }
    ).sort({ name: 1 }); // Sort by name;
  }
  /////// Sales Coordinator: only the people whose leads it may see (no phone / email)
  if (user.role == userRoles.SALES_COORDINATOR) {
    const { GRANTABLE_ROLES } = require('../../middleware/salesCoordinator');
    const roles = (Array.isArray(user.leadViewRoles) ? user.leadViewRoles : []).filter((r) => GRANTABLE_ROLES.includes(r));
    return UserModel.find(
      { companyId: user.companyId, role: { $in: roles }, deleted: { $ne: true } },
      { name: 1, role: 1, companyId: 1, isActive: 1, deleted: 1, createdAt: 1 }
    ).sort({ name: 1 });
  }
  /////// for employees 
  if (user.role == userRoles.USER) {
    return UserModel.find(
      {
        _id: user._id,  // Filter by the current user's ID
        companyId:user.companyId
      },
      {
        name: 1,
        email: 1,
        role: 1,
        companyId: 1,
        phone: 1,
        isEmailVerified: 1,
        isMobileVerified: 1,
        isActive: 1,
        deleted: 1,
        createdAt: 1,
      }
    ).sort({ name: 1 }); // Sort by name;;
  }
/////// for Team Leader 
  if(user.role == userRoles.TEAM_ADMIN){
    return UserModel.find(
      {
        companyId: user.companyId,
        $or: [
          { assignedTL: user._id },  // Get all team members
          { _id: user._id }          // Get team leader's own profile
        ]
      },
      {
        name: 1,
        email: 1,
        role: 1,
        assignedTL: 1,
        companyId: 1,
        phone: 1,
        isEmailVerified: 1,
        isMobileVerified: 1,
        isActive: 1,
        deleted: 1,
        createdAt: 1,
      }
    ).sort({ name: 1 }); // Sort by name;;
  }

};

const LeadModel = require('../lead/lead.model');
const mongoose = require('mongoose');

exports.deleteUser = async (req, { deleteUserId, LeadassigenUserId }, user) => {
    let session;
    try {
        // Start transaction
        session = await mongoose.startSession();
        session.startTransaction();

        // Find user to delete
        const userToDelete = await UserModel.findById(deleteUserId);
        if (!userToDelete) {
            throw {
                status: 404,
                message: 'User not found'
            };
        }

        if (LeadassigenUserId) {
            // Validate if assignee user exists
            const assigneeUser = await UserModel.findById(LeadassigenUserId);
            if (!assigneeUser) {
                throw {
                    status: 404,
                    message: 'Assignee user not found'
                };
            }

            // Update all leads assigned to deleted user
            await LeadModel.updateMany(
                { assignedAgent: deleteUserId },
                { assignedAgent: LeadassigenUserId },
                { session }
            );
        }

        // Delete the user
        await UserModel.findByIdAndDelete(deleteUserId, { session });

        // Commit the transaction
        await session.commitTransaction();

        return {
            status: 200,
            message: 'User deleted successfully'
        };

    } catch (error) {
        // Rollback transaction on error
        if (session) {
            await session.abortTransaction();
        }

        // Handle specific errors
        if (error.status) {
            return {
                status: error.status,
                message: error.message
            };
        }

        // Handle unexpected errors
        console.error('Error in deleteUser:', error);
        return {
            status: 500,
            message: 'Internal server error'
        };

    } finally {
        // End session
        if (session) {
            await session.endSession();
        }
    }
};










