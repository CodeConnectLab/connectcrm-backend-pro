'use strict';

/*
 * "Sales Coordinator" role
 * ------------------------
 * - READ-ONLY. It can look at leads (list, count, filter by employee, lead
 *   detail) and the dashboard numbers, nothing else.
 * - It only sees the leads of employees whose role is listed in the user's
 *   `leadViewRoles` (e.g. ["Team Leader", "Employee"]). A role that is not
 *   listed (e.g. "Vertical") is never visible.
 * - Mobile numbers are masked: only the last 4 digits are shown.
 *
 * Everything is DEFAULT DENY: a request is only let through when it matches the
 * allow-list below, so a new endpoint can never leak data to this role by
 * accident.
 */

const User = require('../api/user/user.model');
const Lead = require('../api/lead/lead.model');
const userRoles = require('../config/constants/userRoles');

const isSalesCoordinator = (user) => user && user.role === userRoles.SALES_COORDINATOR;

// Roles that can be granted (everything below Super Admin that owns leads)
const GRANTABLE_ROLES = [
  userRoles.VERTICAL,
  userRoles.AD,
  userRoles.VP,
  userRoles.AVP,
  userRoles.GM,
  userRoles.AGM,
  userRoles.TEAM_ADMIN,
  userRoles.SR_PORTFOLIO_MANAGER,
  userRoles.PORTFOLIO_MANAGER,
  userRoles.AS_PORTFOLIO_MANAGER,
  userRoles.SR_BDE,
  userRoles.BDE,
  userRoles.USER
];

// ids of the employees whose leads this coordinator may see
const getPermittedAgentIds = async (user) => {
  const roles = (Array.isArray(user.leadViewRoles) ? user.leadViewRoles : []).filter((r) =>
    GRANTABLE_ROLES.includes(r)
  );
  if (roles.length === 0) return [];
  const people = await User.find(
    { companyId: user.companyId, role: { $in: roles }, deleted: { $ne: true } },
    '_id'
  ).lean();
  return people.map((p) => p._id);
};

// ---- allow-list (method + path after /v1) --------------------------------------
const ALLOWED = [
  // leads: lists + single lead (GET only)
  ['GET', /^\/lead$/],
  ['GET', /^\/lead\/(follow-up|imported|outsourced)$/],
  ['GET', /^\/lead\/[a-fA-F0-9]{24}$/],
  // filters / dropdown data
  ['GET', /^\/lead-types$/],
  ['GET', /^\/lead-status$/],
  ['GET', /^\/lead-sources$/],
  ['GET', /^\/lost-reason$/],
  ['GET', /^\/product-service$/],
  ['GET', /^\/users$/],
  ['GET', /^\/users\/profile$/],
  ['GET', /^\/users\/subordinates-overview$/],
  // dashboard numbers
  ['GET', /^\/dashboard\/metrics$/],
  // own account basics
  ['PUT', /^\/update-token$/],
  ['GET', /^\/getNotification$/]
];

const pathAfterVersion = (req) => {
  const raw = (req.originalUrl || req.url || '').split('?')[0];
  const i = raw.indexOf('/v1/');
  return i === -1 ? raw : raw.slice(i + 3).replace(/\/+$/, '') || '/';
};

// numbers hidden behind the search box would leak through a number search
const hasNumberSearch = (req) => {
  const q = req.query || {};
  return ['search', 'q', 'keyword'].some((k) => typeof q[k] === 'string' && /\d/.test(q[k]));
};

// ---- masking ---------------------------------------------------------------------
const PHONE_KEYS = new Set([
  'contactNumber',
  'alternatePhone',
  'alternativePhone',
  'whatsappNumber',
  'whatsAppNumber',
  'mobile',
  'mobileNumber'
]);

const maskNumber = (value) => {
  if (value === null || value === undefined || value === '') return value;
  const s = String(value);
  if (s.length <= 4) return s;
  return 'X'.repeat(s.length - 4) + s.slice(-4);
};

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// A mobile number can also be typed inside a name, an e-mail or a comment
// (e.g. "Sanjeev Goel 7015142891", "rahul9876543210@gmail.com"). Any run of 7 or
// more digits in free text is masked the same way (only the last 4 stay).
const maskDigitRuns = (text) =>
  OBJECT_ID.test(text) ? text : text.replace(/\d{7,}/g, (m) => 'X'.repeat(m.length - 4) + m.slice(-4));

const maskDeep = (node) => {
  if (Array.isArray(node)) return node.map(maskDeep);
  if (node && typeof node === 'object') {
    const out = {};
    for (const key of Object.keys(node)) {
      out[key] = PHONE_KEYS.has(key) && typeof node[key] !== 'object' ? maskNumber(node[key]) : maskDeep(node[key]);
    }
    return out;
  }
  if (typeof node === 'string') return maskDigitRuns(node);
  return node;
};

// Called by the auth middleware for every authenticated request of this role.
// Returns true when the request may continue.
const guardRequest = async (req, res, user) => {
  const method = req.method.toUpperCase();
  const path = pathAfterVersion(req);
  const allowed = ALLOWED.some(([m, re]) => m === method && re.test(path));

  if (!allowed) {
    res.status(403).json({
      error: true,
      message: 'Sales Coordinator has view-only access to leads.',
      data: null
    });
    return false;
  }
  if (hasNumberSearch(req)) {
    res.status(403).json({
      error: true,
      message: 'Searching by mobile number is not allowed for this role.',
      data: null
    });
    return false;
  }

  // A single lead can only be opened when it belongs to a permitted role
  const single = path.match(/^\/lead\/([a-fA-F0-9]{24})$/);
  if (single && !['follow-up', 'imported', 'outsourced'].includes(single[1])) {
    const lead = await Lead.findOne({ _id: single[1], companyId: user.companyId }, 'assignedAgent').lean();
    const permitted = (await getPermittedAgentIds(user)).map(String);
    if (!lead || !lead.assignedAgent || !permitted.includes(String(lead.assignedAgent))) {
      res.status(403).json({
        error: true,
        message: 'You do not have access to this lead.',
        data: null
      });
      return false;
    }
  }

  // mask every response: JSON-serialise first so mongoose documents become plain objects
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    try {
      return originalJson(maskDeep(JSON.parse(JSON.stringify(body))));
    } catch (e) {
      return originalJson(body);
    }
  };
  return true;
};

module.exports = {
  isSalesCoordinator,
  getPermittedAgentIds,
  guardRequest,
  maskNumber,
  maskDeep,
  GRANTABLE_ROLES
};
