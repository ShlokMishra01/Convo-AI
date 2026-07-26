"use client";
import { useState, useEffect } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import Papa from "papaparse";
import { useQuery, useQueryClient } from "@tanstack/react-query"; // Import useQueryClient
import { useApi } from "@/app/allutils/hooks/useApi";
import { Checkbox } from "@/components/ui/checkbox";
import { Table } from "@/components/ui/table"; // Assuming you have a Table component
import { useAuthStore } from "@/app/allutils/store/authStore";
import { toast } from "sonner";

export default function CallForm() {
  const api = useApi();
  const queryClient = useQueryClient(); // Initialize queryClient
  const [selectedAssistant, setSelectedAssistant] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [assistants, setAssistants] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [tab, setTab] = useState(0);
  // const { toast } = useToast();

  const [broadcastName, setBroadcastName] = useState("");
  const [contacts, setContacts] = useState([]);
  const [selectedContacts, setSelectedContacts] = useState([]);
  const [BisLoading, setBIsLoading] = useState(false);
  const [sendNow, setSendNow] = useState(true);
  const [scheduledDate, setScheduledDate] = useState(""); // New state for date
  const [scheduledTime, setScheduledTime] = useState(""); // New state for time
  const [broadcastStatus, setBroadcastStatus] = useState(""); // New state for broadcast status
  const [consentChecked, setConsentChecked] = useState(false); // New state for consent checkbox
  const { activeUserId, activeAgencyId } = useAuthStore();

  const handleFileChange = (event) => {
    const file = event.target.files[0];
    if (file) {
      Papa.parse(file, {
        header: true, // Use the first row as header
        skipEmptyLines: true, // Skip empty lines
        complete: (results) => {
          console.log("Parsed CSV results:", results.data);
          setContacts(results.data); // Set the parsed data to state
        },
        error: (error) => {
          // console.error("Error parsing CSV:", error);
        },
      });
    }
  };

  const handleAddBroadcast = () => {
    if (!consentChecked) {
      toast({
        variant: "destructive",
        title: "Consent Required",
        description:
          "Please confirm consent for promotional and informational purposes.",
      });
      return;
    }
    createBroadcast();
  };

  // // Fetch assistants on component mount
  // useEffect(() => {
  //   console.log(process.env.NEXT_PUBLIC_VAPI_TOKEN);
  //   const fetchAssistants = async () => {
  //     try {
  //       const client = new VapiClient({
  //         token: "87a05ada-bc39-4d3d-823b-cbb100c3f670",
  //       });
  //       const response = await client.assistants.list();

  //       setAssistants(response);
  //     } catch (error) {
  //       console.error("Error fetching assistants:", error);
  //       toast({
  //         variant: "destructive",
  //         title: "Error",
  //         description: "Failed to fetch assistants. Please try again later.",
  //       });
  //     }
  //   };
  //   fetchAssistants();
  // }, [toast]);

  const handleCall = async () => {
    // Validation
    if (!selectedAssistant || !phoneNumber) {
      toast.error("Please select an agent and enter a phone number.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await api.post("/vola-ai/create-call", {
        assistantId: selectedAssistant,
        phoneNumber: phoneNumber,
      });
      if (response.status == 200) {
        toast.success("Call initiated successfully.");
      }
    } catch (error) {
      // console.error("Error initiating call:", error);
      toast.error("Failed to initiate call. Please try again later.");
    } finally {
      setIsLoading(false);
      // Optional: Reset form
      setPhoneNumber("");
      setSelectedAssistant("");
    }
  };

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
    isLoading: assistantIsLoading,
  } = useQuery({
    queryKey: ["assistants", activeUserId, activeAgencyId],
    queryFn: fetchAssistants,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: false, // Prevent refetching when the window is focused
    refetchOnMount: false,
  });
  const fetchBroadcasts = async () => {
    try {
      const response = await api.post("/vola-ai/get-broadcast", {});

      if (response.status !== 200) {
        throw new Error("Failed to fetch broadcasts");
      }

      return response.data.response || []; // Ensure a default value is returned
    } catch (error) {
      // console.error("Error fetching broadcasts:", error);
      return []; // Return an empty array on error to prevent undefined
    }
  };

  const {
    data: BroadcastData,
    error: BroadcastError,
    isLoading: broadCastIsLoading,
  } = useQuery({
    queryKey: ["broadcasts", activeUserId, activeAgencyId],
    queryFn: fetchBroadcasts,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: false, // Prevent refetching when the window is focused
    refetchOnMount: false,
  });
  const createBroadcast = async () => {
    try {
      const response = await api.post("/vola-ai/create-broadcast", {
        broadcastName: broadcastName,
        scheduled: !sendNow,
        startTime:
          scheduledDate && scheduledTime
            ? new Date(`${scheduledDate}T${scheduledTime}`).toISOString()
            : null,
        data: selectedContacts,

        assistantId: selectedAssistant,
        assistantName:
          assistants.find((assistant) => assistant.id === selectedAssistant)
            ?.name || "Unknown Agent",
      });

      if (response.status === 201) {
        toast.success("Broadcast added successfully.");
        queryClient.invalidateQueries(["broadcasts"]); // Invalidate the broadcasts query
      }
    } catch (error) {
      // console.error("Error creating broadcast:", error);
    }
  };

  const checkBroadcast = async (name) => {
    if (name) {
      try {
        const response = await api.post("/vola-ai/check-broadcast", {
          broadcastName: name,
        });

        if (response.status === 200) {
          setBroadcastStatus("Valid Broadcast Name");
        } else {
          setBroadcastStatus("Broadcast already taken");
        }
      } catch (error) {
        // console.error("Error checking broadcast:", error);
        setBroadcastStatus("Error checking broadcast");
      }
    } else {
      setBroadcastStatus("");
    }
  };

  const handleBroadcastBlur = () => {
    checkBroadcast(broadcastName);
  };

  const handleCheckboxChange = (contact) => {
    if (selectedContacts.includes(contact)) {
      setSelectedContacts(selectedContacts.filter((c) => c !== contact));
    } else {
      setSelectedContacts([...selectedContacts, contact]);
    }
  };

  const handleSelectAll = () => {
    if (selectedContacts.length === contacts.length) {
      setSelectedContacts([]);
    } else {
      setSelectedContacts(contacts);
    }
  };

  if (error) return <div>Error: {error.message}</div>;
  return (
    <div className=" h-screen">
      <div className="flex justify-between items-center p-2 px-4 border-b border-border">
        <p className="text-base font-medium">
          {tab === 0 ? (
            "Schedule Broadcast"
          ) : (
            <>
              <span className="mr-2" onClick={() => setTab(0)}>
                🔙
              </span>
              <span>Schedule Broadcast</span>
            </>
          )}
        </p>
        <div className="flex flex-row items-center gap-4">
          <p className="text-sm">
            Concurrent call limit: 10 calls at the same time
          </p>
          <div className="flex flex-row items-center gap-4">
            <Button
              onClick={() => setTab(1)}
              className="px-2 py-1 rounded"
            >
              New Broadcast
            </Button>
            <Button
              onClick={() => setTab(2)}
              className="px-2 py-1 rounded"
              variant="secondary"
            >
              Call Single Number
            </Button>
          </div>
        </div>
      </div>
      <div className="p-4 h-full">
        {tab == 0 && (
          <div className="text-center mb-2 h-[80%] verflow-y-auto">
            <Table className="p-4">
              <thead>
                <tr>
                  <th className="p-2"></th>
                  <th className="p-2">Broadcast Name</th>
                  <th className="p-2">Total Recipients</th>
                  <th className="p-2">Successful</th>
                  <th className="p-2">Broadcast Time</th>
                  <th className="p-2">Agent Name</th>
                </tr>
              </thead>
              <tbody className="text-center">
                {broadCastIsLoading ? (
                  <tr>
                    <td colSpan={6} className="text-center p-2">
                      Loading broadcasts...
                    </td>
                  </tr>
                ) : BroadcastData.length > 0 ? (
                  BroadcastData.map((broadcast) => (
                    <tr key={broadcast.broadcastName}>
                      <td className="p-2">
                        {/* Placeholder for any future actions */}
                      </td>
                      <td className="p-2 text-primary cursor-pointer">
                        {broadcast.broadcastName}
                      </td>
                      <td className="p-2">{broadcast.callDetails.length}</td>
                      <td className="p-2">
                        {
                          broadcast.callDetails.filter(
                            (phone) => phone.successful
                          ).length
                        }
                      </td>
                      <td className="p-2">
                        {new Date(broadcast.startTime).toLocaleString()}
                      </td>
                      <td className="p-2">
                        {broadcast.assistant?.name || "Unknown Agent"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="text-center p-2">
                      No broadcasts available.
                    </td>
                  </tr>
                )}
              </tbody>
            </Table>
          </div>
        )}
        {tab == 2 && (
          <>
            <Card className="w-[350px] mx-auto">
              <CardHeader>
                <CardTitle className="text-2xl font-bold text-center">
                  AI Call Demo
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Select
                  value={selectedAssistant}
                  onValueChange={setSelectedAssistant}
                  disabled={isLoading}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Agent" />
                  </SelectTrigger>
                  <SelectContent>
                    {assistantsData?.map((assistant) => (
                      <SelectItem key={assistant.id} value={assistant.id}>
                        {assistant.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  type="tel"
                  placeholder="Enter phone number"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  disabled={isLoading}
                />

                <Button
                  className="w-full"
                  onClick={handleCall}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Initiating Call...
                    </>
                  ) : (
                    "Call"
                  )}
                </Button>
              </CardContent>
            </Card>
          </>
        )}
        {tab == 1 && (
          <div className="p-4">
            <h1 className="text-2xl font-bold mb-4">Create Broadcast</h1>

            <div className="mb-4">
              <label className="block text-sm font-medium mb-1">
                Broadcast name
              </label>
              <Input
                value={broadcastName}
                onChange={(e) => setBroadcastName(e.target.value)}
                onBlur={handleBroadcastBlur} // Add onBlur event
                placeholder="Untitled_081120240566"
              />
              {broadcastStatus && (
                <p
                  className={`text-sm ${
                    broadcastStatus === "Valid Broadcast Name"
                      ? "text-success"
                      : "text-destructive"
                  }`}
                >
                  {broadcastStatus}
                </p>
              )}{" "}
              {/* Display status */}
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium mb-1">
                Select AI Agent
              </label>
              <Select
                value={selectedAssistant}
                onValueChange={setSelectedAssistant}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select AI Agent" />
                </SelectTrigger>
                <SelectContent>
                  {assistantsData?.map((assistant) => (
                    <SelectItem key={assistant.id} value={assistant.id}>
                      {assistant.name}
                    </SelectItem>
                  ))}
                  {/* Add more assistants as needed */}
                </SelectContent>
              </Select>
            </div>

            <div className="mb-4">
              <p className="text-sm mb-1">Who do you want to send it to?</p>
              <div className="flex gap-2 mt-2">
                <h1 onClick={handleFileChange}>Import Contacts</h1>
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  className="mb-2"
                />
              </div>
              {/* <p className="text-sm ">Exclude invalid contacts</p> */}
            </div>

            <div className="text-center mb-2 h-[300px] overflow-y-auto">
              <Table>
                <thead>
                  <tr>
                    <th>
                      <Checkbox
                        checked={selectedContacts.length === contacts.length}
                        onCheckedChange={handleSelectAll}
                      />
                    </th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Allow broadcast</th>
                  </tr>
                </thead>
                <tbody className="text-center mb-2">
                  {contacts.map((contact) => (
                    <tr key={contact.Phone}>
                      <td>
                        <Checkbox
                          checked={selectedContacts.some(
                            (c) => c.Phone === contact.Phone
                          )}
                          onCheckedChange={() => handleCheckboxChange(contact)}
                        />
                      </td>
                      <td>{contact.Name}</td>
                      <td>{contact.Phone}</td>
                      <td>{contact.AllowBroadcast === "true" ? "✅" : "❌"}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <div className="mb-4 ">
              <p className="text-sm mb-1">When do you want to send it?</p>
              <div className="flex flex-col gap-2">
                <label>
                  <input
                    type="radio"
                    name="sendTime"
                    value="now"
                    checked={sendNow}
                    onChange={() => setSendNow(true)}
                  />{" "}
                  Send now
                </label>
                <label>
                  <input
                    type="radio"
                    name="sendTime"
                    value="schedule"
                    checked={!sendNow}
                    onChange={() => setSendNow(false)}
                  />{" "}
                  Schedule for a specific time
                </label>
              </div>
              {!sendNow && (
                <div className="flex  gap-2 mt-4">
                  <div className="flex flex-col ">
                    <label className="text-sm mb-1">Date</label>
                    <input
                      type="date"
                      className="border rounded p-2"
                      required
                      value={scheduledDate} // Bind the date input to state
                      onChange={(e) => setScheduledDate(e.target.value)} // Update state on change
                    />
                  </div>
                  <div className="flex flex-col ">
                    <label className="text-sm mb-1">Time (GMT+8)</label>
                    <input
                      type="time"
                      className="border rounded p-2"
                      required
                      value={scheduledTime} // Bind the time input to state
                      onChange={(e) => setScheduledTime(e.target.value)} // Update state on change
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="mb-4 flex items-start space-x-2">
              <Checkbox
                id="consent"
                checked={consentChecked}
                onCheckedChange={setConsentChecked}
              />
              <label
                htmlFor="consent"
                className="text-sm text-muted-foreground leading-tight"
              >
                I confirm that our company has obtained explicit consent from
                the customers listed in the uploaded file to be contacted for
                promotional and informational purposes. We acknowledge that all
                data shared complies with applicable data protection laws and
                regulations.
              </label>
            </div>

            <Button
              onClick={handleAddBroadcast}
              className=""
              disabled={isLoading || !consentChecked}
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Adding Broadcast...
                </>
              ) : (
                "Add Broadcast"
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
