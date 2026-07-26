const Call = require('../models/callsModel.js');
const Lead = require('../models/leadModel.js');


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

async function getDailySummary(user) {
    const now = new Date();
    const { startUTC, endUTC } = getISTDayRange(now);
    let dateFilter = { date: { $gte: startUTC, $lte: endUTC } };
    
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

module.exports = { getDailySummary };