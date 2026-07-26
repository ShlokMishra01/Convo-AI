const express = require("express");
const Broadcast = require("../models/broadcastModel");
const asyncHandler = require("express-async-handler");
const { VapiClient } = require("@vapi-ai/server-sdk");
const User = require("../models/userModel.js");
const Category = require("../models/categoryModel.js");
const { formatToE164 } = require("../utils/phoneFormatter");

const createBroadcast = asyncHandler(async (req, res) => {
  const {
    broadcastName,
    scheduled,
    startTime,
    numbers,
    data,
    assistantId,
    assistantName,
  } = req.body;
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const allowedBroadcastNumbers = data
    .filter((contact) => contact.AllowBroadcast === "true")
    .map((contact) => contact.Phone)
    .slice(0, 10); // Limit to only 10 numbers

  // Validate input fields
  //   if (!broadcastName || !scheduled || !numbers) {
  //     res.status(400);
  //     throw new Error("All fields are mandatory");
  //   }

  const userFound = await User.findOne({ email }); // Changed to search by email instead of tokenEmail

  if (!userFound) {
    res.status(404);
    throw new Error("User not found");
  }

  const token = process.env.VOLA_TOKEN;
  const client = new VapiClient({ token: token });
  const response = await client.phoneNumbers.list();
  const number = response.find((item) => item.provider === "twilio");
  const phoneNumberId = number.id;
  let startingTime;
  if (scheduled == false) {
    startingTime = new Date();
  } else {
    startingTime = new Date(startTime);
  }
  // Create the broadcast
  const broadcast = await Broadcast.create({
    broadcastName,
    scheduled,
    startTime: startingTime,
    phoneNumbers: numbers,
    ownerEmail: userFound.email,
    assistant: {
      name: assistantName,
      assistantId: assistantId,
    },
  });

  // Handle multiple calls and store call IDs
  const callDetails = await handleMultipleCalls(
    client,
    phoneNumberId,
    allowedBroadcastNumbers,
    assistantId
  );

  // Update the broadcast with call IDs
  broadcast.callDetails = callDetails;
  await broadcast.save();

  res.status(201).json(broadcast);
});

const handleMultipleCalls = async (
  client,
  phoneNumberId,
  phoneNumbers,
  assistantId
) => {
  const callDetails = []; // Array to store call details

  for (const number of phoneNumbers) {
    const callDetail = {
      number: number,
      callId: "",
      successful: true,
      reason: "",
    };

    try {
      const response = await client.calls.create({
        assistantId: assistantId, // Ensure selectedAssistant is defined in your context
        phoneNumberId: phoneNumberId,
        customer: {
          number: formatToE164(number), // Format to E.164 format
        },
      });

      callDetail.callId = response.id; // Store the call ID
    } catch (error) {
      console.error(`Error initiating call for number ${number}:`, error);
      callDetail.successful = false; // Mark as unsuccessful

      callDetail.reason = error || "Unknown error"; // Store the error message
    }

    callDetails.push(callDetail); // Store the call detail object
  }

  return callDetails; // Return the array of call details
};

const checkUniqueBroadcastName = asyncHandler(async (req, res) => {
  const { broadcastName } = req.body;
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const userFound = await User.findOne({ email });
  if (!userFound) {
    return res.status(404).json({ message: "You are not authorized" });
  }

  const broadCastFound = await Broadcast.findOne({ broadcastName });

  if (!broadCastFound) {
    return res.status(200).json({ message: "Valid Broadcast Name" });
  } else {
    return res.status(204).json({ message: "Broadcast name already taken" });
  }
});
const getBroadcasts = asyncHandler(async (req, res) => {
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const responses = await Broadcast.find({ ownerEmail: email }); // Changed to find all broadcasts

  if (responses.length === 0) {
    return res.status(404).json({ message: "No broadcasts found" });
  }

  res.status(200).json({
    response: responses, // Changed to return an array of responses
  });
});

const createOneCall = asyncHandler(async (req, res) => {
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const { assistantId, phoneNumber } = req.body;
  const userFound = await User.findOne({ email: email });

  if (!userFound) {
    res.status(404);
    throw new Error("User not found");
  }

  const token = process.env.VOLA_TOKEN;
  const client = new VapiClient({ token: token });
  const response = await client.phoneNumbers.list();
  const number = response.find((item) => item.provider === "twilio");
  const phoneNumberId = number.id;
  try {
    const response = await client.calls.create({
      assistantId: assistantId,
      phoneNumberId: phoneNumberId,
      customer: {
        number: formatToE164(phoneNumber), // Format to E.164 format
      },
    });
    res.status(200).json({ message: "Call created successfully" });
    console.log("Call initiated successfully for number:", number, response);
  } catch (error) {
    console.error(`Error initiating call for number ${number}:`, error);
    res
      .status(500)
      .json({ message: "Failed to initiate call", error: error.message });
  }
});

const getCallLogs = asyncHandler(async (req, res) => {
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const userFound = await User.findOne({ email: email });

  if (!userFound) {
    res.status(404);
    throw new Error("User not found");
  }
  const categories = await Category.find({ ownerEmail: userFound._id })
    .select("assistantId assistantName")
    .exec();
  if (!categories) {
    return res.status(200).json({ message: "Voice agent not found" });
  }
  // console.log(categories)
  const client = new VapiClient({ token: process.env.VOLA_TOKEN });
  try {
    let callLogs = [];
    for (const category of categories) {
      if (category.assistantId) {
        try {
          const calls = await client.calls.list({
            assistantId: category.assistantId,
            limit: 999,
          });
          for (log of calls) {
            if (log.assistantId) {
              try {
                log.assistant = name.name || "";
              } catch (error) {
                log.assistant = "";
              }
            } else {
              log.assistant = "";
            }
          }

          callLogs = [...callLogs, ...calls];
        } catch (error) {}
      }
    }
    res.status(200).json(callLogs);
  } catch (error) {
    console.error("Error fetching call logs:", error);
    res
      .status(500)
      .json({ message: "Failed to fetch call logs", error: error.message });
  }
});

const getAnalytics = asyncHandler(async (req, res) => {
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const { period } = req.body;
  const userFound = await User.findOne({ email: email });

  if (!userFound) {
    res.status(404);
    throw new Error("User not found");
  }

  const token = process.env.VOLA_TOKEN;
  const client = new VapiClient({ token: token });

  // Calculate start and end dates based on the period
  let startDate, endDate;
  const today = new Date();

  if (period === "week") {
    endDate = today.toISOString();
    startDate = new Date(today);
    startDate.setDate(today.getDate() - 7);
  } else if (period === "day") {
    startDate = today.toISOString();
    endDate = today.toISOString();
  } else if (period === "month") {
    endDate = today.toISOString();
    startDate = new Date(today);
    startDate.setMonth(today.getMonth() - 1);
  }

  try {
    const analytics = await client.analytics.get({
      queries: [
        {
          name: "LLM, STT, TTS, VAPI Costs",
          table: "call",
          operations: [
            {
              operation: "sum",
              column: "costBreakdown.llm",
            },
            {
              operation: "sum",
              column: "costBreakdown.stt",
            },
            {
              operation: "sum",
              column: "costBreakdown.tts",
            },
            {
              operation: "sum",
              column: "costBreakdown.vapi",
            },
          ],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Total Call Duration",
          table: "call",
          operations: [
            {
              operation: "sum",
              column: "duration",
            },
          ],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Average Call Cost",
          table: "call",
          operations: [
            {
              operation: "avg",
              column: "cost",
            },
          ],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Number of Calls by Type",
          table: "call",
          operations: [
            {
              operation: "count",
              column: "id",
            },
          ],
          groupBy: ["type"],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Number of Failed Calls",
          table: "call",
          operations: [
            {
              operation: "count",
              column: "id",
            },
          ],
          groupBy: ["endedReason"],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Number of Calls by Assistant",
          table: "call",
          operations: [
            {
              operation: "count",
              column: "id",
            },
          ],
          groupBy: ["assistantId"],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Average Call Duration by Assistant",
          table: "call",
          operations: [
            {
              operation: "avg",
              column: "duration",
            },
          ],
          groupBy: ["assistantId"],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Total Minutes",
          table: "call",
          operations: [
            {
              operation: "sum",
              column: "duration",
            },
          ],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
        {
          name: "Total Spent",
          table: "call",
          operations: [
            {
              operation: "sum",
              column: "cost",
            },
          ],
          timeRange: {
            start: startDate,
            end: endDate,
            step: "day",
            timezone: "Asia/Calcutta",
          },
        },
      ],
    });
    res.status(200).json(analytics);
  } catch (error) {
    console.error("Error fetching analytics:", error);
    res
      .status(500)
      .json({ message: "Failed to fetch analytics", error: error.message });
  }
});

const getCallAnalytics = asyncHandler(async (req, res) => {
  const { callId } = req.body;
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }

  const { period } = req.body;
  const userFound = await User.findOne({ email: email });

  if (!userFound) {
    res.status(404);
    throw new Error("User not found");
  }

  const token = process.env.VOLA_TOKEN;
  const client = new VapiClient({ token: token });
  try {
    const callDetails = await client.calls.get(callId);
    res.status(200).json(callDetails);
  } catch (err) {
    console.error("Error fetching call analytics:", err);
  }

  // try {
  //   const analytics = await client.analytics.get({
  //       "queries": [
  //           {
  //               "name": "LLM, STT, TTS, VAPI Costs",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "sum",
  //                       "column": "costBreakdown.llm"
  //                   },
  //                   {
  //                       "operation": "sum",
  //                       "column": "costBreakdown.stt"
  //                   },
  //                   {
  //                       "operation": "sum",
  //                       "column": "costBreakdown.tts"
  //                   },
  //                   {
  //                       "operation": "sum",
  //                       "column": "costBreakdown.vapi"
  //                   }
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Total Call Duration",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "sum",
  //                       "column": "duration"
  //                   }
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Average Call Cost",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "avg",
  //                       "column": "cost"
  //                   }
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Number of Calls by Type",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "count",
  //                       "column": "id"
  //                   }
  //               ],
  //               "groupBy": [
  //                   "type"
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Number of Failed Calls",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "count",
  //                       "column": "id"
  //                   }
  //               ],
  //               "groupBy": [
  //                   "endedReason"
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Number of Calls by Assistant",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "count",
  //                       "column": "id"
  //                   }
  //               ],
  //               "groupBy": [
  //                   "assistantId"
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Average Call Duration by Assistant",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "avg",
  //                       "column": "duration"
  //                   }
  //               ],
  //               "groupBy": [
  //                   "assistantId"
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Total Minutes",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "sum",
  //                       "column": "duration"
  //                   }
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           },
  //           {
  //               "name": "Total Spent",
  //               "table": "call",
  //               "operations": [
  //                   {
  //                       "operation": "sum",
  //                       "column": "cost"
  //                   }
  //               ],
  //               "timeRange": {
  //                   "start": startDate,
  //                   "end": endDate,
  //                   "step": "day",
  //                   "timezone": "Asia/Calcutta"
  //               }
  //           }
  //       ]

  //   });
  //   console.log('Analytics data:', analytics);
  //   res.status(200).json(analytics);
  // } catch (error) {
  //   console.error('Error fetching analytics:', error);
  //   res.status(500).json({ message: 'Failed to fetch analytics', error: error.message });
  // }
});

module.exports = {
  createBroadcast,
  checkUniqueBroadcastName,
  getBroadcasts,
  createOneCall,
  getCallLogs,
  getAnalytics,
  getCallAnalytics,
};
