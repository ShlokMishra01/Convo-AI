const mongoose = require('mongoose');

const connectDb = async () => {
  try {
    const uri = process.env.MONGODB_URI;

    if (!uri) {
      throw new Error(
        "MONGODB_URI is not set. Copy .env.example to .env and set MONGODB_URI " +
          "to your MongoDB connection string (e.g. mongodb://localhost:27017/bolchocrm)."
      );
    }

    const connect = await mongoose.connect(uri);

    console.log(
      "Connected to the database",
      // connect.connection.host,
      // connect.connection.name
    );
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
};

module.exports = connectDb;
