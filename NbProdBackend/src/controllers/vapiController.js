const asyncHandler = require("express-async-handler");
const User = require("../models/userModel");
const { VapiClient } = require("@vapi-ai/server-sdk");
const Category = require("../models/categoryModel");

const getAssistants = asyncHandler(async (req, res) => {
  const { email: tokenEmail, role } = req.body.user;

  const email = req.body.email || tokenEmail; // Default to the logged-in user's email
  // If the user is an admin, they can specify a different email
  if (role !== "admin" && email !== tokenEmail) {
    return res.status(403).json({ message: "Access denied" });
  }
  const userFound = await User.findOne({ email });
  if (!userFound) {
    return res.status(404).json({ message: "User not found" });
  }
  const categories = await Category.find({ ownerEmail: userFound._id })
    .select("assistantId assistantName")
    .exec();
  if (!categories) {
    return res.status(404).json({ message: "Voice agent not found" });
  }
  const assistants = categories.map((category) => {
    return {
      assistantId: category.assistantId,
    };
  });
  if (assistants.length === 0) {
    return res.status(404).json({ message: "No assistants found" });
  }
  if (userFound) {
    try {
      const client = new VapiClient({ token: process.env.VOLA_TOKEN }); // Using environment variable for token
      const response = await client.assistants.list();
      let assistantsData = response.map((assistant) => {
        return {
          id: assistant.id,
          name: assistant.name,
        };
      });
      assistantsData = assistantsData.filter((assistant) => {
        return assistants.some((cat) => cat.assistantId === assistant.id);
      });
      // console.log("Assistants data:", assistantsData);
      res.status(200).json({
        response: assistantsData,
      });
    } catch (error) {
      console.error("Error fetching assistants:", error);
      res.status(500).json({ message: "Internal Server Error" });
    }
  } else {
    res.status(404).json({ message: "User not found" });
  }
});

module.exports = { getAssistants };
