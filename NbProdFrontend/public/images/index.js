const express = require("express");
require("dotenv/config");
const dbConnection = require("./src/config/dbConnection.js");
const errorHandler = require("./src/middlewares/errorHandler.js");
const userRoutes = require("./src/routes/userRoutes.js");
const vapiRoutes = require("./src/routes/vapiRoutes.js");
const apiRoutes = require("./src/routes/apiRoutes.js");
const categoryRoutes = require("./src/routes/categoryRoutes.js");
const configurationRoutes = require("./src/routes/configurationRoutes.js");
const leadRoutes = require("./src/routes/leadRoutes.js");
const callRoutes = require("./src/routes/callRoutes.js");
const zohoRoutes = require("./src/routes/zohoRoutes.js");
const hubspotRoutes = require("./src/routes/hubspotRoutes.js");
const usageRoutes = require("./src/routes/usageRoutes.js"); 
const communicationRoutes = require("./src/routes/communicationRoutes.js");
const tjRoutes = require("./src/routes/tjRoutes.js");

const { initializeQueueProcessor, agenda } = require("./src/services/queueService.js");
const cors = require("cors");
const corsOptions = require("./src/config/corsOptions.js");
const cookieParser = require("cookie-parser");
// ...
const bodyParser = require("body-parser");
const path = require("path");
const mongoose = require("mongoose");

dbConnection();

const app = express();

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());


// Routes
app.use("/auth", userRoutes);
app.use("/vola-ai", vapiRoutes);
app.use("/api", apiRoutes);
app.use("/category", categoryRoutes);
app.use("/configurations", configurationRoutes);
app.use("/lead", leadRoutes)
app.use("/calls", callRoutes);
app.use('/zoho', zohoRoutes);
app.use("/hubspot", hubspotRoutes);
app.use("/communication", communicationRoutes);
app.use("/v1", tjRoutes);
app.use("/usage", usageRoutes);


app.get("/", async(req, res) => {
  res.json({ message: "Server is running" });
});

app.use(errorHandler);

// Error handling
process.on("unhandledRejection", (reason, promise) => {
  console.log("Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (error) => {
  console.log("Uncaught Exception:", error);
});

// Modified server startup
const startServer = async () => {
  const port = process.env.PORT || 3500;

  try {
    // Wait for database connection to be ready
    await mongoose.connection.asPromise();
    
    // Clean up any stuck jobs from previous server instance
    await mongoose.connection.db.collection('Queue').updateMany(
      { lockedAt: { $exists: true } },
      { 
        $set: { 
          lockedAt: null,
          lastRunAt: null,
          lastFinishedAt: null
        }
      }
    );
    console.log('Cleaned up any stuck jobs from previous instance');
  } catch (error) {
    console.error('Error during database initialization:', error);
    process.exit(1);
  }

  const server = app
    .listen(port,'0.0.0.0', () => {
      console.log(`Server running on port ${port}`);
      // Initialize queue processor after server starts
      initializeQueueProcessor().catch(err => {
        console.error('Failed to initialize queue processor:', err);
      });
    })
    .on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        console.log(`Port ${port} is busy, trying ${port + 1}`);
        server.close();
        app.listen(port + 1);
      } else {
        console.error("Server error:", err);
      }
    });
};

// Graceful shutdown
// const gracefulShutdown = async () => {
//   console.log('Received shutdown signal');
  
//   try {
//     // Stop accepting new jobs
//     await agenda.stop();
    
//     // Reset any stuck jobs back to pending state
//     if (mongoose.connection.readyState === 1) { // Check if connection is open
//       await mongoose.connection.db.collection('Queue').updateMany(
//         { lockedAt: { $exists: true } },
//         { 
//           $set: { 
//             lockedAt: null,
//             lastRunAt: null,
//             lastFinishedAt: null
//           }
//         }
//       );
//     }
    
//     // Close MongoDB connection
//     await mongoose.connection.close();
    
//     console.log('Graceful shutdown completed');
//     process.exit(0);
//   } catch (error) {
//     console.error('Error during graceful shutdown:', error);
//     process.exit(1);
//   }
// };

// process.on('SIGTERM', gracefulShutdown);
// process.on('SIGINT', gracefulShutdown);

startServer();

module.exports = app;
