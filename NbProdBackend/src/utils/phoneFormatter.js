/**
 * Utility function to format phone numbers in E.164 format
 * E.164 format: +[country code][number] (e.g., +1234567890, +919876543210)
 */

/**
 * Formats a phone number to E.164 format
 * @param {string} phoneNumber - The phone number to format
 * @returns {string} - The phone number in E.164 format
 */
function formatToE164(phoneNumber) {
    if (!phoneNumber) {
        return phoneNumber;
    }

    // Remove all non-digit characters except +
    let cleaned = phoneNumber.replace(/[^\d+]/g, '');
    
    // If already in E.164 format (starts with +), return as is
    if (cleaned.startsWith('+')) {
        return cleaned;
    }
    
    // Handle different number formats
    if (cleaned.length === 10) {
        // 10-digit number - need to determine country code
        // For now, we'll default to US (+1) for 10-digit numbers
        // This could be enhanced to use country field from lead data
        return `+1${cleaned}`;
    }
    
    if (cleaned.length === 11 && cleaned.startsWith('1')) {
        // 11-digit number starting with 1 (US format without +)
        return `+${cleaned}`;
    }
    
    if (cleaned.length === 12 && cleaned.startsWith('91')) {
        // 12-digit number starting with 91 (India format without +)
        return `+${cleaned}`;
    }
    
    if (cleaned.length === 11 && cleaned.startsWith('91')) {
        // 11-digit number starting with 91 (India format without +)
        return `+${cleaned}`;
    }
    
    if (cleaned.length === 11 && cleaned.startsWith('0')) {
        // 11-digit number starting with 0 (India landline format)
        // Remove the 0 and add +91
        return `+91${cleaned.substring(1)}`;
    }
    
    // For other formats, try to detect based on length and patterns
    if (cleaned.length >= 10 && cleaned.length <= 15) {
        // If it's a reasonable length, assume it needs a country code
        // Default to US (+1) for unknown formats
        return `+1${cleaned}`;
    }
    
    // If we can't determine the format, return the original number
    console.warn(`Unable to format phone number to E.164: ${phoneNumber}`);
    return phoneNumber;
}

/**
 * Formats a phone number to E.164 format with country detection
 * @param {string} phoneNumber - The phone number to format
 * @param {string} country - Optional country code (e.g., 'US', 'IN')
 * @returns {string} - The phone number in E.164 format
 */
function formatToE164WithCountry(phoneNumber, country = 'IN') {
    console.log("country: ", country)
    if (!phoneNumber) {
        return phoneNumber;
    }

    // Remove all non-digit characters except +
    let cleaned = phoneNumber.replace(/[^\d+]/g, '');
    
    // If already in E.164 format (starts with +), return as is
    if (cleaned.startsWith('+')) {
        return cleaned;
    }
    
    // Use country information if available
    if (country) {
        const countryCodeMap = {
            'IN': '91',
            'US': '1',
            'CA': '1',
            'GB': '44',
            'AU': '61'
        };
        
        const countryCode = countryCodeMap[country.toUpperCase()];
        if (countryCode) {
            // Remove leading zeros and country codes if present
            if (cleaned.startsWith('0')) {
                cleaned = cleaned.substring(1);
            }
            if (cleaned.startsWith(countryCode)) {
                cleaned = cleaned.substring(countryCode.length);
            }
            return `+${countryCode}${cleaned}`;
        }
    }
    
    // Fall back to the basic formatting
    return formatToE164(phoneNumber);
}

/**
 * Detects if a phone number is likely from a specific country
 * @param {string} phoneNumber - The phone number to analyze
 * @returns {string|null} - The detected country code or null
 */
function detectCountry(phoneNumber) {
    if (!phoneNumber) {
        return null;
    }

    let cleaned = phoneNumber.replace(/[^\d+]/g, '');
    
    if (cleaned.startsWith('+91') || cleaned.startsWith('91')) {
        return 'IN';
    }
    
    if (cleaned.startsWith('+1') || cleaned.startsWith('1')) {
        return 'US';
    }
    
    if (cleaned.startsWith('+44') || cleaned.startsWith('44')) {
        return 'GB';
    }
    
    if (cleaned.startsWith('+61') || cleaned.startsWith('61')) {
        return 'AU';
    }
    
    // For 10-digit numbers, we can't be certain without more context
    if (cleaned.length === 10) {
        return null; // Ambiguous
    }
    
    return null;
}

module.exports = {
    formatToE164,
    formatToE164WithCountry,
    detectCountry
};
