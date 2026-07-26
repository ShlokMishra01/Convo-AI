const asyncHandler = require('express-async-handler');
const {google} = require('googleapis');
const crypto = require('crypto');
const url = require('url');

const User = require('../models/userModel'); // Assuming you have a User model defined
const Google = require('../models/googleModel'); // Assuming you have a Google model defined
// const express = require('express');
// const session = require('express-session');


const initiateAuth = asyncHandler(async (req, res) => {
    const { email: tokenEmail } = req.body.user;
    const user = await User.findOne({ email: tokenEmail });
    if (!user) {
        return res.status(404).json({ error: 'User not found' });
    }
    const googleCredentials = await Google.findOne({ user: user._id });
    if (googleCredentials) {
        // Check if token is expired
        if (googleCredentials.expires_in < Date.now()) {
            try {
                // Refresh token
                const oauth2Client = new google.auth.OAuth2(
                    process.env.GOOGLE_CLIENT_ID,
                    process.env.GOOGLE_CLIENT_SECRET,
                    process.env.GOOGLE_REDIRECT_URL
                );
                oauth2Client.setCredentials({
                    refresh_token: googleCredentials.refresh_token,
                });
                const { credentials } = await oauth2Client.refreshAccessToken();
                googleCredentials.access_token = credentials.access_token;
                googleCredentials.refresh_token = credentials.refresh_token;
                googleCredentials.expires_in = Date.now() + (credentials.expiry_date - Date.now());
                await googleCredentials.save();
            } catch (error) {
                console.error('Error refreshing token:', error);
                return res.status(500).json({ error: 'Failed to refresh token' });
            }
        }
        return res.status(200).json({ message: 'Already authenticated' });
    }
    
    const scopes = [
        'https://www.googleapis.com/auth/gmail.modify',
        'https://www.googleapis.com/auth/meetings.space.created',
        'https://www.googleapis.com/auth/gmail.send',
        'https://www.googleapis.com/auth/gmail.compose',
    ]
    try {
        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URL
        );
    
        const state = crypto.randomBytes(32).toString('hex');
        const authorizationUrl = oauth2Client.generateAuthUrl({
            // 'online' (default) or 'offline' (gets refresh_token)
            access_type: 'offline',
            prompt: 'consent',
            include_granted_scopes: true,
            scope: scopes,
            state: state
        });
        return res.status(200).json({
            message: 'Redirect to Google for authentication',
            authUrl: authorizationUrl,
        });
    }
    catch (error) {
        console.error('Error initiating authentication:', error);
        res.status(500).json({ error: 'Failed to initiate authentication' });
    }
})

const handleCallback = asyncHandler(async (req, res) => {
    const { code } = req.body;
    const { email: tokenEmail } = req.body.user;
    try {
        const user = await User.findOne({ email: tokenEmail });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URL
        );

        const { tokens } = await oauth2Client.getToken(code);
        console.log('Tokens received:', tokens);
        
        // Store the tokens in the database
        await Google.findOneAndUpdate(
            { user: user._id },
            {
                access_token: tokens.access_token,
                refresh_token: tokens.refresh_token,
                expires_in: Date.now() + (tokens.expiry_date - Date.now()),
            },
            { upsert: true, new: true }
        );

        res.status(200).json({ 
            message: 'Successfully authenticated with Google',
            
        });
    } catch (error) {
        console.error('Error handling callback:', error);
        res.status(500).json({ error: 'Failed to handle authentication callback' });
    }
});

const sendEmail = asyncHandler(async (req, res) => {
    const { email, subject, message } = req.body;
    const { email: tokenEmail } = req.body.user;
    try {
        // Find user and their Google credentials
        const user = await User.findOne({ email: tokenEmail });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const googleCredentials = await Google.findOne({ user: user._id });
        if (!googleCredentials) {
            return res.status(401).json({ error: 'Google credentials not found. Please authenticate first.' });
        }

        // Create OAuth2 client and set credentials
        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URL
        );

        oauth2Client.setCredentials({
            access_token: googleCredentials.access_token,
            refresh_token: googleCredentials.refresh_token,
            expiry_date: googleCredentials.expires_in
        });

        // Create Gmail API client
        const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

        // Create email message
        const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString('base64')}?=`;
        const messageParts = [
            `From: ${tokenEmail}`,
            `To: ${email}`,
            'Content-Type: text/html; charset=utf-8',
            'MIME-Version: 1.0',
            `Subject: ${utf8Subject}`,
            '',
            message
        ];
        const messageString = messageParts.join('\n');
        const encodedMessage = Buffer.from(messageString)
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

        // Send email
        const response = await gmail.users.messages.send({
            userId: 'me',
            requestBody: {
                raw: encodedMessage
            }
        });

        res.status(200).json({
            message: 'Email sent successfully',
            messageId: response.data.id
        });
    } catch (error) {
        console.error('Error sending email:', error);
        res.status(500).json({ error: 'Failed to send email' });
    }
});

module.exports = {
  initiateAuth,
    handleCallback,
  sendEmail,
//   checkStatus,
//   fetchContacts
};