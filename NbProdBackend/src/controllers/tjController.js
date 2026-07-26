const asyncHandler = require("express-async-handler");
const User = require("../models/userModel.js"); 
const Lead = require("../models/leadModel.js"); 
const Category = require("../models/categoryModel.js");
const Call = require("../models/callsModel.js");
const { addLeadToQueue } = require("../services/queueService.js");

const addLead = asyncHandler(async (req, res) => {
    const Authorization = req.headers.authorization || req.headers.Authorization;
    const userEmail = req.headers.useremail || req.headers.userEmail;
    const token = Authorization?.split(" ")[1];
    if (!token) {
        return res.status(401).json({ message: "Token is required" });
    }
    // console.log(userEmail)
    const user = await User.findOne({ email: userEmail });
    // console.log(user)
    if (!user) {
        return res.status(404).json({ message: "User not found" });
    }
    if(token !== user.volaToken) {
        return res.status(401).json({ message: "Invalid Authorization token" });
    }

    const { leadId, fullName, email, phone, city = null, country = null, leadSource, assistantId, productName = null, productId=null } = req.body;
    try {
        const cat = await Category.findOne({ ownerEmail: user._id, assistantId });
        if (!cat) {
            return res.status(404).json({ message: "Voice agent not found" });
        }  
        const lead = await Lead.findOne({ user, leadId });
        if(lead) {
            return res.status(409).json({ message: "Lead already exists" });
        }
        const firstName = fullName.split(" ")[0];
        const lastName = fullName.split(" ").slice(1).join(" ")??null;
        const newLead = new Lead({
            leadId,
            user: user._id,
            agencyId: user.agencyId || null,
            firstName,
            lastName,
            email,
            phone,
            city,
            country,
            leadSource,
            category: cat._id,
            assistantId,
            productName,
            productId,
        });
        if (user.dndListedNumbers.some(dnd => dnd.phoneNumber === phone)) {
            newLead.isDnd = true;  
        }
        const response = await newLead.save();

        await addLeadToQueue(response._id, newLead.user, newLead.category);
        
        return res.status(201).json({
            success: true,
            lead_id: response._id,
            message: "Lead added successfully"
        });
    } catch (error) {
        return res.status(error.status || 500).json({ message: error.message || "Internal Server Error" });
    }
})

// const getCallLogs = asyncHandler(async (req, res) => {
//     try {
//         const { email: tokenEmail, role } = req.body.user;
         
//         const email = req.body.email || tokenEmail; 
//         // If the user is an admin, they can specify a different email
//         if (role !== 'admin' && email !== tokenEmail) {
//             return res.status(403).json({ message: "Access denied" });
//         }
         
//         const userFound = await User.findOne({ email: email });
         
//         if (!userFound) {
//             res.status(404);
//             throw new Error("User not found");
//         }

//         // Extract pagination and filter parameters
//         const page = parseInt(req.body.page) || 1;
//         const limit = parseInt(req.body.limit) || 10;
//         const skip = (page - 1) * limit;

//         // Build filter query
//         const filterQuery = { userId: userFound._id };

//         // Status filter
//         if (req.body.status && req.body.status !== 'all') {
//             if (req.body.status === 'picked') {
//                 filterQuery.picked = true;
//             } else if (req.body.status === 'not-picked') {
//                 filterQuery.picked = false;
//             }
//         }

//         // Date range filter
//         if (req.body.dateFrom || req.body.dateTo) {
//             filterQuery.createdAt = {};
//             if (req.body.dateFrom) {
//                 filterQuery.createdAt.$gte = new Date(req.body.dateFrom);
//             }
//             if (req.body.dateTo) {
//                 // Set to end of day for dateTo
//                 const endDate = new Date(req.body.dateTo);
//                 endDate.setHours(23, 59, 59, 999);
//                 filterQuery.createdAt.$lte = endDate;
//             }
//         }

//         // Assistant ID filter
//         if (req.body.assistantId && req.body.assistantId !== 'all') {
//             filterQuery.assistantId = req.body.assistantId;
//         }

//         // Phone number search
//         if (req.body.searchPhone && req.body.searchPhone.trim()) {
//             filterQuery.customerNumber = {
//                 $regex: req.body.searchPhone.trim(),
//                 $options: 'i'
//             };
//         }

//         // Get total count for pagination
//         const totalCount = await Call.countDocuments(filterQuery);

//         // Get paginated call logs
//         const callLogs = await Call.find(filterQuery)
//             .select('callId assistantId customerNumber duration createdAt updatedAt status endedReason picked')
//             .sort({ createdAt: -1 })
//             .skip(skip)
//             .limit(limit)
//             .lean();

//         if (!callLogs || callLogs.length === 0) {
//             return res.status(200).json({
//                 callLogs: [],
//                 totalCount: 0
//             });
//         }

//         const formattedCallLogs = callLogs.map(log => ({
//             id: log.callId,
//             assistantId: log.assistantId,
//             customerNumber: log.customerNumber,
//             duration: log.duration,
//             createdAt: log.createdAt,
//             updatedAt: log.updatedAt,
//             status: log.status,
//             endedReason: log.endedReason,
//             picked: log.picked,
//         }));

//         return res.status(200).json({
//             callLogs: formattedCallLogs,
//             totalCount: totalCount
//         });
//     } catch (error) {
//         console.error("Error fetching call logs:", error);
//         return res.status(500).json({ message: "Internal server error" });
//     }
// });
 
// const getcallDetails = asyncHandler(async (req, res) => {
//     try {
//         const { callId } = req.body;
//         const callLead = await Call.findOne({ callId: callId });
//         if (!callLead) {
//             return res.status(404).json({ message: "Call not found" });
//         }
//         const result = {
//             transcript: callLead.callSummary.callStats.transcript,
//             summary: callLead.callSummary.callStats.summary,
//             recordingUrl: callLead.callSummary.callStats.recordingUrl,
//         }
//         return res.status(200).json({
//             transcript: result.transcript,
//             summary: result.summary,
//             recordingUrl: result.recordingUrl,
//         });
//     } catch (error) {
//         console.error("Error fetching call details:", error);
//         return res.status(500).json({ message: "Internal server error" });
//     }
// });

module.exports = {
    addLead,
    // getCallLogs,
    // getcallDetails
}