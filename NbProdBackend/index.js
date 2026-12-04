const express = require("express");
require("dotenv/config");
const dbConnection = require("./src/config/dbConnection.js");
const errorHandler = require("./src/middlewares/errorHandler.js");
const userRoutes = require("./src/routes/v1/userRoutes.js");
const vapiRoutes = require("./src/routes/v1/vapiRoutes.js");
const categoryRoutes = require("./src/routes/v1/categoryRoutes.js");
const leadRoutes = require("./src/routes/v1/leadRoutes.js");
const paymentsRoutes = require("./src/routes/v1/paymentRoutes.js");
const configurationRoutes = require("./src/routes/v1/configurationRoutes.js");
const callRoutes = require("./src/routes/v1/callRoutes.js");
const statisticsRoutes = require("./src/routes/v1/statisticsRoutes.js");
const fieldRoutes = require("./src/routes/v1/fieldRoutes.js");
const outcomeRoutes = require("./src/routes/v1/outcomeRoutes.js");
const zohoRoutes = require("./src/routes/v1/zohoRoutes.js");
const usageRoutes = require("./src/routes/v1/usageRoutes.js");
const communicationRoutes = require("./src/routes/v1/communicationRoutes.js");
const tjRoutes = require("./src/routes/v1/tjRoutes.js");
const superAdminRoutes = require("./src/routes/v1/superAdminRoutes.js");
const agencyRoutes = require("./src/routes/v1/agencyRoutes.js");
const partnerRoutes = require("./src/routes/v1/partnerRoutes.js");
const domainRoutes = require("./src/routes/v1/domainRoutes.js");
const integrationRoutes = require("./src/routes/v1/integrationRoutes.js");
const emailIntegrationRoutes = require("./src/routes/v1/emailIntegrationRoutes.js");
const whatsappIntegrationRoutes = require("./src/routes/v1/whatsappIntegrationRoutes.js");
const calendarIntegrationRoutes = require("./src/routes/v1/calendarIntegrationRoutes.js");
const calendarTemplateRoutes = require("./src/routes/v1/calendarTemplateRoutes.js");
const workflowRoutes = require("./src/routes/v1/workflowRoutes.js");
const mediaRoutes = require("./src/routes/v1/mediaRoutes.js");
const hubspotLeadSourceRoutes = require("./src/routes/v1/hubspotLeadSourceRoutes.js");
const facebookLeadSourceRoutes = require("./src/routes/v1/facebookLeadSourceRoutes.js");
const webhookLeadSourceRoutes = require("./src/routes/v1/webhookLeadSourceRoutes.js");
const leadSourceCatalogRoutes = require("./src/routes/v1/leadSourceCatalogRoutes.js");
const testWebhookReceiverRoutes = require("./src/routes/v1/testWebhookReceiverRoutes.js");
const conversationAgentRoutes = require("./src/routes/v1/conversationAgentRoutes.js");

const {
  initializeQueueProcessor,
  agenda,
} = require("./src/services/queueService.js");
// Note: setAgendaInstance removed - workflow service doesn't need agenda instance
const cors = require("cors");
const corsOptions = require("./src/config/corsOptions.js");
const cookieParser = require("cookie-parser");
// ...
const bodyParser = require("body-parser");
const path = require("path");
const mongoose = require("mongoose");
const { cleanupExpiredConversations } = require("./src/services/conversationAgentService.js");
const { cleanupAbandonedUploads } = require("./src/services/audioUploadService.js");

dbConnection();

const app = express();

// Middleware
app.use(cors(corsOptions));

// Capture raw body for Facebook webhook HMAC validation BEFORE express.json() parses it.
// express.json()'s verify callback stores the raw Buffer on req.rawBody for that route only.
app.use(
  "/api/lead-sources/facebook/webhook",
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Capture raw body for custom webhook HMAC validation
app.use(
  "/api/lead-sources/webhook/ingest",
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.use(express.json({ limit: "1mb" }));
// bodyParser.urlencoded is separate (form submissions); bodyParser.json() is redundant with express.json() and removed.
app.use(bodyParser.urlencoded({ extended: true }));
app.use(cookieParser());

// Serve static files from assets directory
app.use("/assets", express.static(path.join(__dirname, "src", "assets")));
// Serve uploaded media files
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Routes
app.use("/auth", userRoutes);

app.use("/vola-ai", vapiRoutes);

app.use("/configurations", configurationRoutes);
app.use("/category", categoryRoutes);
app.use("/lead", leadRoutes);
app.use("/payments", paymentsRoutes);
app.use("/calls", callRoutes);
app.use("/api/fields", fieldRoutes);
app.use("/api/outcomes", outcomeRoutes);
app.use("/api/field-schema", require("./src/routes/v1/fieldSchemaRoutes.js"));
app.use("/api/structured-data-schema", require("./src/routes/v1/structuredDataSchemaRoutes.js"));
app.use("/api/calendar-templates", calendarTemplateRoutes);
app.use("/api/lists", require("./src/routes/v1/listRoutes.js"));

app.use("/v1", tjRoutes);

app.use("/zoho", zohoRoutes);
app.use("/communication", communicationRoutes);

app.use("/statistics", statisticsRoutes);
app.use("/usage", usageRoutes);
app.use("/api/dashboard", require("./src/routes/v1/dashboardRoutes.js"));

// Super admin and agency routes
app.use("/super-admin", superAdminRoutes);
app.use("/api/agency", agencyRoutes);
app.use("/api/partner", partnerRoutes);
app.use("/api/domain", domainRoutes);

// Integration and workflow routes
// Mount calendar first so OAuth callback (no token) is not blocked by integrationRoutes tokenHandler
app.use("/api/integrations/calendar", calendarIntegrationRoutes); // Calendar (Google, Cal.com)
app.use("/api/integrations", integrationRoutes); // Shared integration routes (connect, sync, etc.)
app.use("/api/integrations/email", emailIntegrationRoutes); // Email-specific routes
app.use("/api/integrations/whatsapp", whatsappIntegrationRoutes); // WhatsApp-specific routes
app.use("/api/lead-sources/hubspot", hubspotLeadSourceRoutes); // HubSpot lead source (OAuth callback is unprotected)
app.use("/api/lead-sources/facebook", facebookLeadSourceRoutes); // Facebook Lead Ads (webhook + OAuth callback are unprotected)
app.use("/api/lead-sources/webhook", webhookLeadSourceRoutes); // Custom webhook endpoints (ingest is unprotected)
// Catalogue: which providers this deployment has credentials for.
app.use("/api/lead-sources/catalog", leadSourceCatalogRoutes);
app.use("/api/workflows", workflowRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/conversations", conversationAgentRoutes);
app.use("/api/integrations/google-meet", require("./src/routes/v1/googleMeetRoutes.js"));

// Test webhook receiver — dev only, no auth required
app.use("/api/test-webhook-receiver", testWebhookReceiverRoutes);

app.get("/", async (req, res) => {
  res.json({ message: "Server is running" });
});

app.get("/api/health", (_req, res) => {
  const databaseReady = mongoose.connection.readyState === 1;
  res.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? "ok" : "not_ready",
    service: "conversation-agent-api",
    database: databaseReady ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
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
    await mongoose.connection.db.collection("Queue").updateMany(
      { lockedAt: { $exists: true } },
      {
        $set: {
          lockedAt: null,
          lastRunAt: null,
          lastFinishedAt: null,
        },
      }
    );
    console.log("Cleaned up any stuck jobs from previous instance");
  } catch (error) {
    console.error("Error during database initialization:", error);
    process.exit(1);
  }

  const server = app
    .listen(port, "0.0.0.0", () => {
      console.log(`Server running on port ${port}`);
      // Initialize queue processor after server starts
      initializeQueueProcessor()
        .then(() => {
          console.log("Queue processor initialized successfully");
        })
        .catch((err) => {
          console.error("Failed to initialize queue processor:", err);
        });
      const retentionTimer = setInterval(() => {
        cleanupExpiredConversations().catch((err) => console.error("Conversation retention cleanup failed:", err.message));
        cleanupAbandonedUploads().catch((err) => console.error("Abandoned upload cleanup failed:", err.message));
      }, 24 * 60 * 60 * 1000);
      retentionTimer.unref();
      cleanupExpiredConversations().catch((err) => console.error("Conversation retention cleanup failed:", err.message));
      cleanupAbandonedUploads().catch((err) => console.error("Abandoned upload cleanup failed:", err.message));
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
