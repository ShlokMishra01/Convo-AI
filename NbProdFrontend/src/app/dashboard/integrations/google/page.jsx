"use client";
import api from "@/app/allutils/lib/api";

const GooglePage = () => {

    const handleSendEmail = async () => {
        const response = await api.post('/communication/google/send-email', {
            subject: "Welcome to Our Service!",
            email: "devmittal37@gmail.com",
            message: "Hello,\n\nThank you for connecting your Google account with us. We are excited to have you on board and look forward to providing you with the best experience possible.\n\nBest regards,\nThe Team"
        })
        console.log("Email response:", response);
        // Logic to send email
        console.log("Email sent!");
    }

    return (
        <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-bold">Google</h1>
        <p className="text-muted-foreground">
            Connect your Google account to access various features and services.
        </p>
        <div className="flex flex-col gap-4">
            <button onClick={handleSendEmail} className="bg-primary text-primary-foreground py-2 px-4 rounded-md">
            Send Email
            </button>
        </div>
        </div>
    );

};

export default GooglePage;