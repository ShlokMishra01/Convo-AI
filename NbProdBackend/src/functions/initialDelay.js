const calculateInitialDelay = (config) => {
    // Convert initialDelay string to milliseconds
    const intervals = {
        'immediate': 0,
        '5min': 5 * 60,
        '10min': 10 * 60,
        '30min': 30 * 60,
        'dda': -1,
    };
    return intervals[config.newLeadAction] || 0;
};

module.exports = { calculateInitialDelay };