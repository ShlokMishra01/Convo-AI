const nodemailer = require('nodemailer');
const Configuration = require('../models/configurationModel.js');
const { getDailySummary } = require('../functions/dailySummary.js');

// Base URL used in email links — this deployment's own frontend, not a vendor's.
const APP_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');

// Sender display name — configurable so emails carry your brand, not a hardcoded one.
const APP_NAME = process.env.APP_NAME || 'Voice CRM';

// Optional silent copies of notification emails (comma-separated). Empty by
// default so a self-hosted deployment never BCCs anyone unexpectedly.
const NOTIFY_BCC = (process.env.NOTIFICATIONS_BCC || '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);

const sendEmailNotification = async ({ email, ccEmails, lead, subject, message, type = 'info', status = 'assigned' }) => {
    try {
        // Create transporter
        const transporter = nodemailer.createTransport({
            service: 'gmail', // or your email service
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASSWORD
            }
        });
        const name = lead.firstName + ' ' + lead.lastName || 'N/A'; 

        const mailOptions = {
            from: `${APP_NAME} <${process.env.EMAIL_USER}>`,
            replyTo: `${APP_NAME} <${process.env.EMAIL_USER}>`,
            to: email, 
            cc: ccEmails,
            bcc: NOTIFY_BCC,
            subject: `New Qualified Lead Alert - ${subject}`,
            html: `
                <!DOCTYPE html>
                <html lang="en">
                <head>
                <meta charset="UTF-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
                <title>Qualified Lead Notification</title>
                </head>
                <body style="margin:0; padding:0; background-color:#f2f4f6; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
                <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f4f6; padding: 20px 0;">
                    <tr>
                    <td align="center">
                        <table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff; border-radius:8px; overflow:hidden; box-shadow: 0 0 10px rgba(0,0,0,0.05);">
                        
                        <!-- Header -->
                        <tr style="background-color:#000000;">
                            <td style="padding: 30px 20px; text-align:center;">
                            ${process.env.EMAIL_LOGO_URL ? `<img src="${process.env.EMAIL_LOGO_URL}" alt="${APP_NAME}" style="width: 225px;">` : `<span style="font-size:22px;font-weight:700;color:#111;">${APP_NAME}</span>`}
                            </td>
                        </tr>

                        <!-- Body -->
                        <tr>
                            <td style="padding: 30px 25px;">
                            
                            <!-- Lead Qualified Icon -->

                            <!-- Title -->
                            <h2 style="text-align:center; color:#2d3748; font-size:22px; margin:20px 0;">🎉 Qualified Lead!</h2>

                            <!-- Message -->
                            <p style="font-size:16px; color:#4a5568; text-align:center; margin-bottom: 30px;">${message}</p>

                            <!-- Lead Details -->
                            ${lead ? `
                            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:30px;">
                                <tr>
                                <td colspan="2" style="padding:10px 0; border-bottom: 1px solid #edf2f7;">
                                    <strong style="font-size:16px; color:#2d3748;">Lead Details</strong>
                                </td>
                                </tr>
                                <tr>
                                <td style="padding:10px 5px; color:#718096; width:35%;">👤 Name:</td>
                                <td style="padding:10px 5px; color:#2d3748;">${name}</td>
                                </tr>
                                <tr>
                                <td style="padding:10px 5px; color:#718096;">📞 Phone:</td>
                                <td style="padding:10px 5px; color:#2d3748;">${lead.phone || 'N/A'}</td>
                                </tr>
                                <tr>
                                <td style="padding:10px 5px; color:#718096;">✉️ Email:</td>
                                <td style="padding:10px 5px; color:#2d3748;">${lead.email || 'N/A'}</td>
                                </tr>
                                <tr>
                                <td style="padding:10px 5px; color:#718096;">📌 Status:</td>
                                <td style="padding:10px 5px;">
                                    <span style="background-color:#d4edda; color:#28a745; font-weight:600; padding:4px 10px; border-radius:4px; font-size:13px;">${status}</span>
                                </td>
                                </tr>
                            </table>
                            <div style="text-align:center; margin-top:20px; cursor:pointer;">
                                <button style="background-color:#37A444; color:#ffffff; padding:10px 20px; border-radius:10px; font-size:14px; cursor:pointer; border:none;">
                                    <a href="${APP_URL}/dashboard/leads/?id=${lead._id}" style="color:#ffffff; text-decoration:none; display:inline-block; cursor:pointer;">View Lead</a>
                                </button>
                            </div>
                            ` : ''}

                            <!-- Footer -->
                            <p style="font-size:13px; color:#a0aec0; text-align:center; margin-top:40px;">
                                This is an automated message from ${APP_NAME}
                            </p>
                            <p style="font-size:12px; color:#a0aec0; text-align:center; margin:5px 0;">
                                Sent on: ${new Date().toLocaleString()}
                            </p>

                            </td>
                        </tr>
                        </table>
                    </td>
                    </tr>
                </table>
                </body>
                </html>
            `,

        };

        const info = await transporter.sendMail(mailOptions);
        console.log(info);
        return true;
    } catch (error) {
        console.error('Error sending email notification:', error);
        return false;
    }

};


const sendDailyEmailSummary = async () => {
    try {
        // Get all users with emailSummary enabled
        const usersWithEmailSummary = await Configuration.find({
            'systemNotification.emailSummary': true
        }).populate('user');
        
        if (usersWithEmailSummary.length === 0) {
            console.log('No users have email summary enabled');
            return;
        }
        
        for (const config of usersWithEmailSummary) {
            const user = config.user;
            if (!user || !user.email) continue;
            
            try {
                const summary = await getDailySummary(user);
                await sendEmailSummaryToUser({ email: user.email, ccEmails: user.additionalEmails, companyName: user.companyName, summary });
                console.log('Daily summary email sent successfully');
            } catch (error) {
                console.error(`Error sending daily summary to ${user.email}:`, error);
            }
        }
        
        
    } catch (error) {
        console.error('Error in daily email summary process:', error);
    }
};

const sendEmailSummaryToUser = async ({ email, ccEmails, companyName, summary }) => {
    try {
        // Create transporter
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASSWORD
            }
        });

        const mailOptions = {
            from: `${APP_NAME} <${process.env.EMAIL_USER}>`,
            replyTo: `${APP_NAME} <${process.env.EMAIL_USER}>`,
            to: email,
            cc: ccEmails || [],
            bcc: NOTIFY_BCC,
            subject: `Daily Summary - ${new Date().toLocaleDateString()} - ${companyName || 'Your Account'}`,
            html: `
                <!DOCTYPE html>
                <html lang="en">
                <head>
                <meta charset="UTF-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
                <title>Daily Summary</title>
                </head>
                <body style="margin:0; padding:0; background-color:#f2f4f6; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
                <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f4f6; padding: 20px 0;">
                    <tr>
                    <td align="center">
                        <table width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff; border-radius:8px; overflow:hidden; box-shadow: 0 0 10px rgba(0,0,0,0.05);">
                        
                        <!-- Header -->
                        <tr style="background-color:#000000;">
                            <td style="padding: 30px 20px; text-align:center;">
                            ${process.env.EMAIL_LOGO_URL ? `<img src="${process.env.EMAIL_LOGO_URL}" alt="${APP_NAME}" style="width: 225px;">` : `<span style="font-size:22px;font-weight:700;color:#111;">${APP_NAME}</span>`}
                            </td>
                        </tr>

                        <!-- Body -->
                        <tr>
                            <td style="padding: 30px 25px;">
                            
                            <!-- Title -->
                            <h2 style="text-align:center; color:#2d3748; font-size:22px; margin:20px 0;">📊 Daily Summary Report</h2>
                            <p style="text-align:center; color:#4a5568; font-size:16px; margin-bottom: 30px;">${new Date().toLocaleDateString()}</p>

                            <!-- Overview Stats -->
                            <div style="background-color:#f7fafc; border-radius:8px; padding:20px; margin-bottom:30px;">
                                <h3 style="color:#2d3748; margin-top:0; margin-bottom:20px;">📈 Today's Overview</h3>
                                <table width="100%" cellpadding="0" cellspacing="0">
                                    <tr>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:24px; font-weight:bold; color:#37A444;">${summary.leadsAdded}</div>
                                                <div style="font-size:14px; color:#718096;">New Leads</div>
                                            </div>
                                        </td>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:24px; font-weight:bold; color:#37A444;">${summary.totalCalls}</div>
                                                <div style="font-size:14px; color:#718096;">Total Calls</div>
                                            </div>
                                        </td>
                                    </tr>
                                    <tr>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:24px; font-weight:bold; color:#37A444;">${summary.connectedCalls}</div>
                                                <div style="font-size:14px; color:#718096;">Connected Calls</div>
                                            </div>
                                        </td>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:24px; font-weight:bold; color:#37A444;">${summary.avgCallLength}</div>
                                                <div style="font-size:14px; color:#718096;">Avg Duration</div>
                                            </div>
                                        </td>
                                    </tr>
                                </table>
                            </div>

                            <!-- Key Performance Metrics -->
                            <div style="background-color:#f7fafc; border-radius:8px; padding:20px; margin-bottom:30px;">
                                <h3 style="color:#2d3748; margin-top:0; margin-bottom:20px;">🎯 Key Performance Metrics</h3>
                                <table width="100%" cellpadding="0" cellspacing="0">
                                    <tr>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:20px; font-weight:bold; color:#37A444;">${summary.bookingRate}</div>
                                                <div style="font-size:14px; color:#718096;">Booking Rate</div>
                                            </div>
                                        </td>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:20px; font-weight:bold; color:#37A444;">${summary.callAnswerRate}</div>
                                                <div style="font-size:14px; color:#718096;">Call Answer Rate</div>
                                            </div>
                                        </td>
                                    </tr>
                                    <tr>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:20px; font-weight:bold; color:#37A444;">${summary.totalCost}</div>
                                                <div style="font-size:14px; color:#718096;">Total Cost</div>
                                            </div>
                                        </td>
                                        <td style="padding:10px 0; width:50%;">
                                            <div style="text-align:center;">
                                                <div style="font-size:20px; font-weight:bold; color:#37A444;">${summary.avgPricePerCall}</div>
                                                <div style="font-size:14px; color:#718096;">Avg Price/Call</div>
                                            </div>
                                        </td>
                                    </tr>
                                </table>
                            </div>

                            <!-- Final Outcome Distribution -->
                            ${summary.finalOutcomeData && summary.finalOutcomeData.length > 0 ? `
                            <div style="margin-bottom:30px;">
                                <h3 style="color:#2d3748; margin-bottom:15px;">📊 Lead Outcomes</h3>
                                <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0; border-radius:6px; overflow:hidden;">
                                    <tr style="background-color:#f7fafc;">
                                        <td style="padding:12px; font-weight:600; color:#2d3748;">Outcome</td>
                                        <td style="padding:12px; font-weight:600; color:#2d3748; text-align:center;">Count</td>
                                    </tr>
                                    ${summary.finalOutcomeData.map(item => `
                                    <tr>
                                        <td style="padding:12px; border-top:1px solid #e2e8f0; color:#4a5568;">${item.outcome}</td>
                                        <td style="padding:12px; border-top:1px solid #e2e8f0; text-align:center; font-weight:600; color:#2d3748;">${item.count}</td>
                                    </tr>
                                    `).join('')}
                                </table>
                            </div>
                            ` : ''}

                            <!-- CTA Button -->
                            <div style="text-align:center; margin-top:30px;">
                                <button style="background-color:#37A444; color:#ffffff; padding:12px 24px; border-radius:10px; font-size:14px; cursor:pointer; border:none;">
                                    <a href="${APP_URL}/dashboard" style="color:#ffffff; text-decoration:none; display:inline-block; cursor:pointer;">View Dashboard</a>
                                </button>
                            </div>

                            <!-- Footer -->
                            <p style="font-size:13px; color:#a0aec0; text-align:center; margin-top:40px;">
                                This is an automated daily summary from ${APP_NAME}
                            </p>
                            <p style="font-size:12px; color:#a0aec0; text-align:center; margin:5px 0;">
                                Sent on: ${new Date().toLocaleString()}
                            </p>

                            </td>
                        </tr>
                        </table>
                    </td>
                    </tr>
                </table>
                </body>
                </html>
            `
        };

        const info = await transporter.sendMail(mailOptions);
        console.log(`emails: ${info.accepted}, ${info.response}`);
        return true;
    } catch (error) {
        console.error('Error sending daily summary email:', error);
        return false;
    }
};

// Initialize daily email summary job using agenda
const initializeDailyEmailCron = (agenda) => {
    if (!agenda) {
        console.error('Agenda instance not provided for daily email summary');
        return;
    }
    
    // Define the daily email summary job
    agenda.define('send-daily-email-summary', async (job) => {
        try {
            console.log('Running daily email summary job...');
            await sendDailyEmailSummary();
            console.log('Daily email summary job completed successfully');
        } catch (error) {
            console.error('Error in daily email summary job:', error);
            // Don't throw the error to prevent it from affecting other agenda jobs
        }
    });
    
    // Schedule the job to run at 9 PM every day
    agenda.every('0 21 * * *', 'send-daily-email-summary', {}, {
        timezone: "Asia/Kolkata" // Adjust timezone as needed
    });
    
    console.log('Daily email summary cron job scheduled for 9 PM daily (IST)');
};

module.exports = {
    sendEmailNotification,
    sendDailyEmailSummary,
    sendEmailSummaryToUser,
    initializeDailyEmailCron
}