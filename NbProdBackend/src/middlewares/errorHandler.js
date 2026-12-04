const multer = require("multer");

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  let statusCode = Number(err.status || err.statusCode);
  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
    statusCode = res.statusCode >= 400 ? res.statusCode : 500;
  }
  if (err instanceof multer.MulterError) {
    statusCode = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
  } else if (err.name === "ValidationError" || err.name === "CastError") {
    statusCode = 400;
  } else if (err.code === 11000) {
    statusCode = 409;
  }

  const message = statusCode >= 500
    ? "The server could not complete this request. The operation has been logged for diagnosis."
    : String(err.message || "The request could not be processed").slice(0, 1000);
  if (statusCode >= 500) console.error(`[http] ${req.method} ${req.originalUrl} failed:`, err.message);
  res.status(statusCode).json({ success: false, title: statusCode >= 500 ? "Server Error" : "Request Failed", message });
};

module.exports = errorHandler;
