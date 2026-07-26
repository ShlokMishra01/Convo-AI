/**
 * Localization utility functions for formatting currency, dates, and times
 * Respects user-level overrides, then agency settings, then defaults
 */

// Currency symbols mapping
const CURRENCY_SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  JPY: '¥',
  CAD: 'C$',
  AUD: 'A$',
  CNY: '¥',
  // Add more as needed
};

// Default settings
const DEFAULT_SETTINGS = {
  currency: 'USD',
  timezone: 'UTC',
  dateFormat: 'MM/DD/YYYY',
  timeFormat: '12-hour',
  language: 'en',
};

/**
 * Get localization settings with priority: user > agency > default
 */
export const getLocalizationSettings = (userSettings, agencySettings) => {
  return {
    currency: userSettings?.currency || agencySettings?.currency || DEFAULT_SETTINGS.currency,
    timezone: userSettings?.timezone || agencySettings?.timezone || DEFAULT_SETTINGS.timezone,
    dateFormat: userSettings?.dateFormat || agencySettings?.dateFormat || DEFAULT_SETTINGS.dateFormat,
    timeFormat: userSettings?.timeFormat || agencySettings?.timeFormat || DEFAULT_SETTINGS.timeFormat,
    language: userSettings?.language || agencySettings?.language || DEFAULT_SETTINGS.language,
    costDisplay: {
      showTotalCost: userSettings?.costDisplay?.showTotalCost !== undefined
        ? userSettings.costDisplay.showTotalCost
        : (agencySettings?.costDisplay?.showTotalCost !== undefined
          ? agencySettings.costDisplay.showTotalCost
          : true),
      showAvgPricePerCall: userSettings?.costDisplay?.showAvgPricePerCall !== undefined
        ? userSettings.costDisplay.showAvgPricePerCall
        : (agencySettings?.costDisplay?.showAvgPricePerCall !== undefined
          ? agencySettings.costDisplay.showAvgPricePerCall
          : true),
    },
  };
};

/**
 * Format currency amount based on settings
 * @param {number} amount - The amount to format
 * @param {object} settings - Localization settings
 * @returns {string} Formatted currency string
 */
export const formatCurrency = (amount, settings = {}) => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return formatCurrency(0, settings);
  }

  const currency = settings.currency || DEFAULT_SETTINGS.currency;
  const symbol = CURRENCY_SYMBOLS[currency] || currency;
  
  // Format number with appropriate decimal places
  const formattedAmount = parseFloat(amount).toFixed(2);
  
  // Return formatted string (symbol + amount)
  return `${symbol}${formattedAmount}`;
};

/**
 * Format date based on settings
 * @param {Date|string} date - The date to format
 * @param {object} settings - Localization settings
 * @returns {string} Formatted date string
 */
export const formatDate = (date, settings = {}) => {
  if (!date) return '';
  
  const dateObj = date instanceof Date ? date : new Date(date);
  if (isNaN(dateObj.getTime())) return '';

  const format = settings.dateFormat || DEFAULT_SETTINGS.dateFormat;
  const timezone = settings.timezone || DEFAULT_SETTINGS.timezone;

  // Use Intl.DateTimeFormat to properly handle timezone conversion
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(dateObj);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;

  // Parse format string and replace placeholders
  let formatted = format;
  formatted = formatted.replace('YYYY', year);
  formatted = formatted.replace('YY', year.slice(-2));
  formatted = formatted.replace('MM', month);
  formatted = formatted.replace('DD', day);
  formatted = formatted.replace('M', String(parseInt(month)));
  formatted = formatted.replace('D', String(parseInt(day)));

  return formatted;
};

/**
 * Format time based on settings
 * @param {Date|string} date - The date/time to format
 * @param {object} settings - Localization settings
 * @returns {string} Formatted time string
 */
export const formatTime = (date, settings = {}) => {
  if (!date) return '';
  
  const dateObj = date instanceof Date ? date : new Date(date);
  if (isNaN(dateObj.getTime())) return '';

  const timeFormat = settings.timeFormat || DEFAULT_SETTINGS.timeFormat;
  const timezone = settings.timezone || DEFAULT_SETTINGS.timezone;

  // Use Intl.DateTimeFormat to properly handle timezone conversion
  if (timeFormat === '12-hour') {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    return formatter.format(dateObj);
  } else {
    // 24-hour format
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return formatter.format(dateObj);
  }
};

/**
 * Format date and time together
 * @param {Date|string} date - The date/time to format
 * @param {object} settings - Localization settings
 * @returns {string} Formatted date and time string
 */
export const formatDateTime = (date, settings = {}) => {
  if (!date) return '';
  
  const dateStr = formatDate(date, settings);
  const timeStr = formatTime(date, settings);
  
  return `${dateStr} ${timeStr}`;
};

/**
 * Format duration (e.g., call length) in minutes to readable format
 * @param {number} minutes - Duration in minutes
 * @param {object} settings - Localization settings (for future use)
 * @returns {string} Formatted duration string
 */
export const formatDuration = (minutes, settings = {}) => {
  if (!minutes || isNaN(minutes)) return '00:00';
  
  const totalMinutes = Math.floor(minutes);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
};

/**
 * Format duration in seconds to readable format
 * @param {number} seconds - Duration in seconds
 * @param {object} settings - Localization settings (for future use)
 * @returns {string} Formatted duration string
 */
export const formatDurationSeconds = (seconds, settings = {}) => {
  if (!seconds || isNaN(seconds)) return '00:00';
  
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};
