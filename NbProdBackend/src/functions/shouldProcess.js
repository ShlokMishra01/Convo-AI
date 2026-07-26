const User = require('../models/userModel.js');
const UnprocessedLead = require('../models/unprocessedLeadModel.js');
const Category = require('../models/categoryModel.js');
const ProcessedLead = require('../models/processedLeadModel.js');

/**
 * Get time components for a specific timezone
 * @param {String} timeZone - IANA timezone (e.g., "Asia/Kolkata", "America/New_York")
 * @returns {Object} - Time components in the specified timezone
 */
const getTimeComponents = (timeZone = "Asia/Kolkata") => {
    const now = new Date();
    
    // Use Intl.DateTimeFormat to get time components in the specified timezone
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hour12: false
    });
    
    const parts = formatter.formatToParts(now);
    const partsMap = {};
    parts.forEach(part => {
        partsMap[part.type] = part.value;
    });
    
    // Create a date object in the target timezone for day of week
    const tzDate = new Date(now.toLocaleString("en-US", { timeZone: timeZone }));
    
    return {
        date: tzDate,
        hours: parseInt(partsMap.hour, 10),
        minutes: parseInt(partsMap.minute, 10),
        seconds: parseInt(partsMap.second, 10),
        day: tzDate.getDay(), // 0 = Sunday, 6 = Saturday
        year: parseInt(partsMap.year, 10),
        month: parseInt(partsMap.month, 10) - 1, // JavaScript months are 0-indexed
        dateNum: parseInt(partsMap.day, 10)
    };
};

/**
 * Create a date in a specific timezone and convert to UTC for MongoDB storage
 * Uses a more reliable method by creating a date and adjusting for timezone offset
 * @param {Number} year - Year
 * @param {Number} month - Month (0-11, JavaScript format)
 * @param {Number} date - Day of month
 * @param {Number} hours - Hours (0-23)
 * @param {Number} minutes - Minutes (0-59)
 * @param {Number} seconds - Seconds (0-59)
 * @param {String} timeZone - IANA timezone (e.g., "Asia/Kolkata")
 * @returns {Date} - UTC Date object
 */
const createDateInTimezoneAsUTC = (year, month, date, hours, minutes = 0, seconds = 0, timeZone = "Asia/Kolkata") => {
    // Create a date string in ISO format (assumes UTC)
    const isoString = `${year}-${String(month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    
    // Create a temporary date to calculate the timezone offset for this specific date/time
    // We'll use a reference date to get the offset
    const referenceUTC = new Date(isoString + 'Z');
    
    // Get the time in the target timezone
    const tzFormatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    });
    
    const tzParts = tzFormatter.formatToParts(referenceUTC);
    const tzPartsMap = {};
    tzParts.forEach(part => {
        tzPartsMap[part.type] = part.value;
    });
    
    // Create a date object from the timezone parts (this represents local time in timezone)
    const tzLocalDate = new Date(
        parseInt(tzPartsMap.year),
        parseInt(tzPartsMap.month) - 1,
        parseInt(tzPartsMap.day),
        parseInt(tzPartsMap.hour),
        parseInt(tzPartsMap.minute),
        parseInt(tzPartsMap.second)
    );
    
    // Calculate the offset: difference between what we want and what we got
    const desiredLocal = new Date(year, month, date, hours, minutes, seconds);
    const offset = desiredLocal.getTime() - tzLocalDate.getTime();
    
    // Adjust the UTC date by the offset to get the correct UTC time
    return new Date(referenceUTC.getTime() + offset);
};

const shouldProcessLead = async (lead, config) => {
    // console.log("Lead: ", lead);
    // console.log("Config: ", config);
    // Check 1: Check if lead has exceeded max attempts
    const maxAttempts = config.maxAttempts;
    if (lead.totalAttempts >= maxAttempts) {
        const phoneNumber = lead.phone || 'unknown';
        console.log('Lead has exceeded max attempts:', phoneNumber);
        const category = await Category.findById(lead.category);
        lead.leadStage = 'Completed';
        lead.bantScore = {};
        lead.finalOutcome = "Tried Reaching";
        await lead.save();
        
        // Move to processed leads
        await ProcessedLead.create({
            leadId: lead._id,
            userId: lead.user,
            categoryId: lead.category,
            outcome: 'completed',
            finalStatus: 'failed'
        });

        // Remove from unprocessed leads
        await UnprocessedLead.findOneAndDelete({ leadId: lead._id });
        return { shouldProcess: false, nextAttemptTime: null };
    }

    const user = await User.findById(lead.user);
    if (!user) {
        console.error('User not found for lead:', lead._id);
        return { shouldProcess: false, nextAttemptTime: null };
    }

    // Get user's timezone from localization, default to Asia/Kolkata
    const userTimezone = user.localization?.timezone || "Asia/Kolkata";

    // Check 2: Check if time restrictions are met
    // Get current time in user's timezone
    const timeComponents = getTimeComponents(userTimezone);
    const currentTime = timeComponents.hours * 60 + timeComponents.minutes;
    console.log(`Current time in ${userTimezone}:`, timeComponents.date, `(${timeComponents.hours}:${String(timeComponents.minutes).padStart(2, '0')})`);
    const [startHour, startMin] = config.startTime.split(':').map(Number);
    const [endHour, endMin] = config.endTime.split(':').map(Number);
    // console.log('Start time:', startHour, startMin);
    // console.log('End time:', endHour, endMin);
    const startTime = startHour * 60 + startMin;
    // console.log('Start time in minutes:', startTime);
    const endTime = endHour * 60 + endMin;
    // console.log('End time in minutes:', endTime);

    // Check if we're in an overnight schedule (end time is before start time)
    const isOvernightSchedule = endTime < startTime;
    
    let isWithinTimeWindow;
    if (isOvernightSchedule) {
        // For overnight schedules (e.g., 10 PM to 2 AM), we're in the window if:
        // current time >= start time OR current time <= end time
        isWithinTimeWindow = currentTime >= startTime || currentTime <= endTime;
    } else {
        // For same-day schedules, we're in the window if:
        // start time <= current time <= end time
        isWithinTimeWindow = currentTime >= startTime && currentTime <= endTime;
    }
    
    if (!isWithinTimeWindow) {
        let nextAvailableTime;
        
        if (isOvernightSchedule) {
            if (currentTime < startTime) {
                // Current time is before start time (e.g., 8 PM when window is 10 PM - 2 AM)
                // Schedule for same day at start time
                console.log(`Overnight schedule: Scheduling for same day at start time (${userTimezone}):`, startHour, ':', startMin);
                nextAvailableTime = createDateInTimezoneAsUTC(
                    timeComponents.year, 
                    timeComponents.month, 
                    timeComponents.dateNum, 
                    startHour, 
                    startMin, 
                    0,
                    userTimezone
                );
            } else {
                // Current time is after end time (e.g., 3 AM when window is 10 PM - 2 AM)
                // Schedule for next day at start time
                console.log(`Overnight schedule: Scheduling for next day at start time (${userTimezone}):`, startHour, ':', startMin);
                nextAvailableTime = createDateInTimezoneAsUTC(
                    timeComponents.year, 
                    timeComponents.month, 
                    timeComponents.dateNum + 1, 
                    startHour, 
                    startMin, 
                    0,
                    userTimezone
                );
            }
        } else {
            // Same-day schedule logic
            if (currentTime < startTime) {
                // If current time is before start time, schedule for same day at start time
                console.log(`Same-day schedule: Scheduling for same day at start time (${userTimezone}):`, startHour, ':', startMin);
                nextAvailableTime = createDateInTimezoneAsUTC(
                    timeComponents.year, 
                    timeComponents.month, 
                    timeComponents.dateNum, 
                    startHour, 
                    startMin, 
                    0,
                    userTimezone
                );
            } else {
                // If current time is after end time, schedule for next day at start time
                console.log(`Same-day schedule: Scheduling for next day at start time (${userTimezone}):`, startHour, ':', startMin);
                nextAvailableTime = createDateInTimezoneAsUTC(
                    timeComponents.year, 
                    timeComponents.month, 
                    timeComponents.dateNum + 1, 
                    startHour, 
                    startMin, 
                    0,
                    userTimezone
                );
            }
        }
        
        console.log('Next available time (UTC):', nextAvailableTime);
        lead.nextCallTime = nextAvailableTime;
        await lead.save();
        
        return { 
            shouldProcess: false, 
            nextAttemptTime: nextAvailableTime
        };
    }

    // Check 3: Check if lead nextcalltime is passed
    // Convert current UTC time to compare with nextCallTime (which is stored in UTC)
    const nowUTC = new Date();
    if (nowUTC < lead.nextCallTime) {
        // If we're within the allowed time window, process the lead regardless of nextCallTime
        if (isWithinTimeWindow) {
            console.log('Current time is before next call time, but we are within allowed time window. Processing lead.');
            // Update nextCallTime to prevent immediate reprocessing
            const nextAttemptTime = createDateInTimezoneAsUTC(
                timeComponents.year, 
                timeComponents.month, 
                timeComponents.dateNum + 1, 
                startHour, 
                startMin, 
                0,
                userTimezone
            );
            lead.nextCallTime = nextAttemptTime;
            await lead.save();
            return { shouldProcess: true, nextAttemptTime: null };
        } else {
            console.log('Current time is before next call time:', lead.nextCallTime);
            return { 
                shouldProcess: false, 
                nextAttemptTime: lead.nextCallTime
            };
        }
    }

    // Check 4: Check if today is a weekday and holidayCall is false
    // Get day of week in user's timezone (0 = Sunday, 6 = Saturday)
    const day = timeComponents.day;

    if (!config.holidayCall && (day === 0 || day === 6)) {
        console.log(`Today is a weekend (${userTimezone}) and holidayCall is false`);
        
        // Calculate next workday's start time
        const daysToAdd = day === 6 ? 2 : 1; // If Saturday, add 2 days; if Sunday, add 1 day
        const nextWorkday = createDateInTimezoneAsUTC(
            timeComponents.year, 
            timeComponents.month, 
            timeComponents.dateNum + daysToAdd, 
            startHour, 
            startMin, 
            0,
            userTimezone
        );
        
        lead.nextCallTime = nextWorkday;
        await lead.save();
        
        return { 
            shouldProcess: false, 
            nextAttemptTime: nextWorkday
        };
    }

    return { shouldProcess: true, nextAttemptTime: null };
};

module.exports = { shouldProcessLead };