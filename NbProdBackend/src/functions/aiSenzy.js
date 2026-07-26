const callBackUrl = process.env.AI_SENZY_CALLBACK_URL;
const authToken = process.env.AI_SENZY_API_KEY;

const sendAiSenzyMessage = async (aiSenzyData) => {
    const {campaignName, phoneNumber, userName, source, templateParams} = aiSenzyData;
    console.log('Payload to send:', aiSenzyData);
    const payload = {
        apiKey: authToken,
        campaignName: campaignName,
        destination: phoneNumber,
        userName: userName,
        source: source,
        templateParams: templateParams
    }
    try {
        const response = await fetch(callBackUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        })
        console.log('response: ', response.status, response.statusText);
    } catch (error) {
        console.error('Error sending AiSenzy message:', error);
    }
}

module.exports = {
    sendAiSenzyMessage
}