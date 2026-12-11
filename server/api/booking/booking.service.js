const UserModel = require('../user/user.model');
const BookingModel = require('./booking.model');
const mongoose = require('mongoose');
const { isCompanyOwner } = require('../../utility/companyOwner');
const momentTz = require('moment-timezone');
const BOOKING_TIMEZONE = 'Asia/Kolkata';

// Received amount = sum of all payments marked "paid" (received + next payments)
const calculateReceivedAmount = (paymentDetails = []) =>
    (Array.isArray(paymentDetails) ? paymentDetails : []).reduce((sum, payment) => {
        const amount = Number(payment?.amount);
        return payment?.status === 'paid' && Number.isFinite(amount) ? sum + amount : sum;
    }, 0);

// Add receivedAmount / remainingAmount to a booking for list screens (read-only, nothing is saved).
// Bookings without payment rows keep their saved totalReceived.
const withPaymentSummary = (booking) => {
    const plain = booking && typeof booking.toObject === 'function' ? booking.toObject() : booking;
    const hasPayments = Array.isArray(plain?.paymentDetails) && plain.paymentDetails.length > 0;
    const receivedAmount = hasPayments
        ? calculateReceivedAmount(plain.paymentDetails)
        : Number(plain?.totalReceived) || 0;
    const remainingAmount = Math.max((Number(plain?.TSP) || 0) - receivedAmount, 0);
    return { ...plain, receivedAmount, remainingAmount };
};

// Paid payments cannot have a future date (India day)
const assertValidPayments = (paymentDetails) => {
    if (!Array.isArray(paymentDetails)) return;
    const endOfToday = momentTz.tz(BOOKING_TIMEZONE).endOf('day');
    for (const payment of paymentDetails) {
        if (payment?.status !== 'paid' || !payment?.date) continue;
        const paymentDate = typeof payment.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payment.date)
            ? momentTz.tz(payment.date, 'YYYY-MM-DD', BOOKING_TIMEZONE)
            : momentTz(payment.date);
        if (paymentDate.isValid() && paymentDate.isAfter(endOfToday)) {
            throw new Error('Paid payment date cannot be in the future');
        }
    }
};

// Saved totalReceived follows the payment rows when they are sent
const resolveTotalReceived = (paymentDetails, totalReceived) =>
    Array.isArray(paymentDetails) && paymentDetails.length > 0
        ? calculateReceivedAmount(paymentDetails)
        : totalReceived;
// Web and app send these reference names; the schema stores them under other keys.
// Without this mapping those five people were silently dropped on save.
const REFERENCE_ALIASES = {
    bde: 'BDE',
    srBDE: 'SR_BDE',
    asPortfolioManager: 'AS_PORTFOLIO_MANAGER',
    portfolioManager: 'PORTFOLIO_MANAGER',
    srPortfolioManager: 'SR_PORTFOLIO_MANAGER'
};

const toStoredReference = (reference) => {
    if (!reference || typeof reference !== 'object') return reference;
    const stored = {};
    Object.entries(reference).forEach(([key, value]) => {
        if (value) stored[REFERENCE_ALIASES[key] || key] = value;
    });
    return stored;
};

// give the screens the same names they sent
const withReferenceAliases = (booking) => {
    const plain = booking && typeof booking.toObject === 'function' ? booking.toObject() : booking;
    if (plain?.reference) {
        Object.entries(REFERENCE_ALIASES).forEach(([alias, key]) => {
            if (plain.reference[key]) plain.reference[alias] = plain.reference[key];
        });
    }
    return plain;
};

// removed bookings are hidden everywhere
const NOT_DELETED = { $ne: true };

// Add Booking
exports.addBooking = async (body, user, res) => {
    try {
        const {
            customer,
            leadId,
            projectName,
            email,
            contactName,
            bookingDate,
            RM,
            unit,
            size,
            product,
            paymentplan,
            bsp1,
            schem,
            reference,
            paymentDetails,
            BSP,
            GST,
            OtherCharges,
            positioningCharges,
            positioningGST,
            TSP,
            totalReceived,
            OtherGST,
            PLC,
            PLCGST,
            GrossRevenue,
            CpRevenue,
            Discount,


            netRevenue,
            remark,
            bookingStatus,
        } = body;

        if (!customer || !projectName || !email || !contactName ||
             !bookingDate || !unit || !size || !TSP) {
            return res.status(400).json({ message: 'Required fields are missing' });
        }

        assertValidPayments(paymentDetails);
        const resolvedTotalReceived = resolveTotalReceived(paymentDetails, totalReceived);

        const newBooking = new BookingModel({
            customer,
            leadId: leadId || null,
            projectName,
            email,
            contactName,
            bookingDate,
            RM,
            unit,
            size,
            product,
            paymentplan,
            bsp1,
            schem,
            reference: toStoredReference(reference),
            paymentDetails,
            BSP,
            GST,
            OtherCharges,
            positioningCharges,
            positioningGST,
            TSP,
            totalReceived: resolvedTotalReceived,
            OtherGST,
            updatedStatus:true,
            PLC,
            PLCGST,
            GrossRevenue,
            CpRevenue,
            Discount,
            netRevenue,
            remark,
            bookingStatus,
            companyId: user.companyId,
        });

        const savedBooking = await newBooking.save();
        return savedBooking;
    } catch (error) {
        throw new Error('Error adding booking: ' + error.message);
    }
}

//////// Update Booking
exports.updateBooking = async (bookingId, body, user) => {
    try {
        const { customer, projectName, email, contactName, bookingDate,
            RM, unit, size, product, paymentplan, bsp1, schem, reference, paymentDetails, BSP, GST,
            OtherCharges, TSP, totalReceived,OtherGST,PLC, PLCGST,positioningCharges,positioningGST,
            GrossRevenue,CpRevenue,Discount,netRevenue, remark,
            bookingStatus } = body;
        assertValidPayments(paymentDetails);
        const updatedBooking = await BookingModel.findOneAndUpdate(
            { _id: bookingId, companyId: user.companyId, isDeleted: NOT_DELETED },
            {
                customer,
                projectName,
                email,
                contactName,
                bookingDate,
                RM,
                unit,
                size,
                product,
                paymentplan,
                bsp1,
                schem,
                reference: toStoredReference(reference),
                paymentDetails,
                BSP,
                GST,
                updatedStatus:true,
                OtherCharges,
                TSP,
                totalReceived: resolveTotalReceived(paymentDetails, totalReceived),
                OtherGST,
                positioningCharges,
                positioningGST,
                PLC,
                PLCGST,
                GrossRevenue,
                CpRevenue,
                Discount,
                netRevenue,
                remark,
                bookingStatus
            },
            { new: true, runValidators: true }
        );
        return updatedBooking;
    } catch (error) {
        throw new Error('Error updating booking: ' + error.message);
    }
}

// Get Booking Details
exports.getBookingDetails = async (bookingId, user) => {
    try {
        const booking = await BookingModel.findOne({ _id: bookingId, companyId: user.companyId, isDeleted: NOT_DELETED })
            .populate('leadId', 'firstName')
            // .populate('unit', 'unitName')
            // .populate('size', 'sizeName')
            .populate('reference.employee', 'name')

            .populate('reference.SR_PORTFOLIO_MANAGER', 'name')
            .populate('reference.PORTFOLIO_MANAGER', 'name')
            .populate('reference.AS_PORTFOLIO_MANAGER', 'name')
            .populate('reference.SR_BDE', 'name')
            .populate('reference.BDE', 'name')

            .populate('reference.tlcp', 'name')
            .populate('reference.avp', 'name')
            .populate('reference.vp', 'name')
            .populate('reference.ad', 'name')
            .populate('reference.agm', 'name')
            .populate('reference.gm', 'name')
            .populate('reference.vertical', 'name');
        if (!booking) {
            throw new Error('Booking not found');
        }
        return withReferenceAliases(booking);
    } catch (error) {
        throw new Error('Error fetching booking details: ' + error.message);
    }
}
// Booking Service - Get Booking List
exports.getBookingList = async (queryParams, user) => {
    try {
        const {
            page, limit, sortBy, sortOrder, search, startDate, endDate, bookingStatus, ...references
        } = queryParams;

        const query = { companyId: user.companyId ,updatedStatus:true, isDeleted: NOT_DELETED };

        // bookingStatus (e.g. "cancelled" for the Cancelled Bookings screen) is a
        // field of the booking itself, not of its `reference` (people) block
        if (bookingStatus) {
            query.bookingStatus = bookingStatus;
        }

        if (search) {
            query.$or = [
                { customer: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { contactName: { $regex: search, $options: 'i' } }
            ];
        }

        if (startDate && endDate) {
            query.bookingDate = { $gte: new Date(startDate), $lte: new Date(endDate) };
        }

        for (const key in references) {
            if (references[key]) {
                query[`reference.${key}`] = references[key];
            }
        }

        const options = {
            page,
            limit,
            sort: { [sortBy]: sortOrder === 'asc' ? 1 : -1 }
        };
        //////////// add populate and project
        const bookings = await BookingModel.paginate(query, options);
        if (Array.isArray(bookings?.docs)) {
            bookings.docs = bookings.docs.map(withPaymentSummary);
        }
        return bookings;
    } catch (error) {
        throw new Error('Error fetching bookings: ' + error.message);
    }
};

////  new booking
exports.getNewBooking = async (queryParams, user) => {
    try {
        const {
            page, limit, sortBy, sortOrder, search, startDate, endDate, ...references
        } = queryParams;

        const query = { companyId: user.companyId ,updatedStatus:false, isDeleted: NOT_DELETED };

        if (search) {
            query.$or = [
                { customer: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { contactName: { $regex: search, $options: 'i' } }
            ];
        }

        if (startDate && endDate) {
            query.bookingDate = { $gte: new Date(startDate), $lte: new Date(endDate) };
        }

        for (const key in references) {
            if (references[key]) {
                query[`reference.${key}`] = references[key];
            }
        }

        const options = {
            page,
            limit,
            sort: { [sortBy]: sortOrder === 'asc' ? 1 : -1 }
        };
        //////////// add populate and project
        const bookings = await BookingModel.paginate(query, options);
        if (Array.isArray(bookings?.docs)) {
            bookings.docs = bookings.docs.map(withPaymentSummary);
        }
        return bookings;
    } catch (error) {
        throw new Error('Error fetching bookings: ' + error.message);
    }
};


///////// Get Upcoming Booking
exports.getUpcommingBooking11 = async (queryParams, user) => {
    try {
        const {
            page, limit, sortBy, sortOrder, search, startDate, endDate, ...references
        } = queryParams;

        const query = { companyId: user.companyId };

        if (search) {
            query.$or = [
                { customer: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { contactName: { $regex: search, $options: 'i' } }
            ];
        }

        if (startDate && endDate) {
            query.bookingDate = { $gte: new Date(startDate), $lte: new Date(endDate) };
        }

        for (const key in references) {
            if (references[key]) {
                query[`reference.${key}`] = references[key];
            }
        }

        const options = {
            page,
            limit,
            sort: { [sortBy]: sortOrder === 'asc' ? 1 : -1 }
        };

       //////// basically ye upcoming payment ka hai
        // "paymentDetails": [
        //     {
        //         "amount": 50000,
        //         "date": "2025-05-10T00:00:00.000Z",
        //         "status": "paid",
        //         "mode": "online",
        //         "transctionNo": "645bca9f7d89a914c89f3b9e"
        //     },
        //     {
        //         "amount": 50000,
        //         "date": "2025-06-10T00:00:00.000Z",
        //         "status": "unpaid",
        //         "mode": "online",
        //         "transctionNo": "645bca9f7d89a914c89f3b9e"
        //     }
        // ], 
        //////  bacically ye paymentDetails me jo bhi date future ka hai aur unpaid hai wahi aayega aur total paid amount and unpaid amount ka bhi aayega
        query['paymentDetails'] = {
            $elemMatch: {
                date: { $gte: new Date() },
                status: 'unpaid'
            }
        }; 
    
         const bookings = await BookingModel.paginate(query, options)
            // .populate('reference.employee', 'name')
            // .populate('reference.tlcp', 'name')
            // .populate('reference.avp', 'name')
            // .populate('reference.vp', 'name')
            // .populate('reference.as', 'name')
            // .populate('reference.agm', 'name')
            // .populate('reference.gm', 'name')
            // .populate('reference.vertical', 'name')
            .projectName({
                'reference': 1,
                projectName:1,
                customer: 1,
                email: 1,
                contactName: 1,
                bookingDate: 1,
                unit: 1,
                size: 1,
                'paymentDetails': 1,
            })

         ;
        return bookings;
    } catch (error) {
        throw new Error('Error fetching bookings: ' + error.message);
    }
};

exports.getUpcomingBooking = async (queryParams, user) => {
    try {
        const {
            page = 1,
            limit = 10,
            search,
            startDate,
            endDate,
            // sortBy / sortOrder are ignored: list is always nearest due date first
            sortBy, // eslint-disable-line no-unused-vars
            sortOrder, // eslint-disable-line no-unused-vars
            ...references
        } = queryParams;

        const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
        const pageSize = Math.max(parseInt(limit, 10) || 10, 1);
        const toObjectId = (value) =>
            mongoose.Types.ObjectId.isValid(String(value)) ? new mongoose.Types.ObjectId(String(value)) : value;

        // Every booking (not cancelled) that still has an unpaid installment:
        // overdue, due today and all future dues
        const match = {
            companyId: toObjectId(user.companyId),
            isDeleted: NOT_DELETED,
            bookingStatus: { $ne: 'cancelled' },
            paymentDetails: { $elemMatch: { status: 'unpaid' } }
        };

        if (search) {
            match.$or = [
                { customer: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { contactName: { $regex: search, $options: 'i' } }
            ];
        }

        if (startDate && endDate) {
            match.bookingDate = { $gte: new Date(startDate), $lte: new Date(endDate) };
        }

        for (const key in references) {
            if (references[key]) {
                match[`reference.${key}`] = toObjectId(references[key]);
            }
        }

        const [result] = await BookingModel.aggregate([
            { $match: match },
            {
                $addFields: {
                    nextDueDate: {
                        $min: {
                            $map: {
                                input: {
                                    $filter: {
                                        input: '$paymentDetails',
                                        as: 'payment',
                                        cond: { $eq: ['$$payment.status', 'unpaid'] }
                                    }
                                },
                                as: 'payment',
                                in: '$$payment.date'
                            }
                        }
                    }
                }
            },
            { $sort: { nextDueDate: 1, _id: 1 } },
            {
                $facet: {
                    docs: [{ $skip: (pageNumber - 1) * pageSize }, { $limit: pageSize }],
                    total: [{ $count: 'count' }]
                }
            }
        ]);

        const totalDocs = result?.total?.[0]?.count || 0;
        const totalPages = Math.max(Math.ceil(totalDocs / pageSize), 1);
        const startOfToday = momentTz.tz(BOOKING_TIMEZONE).startOf('day').toDate();

        const docs = (result?.docs || []).map((booking) => {
            const unpaidPayments = (booking.paymentDetails || [])
                .filter((payment) => payment.status === 'unpaid')
                .sort((a, b) => new Date(a.date) - new Date(b.date));
            const nextDue = unpaidPayments[0] || null;
            const receivedAmount = calculateReceivedAmount(booking.paymentDetails);
            return {
                projectName: booking.projectName,
                customer: booking.customer,
                email: booking.email,
                contactName: booking.contactName,
                bookingDate: booking.bookingDate,
                BookingAmount: booking.TSP,
                _id: booking._id,
                DuePayement: Math.max((Number(booking.TSP) || 0) - receivedAmount, 0),
                nextdueamount: nextDue,
                receivedAmount,
                isOverdue: Boolean(nextDue && nextDue.date && new Date(nextDue.date) < startOfToday)
            };
        });

        // Same shape as mongoose-paginate (used by the web page)
        return {
            docs,
            totalDocs,
            limit: pageSize,
            totalPages,
            page: pageNumber,
            pagingCounter: (pageNumber - 1) * pageSize + 1,
            hasPrevPage: pageNumber > 1,
            hasNextPage: pageNumber < totalPages,
            prevPage: pageNumber > 1 ? pageNumber - 1 : null,
            nextPage: pageNumber < totalPages ? pageNumber + 1 : null
        };
    } catch (error) {
        throw new Error(`Error fetching upcoming bookings: ${error.message}`);
    }
};


exports.getBookingOverview = async (user) => {
    try {
        const companyId = user?.companyId;
        const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const startOfYear = new Date(new Date().getFullYear(), 0, 1);
        const today = new Date();

        const totalBookingsData = await BookingModel.aggregate([{ $match: { isDeleted: NOT_DELETED, companyId } }, { $group: { _id: null, count: { $sum: 1 }, totalAmount: { $sum: '$TSP' } } }]);
        const totalBookings = totalBookingsData[0]?.count || 0;
        const totalBookingAmount = totalBookingsData[0]?.totalAmount || 0;
        const bookingsThisYearData = await BookingModel.aggregate([{ $match: { isDeleted: NOT_DELETED, companyId, bookingDate: { $gte: startOfYear, $lte: today } } }, { $group: { _id: null, count: { $sum: 1 }, totalAmount: { $sum: '$TSP' } } }]);
        const bookingsThisYear = bookingsThisYearData[0]?.count || 0;
        const bookingsThisYearAmount = bookingsThisYearData[0]?.totalAmount || 0;
        const bookingsThisMonthData = await BookingModel.aggregate([{ $match: { isDeleted: NOT_DELETED, companyId, bookingDate: { $gte: startOfMonth, $lte: today } } }, { $group: { _id: null, count: { $sum: 1 }, totalAmount: { $sum: '$TSP' } } }]);
        const bookingsThisMonth = bookingsThisMonthData[0]?.count || 0;
        const bookingsThisMonthAmount = bookingsThisMonthData[0]?.totalAmount || 0;
        const cancelBookingsData = await BookingModel.aggregate([{ $match: { isDeleted: NOT_DELETED, companyId, bookingStatus: 'cancelled' } }, { $group: { _id: null, count: { $sum: 1 }, totalAmount: { $sum: '$TSP' } } }]);
        const cancelBookings = cancelBookingsData[0]?.count || 0;
        const cancelBookingAmount = cancelBookingsData[0]?.totalAmount || 0;

        const pendingAmount = await BookingModel.aggregate([
            { $match: { isDeleted: NOT_DELETED, companyId, bookingStatus: { $ne: 'cancelled' } } },
            { $group: { _id: null, totalPending: { $sum: { $subtract: ['$TSP', '$totalReceived'] } } } }
        ]);

        const pendingThisMonth = await BookingModel.aggregate([
            { $match: { isDeleted: NOT_DELETED, companyId, bookingDate: { $gte: startOfMonth, $lte: today }, bookingStatus: { $ne: 'cancelled' } } },
            { $group: { _id: null, monthPending: { $sum: { $subtract: ['$TSP', '$totalReceived'] } } } }
        ]);

        const getRoleData = async (role) => {
            const data = await BookingModel.aggregate([
                { $match: { isDeleted: NOT_DELETED, companyId } },
                {
                    $group: {
                        _id: `$reference.${role}`,
                        thisMonth: { $sum: { $cond: [{ $gte: ['$bookingDate', startOfMonth] }, '$TSP', 0] } },
                        thisYear: { $sum: { $cond: [{ $gte: ['$bookingDate', startOfYear] }, '$TSP', 0] } }
                    }
                }
            ]);

            const userIds = data.map(d => d._id).filter(id => id);
            const users = await UserModel.find({ _id: { $in: userIds } }, 'name');

            return data.map(d => ({
                _id: d._id || null,
                name: d._id ? users.find(u => u._id.equals(d._id))?.name : 'Unknown',
                thisMonth: d.thisMonth,
                thisYear: d.thisYear
            })).filter(d => d._id);
        };

        const roles = ['vertical', 'as', 'vp', 'avp', 'gm', 'agm', 'tlcp', 'employee'];
        const performanceOverview = {};
        for (const role of roles) {
            performanceOverview[role] = await getRoleData(role);
        }

        return {
            total: { totalBookingAmount, totalBookings },
            thisMonth: { bookingsThisMonth, bookingsThisMonthAmount },
            thisYear: { bookingsThisYear, bookingsThisYearAmount },
            cancelBookings: { cancelBookings, cancelBookingAmount },
            pendingAmount: pendingAmount[0]?.totalPending || 0,
            pendingThisMonth: pendingThisMonth[0]?.monthPending || 0,
            performanceOverview
        };

    } catch (error) {
        console.error('Error fetching booking overview:', error);
        throw new Error('Server error');
    }
}

// Super Admin only (see route). Soft delete: hidden from every list and total, data stays.
exports.deleteBooking = async (bookingId, user) => {
    // only the company owner (the person who registered the company) may remove a booking
    if (!(await isCompanyOwner(user))) throw new Error('Only the company owner can remove a booking');
    if (!mongoose.Types.ObjectId.isValid(String(bookingId))) throw new Error('Invalid booking id');
    const booking = await BookingModel.findOneAndUpdate(
        { _id: bookingId, companyId: user.companyId, isDeleted: NOT_DELETED },
        { isDeleted: true, deletedAt: new Date(), deletedBy: user._id },
        { new: true }
    );
    if (!booking) throw new Error('Booking not found');
    return { _id: booking._id };
};
