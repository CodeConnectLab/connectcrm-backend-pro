const Joi = require('joi'),
  { USER_ROLES } = require("../../config/constants");
Joi.objectId = require('joi-objectid')(Joi);
const activites = require("../activity/activity.json")



exports.validateRegistration={
  body: Joi.object({
    companyData: Joi.object({
      name: Joi.string().required().min(2).max(100),
      industry: Joi.string().optional(),
     /// address: Joi.string().optional(),
      phone: Joi.string().optional(),
      email: Joi.string().email().optional(),
      website: Joi.string().optional(),
      size: Joi.string().valid('small', 'medium', 'large', 'enterprise').optional(),
      settings: Joi.object({
        timezone: Joi.string().optional(),
        currency: Joi.string().optional(),
        language: Joi.string().optional()
      }).optional()
    }).required(),
    userData: Joi.object({
      name: Joi.string().required(),
      email: Joi.string().email().required(),
      password: Joi.string().required().min(8),
      phone: Joi.string().optional(),
      role: Joi.string().valid('Admin', 'User', 'Manager').default('Admin')
    }).required()
  })
}


exports.createSupportUser = {
  body: Joi.object({
    email: Joi.string().required(),
    role: Joi.string().required().valid(
      USER_ROLES.USER,
      USER_ROLES.TEAM_ADMIN,

      USER_ROLES.SR_PORTFOLIO_MANAGER,
      USER_ROLES.PORTFOLIO_MANAGER,
      USER_ROLES.AS_PORTFOLIO_MANAGER,
      USER_ROLES.SR_BDE,
      USER_ROLES.BDE,
      USER_ROLES.AD,
      
      USER_ROLES.AGM,
      USER_ROLES.GM,
      USER_ROLES.AVP,
      USER_ROLES.VP,
      USER_ROLES.VERTICAL,
      USER_ROLES.SALES_COORDINATOR
    ),
    // Sales Coordinator only: roles whose employees' leads can be viewed
    leadViewRoles: Joi.array().items(Joi.string().valid(...['Vertical','AD','VP','AVP','GM','AGM','Team Leader','Sr. Portfolio Manager','Portfolio Manager','As. Portfolio Manager','Sr. BDE','BDE','Employee'])).optional(),
    password: Joi.string().allow(null),
    name: Joi.string().allow(null),
    phone: Joi.string().allow(null),
    isActive:Joi.boolean().allow(null),
    assignedTL: Joi.string().allow('', null).optional(),
   ///// new added
    assignedAD: Joi.string().allow('', null).optional(),
    assignedAGM: Joi.string().allow('', null).optional(),
    assignedGM: Joi.string().allow('', null).optional(),
    assignedAVP: Joi.string().allow('', null).optional(),
    assignedVP: Joi.string().allow('', null).optional(),
    assignedVertical: Joi.string().allow('', null).optional(),

    /////// new added again
    assignedSRPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedASPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedSRBDE:Joi.string().allow('', null).optional(),
    assignedBDE:Joi.string().allow('', null).optional(),
    

    bookingStatus: Joi.boolean().optional(),

    //////// new added again
    

  })
}

exports.updateMe={
  body:Joi.object({
    name: Joi.string().min(2).max(50).optional(),
    phone: Joi.string().pattern(/^[0-9]{10}$/).optional(),
    email: Joi.string().email().optional(),
    password: Joi.string().optional().min(8),
    //   .messages({
    //     'string.pattern.base': 'Phone number must be 10 digits'
    //   }),
    bio: Joi.string().max(500).optional(),
    isActive:Joi.boolean().optional(),
   // profilePic: Joi.string().uri().optional(),
    // ipaddress: Joi.string().ip().optional(),
    // isPrime: Joi.boolean().optional(),
     //assignedTL: Joi.string().allow('', null).hex().length(24).optional(), // MongoDB ObjectId validation
     assignedTL: Joi.string().allow('', null).optional(),
   ///// new added
    assignedAD: Joi.string().allow('', null).optional(),
    assignedAGM: Joi.string().allow('', null).optional(),
    assignedGM: Joi.string().allow('', null).optional(),
    assignedAVP: Joi.string().allow('', null).optional(),
    assignedVP: Joi.string().allow('', null).optional(),
    assignedVertical: Joi.string().allow('', null).optional(),
      /////// new added again
    assignedSRPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedASPORTFOLIOMANAGER:Joi.string().allow('', null).optional(),
    assignedSRBDE:Joi.string().allow('', null).optional(),
    assignedBDE:Joi.string().allow('', null).optional(),
     bookingStatus: Joi.boolean().optional(),
    leadViewRoles: Joi.array().items(Joi.string().valid(...['Vertical','AD','VP','AVP','GM','AGM','Team Leader','Sr. Portfolio Manager','Portfolio Manager','As. Portfolio Manager','Sr. BDE','BDE','Employee'])).optional(),
    role: Joi.string().valid('Vertical','AD','VP','AVP','GM','AGM','Team Leader','Sr. Portfolio Manager','Portfolio Manager','As. Portfolio Manager','Sr. BDE','BDE','Employee').optional(),
  }).min(1)
}

exports.DeleteUser={
  body: Joi.object({
    deleteUserId: Joi.string().required(),
    LeadassigenUserId: Joi.string().optional(),
  })
}

// exports.userActivites = {
//   body: {
//     activites: Joi.array().items(
//       Joi.string().valid(
//         ...Object.values(activites)
//       )
//     )
//   }
// }

// exports.adminSetPassword = {
//   body: {
//     userId: Joi.string().required(),
//     password: Joi.string().required()
//   }
// }

// exports.updateMe = {
//   body: {
//     firstName: Joi.string(),
//     lastName: Joi.string(),
//     phone: Joi.string()
//   }
// }