const constants = require("../constants.js");
const errorHandler = (err, req, res, next) => {
  const statusCode = res.statusCode ? res.statusCode : 500;
  switch (statusCode) {
    case constants.VALIDATION_ERROR:
      res.json({
        title: "Validation Failed",
        message: err.message,
        stackTrace: err.stack,
      });
      break;
    case constants.NOT_FOUND:
      res.json({
        title: "Not Found",
        message: err.message,
        stackTrace: err.stack,
      });
      break;
    case constants.UNAUTHORIZED:
      res.json({
        title: "Person Unauthorized",
        message: err.message,
        stackTrace: err.stack,
      });
      break;
    case constants.FORBIDDEN:
      res.json({
        title: "Forbidden",
        message: err.message,
        stackTrace: err.stack,
      });
      break;
    case constants.SERVER_ERROR:
      res.json({
        title: "Server Error",
        message: err.message,
        stackTrace: err.stack,
      });
      break;
      
    default:
      console.error("Unhandled error:", err);
      console.error("Error stack:", err.stack);
      // Send error response even in default case
      res.status(statusCode || 500).json({
        success: false,
        title: "Server Error",
        message: err.message || "An unexpected error occurred",
        ...(process.env.NODE_ENV === 'development' && { stackTrace: err.stack }),
      });
      break;
  }
};

module.exports = errorHandler;
