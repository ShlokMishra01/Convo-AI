const callBackUrl = process.env.TJ_GUPSHUP_CALLBACK_URL;
const authToken = process.env.TJ_GUPSHUP_AUTH;

const sendGupshupMessage = async (gupshupData) => {
    // console.log('Sending Gupshup message with data:', gupshupData);
    const payload = {
        event_time: new Date().toISOString(),
        ...gupshupData
    };
    console.log('Payload to send:', payload);
    try {
        const response = await fetch(callBackUrl, {
            method: 'POST',
            headers: {
                'Authorization': authToken,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        })
        console.log('response', response);
    } catch (error) {
        console.error('Error sending Gupshup message:', error);
    }
}

module.exports = {
    sendGupshupMessage
}