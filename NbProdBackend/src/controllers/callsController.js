const asyncHandler = require('express-async-handler');
const axios = require('axios');
const User = require('../models/userModel.js'); // Adjust the path as per your project structure
const Call = require('../models/callsModel.js'); // Adjust the path as per your project structure
const Agency = require('../models/agencyModel.js');
const Lead = require('../models/leadModel.js');
const { resolveAiCredentials } = require('../utils/aiKey.js');
const { analyzeConversation, transcribeWithGroq } = require('../services/aiProvider.js');
const activityService = require('../services/activityService.js');
const { BOLCHO_BASE_URL } = require('../services/callingProviders/bolchoProvider.js');
const {
    resolveTenantScope,
    scopedFilter,
    handleScopeError,
} = require('../utils/tenantScope');

// Calls store their owner on `userId`, not `user`, so the shared filter is used
// for the agency clause only and the user clause is added explicitly.
const scopedCallFilter = (scope, extra = {}) =>
    scopedFilter(scope, { userId: scope.userId, ...extra }, { byUser: false });

const analyzeManualCall = asyncHandler(async (req, res) => {
    let scope;
    try { scope = await resolveTenantScope(req); }
    catch (err) { return handleScopeError(err, res); }
    const { leadId, transcript } = req.body || {};
    if (!leadId || typeof transcript !== 'string' || transcript.trim().length < 20 || transcript.length > 80000) {
        return res.status(400).json({ message: "Choose a client and provide a transcript between 20 and 80,000 characters." });
    }
    const lead = await Lead.findOne(scopedFilter(scope, { _id: leadId }));
    if (!lead) return res.status(404).json({ message: "Client not found or access denied" });
    try {
        const credentials = await resolveAiCredentials(scope.agencyId);
        const proposal = await analyzeConversation({ credentials, prompt: `Analyze this client call transcript. Return JSON with successEvaluation as a short call outcome string, summary as a concise factual summary, structuredData containing identity {firstName,lastName,email,phone,company,location}, requirements {productsOrServices,needs,budget,timeline,preferences,businessContext}, and followUp {nextAction,suggestedDate,priority}, plus analysis {sentiment,buyerIntent,keyPoints,concerns,questions,objections,commitments}. Use null for unknown facts. Recommendations must be clearly marked as recommendations. Do not guess.\n\nTranscript:\n${transcript.trim()}` });
        return res.status(200).json({ proposal: { ...proposal, transcript: transcript.trim() } });
    } catch (error) {
        return res.status(502).json({ message: error.message, status: "failed" });
    }
});

const transcribeManualAudio = asyncHandler(async (req, res) => {
    let scope;
    try { scope = await resolveTenantScope(req); }
    catch (err) { return handleScopeError(err, res); }
    if (!req.file?.buffer) return res.status(400).json({ message: "Upload an audio recording" });
    const credentials = await resolveAiCredentials(scope.agencyId);
    if (!credentials.groq) return res.status(400).json({ message: "Configure a Groq key to transcribe audio" });
    try {
        const transcript = await transcribeWithGroq(credentials.groq, req.file.buffer, req.file.originalname, req.file.mimetype);
        return res.status(200).json({ transcript, provider: "groq", model: process.env.GROQ_TRANSCRIPTION_MODEL || "whisper-large-v3-turbo" });
    } catch (error) {
        return res.status(502).json({ message: `Audio transcription failed: ${error.message}`, status: "failed" });
    }
});

const saveManualCall = asyncHandler(async (req, res) => {
    let scope;
    try { scope = await resolveTenantScope(req); }
    catch (err) { return handleScopeError(err, res); }
    const { leadId, callId, transcript, proposal, approvedFields = [] } = req.body || {};
    if (!leadId || !callId || typeof transcript !== "string" || !proposal || typeof proposal !== "object") {
        return res.status(400).json({ message: "A client, call ID, transcript, and reviewed analysis are required." });
    }
    const lead = await Lead.findOne(scopedFilter(scope, { _id: leadId }));
    if (!lead) return res.status(404).json({ message: "Client not found or access denied" });
    if (lead.manualInteractions?.some((item) => item.callId === callId)) {
        return res.status(200).json({ message: "This call was already saved", leadId: lead._id, idempotent: true });
    }
    const data = proposal.structuredData || {};
    const identity = data.identity || {};
    const allowed = new Set(["firstName", "lastName", "email", "phone", "company", "location"]);
    for (const field of approvedFields) {
        if (allowed.has(field) && typeof identity[field] === "string" && identity[field].trim()) lead[field] = identity[field].trim();
    }
    if (data.requirements && typeof data.requirements === "object") {
        const knownRequirements = Object.fromEntries(Object.entries(data.requirements).filter(([, value]) => value !== null && value !== undefined && value !== ""));
        lead.requirements = { ...(lead.requirements || {}), ...knownRequirements };
    }
    const followUp = data.followUp || {};
    const nextActionTime = followUp.suggestedDate ? new Date(followUp.suggestedDate) : null;
    lead.manualInteractions = lead.manualInteractions || [];
    lead.manualInteractions.push({
        callId, transcript: transcript.slice(0, 80000),
        summary: typeof proposal.summary === "string" ? proposal.summary.slice(0, 4000) : "",
        analysis: proposal.analysis || {}, structuredData: data,
        provider: ["groq", "gemini"].includes(proposal.provider) ? proposal.provider : "unknown",
        nextAction: typeof followUp.nextAction === "string" ? followUp.nextAction.slice(0, 500) : "",
        nextActionTime: nextActionTime && !Number.isNaN(nextActionTime.getTime()) ? nextActionTime : null,
    });
    await lead.save();
    try {
        await activityService.logCall({
            leadId: lead._id, userId: scope.userId, agencyId: scope.agencyId,
            duration: 0, outcome: "Manual call analyzed", transcript: transcript.slice(0, 80000),
            callId, status: "success", summary: proposal.summary,
            provider: proposal.provider,
        });
    } catch (error) {
        console.error("[manualCall] Activity timeline could not be updated:", error.message);
    }
    return res.status(201).json({ message: "Reviewed call saved to the client history", leadId: lead._id });
});

const getCalls = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10 } = req.query;

    // Identity used to come from the `useremail` request header here, which let
    // any caller read another user's calls. It now comes from the token only.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }

    // An agency owner who has not switched into a specific user sees the whole
    // agency's calls; everyone else sees only their own.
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
        callFilter = scopedCallFilter(scope);
    }

    try {
        const calls = await Call.find(callFilter).select('-token').sort({ date: -1 }).exec();
        console.log("calls: ", calls);
        if (!calls || calls.length === 0) {
            return res.status(201).json({ message: "No calls found" });
        }
        
        const usage = calls.reduce((acc, call) => {
            const callDate = new Date(call.date).toISOString().split('T')[0]; // Extract date in YYYY-MM-DD format
            if (!acc[callDate]) {
            acc[callDate] = {
                totalCalls: 0,
                totalBillableCalls: 0,
                asr: 0,
                avgCallDuration: 0,
                totalCallDuration: 0,
                avgCallCost: 0,
                totalCallCost: 0,
            };
            }
            acc[callDate].totalCalls += 1;
            acc[callDate].totalBillableCalls += call.cost > 0 ? 1 : 0;
            acc[callDate].totalCallDuration += call.duration || 0;
            acc[callDate].totalCallCost += call.cost || 0;

            // Recalculate averages
            acc[callDate].asr = (acc[callDate].totalBillableCalls / acc[callDate].totalCalls)*100 || 0;
            acc[callDate].avgCallDuration = acc[callDate].totalCalls > 0 ? acc[callDate].totalCallDuration / acc[callDate].totalBillableCalls : 0;
            acc[callDate].avgCallCost = acc[callDate].totalBillableCalls > 0 ? acc[callDate].totalCallCost / acc[callDate].totalBillableCalls : 0;

            return acc;
        }, {});

        const usageArray = Object.keys(usage).map(date => ({
            date,
            ...usage[date],
        }));
        
        // Sort by date in descending order (most recent first)
        usageArray.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        // Apply pagination
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const totalItems = usageArray.length;
        const totalPages = Math.ceil(totalItems / limitNum);
        const skip = (pageNum - 1) * limitNum;
        
        const paginatedUsage = usageArray.slice(skip, skip + limitNum);
        
        return res.status(200).json({
            usage: paginatedUsage,
            pagination: {
                total: totalItems,
                page: pageNum,
                limit: limitNum,
                totalPages: totalPages,
                hasNextPage: pageNum < totalPages,
                hasPrevPage: pageNum > 1
            }
        });
    } catch (error) {
        return res.status(error.status || 500).json({ message: error.message || "Internal Server Error" });
    }
});

const getCallLogs = asyncHandler(async (req, res) => {
    try {
        // `req.body.email` used to be able to select a different user here. The
        // acting user now comes from the token only.
        let scope;
        try {
            scope = await resolveTenantScope(req);
        } catch (err) {
            return handleScopeError(err, res);
        }

        // Extract pagination and filter parameters
        const page = parseInt(req.body.page) || 1;
        const limit = parseInt(req.body.limit) || 10;
        const skip = (page - 1) * limit;

        // Always filtered by both agency and owning user.
        const filterQuery = scopedCallFilter(scope);

        // Status filter
        if (req.body.status && req.body.status !== 'all') {
            if (req.body.status === 'picked') {
                filterQuery.picked = true;
            } else if (req.body.status === 'not-picked') {
                filterQuery.picked = false;
            }
        }

        // Date range filter
        if (req.body.dateFrom || req.body.dateTo) {
            filterQuery.createdAt = {};
            if (req.body.dateFrom) {
                filterQuery.createdAt.$gte = new Date(req.body.dateFrom);
            }
            if (req.body.dateTo) {
                // Set to end of day for dateTo
                const endDate = new Date(req.body.dateTo);
                endDate.setHours(23, 59, 59, 999);
                filterQuery.createdAt.$lte = endDate;
            }
        }

        // Assistant ID filter
        if (req.body.assistantId && req.body.assistantId !== 'all') {
            filterQuery.assistantId = req.body.assistantId;
        }

        // Phone number search
        if (req.body.searchPhone && req.body.searchPhone.trim()) {
            filterQuery.customerNumber = {
                $regex: req.body.searchPhone.trim(),
                $options: 'i'
            };
        }

        // Get total count for pagination
        const totalCount = await Call.countDocuments(filterQuery);

        // Get paginated call logs
        const callLogs = await Call.find(filterQuery)
            .select('callId assistantId customerNumber duration createdAt updatedAt status endedReason picked')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        if (!callLogs || callLogs.length === 0) {
            return res.status(200).json({
                callLogs: [],
                totalCount: 0
            });
        }

        const formattedCallLogs = callLogs.map(log => ({
            id: log.callId,
            assistantId: log.assistantId,
            customerNumber: log.customerNumber,
            duration: log.duration,
            createdAt: log.createdAt,
            updatedAt: log.updatedAt,
            status: log.status,
            endedReason: log.endedReason,
            picked: log.picked,
        }));

        return res.status(200).json({
            callLogs: formattedCallLogs,
            totalCount: totalCount
        });
    } catch (error) {
        console.error("Error fetching call logs:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
});

const getcallDetails = asyncHandler(async (req, res) => {
    try {
        const { callId } = req.body;

        if (!callId) {
            return res.status(400).json({ message: "Call ID is required" });
        }

        let scope;
        try {
            scope = await resolveTenantScope(req);
        } catch (err) {
            return handleScopeError(err, res);
        }

        // Verify call belongs to target user and agency
        const callFilter = scopedCallFilter(scope, { callId });

        const callLead = await Call.findOne(callFilter);
        if (!callLead) {
            return res.status(404).json({ message: "Call not found or access denied" });
        }
        
        const result = {
            transcript: callLead.callSummary?.callStats?.transcript,
            summary: callLead.callSummary?.callStats?.summary,
            recordingUrl: callLead.callSummary?.callStats?.recordingUrl,
        }
        return res.status(200).json({
            transcript: result.transcript,
            summary: result.summary,
            recordingUrl: result.recordingUrl,
        });
    } catch (error) {
        console.error("Error fetching call details:", error);
        return res.status(500).json({ message: "Internal server error" });
    }
});

const getCallRecording = asyncHandler(async (req, res) => {
    try {
        const { callId } = req.params;

        if (!callId) {
            return res.status(400).json({ message: "Call ID is required" });
        }

        let scope;
        try {
            scope = await resolveTenantScope(req);
        } catch (err) {
            return handleScopeError(err, res);
        }

        // Verify call belongs to target user and agency
        const callFilter = scopedCallFilter(scope, { callId });

        const call = await Call.findOne(callFilter);
        if (!call) {
            return res.status(404).json({
                success: false,
                message: "Call not found or access denied"
            });
        }

        // Get agency to retrieve bolchoToken
        if (!call.agencyId) {
            return res.status(500).json({ 
                success: false,
                message: "Call does not have an associated agency" 
            });
        }
        const agency = await Agency.findById(call.agencyId);
        if (!agency || !agency.bolchoToken) {
            return res.status(500).json({ 
                success: false,
                message: "Bolcho token not found for this agency" 
            });
        }
        const bolchoToken = agency.bolchoToken;

        // Host comes from the provider so there is one place to change it.
        const bolchoApiUrl = `${BOLCHO_BASE_URL}/calls/${callId}/recording`;

        const response = await axios.get(bolchoApiUrl, {
            headers: {
                'Authorization': `Bearer ${bolchoToken}`,
                'Content-Type': 'application/json'
            }
        });

        // Extract recording_url from the response
        const recordingUrl = response.data?.recording_url;

        if (!recordingUrl) {
            return res.status(404).json({
                success: false,
                message: "Recording URL not found in response"
            });
        }

        return res.status(200).json({
            success: true,
            recording_url: recordingUrl
        });
    } catch (error) {
        console.error("Error fetching call recording:", error);

        if (error.response) {
            // The request was made and the server responded with a status code
            // that falls out of the range of 2xx
            return res.status(error.response.status).json({
                success: false,
                message: error.response.data?.message || "Failed to fetch recording from Bolcho API",
                error: error.response.data
            });
        } else if (error.request) {
            // The request was made but no response was received
            return res.status(503).json({
                success: false,
                message: "No response from Bolcho API"
            });
        } else {
            // Something happened in setting up the request that triggered an Error
            return res.status(500).json({
                success: false,
                message: error.message || "Internal server error"
            });
        }
    }
});

module.exports = {
    getCalls,
    getCallLogs,
    getcallDetails,
    getCallRecording,
    transcribeManualAudio,
    analyzeManualCall,
    saveManualCall
}
