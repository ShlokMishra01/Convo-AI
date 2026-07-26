// const asyncHandler = require('express-async-handler');
// const User = require('../models/userModel.js');
// const Call = require('../models/callsModel.js');
// const Lead = require('../models/leadModel.js');
// const UnprocessedLead = require('../models/unprocessedLeadModel.js');

// // Helper to get current IST date
// function getISTDate(date = new Date()) {
//     const IST_OFFSET = 5.5 * 60 * 60 * 1000;
//     return new Date(date.getTime() + IST_OFFSET);
// }
// // Helper to get start/end of day in IST, returned as UTC
// function getISTDayRange(date = new Date()) {
//     const istDate = getISTDate(date);
//     const startIST = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate(), 0, 0, 0, 0);
//     const endIST = new Date(istDate.getFullYear(), istDate.getMonth(), istDate.getDate(), 23, 59, 59, 999);
//     // Convert back to UTC
//     const startUTC = new Date(startIST.getTime() - (5.5 * 60 * 60 * 1000));
//     const endUTC = new Date(endIST.getTime() - (5.5 * 60 * 60 * 1000));
//     return { startUTC, endUTC };
// }

// const getAdvancedAnalytics = asyncHandler(async (req, res) => {
//     try {
//         const { email } = req.headers || req.body.user;
//         console.log("email", email);
//         const { period, startDate, endDate } = req.body;
//         const user = await User.findOne({ email });
//         if (!user) {
//             return res.status(404).json({ message: "User not found" });
//         }
//         // Calculate date range based on period (IST aware)
//         let dateFilter = {};
//         const now = new Date();
//         if (period === 'today') {
//             const { startUTC, endUTC } = getISTDayRange(now);
//             dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
//         } else if (period === 'yesterday') {
//             const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
//             const { startUTC, endUTC } = getISTDayRange(yesterday);
//             dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
//         } else if (period === 'last7days') {
//             const { startUTC: todayStartUTC, endUTC: todayEndUTC } = getISTDayRange(now);
//             // Start of last 7 days is 6 days before today in IST
//             const startOfWeekUTC = new Date(todayStartUTC.getTime() - 6 * 24 * 60 * 60 * 1000);
//             dateFilter = { date: { $gte: startOfWeekUTC, $lte: todayEndUTC } };
//         } else if (period === 'last30days') {
//             // Last 30 days in IST
//             const istNow = getISTDate(now);
//             const { endUTC } = getISTDayRange(now);
//             // 29 days before today (so total 30 days including today)
//             const startIST = new Date(istNow.getTime() - 29 * 24 * 60 * 60 * 1000);
//             const startUTC = new Date(startIST.getTime() - (5.5 * 60 * 60 * 1000));
//             dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
//         } else if (period === 'custom' && startDate && endDate) {
//             // Assume startDate and endDate are in IST (from frontend)
//             const start = new Date(new Date(startDate).getTime() - (5.5 * 60 * 60 * 1000));
//             const end = new Date(new Date(endDate).getTime() - (5.5 * 60 * 60 * 1000));
//             // For custom, include the whole end day
//             end.setHours(23, 59, 59, 999);
//             dateFilter = { date: { $gte: start, $lte: end } };
//         }

//         let calls;
//         if (dateFilter.date) {
//             calls = await Call.find({ userId: user._id, ...dateFilter });
//         } else {
//             calls = await Call.find({ userId: user._id });
//         }
        
       

//         // Leads: apply dateFilter to createdAt
//         let leads;
//         if (dateFilter.date) {
//             leads = await Lead.find({ user: user._id, createdAt: dateFilter.date });
//         } else {
//             leads = await Lead.find({ user: user._id });
//         }
//         // console.log("📈 Leads fetched:", leads.length);
        
//         // 1. Live Concurrent Calls
//         const processing = await UnprocessedLead.find({ user: user._id, status: 'processing' }).countDocuments();
//         const liveConcurrentCalls = processing; 

//         // Calculate metrics
//         const totalCalls = calls.length;
//         const connectedCalls = calls.filter(call => call.picked && call.duration > 0);
//         const totalConnectedCalls = connectedCalls.length;
//         const nonErrorCalls = calls.filter(call => !call.endedReason?.includes('error'));
        
//         // 2. Total call minutes
//         const totalCallMinutes = calls.reduce((acc, call) => acc + call.duration, 0) / 60;
//         // console.log("totalCallMinutes", totalCallMinutes);

//         // 3. Average call length in seconds
//         const avgCallLength = totalConnectedCalls > 0 ? 
//             (totalCallMinutes * 60 / totalConnectedCalls) : 0;
//         // console.log("avgCallLength", avgCallLength);

//         // 4. Booking rate
//         const completedLeads = leads.filter(lead => lead.leadStage === 'Completed');
//         const qualifiedLeads = leads.filter(lead => lead.finalOutcome && (lead.finalOutcome.toLowerCase().includes('meeting') || lead.finalOutcome.toLowerCase().includes('whatsapp')));
//         const bookingRate = completedLeads.length > 0 ? 
//             (qualifiedLeads.length / completedLeads.length) * 100 : 0;
        
//         // 5. Call answer rate (connected calls / non-error calls)
//         const callAnswerRate = nonErrorCalls.length > 0 ? 
//             (totalConnectedCalls / nonErrorCalls.length) * 100 : 0;
        
//         // 6. Total cost
//         const totalCost = calls.reduce((acc, call) => acc + call.cost, 0);
        
//         // 7. Average price per call
//         const avgPricePerCall = totalConnectedCalls > 0 ? totalCost / totalConnectedCalls : 0;
        
//         // 8. Connectivity ratio (connected calls / total calls)
//         const connectivityRatio = totalCalls > 0 ? 
//             (totalConnectedCalls / totalCalls) * 100 : 0;
       
        
//         // 9. Lead performance data for area chart
//         const leadPerformanceData = await Lead.aggregate([
//             { $match: { user: user._id, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) } },
//             {
//                 $group: {
//                     _id: {
//                         year: { $year: "$createdAt" },
//                         month: { $month: "$createdAt" },
//                         day: { $dayOfMonth: "$createdAt" }
//                     },
//                     totalLeads: { $sum: 1 },
//                     qualifiedLeads: {
//                         $sum: {
//                             $cond: [
//                               { $or: [
//                                 { $eq: ["$finalOutcome", "Meeting Booked"] },
//                                 { $eq: ["$finalOutcome", "Whatsapp details"] }
//                               ] },
//                               1,
//                               0
//                             ]
//                         }
//                     }
//                 }
//             },
//             { $sort: { "_id.year": 1, "_id.month": 1, "_id.day": 1 } }
//         ]);
        
//         // 10. Final outcome distribution for pie chart
//         const finalOutcomeData = await Lead.aggregate([
//             { $match: { user: user._id, leadStage: 'Completed' } },
//             {
//                 $group: {
//                     _id: "$finalOutcome",
//                     count: { $sum: 1 }
//                 }
//             }
//         ]);

//         // 11. Hourly Calls Distribution (0-23 hours)
//         const hourlyCallsData = await Call.aggregate([
//             { $match: { 
//                 userId: user._id, 
//                 ...(dateFilter.date ? { date: dateFilter.date } : {}),
//                 $or: [
//                     { endedReason: { $exists: false } },
//                     { endedReason: { $not: /error/i } }
//                 ]
//             } },
//             {
//                 $group: {
//                     _id: { $hour: { $add: ['$date', 5.5 * 60 * 60 * 1000] } }, // Convert to IST
//                     count: { $sum: 1 }
//                 }
//             },
//             { $sort: { '_id': 1 } }
//         ]);

//         // 12. Hourly Qualified Leads Distribution (0-23 hours)
//         // Each qualified lead is counted only once, in the hour of their first qualifying call
//         const qualifiedCalls = await Call.aggregate([
//           { $match: { userId: user._id, picked: true, duration: { $gt: 0 }, ...(dateFilter.date ? { date: dateFilter.date } : {}) } },
//           {
//             $lookup: {
//               from: 'leads',
//               localField: 'leadId',
//               foreignField: '_id',
//               as: 'lead'
//             }
//           },
//           { $unwind: '$lead' },
//           {
//             $match: {
//               $or: [
//                 { 'lead.finalOutcome': 'Meeting Booked' },
//                 { 'lead.finalOutcome': 'Whatsapp details' }
//               ]
//             }
//           },
//           {
//             $project: {
//               leadId: '$lead._id',
//               hour: { $hour: { $add: ['$date', 5.5 * 60 * 60 * 1000] } }
//             }
//           }
//         ]);

//         // Map to get the first hour for each unique lead
//         const leadToHour = {};
//         qualifiedCalls.forEach(call => {
//           if (!(call.leadId in leadToHour)) {
//             leadToHour[call.leadId] = call.hour;
//           } else if (call.hour < leadToHour[call.leadId]) {
//             leadToHour[call.leadId] = call.hour;
//           }
//         });

//         // Count unique leads per hour
//         const hourCounts = {};
//         Object.values(leadToHour).forEach(hour => {
//           hourCounts[hour] = (hourCounts[hour] || 0) + 1;
//         });
//         const hourlyQualifiedLeadsData = Object.keys(hourCounts).map(hour => ({
//           _id: parseInt(hour),
//           count: hourCounts[hour]
//         }));

//         // Create array for all 24 hours (0-23) with both calls and qualified leads
//         const formattedHourlyData = Array.from({ length: 24 }, (_, hour) => {
//             const hourCallData = hourlyCallsData.find(h => h._id === hour);
//             const hourQualifiedData = hourlyQualifiedLeadsData.find(h => h._id === hour);
//             return {
//                 hour: hour,
//                 calls: hourCallData ? hourCallData.count : 0,
//                 qualifiedLeads: hourQualifiedData ? hourQualifiedData.count : 0
//             };
//         });

        
//         // 13. Category Performance (calls data with category information)
//         const categoryPerformanceData = await Call.aggregate([
//             { $match: { 
//                 userId: user._id, 
//                 ...(dateFilter.date ? { date: dateFilter.date } : {}),
//                 $or: [
//                     { endedReason: { $exists: false } },
//                     { endedReason: { $not: /error/i } }
//                 ]
//             } },
//             {
//                 $lookup: {
//                     from: 'leads',
//                     localField: 'leadId',
//                     foreignField: '_id',
//                     as: 'lead'
//                 }
//             },
//             { $unwind: '$lead' },
//             {
//                 $lookup: {
//                     from: 'categories',
//                     localField: 'lead.category',
//                     foreignField: '_id',
//                     as: 'category'
//                 }
//             },
//             { $unwind: '$category' },
//             {
//                 $group: {
//                     _id: '$category._id',
//                     categoryName: { $first: '$category.category' },
//                     assistantName: { $first: '$category.assistantName' },
//                     totalCalls: { $sum: 1 },
//                     connectedCalls: {
//                         $sum: {
//                             $cond: [
//                                 { $and: [{ $eq: ['$picked', true] }, { $gt: ['$duration', 0] }] },
//                                 1,
//                                 0
//                             ]
//                         }
//                     }
//                 }
//             }
//         ]);

//         // Get qualified leads per category
//         const categoryQualifiedLeads = await Lead.aggregate([
//             { $match: { user: user._id, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) } },
//             {
//                 $lookup: {
//                     from: 'categories',
//                     localField: 'category',
//                     foreignField: '_id',
//                     as: 'categoryInfo'
//                 }
//             },
//             { $unwind: '$categoryInfo' },
//             {
//                 $group: {
//                     _id: '$category',
//                     qualifiedLeads: {
//                         $sum: {
//                             $cond: [
//                                 { $or: [
//                                     { $eq: ['$finalOutcome', 'Meeting Booked'] },
//                                     { $eq: ['$finalOutcome', 'Whatsapp details'] }
//                                 ] },
//                                 1,
//                                 0
//                             ]
//                         }
//                     }
//                 }
//             }
//         ]);

//         // Combine category performance data
//         const formattedCategoryPerformance = categoryPerformanceData.map(category => {
//             const qualifiedData = categoryQualifiedLeads.find(q => q._id.toString() === category._id.toString());
//             return {
//                 categoryName: category.categoryName || 'Unknown',
//                 assistantName: category.assistantName || 'Unknown',
//                 totalCalls: category.totalCalls,
//                 connectedCalls: category.connectedCalls,
//                 qualifiedLeads: qualifiedData ? qualifiedData.qualifiedLeads : 0
//             };
//         });

        
//         // 14. Lead Source Performance
//         const leadSourcePerformanceData = await Lead.aggregate([
//             { $match: { user: user._id, ...(dateFilter.date ? { createdAt: dateFilter.date } : {}) } },
//             {
//                 $group: {
//                     _id: '$leadSource',
//                     totalLeads: { $sum: 1 },
//                     qualifiedLeads: {
//                         $sum: {
//                             $cond: [
//                                 { $or: [
//                                     { $eq: ['$finalOutcome', 'Meeting Booked'] },
//                                     { $eq: ['$finalOutcome', 'Whatsapp details'] }
//                                 ] },
//                                 1,
//                                 0
//                             ]
//                         }
//                     },
//                     completedLeads: {
//                         $sum: {
//                             $cond: [
//                                 { $eq: ['$leadStage', 'Completed'] },
//                                 1,
//                                 0
//                             ]
//                         }
//                     }
//                 }
//             },
//             { $sort: { totalLeads: -1 } }
//         ]);

//         const formattedLeadSourcePerformance = leadSourcePerformanceData.map(source => ({
//             leadSource: source._id || 'Unknown',
//             totalLeads: source.totalLeads,
//             qualifiedLeads: source.qualifiedLeads,
//             completedLeads: source.completedLeads,
//             conversionRate: source.totalLeads > 0 ? ((source.qualifiedLeads / source.totalLeads) * 100) : 0
//         }));
        
//         // Format lead performance data for frontend
//         const formattedLeadPerformance = leadPerformanceData.map(item => ({
//             date: `${item._id.year}-${String(item._id.month).padStart(2, '0')}-${String(item._id.day).padStart(2, '0')}`,
//             totalLeads: item.totalLeads,
//             qualifiedLeads: item.qualifiedLeads
//         }));
//         // console.log("formattedLeadPerformance", formattedLeadPerformance);
        
//         // Format final outcome data for frontend
//         const formattedFinalOutcome = finalOutcomeData.map(item => ({
//             name: item._id || 'Unknown',
//             value: item.count
//         }));

//         const analytics = {
//             // Key metrics
//             nonErrorCalls: nonErrorCalls.length,
//             liveConcurrentCalls,
//             totalCallMinutes,
//             avgCallLength,
//             bookingRate,
//             callAnswerRate,
//             totalCost,
//             avgPricePerCall,
//             connectivityRatio,
            
//             // Additional metrics
//             totalCalls,
//             totalConnectedCalls,
//             totalLeads: leads.length,
//             qualifiedLeads: qualifiedLeads.length,
            
//             // Chart data
//             leadPerformanceData: formattedLeadPerformance,
//             finalOutcomeData: formattedFinalOutcome,
            
//             // New features
//             agentPerformanceData: formattedCategoryPerformance,
//             hourlyCallsData: formattedHourlyData,
//             leadSourcePerformanceData: formattedLeadSourcePerformance,
            
//             // Raw data for debugging
//             dateRange: {
//                 period,
//                 startDate: dateFilter.date?.$gte,
//                 endDate: dateFilter.date?.$lte
//             }
//         };

//         res.status(200).json(analytics);
//     } catch (error) {
//         console.error("Error fetching advanced analytics:", error);
//         res.status(500).json({ message: "Internal Server Error", error: error.message });
//     }
// });

// async function getDailySummary(user) {
//     const now = new Date();
//     const { startUTC, endUTC } = getISTDayRange(now);
//     dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
    
//     // Fetch calls and leads for the day
//     const calls = await Call.find({ userId: user._id, ...dateFilter });
//     let leads;
//     if (dateFilter.date) {
//         leads = await Lead.find({ user: user._id, createdAt: dateFilter.date });
//     } else {
//         leads = await Lead.find({ user: user._id });
//     }
//     const nonErrorCalls = calls.filter(call => !call.endedReason?.includes('error'));
//     // Calculate key metrics
//     const totalCalls = calls.length;
//     const connectedCalls = calls.filter(call => call.picked && call.duration > 0).length;
//     const leadsAdded = leads.length;
    
//     // Calculate average call length
//     const totalDuration = calls.reduce((sum, call) => sum + (call.duration || 0), 0);
//     const avgCallLength = connectedCalls > 0 ? Math.round(totalDuration / connectedCalls) : 0;
//     const avgCallLengthFormatted = `${Math.floor(avgCallLength / 60)}m ${avgCallLength % 60}s`;
    
//     // Calculate booking rate
//     const bookedLeads = leads.filter(lead => {
//         if (!lead.finalOutcome) return false;
//         const outcome = lead.finalOutcome.toLowerCase();
//         return outcome.includes("meeting") || outcome.includes("whatsapp");
//     }).length;
//     const bookingRate = leads.length > 0 ? ((bookedLeads / leads.length) * 100).toFixed(1) : '0.0';
    
//     // Calculate call answer rate
//     const callAnswerRate = nonErrorCalls.length > 0 ? ((connectedCalls / nonErrorCalls.length) * 100).toFixed(1) : '0.0';
    
//     // Calculate costs
//     const totalCost = calls.reduce((sum, call) => sum + (call.cost || 0), 0);
//     const avgPricePerCall = connectedCalls > 0 ? (totalCost / connectedCalls) : 0;
    
//     // Calculate final outcome distribution
//     const outcomeDistribution = {};
//     leads.forEach(lead => {
//         const outcome = lead.finalOutcome || 'Other';
//         outcomeDistribution[outcome] = (outcomeDistribution[outcome] || 0) + 1;
//     });
    
//     const finalOutcomeData = Object.entries(outcomeDistribution).map(([outcome, count]) => ({
//         outcome,
//         count,
//         label: `${count} leads`
//     }));
    
//     return {
//         // Key Performance Indicators
//         totalCalls,
//         connectedCalls,
//         leadsAdded,
//         avgCallLength: avgCallLengthFormatted,
//         bookingRate: `${bookingRate}%`,
//         callAnswerRate: `${callAnswerRate}%`,
//         totalCost: `₹${totalCost.toFixed(2)}`,
//         avgPricePerCall: `₹${avgPricePerCall.toFixed(2)}`,
        
//         // Final outcome distribution
//         finalOutcomeData,
        
//         // Raw data for additional processing
//         // calls,
//         // leads
//     };
// }
// module.exports = { getAdvancedAnalytics, getDailySummary }; 