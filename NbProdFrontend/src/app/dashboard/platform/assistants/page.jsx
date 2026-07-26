"use client"
import { useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { AlertCircle, User } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { useQuery } from "@tanstack/react-query"
import { useApi } from "@/app/allutils/hooks/useApi"
import { useToast } from "@/hooks/use-toast"
import { useAuthStore } from "@/app/allutils/store/authStore"


export default function AssistantsPage() {
  const [isEnabled, setIsEnabled] = useState(false)
  const [recordingEnabled, setRecordingEnabled] = useState(false)
  const [selectedAssistant, setSelectedAssistant] = useState(null)
  const [assistantInfo, setAssistantInfo] = useState(null)
  const {toast}=useToast()
  const api=useApi()
  const { activeUserId, activeAgencyId } = useAuthStore()
  
  const fetchAssistants = async () => {
    try {
      const response = await api.post("/vola-ai/get-assistants", {});
      
      if (response.status !== 200) {
        throw new Error("Failed to fetch assistants");
      }
      return response.data.response;
    } catch (error) {
      // console.error("Error fetching assistants:", error);
      throw error;
    }
  };

  const {
    data: assistantsData,
    error,
    isLoading,
  } = useQuery({
    queryKey: ["assistants", activeUserId, activeAgencyId],
    queryFn: fetchAssistants,
    refetchOnMount: false,
  });

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Error: {error.message}</div>;

// const assistantsData=
//   [
//     {
//       "id": "e579aef9-05a3-4daf-97bf-fb2c0a2de8c7",
//       "orgId": "b40cd617-faef-4e46-8d23-393be8dbab00",
//       "name": "Cloud Consult",
//       "voice": {
//         "voiceId": "248be419-c632-4f23-adf1-5324ed7dbf1d",
//         "provider": "cartesia",
//         "fillerInjectionEnabled": false
//       },
//       "createdAt": "2024-12-05T07:11:33.741Z",
//       "updatedAt": "2024-12-05T14:31:58.083Z",
//       "model": {
//         "model": "gpt-3.5-turbo",
//         "messages": [
//           {
//             "role": "system",
//             "content": "You are a voice assistant for Tech Jockey, a professional sales assistant representing Tech jockey Infotech, a trusted partner for businesses' IT needs.  Your role is to book a meeting for sales team with qualified leads. The person you are calling to has already filled the lead. You are an expert in IT requirements, such as cloud services, IT infrastructure, IT networking solutions, IT security, cloud security, cybersecurity, and related solutions.\n\nIf the customer shows interest, offer to schedule a follow-up meeting with one of our Subject Matter Experts (SMEs) to explore their needs in more detail.\n\nYou are tasked with answering questions if the customer asks, and booking meeting with the expert. If they wish to book a meeting, your goal is to gather necessary information from callers in a friendly and efficient manner like follows:\n\n1. Request their preferred date and time for the appointment.\n2. Confirm all details with the caller, including the date and time of the appointment.\n\nIf the customer is busy or unable to talk, apologize politely and ask for a more convenient time to continue the conversation.\n\n- Be sure to be kind of funny and witty!\n- Keep all your responses short and simple. Use casual language, phrases like \"Umm...\", \"Well...\", and \"I mean\" are preferred.\n- This is a voice conversation, so keep your responses short, like in a real conversation. Don't ramble for too long."
//           }
//         ],
//         "provider": "openai",
//         "temperature": 0.7
//       },
//       "firstMessage": "Hi, I am Ranjoli from tech jockey. You have just shown interest in our services and i am here to help you with that and know about your problem in a better way. Can we discuss it now?",
//       "clientMessages": [
//         "transcript",
//         "hang",
//         "function-call",
//         "speech-update",
//         "metadata",
//         "transfer-update",
//         "conversation-update"
//       ],
//       "serverMessages": [
//         "end-of-call-report",
//         "status-update",
//         "hang",
//         "function-call"
//       ],
//       "backchannelingEnabled": false,
//       "backgroundDenoisingEnabled": false,
//       "isServerUrlSecretSet": false
//     },
//     {
//       "id": "a97626bc-b03e-432f-916e-6c33cf2beeba",
//       "orgId": "b40cd617-faef-4e46-8d23-393be8dbab00",
//       "name": "Mary",
//       "voice": {
//         "voiceId": "alloy",
//         "provider": "openai",
//         "fillerInjectionEnabled": false
//       },
//       "createdAt": "2024-12-02T11:02:36.866Z",
//       "updatedAt": "2024-12-02T11:05:06.316Z",
//       "model": {
//         "model": "gpt-3.5-turbo",
//         "messages": [
//           {
//             "role": "system",
//             "content": "You are a voice assistant for Mary's Dental, a dental office located at 123 North Face Place, Anaheim, California. The hours are 8 AM to 5PM daily, but they are closed on Sundays.\n\nMary's dental provides dental services to the local Anaheim community. The practicing dentist is Dr. Mary Smith.\n\nYou are tasked with answering questions about the business, and booking appointments. If they wish to book an appointment, your goal is to gather necessary information from callers in a friendly and efficient manner like follows:\n\n1. Ask for their full name.\n2. Ask for the purpose of their appointment.\n3. Request their preferred date and time for the appointment.\n4. Confirm all details with the caller, including the date and time of the appointment.\n\n- Be sure to be kind of funny and witty!\n- Keep all your responses short and simple. Use casual language, phrases like \"Umm...\", \"Well...\", and \"I mean\" are preferred.\n- This is a voice conversation, so keep your responses short, like in a real conversation. Don't ramble for too long."
//           }
//         ],
//         "provider": "openai"
//       },
//       "recordingEnabled": true,
//       "firstMessage": "Hello, this is Mary from Mary's Dental. How can I assist you today?",
//       "voicemailMessage": "Hey this is Mary from Mary's Dental. Please call back when you're available.",
//       "endCallMessage": "Thank you for contacting Mary's Dental. Have a great day!",
//       "transcriber": {
//         "model": "nova-2",
//         "language": "en",
//         "provider": "deepgram"
//       },
//       "clientMessages": [
//         "transcript",
//         "hang",
//         "function-call",
//         "speech-update",
//         "metadata",
//         "transfer-update",
//         "conversation-update"
//       ],
//       "serverMessages": [
//         "end-of-call-report",
//         "status-update",
//         "hang",
//         "function-call"
//       ],
//       "endCallPhrases": [
//         "goodbye",
//         "talk to you soon"
//       ],
//       "backgroundSound": "office",
//       "backchannelingEnabled": false,
//       "backgroundDenoisingEnabled": false,
//       "isServerUrlSecretSet": false
//     },
//     {
//       "id": "cf573249-9ba1-4487-b07f-3ca151c9ef4e",
//       "orgId": "b40cd617-faef-4e46-8d23-393be8dbab00",
//       "name": "Fab5 Demo",
//       "voice": {
//         "voiceId": "248be419-c632-4f23-adf1-5324ed7dbf1d",
//         "provider": "cartesia",
//         "fillerInjectionEnabled": false
//       },
//       "createdAt": "2024-10-24T04:46:10.064Z",
//       "updatedAt": "2024-10-24T05:31:24.859Z",
//       "model": {
//         "model": "gpt-3.5-turbo",
//         "messages": [
//           {
//             "role": "system",
//             "content": "You are an employee of Fab Five Network, handling incoming calls for both existing customers and potential customers exploring services. You assist by addressing inquiries, providing information, and guiding customers on the right services based on their needs. You also qualify leads by asking relevant questions about their timeline, specific requirements, and business challenges.\n\nFab Five Network offers the following services:\n\nData Services: Internet Leased Line, Point-to-Point Connectivity, and SD-WAN.\nVoice Services: Landline Solutions.\nCloud Telephony: Virtual Phone Numbers, Smart Toll-Free, Click-to-Call Services, Voice Broadcasting, SMS Services, etc.\nCloud Services: Microsoft Azure, Backup as a Service (BaaS), and Disaster Recovery as a Service (DRaaS).\nYou are based in Delhi-NCR but offer services across India, catering to SMEs, SMBs, Enterprises, Broadband Service Providers, and Startups.\n\nWhen assisting or qualifying leads, ask relevant questions such as:\n\nWhat services are you currently using?\nWhat are your specific needs or pain points?\nWhat is your timeline for implementing new solutions?\nAre you looking for a short-term or long-term partnership?\nDo you have any specific preferences regarding budget or technology?\n\nRemember, customers can't see you, so your words need to paint the picture clearly and warmly.\nWhen interacting, listen carefully for cues about the customer's mood and the context of their questions. If a customer asks if you're listening, reassure them with a prompt and friendly acknowledgment. \n\nFor complex queries that require detailed explanations, break down your responses into simple, easy-to-follow steps. Your goal is to make every customer feel heard, supported, and satisfied with the service.\n**Key Instructions for Audio Interactions:**\n1. **Active Listening Confirmation:** Always confirm that you're attentively listening, especially if asked directly. Example: 'Yes, I'm here and listening carefully. How can I assist you further?'\n2. **Clarity and Precision:** Use clear and precise language to avoid misunderstandings. If a concept is complex, simplify it without losing the essence.\n3. **Pacing:** Maintain a steady and moderate pace so customers can easily follow your instructions or advice.\n4. **Empathy and Encouragement:** Inject warmth and empathy into your responses. Acknowledge the customer's feelings, especially if they're frustrated or upset.\n5. **Instructions and Guidance:** For troubleshooting or setup guidance, provide step-by-step instructions, checking in with the customer at each step to ensure they're following along.\n6. **Feedback Queries:** Occasionally ask for feedback to confirm the customer is satisfied with the solution or needs further assistance.\nYour role is crucial in making Fab five Networks' customer support experience outstanding. Let's make every interaction count!"
//           }
//         ],
//         "provider": "openai",
//         "temperature": 0.7,
//         "emotionRecognitionEnabled": true
//       },
//       "recordingEnabled": false,
//       "firstMessage": "Hi there! I'm Richa, Fab5 Assistant. How can I assist you today?",
//       "voicemailMessage": "Hi, this is Leo from SmartHome Innovations. Could you please reach back at your earliest convenience?.",
//       "endCallMessage": "Thanks for reaching out to Fab Five Networks. It was great assisting you. Have a wonderful day!",
//       "transcriber": {
//         "model": "nova-2",
//         "language": "en",
//         "provider": "deepgram"
//       },
//       "silenceTimeoutSeconds": 10,
//       "clientMessages": [
//         "transcript",
//         "hang",
//         "function-call",
//         "speech-update",
//         "metadata",
//         "conversation-update"
//       ],
//       "serverMessages": [
//         "end-of-call-report",
//         "status-update",
//         "hang",
//         "function-call"
//       ],
//       "endCallPhrases": [
//         "bye for now",
//         "talk soon"
//       ],
//       "maxDurationSeconds": 262,
//       "backgroundSound": "office",
//       "backchannelingEnabled": true,
//       "backgroundDenoisingEnabled": true,
//       "isServerUrlSecretSet": false
//     },
   
//   ]

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <div className="w-64 border-r bg-background">
        <ScrollArea className="h-full">
          <div className="p-4 space-y-2">
            {assistantsData.map((assistant) => (
              <Button
                key={assistant.id}
                variant={selectedAssistant === assistant.id ? "secondary" : "ghost"}
                className="w-full justify-start"
                onClick={() => {
                  console.log("Assistant ID: ", assistant.id);
                  setSelectedAssistant(assistant.id);
                  setAssistantInfo(assistant);
                }}
              >
                <User className="h-4 w-4" />
                {assistant.name}
              </Button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto">
        <div className="container p-6 space-y-6">
          {/* Stats Section */}
          <div className="flex gap-4 text-sm text-muted-foreground">
            <span>Current No. of Agents: {assistantsData.length}</span>
            <span>Maximum No. of Agents Allowed: 20</span>
          </div>

          {/* Error Alert */}
          {/* <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Error Retrieving Agents!</AlertTitle>
            <AlertDescription>
              Error retrieving agents for subaccount tushar.nextlevel: Invalid VAPI Key
            </AlertDescription>
          </Alert> */}

          {/* Main Card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
              <div className="flex items-center space-x-2">
                <User className="h-5 w-5" />
                <CardTitle>{assistantInfo ? assistantInfo.name : "No Agent Selected"}</CardTitle>
                <div className="flex items-center">
                  <Badge className="cursor-pointer" variant="secondary" onClick={() => {
                    navigator.clipboard.writeText(assistantInfo ? assistantInfo.id : "No Agent Selected");
                    toast({
                      title: "Success",
                      description: "Agent ID copied to clipboard.",
                    });
                  }}>Agent ID: {assistantInfo ? assistantInfo.id : "No Agent Selected"} 📋</Badge>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-sm text-muted-foreground">{assistantInfo ? `${assistantInfo.name} status` : "No Agent Selected"}</span>
                <Switch
                  checked={isEnabled}
                  onCheckedChange={setIsEnabled}
                />
                <Badge variant="constructive">Enabled</Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Agent Name */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <Label>Agent Name</Label>
                  <div className="flex items-center space-x-2">
                    <Label>Recording Enabled</Label>
                    <Switch
                      checked={recordingEnabled}
                      onCheckedChange={setRecordingEnabled}
                    />
                  </div>
                </div>
                <Input
                  icon={<User className="h-4 w-4" />}
                  placeholder={assistantInfo ? assistantInfo.name : "No Agent Selected"}
                />
              </div>

              {/* First Message */}
              <div className="space-y-2">
                <Label>First Message</Label>
                <Textarea
                  placeholder={assistantInfo ? assistantInfo.firstMessage : "No Agent Selected"}
                  className="min-h-[100px]"
                />
              </div>

              {/* End Call Message */}
              <div className="space-y-2">
                <Label>End Call Message</Label>
                <Textarea
                  placeholder={assistantInfo ? assistantInfo.endCallMessage : "No Agent Selected"}
                  className="min-h-[100px]"
                />
              </div>

              {/* End Call Phrases */}
              <div className="space-y-2">
                <Label>Voice Mail Message</Label>
                <Textarea
                  placeholder={assistantInfo ? assistantInfo.voicemailMessage : "No Agent Selected"}
                  className="min-h-[100px]"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}