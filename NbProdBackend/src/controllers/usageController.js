const asyncHandler = require('express-async-handler');
const User = require('../models/userModel');
const Call = require('../models/callsModel');
const {
    resolveTenantScope,
    scopedFilter,
    handleScopeError,
} = require('../utils/tenantScope');


const usage = asyncHandler(async (req, res) => {
    try {
        let scope;
        try {
            scope = await resolveTenantScope(req);
        } catch (err) {
            return handleScopeError(err, res);
        }

        // Calls store their owner on `userId`, not `user`, so the shared filter
        // supplies the agency clause and the user clause is added explicitly.
        // An agency owner who has not switched into a specific user sees the
        // whole agency; everyone else sees only their own calls.
        const ownerViewingWholeAgency =
            scope.role === "agency_owner" && !req.user?.activeUserId;

        let callFilter;
        if (ownerViewingWholeAgency) {
            const agencyUsers = await User.find({ agencyId: scope.agencyId }).select("_id");
            callFilter = scopedFilter(
                scope,
                { userId: { $in: agencyUsers.map(u => u._id) } },
                { byUser: false }
            );
        } else {
            callFilter = scopedFilter(scope, { userId: scope.userId }, { byUser: false });
        }

        const callDetails = await Call.find(callFilter);
        const totalDuration = callDetails.reduce((acc, call) => acc + call.duration, 0)/60;
        const totalCalls = callDetails.length;
        const totalCost = callDetails.reduce((acc, call) => acc + call.cost, 0);
        const totalConnectedCalls = callDetails.filter(call => call.cost > 0).length;
        const totalConnectedDuration = callDetails.filter(call => call.cost > 0).reduce((acc, call) => acc + call.duration, 0)/60;
        const averageCostPerCall = totalConnectedCalls > 0 ? totalCost / totalConnectedCalls : 0;
        
        const result = {
            totalDuration,
            totalCalls,
            totalConnectedCalls,
            totalConnectedDuration,
            totalCost,
            averageCostPerCall,
        }
        return res.status(200).json(result);
    } catch (error) {
        console.error("Error fetching usage data:", error);
        return res.status(500).json({ message: "Internal Server Error" });
    }
});


module.exports = { usage };