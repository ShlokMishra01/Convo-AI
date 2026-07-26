const asyncHandler = require('express-async-handler');

const Configuration = require('../models/configurationModel.js');
const {
    resolveTenantScope,
    scopedFilter,
    handleScopeError,
} = require('../utils/tenantScope.js');

const getConfig = asyncHandler(async (req, res) => {
    // Resolve who we are acting as and which agency's data is in scope.
    // This also removes the `req.headers.useremail` identity override, which
    // let a caller select another user's config inside the same agency.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }
    let config = await Configuration.findOne(scopedFilter(scope));
    if (!config) {
        // Create default configuration if none exists
        config = await Configuration.create({
            // Ownership comes from the resolved scope, never from the request body.
            user: scope.userId,
            agencyId: scope.agencyId,
            newLeadAction: "immediate",
            maxAttempts: 3,
            retryInterval: "fifteensec",
            callFreqCap: 5,
            maxConcurrentCalls: 1,
            holidayCall: false,
            startTime: "09:00",
            endTime: "18:00",
            responseActions: {
                retry: { action: "retry" },
            },
        });
    }
    res.status(200).json(config);
});

const updateConfig = asyncHandler(async (req, res) => {
    // Resolve who we are acting as and which agency's data is in scope.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }

    try {
        const {
            newLeadAction,
            maxAttempts,
            retryInterval,
            callFreqCap,
            maxConcurrentCalls,
            holidayCall,
            startTime,
            endTime,
            systemNotification
        } = req.body;

        const config = await Configuration.findOne(scopedFilter(scope));
        if (!config || config === null) {
            return res.status(404).json({ message: "Configuration not found" });
        }
        if (!config.systemNotification) config.systemNotification = {};
        // Update only the fields that are provided
        if (newLeadAction) config.newLeadAction = newLeadAction;
        if (maxAttempts) config.maxAttempts = maxAttempts;
        if (retryInterval) config.retryInterval = retryInterval;
        if (callFreqCap) config.callFreqCap = callFreqCap;
        if (maxConcurrentCalls !== undefined) {
            const n = parseInt(maxConcurrentCalls, 10);
            if (!Number.isFinite(n) || n < 1) {
                return res.status(400).json({ message: "maxConcurrentCalls must be an integer >= 1" });
            }
            config.maxConcurrentCalls = n;
        }
        if (holidayCall !== undefined) config.holidayCall = holidayCall;
        if (startTime) config.startTime = startTime;
        if (endTime) config.endTime = endTime;
        if (systemNotification) config.systemNotification = systemNotification;
    
        const updatedConfig = await config.save();
        res.status(200).json(updatedConfig);
    } catch (error) {
        console.log(error);
        res.status(500).json({ message: error.message });
    }
});
module.exports = { getConfig, updateConfig };