const mongoose = require('mongoose'); 
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
require('dotenv/config');
const User = require('./src/models/userModel');
const Category = require('./src/models/categoryModel');
const Call = require('./src/models/callsModel');

const connectDb = async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');
}

connectDb();

const s3Client = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
})

const assistantIds = []


const path = `recordings/${user._id}/${category.assistantId}/${call.callId}.wav`;


const putObjectCommand = new PutObjectCommand({
    Bucket: process.env.AWS_BUCKET_NAME,
    Key: 'test.txt',
    Body: 'Hello, world!',
})
