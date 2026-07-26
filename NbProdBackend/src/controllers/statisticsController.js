const asyncHandler = require('express-async-handler');
const User = require('../models/userModel.js');
const Call = require('../models/callsModel.js');
const Lead = require('../models/leadModel.js');
const UnprocessedLead = require('../models/unprocessedLeadModel.js');
const OutcomeDefinition = require('../models/outcomeDefinitionModel.js');
const Category = require('../models/categoryModel.js');
const DashboardSettings = require('../models/dashboardSettingsModel.js');
const { defaultOutcomes } = require('../scripts/seedDefaultOutcomes');
const {
    resolveTenantScope,
    scopedFilter,
    handleScopeError,
} = require('../utils/tenantScope');

// Helper to get current IST date
function getISTDate(date = new Date()) {
    const IST_OFFSET = 5.5 * 60 * 60 * 1000;
    return new Date(date.getTime() + IST_OFFSET);
}
// Helper to get start/end of day in IST, returned as UTC
function getISTDayRange(date = new Date()) {
    const istDate = getISTDate(date);
    const startIST = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate(), 0, 0, 0, 0);
    const endIST = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate(), 23, 59, 59, 999);
    // Convert back to UTC
    const startUTC = new Date(startIST.getTime() - (5.5 * 60 * 60 * 1000));
    const endUTC = new Date(endIST.getTime() - (5.5 * 60 * 60 * 1000));
    return { startUTC, endUTC };
}

// Helper to check if a lead's outcome matches success outcomes
// This handles both displayName and internalName matching
function isSuccessOutcome(leadOutcome, successOutcomeInternalNames, outcomeDefinitions) {
    if (!leadOutcome) return false;
    
    // Check by internalName (from finalOutcomeInternalName field)
    // Also check by displayName (from finalOutcome field) - normalize for comparison
    const normalizedOutcome = leadOutcome.toLowerCase().replace(/\s+/g, '_');
    
    // Check if it matches any success outcome internalName
    for (const internalName of successOutcomeInternalNames) {
        if (normalizedOutcome === internalName.toLowerCase() || 
            normalizedOutcome === internalName.toLowerCase().replace(/\s+/g, '_')) {
            return true;
        }
    }
    
    // Check by displayName - find matching outcome definition
    for (const outcomeDef of outcomeDefinitions) {
        if (successOutcomeInternalNames.includes(outcomeDef.internalName)) {
            // Compare displayName (case-insensitive, handle variations)
            const outcomeDisplayName = outcomeDef.displayName.toLowerCase();
            const leadOutcomeLower = leadOutcome.toLowerCase();
            if (outcomeDisplayName === leadOutcomeLower || 
                leadOutcomeLower.includes(outcomeDisplayName) ||
                outcomeDisplayName.includes(leadOutcomeLower)) {
                return true;
            }
        }
    }
    
    return false;
}

// Helper to build MongoDB aggregation match condition for success outcomes
function buildSuccessOutcomeMatch(successOutcomeInternalNames, outcomeDefinitions) {
    // Build array of displayNames and internalNames to match
    const successDisplayNames = outcomeDefinitions
        .filter(o => successOutcomeInternalNames.includes(o.internalName))
        .map(o => o.displayName);
    
    // Also include internalNames converted to displayName format (for backward compatibility)
    const internalNameToDisplayName = {
        'meeting_booked': 'Meeting Booked',
        'whatsapp_details': 'Whatsapp details',
        'qualified': 'Qualified',
        'payment_link': 'Payment Link'
    };
    
    const allSuccessNames = [...successDisplayNames];
    successOutcomeInternalNames.forEach(internalName => {
        if (internalNameToDisplayName[internalName] && !allSuccessNames.includes(internalNameToDisplayName[internalName])) {
            allSuccessNames.push(internalNameToDisplayName[internalName]);
        }
    });
    
    // Return arrays for use in aggregation
    return {
        displayNames: allSuccessNames,
        internalNames: successOutcomeInternalNames
    };
}

// Helper to build MongoDB $cond expression for success outcomes in aggregation
function buildSuccessOutcomeCond(successOutcomeMatch) {
    if (successOutcomeMatch.displayNames.length === 0 && successOutcomeMatch.internalNames.length === 0) {
        return false; // No success outcomes
    }
    
    const conditions = [];
    if (successOutcomeMatch.displayNames.length > 0) {
        conditions.push({ $in: ['$finalOutcome', successOutcomeMatch.displayNames] });
    }
    if (successOutcomeMatch.internalNames.length > 0) {
        conditions.push({ $in: ['$finalOutcomeInternalName', successOutcomeMatch.internalNames] });
    }
    
    if (conditions.length === 0) return false;
    if (conditions.length === 1) return conditions[0];
    return { $or: conditions };
}

const getAdvancedAnalytics = asyncHandler(async (req, res) => {
    try {
        const { period, startDate, endDate, categoryId } = req.body;

        let scope;
        try {
            scope = await resolveTenantScope(req);
        } catch (err) {
            return handleScopeError(err, res);
        }
        const targetUser = scope.actingUser;
        const targetAgencyId = scope.agencyId;
        const targetUserId = scope.userId;
        const activeUserId = req.user?.activeUserId;

        // viewingWholeAgency: true when a super_admin or agency_owner is viewing the
        // entire agency without switching to a specific sub-user.
        // In this case we scope queries by agencyId only (all users in the agency).
        const viewingWholeAgency = !activeUserId && (
            scope.isSuperAdmin || scope.role === 'agency_owner'
        );

        console.log('[Statistics] Multi-tenancy context:', {
            role: scope.role,
            isSuperAdmin: scope.isSuperAdmin,
            activeAgencyId: req.user?.activeAgencyId?.toString(),
            activeUserId: activeUserId?.toString(),
            targetAgencyId: targetAgencyId.toString(),
            targetUserId: targetUserId.toString(),
            targetUserEmail: targetUser.email
        });

        // Fetch category info and outcomes if categoryId is provided
        let categoryInfo = null;
        let outcomeDefinitions = [];
        let successOutcomeInternalNames = [];
        let successOutcomeLabel = "Qualified Leads"; // Default label
        
        if (categoryId) {
            categoryInfo = await Category.findById(categoryId).lean();
            if (categoryInfo) {
                // Fetch outcomes for this category
                let outcomeDef = null;
                if (categoryInfo.outcomeSchema) {
                    outcomeDef = await OutcomeDefinition.findById(categoryInfo.outcomeSchema).lean();
                }
                
                // If no custom outcomes, use defaults
                if (!outcomeDef || outcomeDef.useDefaultOutcomes) {
                    outcomeDefinitions = defaultOutcomes;
                } else {
                    outcomeDefinitions = outcomeDef.outcomes || [];
                }
                
                // Determine success outcomes: use countsAsQualified flag (user-defined)
                // This gives users full control over which outcomes count as "qualified"
                successOutcomeInternalNames = outcomeDefinitions
                    .filter(outcome => outcome.countsAsQualified === true)
                    .map(outcome => outcome.internalName);
                
                // Get a label from the first success outcome, or use a generic one
                const firstSuccessOutcome = outcomeDefinitions.find(o => successOutcomeInternalNames.includes(o.internalName));
                if (firstSuccessOutcome) {
                    // Try to create a plural label (e.g., "Meeting Booked" -> "Bookings")
                    const displayName = firstSuccessOutcome.displayName;
                    if (displayName.toLowerCase().includes('meeting')) {
                        successOutcomeLabel = "Bookings";
                    } else if (displayName.toLowerCase().includes('appointment')) {
                        successOutcomeLabel = "Appointments";
                    } else if (displayName.toLowerCase().includes('qualified')) {
                        successOutcomeLabel = "Qualified Leads";
                    } else if (displayName.toLowerCase().includes('whatsapp')) {
                        successOutcomeLabel = "WhatsApp Sent";
                    } else {
                        successOutcomeLabel = displayName + "s";
                    }
                }
            }
        } else {
            // No category selected - use default outcomes
            outcomeDefinitions = defaultOutcomes;
            // Use countsAsQualified flag from default outcomes
            successOutcomeInternalNames = defaultOutcomes
                .filter(outcome => outcome.countsAsQualified === true)
                .map(outcome => outcome.internalName);
        }
        
        // Fetch dashboard settings (category-specific > user-level > agency-level > global)
        let dashboardSettings = null;
        try {
            if (categoryId) {
                // Try category-specific user-level settings first
                dashboardSettings = await DashboardSettings.findOne({
                    userId: targetUserId,
                    agencyId: targetAgencyId,
                    categoryId: categoryId
                }).lean();
                
                // If no category-specific user settings, try category-specific agency-level
                if (!dashboardSettings) {
                    dashboardSettings = await DashboardSettings.findOne({
                        agencyId: targetAgencyId,
                        userId: null,
                        categoryId: categoryId
                    }).lean();
                }
            }
            
            // If no category-specific settings, try global user-level
            if (!dashboardSettings) {
                dashboardSettings = await DashboardSettings.findOne({
                    userId: targetUserId,
                    agencyId: targetAgencyId,
                    categoryId: null
                }).lean();
            }
            
            // If still no settings, try global agency-level default
            if (!dashboardSettings) {
                dashboardSettings = await DashboardSettings.findOne({
                    agencyId: targetAgencyId,
                    userId: null,
                    categoryId: null
                }).lean();
            }
        } catch (error) {
            console.error('[Statistics] Error fetching dashboard settings:', error);
            // Continue without settings (use defaults)
        }
        
        // Apply dashboard settings for labels
        if (dashboardSettings?.labels?.qualifiedLeads) {
            successOutcomeLabel = dashboardSettings.labels.qualifiedLeads;
        } else if (successOutcomeInternalNames.length > 0) {
            // Generate label from first qualified outcome if no custom label
            const firstQualifiedOutcome = outcomeDefinitions.find(o => 
                successOutcomeInternalNames.includes(o.internalName)
            );
            if (firstQualifiedOutcome) {
                const displayName = firstQualifiedOutcome.displayName;
                if (displayName.toLowerCase().includes('meeting')) {
                    successOutcomeLabel = "Bookings";
                } else if (displayName.toLowerCase().includes('appointment')) {
                    successOutcomeLabel = "Appointments";
                } else if (displayName.toLowerCase().includes('qualified')) {
                    successOutcomeLabel = "Qualified Leads";
                } else if (displayName.toLowerCase().includes('whatsapp')) {
                    successOutcomeLabel = "WhatsApp Sent";
                } else {
                    successOutcomeLabel = displayName + "s";
                }
            }
        }

        // Calculate date range based on period (IST aware)
        let dateFilter = {};
        const now = new Date();
        if (period === 'today') {
            const { startUTC, endUTC } = getISTDayRange(now);
            dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
        } else if (period === 'yesterday') {
            const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
            const { startUTC, endUTC } = getISTDayRange(yesterday);
            dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
        } else if (period === 'last7days') {
            const { startUTC: todayStartUTC, endUTC: todayEndUTC } = getISTDayRange(now);
            // Start of last 7 days is 6 days before today in IST
            const startOfWeekUTC = new Date(todayStartUTC.getTime() - 6 * 24 * 60 * 60 * 1000);
            dateFilter = { date: { $gte: startOfWeekUTC, $lte: todayEndUTC } };
        } else if (period === 'last30days') {
            // Last 30 days in IST
            const istNow = getISTDate(now);
            const { endUTC } = getISTDayRange(now);
            // 29 days before today (so total 30 days including today)
            const startIST = new Date(istNow.getTime() - 29 * 24 * 60 * 60 * 1000);
            const startUTC = new Date(startIST.getTime() - (5.5 * 60 * 60 * 1000));
            dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
        } else if (period === 'custom' && startDate && endDate) {
            // Assume startDate and endDate are in IST (from frontend)
            const start = new Date(new Date(startDate).getTime() - (5.5 * 60 * 60 * 1000));
            const end = new Date(new Date(endDate).getTime() - (5.5 * 60 * 60 * 1000));
            // For custom, include the whole end day
            end.setHours(23, 59, 59, 999);
            dateFilter = { date: { $gte: start, $lte: end } };
        }

        // Build user filter for calls and leads.
        // When viewing the whole agency (no specific user selected), only filter by agencyId
        // so we aggregate data across ALL users in the agency.
        let userFilter;
        let leadFilter;

        if (viewingWholeAgency) {
            // Agency-wide roll-up: agency clause only, no owning-user clause.
            userFilter = scopedFilter(scope, {}, { byUser: false });
            leadFilter = scopedFilter(scope, {}, { byUser: false });
        } else {
            // Calls key their owner on `userId`, leads on `user`.
            userFilter = scopedFilter(scope, { userId: targetUserId }, { byUser: false });
            leadFilter = scopedFilter(scope);
        }

        // Add category filter if provided
        if (categoryId) {
            leadFilter.category = categoryId;
        }

        console.log('[Statistics] viewingWholeAgency:', viewingWholeAgency);
        console.log('[Statistics] Call filter:', userFilter);
        console.log('[Statistics] Lead filter:', leadFilter);

        // Build call filter with category support
        // If categoryId is provided, we need to filter calls by leads that belong to that category
        let callFilter = { ...userFilter };
        if (dateFilter.date) {
            callFilter = { ...callFilter, ...dateFilter };
        }
        
        // If category filter is applied, we need to filter calls by matching leadId with leads in that category
        let calls;
        if (categoryId) {
            // First get all leadIds for this category
            const categoryLeadIds = await Lead.find(leadFilter).select('_id').lean();
            const leadIdArray = categoryLeadIds.map(lead => lead._id);
            
            // Filter calls by leadId
            if (dateFilter.date) {
                calls = await Call.find({ ...callFilter, leadId: { $in: leadIdArray } });
            } else {
                calls = await Call.find({ ...callFilter, leadId: { $in: leadIdArray } });
            }
        } else {
            if (dateFilter.date) {
                calls = await Call.find(callFilter);
            } else {
                calls = await Call.find(callFilter);
            }
        }

        // Leads: apply dateFilter to createdAt
        let leads;
        if (dateFilter.date) {
            leads = await Lead.find({ ...leadFilter, createdAt: dateFilter.date });
        } else {
            leads = await Lead.find(leadFilter);
        }
        
        // 1. Live Concurrent Calls - filter by target user
        // Note: UnprocessedLead uses userId field, not user
        let processingFilter = { 
            status: 'processing',
            userId: targetUserId
        };
        const processing = await UnprocessedLead.find(processingFilter).countDocuments();
        const liveConcurrentCalls = processing;
        
        console.log('[Statistics] Processing filter:', processingFilter, 'Count:', processing); 

        // Calculate metrics
        console.log('[Statistics] Total calls found:', calls.length, 'Total leads found:', leads.length);
        const totalCalls = calls.length;
        const connectedCalls = calls.filter(call => call.picked && call.duration > 0);
        const totalConnectedCalls = connectedCalls.length;
        const nonErrorCalls = calls.filter(call => !call.endedReason?.includes('error'));
        
        // 2. Total call minutes
        const totalCallMinutes = calls.reduce((acc, call) => acc + call.duration, 0) / 60;
        // console.log("totalCallMinutes", totalCallMinutes);

        // 3. Average call length in seconds
        const avgCallLength = totalConnectedCalls > 0 ? 
            (totalCallMinutes * 60 / totalConnectedCalls) : 0;
        // console.log("avgCallLength", avgCallLength);

        // 4. Success rate (using dynamic success outcomes)
        const completedLeads = leads.filter(lead => lead.leadStage === 'Completed');
        const successLeads = leads.filter(lead => 
            isSuccessOutcome(lead.finalOutcome || lead.finalOutcomeInternalName, successOutcomeInternalNames, outcomeDefinitions)
        );
        const successRate = completedLeads.length > 0 ? 
            (successLeads.length / completedLeads.length) * 100 : 0;
        
        // 5. Call answer rate (connected calls / non-error calls)
        const callAnswerRate = nonErrorCalls.length > 0 ? 
            (totalConnectedCalls / nonErrorCalls.length) * 100 : 0;
        
        // 6. Total cost
        const totalCost = calls.reduce((acc, call) => acc + call.cost, 0);
        
        // 7. Average price per call
        const avgPricePerCall = totalConnectedCalls > 0 ? totalCost / totalConnectedCalls : 0;
        
        // 8. Connectivity ratio (connected calls / total calls)
        const connectivityRatio = totalCalls > 0 ? 
            (totalConnectedCalls / totalCalls) * 100 : 0;
       
        
        // 9. Lead performance data for area chart
        const leadPerformanceMatch = { ...leadFilter, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) };
        const successOutcomeMatch = buildSuccessOutcomeMatch(successOutcomeInternalNames, outcomeDefinitions);
        const successOutcomeCond = buildSuccessOutcomeCond(successOutcomeMatch);
        const leadPerformanceData = await Lead.aggregate([
            { $match: leadPerformanceMatch },
            {
                $group: {
                    _id: {
                        year: { $year: "$createdAt" },
                        month: { $month: "$createdAt" },
                        day: { $dayOfMonth: "$createdAt" }
                    },
                    totalLeads: { $sum: 1 },
                    successLeads: {
                        $sum: {
                            $cond: [
                                successOutcomeCond || false,
                                1,
                                0
                            ]
                        }
                    }
                }
            },
            { $sort: { "_id.year": 1, "_id.month": 1, "_id.day": 1 } }
        ]);
        
        // 10. Final outcome distribution for pie chart
        // Show all leads with a non-null finalOutcome (not just Completed)
        // so the chart populates even mid-pipeline.
        const finalOutcomeMatch = {
            ...leadFilter,
            finalOutcome: { $nin: [null, '', undefined] },
            ...(dateFilter.date ? { createdAt: dateFilter.date } : {})
        };
        const finalOutcomeData = await Lead.aggregate([
            { $match: finalOutcomeMatch },
            {
                $group: {
                    _id: "$finalOutcome",
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } }
        ]);

        // 11. Hourly Calls Distribution (0-23 hours)
        // Build match filter for hourly calls
        let hourlyCallsMatch = {
            ...userFilter,
            ...(dateFilter.date ? { date: dateFilter.date } : {}),
            $or: [
                { endedReason: { $exists: false } },
                { endedReason: { $not: /error/i } }
            ]
        };
        
        // If category filter is applied, filter by leadId
        if (categoryId) {
            const categoryLeadIds = await Lead.find(leadFilter).select('_id').lean();
            const leadIdArray = categoryLeadIds.map(lead => lead._id);
            hourlyCallsMatch.leadId = { $in: leadIdArray };
        }
        
        const hourlyCallsData = await Call.aggregate([
            { $match: hourlyCallsMatch },
            {
                $group: {
                    _id: { $hour: { $add: ['$date', 5.5 * 60 * 60 * 1000] } }, // Convert to IST
                    count: { $sum: 1 }
                }
            },
            { $sort: { '_id': 1 } }
        ]);

        // 12. Hourly Success Leads Distribution (0-23 hours)
        // Each success lead is counted only once, in the hour of their first success call
        let successCallsMatch = { ...userFilter, picked: true, duration: { $gt: 0 }, ...(dateFilter.date ? { date: dateFilter.date } : {}) };
        
        // If category filter is applied, filter by leadId
        if (categoryId) {
            const categoryLeadIds = await Lead.find(leadFilter).select('_id').lean();
            const leadIdArray = categoryLeadIds.map(lead => lead._id);
            successCallsMatch.leadId = { $in: leadIdArray };
        }
        
        const successCallsMatchCondition = buildSuccessOutcomeMatch(successOutcomeInternalNames, outcomeDefinitions);
        const qualifiedCallsMatch = [];
        if (successCallsMatchCondition.displayNames.length > 0) {
            qualifiedCallsMatch.push({ 'lead.finalOutcome': { $in: successCallsMatchCondition.displayNames } });
        }
        if (successCallsMatchCondition.internalNames.length > 0) {
            qualifiedCallsMatch.push({ 'lead.finalOutcomeInternalName': { $in: successCallsMatchCondition.internalNames } });
        }
        
        const qualifiedCalls = await Call.aggregate([
          { $match: successCallsMatch },
          {
            $lookup: {
              from: 'leads',
              localField: 'leadId',
              foreignField: '_id',
              as: 'lead'
            }
          },
          { $unwind: '$lead' },
          {
            $match: qualifiedCallsMatch.length > 0 ? { $or: qualifiedCallsMatch } : { 'lead.finalOutcome': null }
          },
          {
            $project: {
              leadId: '$lead._id',
              hour: { $hour: { $add: ['$date', 5.5 * 60 * 60 * 1000] } }
            }
          }
        ]);

        // Map to get the first hour for each unique lead
        const leadToHour = {};
        qualifiedCalls.forEach(call => {
          if (!(call.leadId in leadToHour)) {
            leadToHour[call.leadId] = call.hour;
          } else if (call.hour < leadToHour[call.leadId]) {
            leadToHour[call.leadId] = call.hour;
          }
        });

        // Count unique leads per hour
        const hourCounts = {};
        Object.values(leadToHour).forEach(hour => {
          hourCounts[hour] = (hourCounts[hour] || 0) + 1;
        });
        const hourlyQualifiedLeadsData = Object.keys(hourCounts).map(hour => ({
          _id: parseInt(hour),
          count: hourCounts[hour]
        }));

        // Create array for all 24 hours (0-23) with both calls and qualified leads
        const formattedHourlyData = Array.from({ length: 24 }, (_, hour) => {
            const hourCallData = hourlyCallsData.find(h => h._id === hour);
            const hourQualifiedData = hourlyQualifiedLeadsData.find(h => h._id === hour);
            return {
                hour: hour,
                calls: hourCallData ? hourCallData.count : 0,
                qualifiedLeads: hourQualifiedData ? hourQualifiedData.count : 0
            };
        });

        
        // 13. Category Performance (calls data with category information)
        // If categoryId is provided, only show that category's performance
        let categoryPerformanceMatch = {
            ...userFilter,
            ...(dateFilter.date ? { date: dateFilter.date } : {}),
            $or: [
                { endedReason: { $exists: false } },
                { endedReason: { $not: /error/i } }
            ]
        };
        
        // If category filter is applied, filter by leadId
        if (categoryId) {
            const categoryLeadIds = await Lead.find(leadFilter).select('_id').lean();
            const leadIdArray = categoryLeadIds.map(lead => lead._id);
            categoryPerformanceMatch.leadId = { $in: leadIdArray };
        }
        
        const categoryPerformanceData = await Call.aggregate([
            { $match: categoryPerformanceMatch },
            {
                $lookup: {
                    from: 'leads',
                    localField: 'leadId',
                    foreignField: '_id',
                    as: 'lead'
                }
            },
            { $unwind: '$lead' },
            {
                $lookup: {
                    from: 'categories',
                    localField: 'lead.category',
                    foreignField: '_id',
                    as: 'category'
                }
            },
            { $unwind: '$category' },
            {
                $group: {
                    _id: '$category._id',
                    categoryName: { $first: '$category.category' },
                    assistantName: { $first: '$category.assistantName' },
                    totalCalls: { $sum: 1 },
                    connectedCalls: {
                        $sum: {
                            $cond: [
                                { $and: [{ $eq: ['$picked', true] }, { $gt: ['$duration', 0] }] },
                                1,
                                0
                            ]
                        }
                    }
                }
            }
        ]);

        // Get success leads per category
        const categorySuccessMatch = { ...leadFilter, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) };
        const categorySuccessMatchCondition = buildSuccessOutcomeMatch(successOutcomeInternalNames, outcomeDefinitions);
        const categorySuccessCond = buildSuccessOutcomeCond(categorySuccessMatchCondition);
        const categoryQualifiedLeads = await Lead.aggregate([
            { $match: categorySuccessMatch },
            {
                $lookup: {
                    from: 'categories',
                    localField: 'category',
                    foreignField: '_id',
                    as: 'categoryInfo'
                }
            },
            { $unwind: '$categoryInfo' },
            {
                $group: {
                    _id: '$category',
                    qualifiedLeads: {
                        $sum: {
                            $cond: [
                                categorySuccessCond || false,
                                1,
                                0
                            ]
                        }
                    }
                }
            }
        ]);

        // Combine category performance data
        const formattedCategoryPerformance = categoryPerformanceData.map(category => {
            const qualifiedData = categoryQualifiedLeads.find(q => q._id.toString() === category._id.toString());
            return {
                categoryName: category.categoryName || 'Unknown',
                assistantName: category.assistantName || 'Unknown',
                totalCalls: category.totalCalls,
                connectedCalls: category.connectedCalls,
                qualifiedLeads: qualifiedData ? qualifiedData.qualifiedLeads : 0
            };
        });

        
        // 14. Lead Source Performance
        const leadSourceMatch = { ...leadFilter, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) };
        const leadSourceSuccessMatch = buildSuccessOutcomeMatch(successOutcomeInternalNames, outcomeDefinitions);
        const leadSourceSuccessCond = buildSuccessOutcomeCond(leadSourceSuccessMatch);
        const leadSourcePerformanceData = await Lead.aggregate([
            { $match: leadSourceMatch },
            {
                $group: {
                    _id: '$leadSource',
                    totalLeads: { $sum: 1 },
                    qualifiedLeads: {
                        $sum: {
                            $cond: [
                                leadSourceSuccessCond || false,
                                1,
                                0
                            ]
                        }
                    },
                    completedLeads: {
                        $sum: {
                            $cond: [
                                { $eq: ['$leadStage', 'Completed'] },
                                1,
                                0
                            ]
                        }
                    }
                }
            },
            { $sort: { totalLeads: -1 } }
        ]);

        const formattedLeadSourcePerformance = leadSourcePerformanceData
            .filter(source => source._id !== null && source._id !== undefined) // Filter out null/undefined leadSources
            .map(source => ({
                leadSource: source._id || 'Unknown',
                totalLeads: source.totalLeads || 0,
                qualifiedLeads: source.qualifiedLeads || 0,
                completedLeads: source.completedLeads || 0,
                conversionRate: source.totalLeads > 0 ? ((source.qualifiedLeads / source.totalLeads) * 100) : 0
            }));
        
        // Format lead performance data for frontend
        const formattedLeadPerformance = leadPerformanceData.map(item => ({
            date: `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')}`,
            totalLeads: item.totalLeads,
            qualifiedLeads: item.successLeads || 0
        }));
        // console.log("formattedLeadPerformance", formattedLeadPerformance);
        
        // Format final outcome data for frontend
        const formattedFinalOutcome = finalOutcomeData.map(item => ({
            name: item._id || 'Unknown',
            value: item.count
        }));

        const analytics = {
            // Key metrics
            nonErrorCalls: nonErrorCalls.length,
            liveConcurrentCalls,
            totalCallMinutes,
            avgCallLength,
            bookingRate: successRate, // Success rate (renamed for clarity)
            successRate, // New field name
            callAnswerRate,
            totalCost,
            avgPricePerCall,
            connectivityRatio,
            
            // Additional metrics
            totalCalls,
            totalConnectedCalls,
            totalLeads: leads.length,
            qualifiedLeads: successLeads.length, // Success leads count
            successLeads: successLeads.length, // New field name
            
            // Outcome definitions and category info
            outcomeDefinitions: outcomeDefinitions.map(o => ({
                internalName: o.internalName,
                displayName: o.displayName,
                color: o.color,
                marksAsCompleted: o.marksAsCompleted,
                marksAsDND: o.marksAsDND,
                requiresFollowUp: o.requiresFollowUp,
                countsAsQualified: o.countsAsQualified || false,
                order: o.order
            })),
            successOutcomeLabel,
            category: categoryInfo ? {
                _id: categoryInfo._id,
                name: categoryInfo.category,
                type: categoryInfo.type
            } : null,
            
            // Dashboard settings (for frontend to apply visibility and labels)
            dashboardSettings: dashboardSettings ? {
                metrics: dashboardSettings.metrics,
                labels: dashboardSettings.labels,
                charts: dashboardSettings.charts
            } : null,
            
            // Chart data
            leadPerformanceData: formattedLeadPerformance,
            finalOutcomeData: formattedFinalOutcome,
            
            // New features
            agentPerformanceData: formattedCategoryPerformance,
            hourlyCallsData: formattedHourlyData,
            leadSourcePerformanceData: formattedLeadSourcePerformance,
            
            // Raw data for debugging
            dateRange: {
                period,
                startDate: dateFilter.date?.$gte,
                endDate: dateFilter.date?.$lte
            }
        };

        res.status(200).json(analytics);
    } catch (error) {
        console.error("Error fetching advanced analytics:", error);
        res.status(500).json({ message: "Internal Server Error", error: error.message });
    }
});

async function getDailySummary(user) {
    const now = new Date();
    const { startUTC, endUTC } = getISTDayRange(now);
    dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
    
    // Fetch calls and leads for the day
    const calls = await Call.find({ userId: user._id, ...dateFilter });
    let leads;
    if (dateFilter.date) {
        leads = await Lead.find({ user: user._id, createdAt: dateFilter.date });
    } else {
        leads = await Lead.find({ user: user._id });
    }
    const nonErrorCalls = calls.filter(call => !call.endedReason?.includes('error'));
    // Calculate key metrics
    const totalCalls = calls.length;
    const connectedCalls = calls.filter(call => call.picked && call.duration > 0).length;
    const leadsAdded = leads.length;
    
    // Calculate average call length
    const totalDuration = calls.reduce((sum, call) => sum + (call.duration || 0), 0);
    const avgCallLength = connectedCalls > 0 ? Math.round(totalDuration / connectedCalls) : 0;
    const avgCallLengthFormatted = `${Math.floor(avgCallLength / 60)}m ${avgCallLength % 60}s`;
    
    // Calculate booking rate
    const bookedLeads = leads.filter(lead => {
        if (!lead.finalOutcome) return false;
        const outcome = lead.finalOutcome.toLowerCase();
        return outcome.includes("meeting") || outcome.includes("whatsapp");
    }).length;
    const bookingRate = leads.length > 0 ? ((bookedLeads / leads.length) * 100).toFixed(1) : '0.0';
    
    // Calculate call answer rate
    const callAnswerRate = nonErrorCalls.length > 0 ? ((connectedCalls / nonErrorCalls.length) * 100).toFixed(1) : '0.0';
    
    // Calculate costs
    const totalCost = calls.reduce((sum, call) => sum + (call.cost || 0), 0);
    const avgPricePerCall = connectedCalls > 0 ? (totalCost / connectedCalls) : 0;
    
    // Calculate final outcome distribution
    const outcomeDistribution = {};
    leads.forEach(lead => {
        const outcome = lead.finalOutcome || 'Other';
        outcomeDistribution[outcome] = (outcomeDistribution[outcome] || 0) + 1;
    });
    
    const finalOutcomeData = Object.entries(outcomeDistribution).map(([outcome, count]) => ({
        outcome,
        count,
        label: `${count} leads`
    }));
    
    return {
        // Key Performance Indicators
        totalCalls,
        connectedCalls,
        leadsAdded,
        avgCallLength: avgCallLengthFormatted,
        bookingRate: `${bookingRate}%`,
        callAnswerRate: `${callAnswerRate}%`,
        totalCost: `₹${totalCost.toFixed(2)}`,
        avgPricePerCall: `₹${avgPricePerCall.toFixed(2)}`,
        
        // Final outcome distribution
        finalOutcomeData,
        
        // Raw data for additional processing
        // calls,
        // leads
    };
}
module.exports = { getAdvancedAnalytics, getDailySummary }; 