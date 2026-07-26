import { redirect } from "next/navigation";

/*
 * The Lead Sources catalogue routes every card to /dashboard/lead-sources/<id>,
 * but Zoho's connect UI has always lived under /dashboard/integrations/zoho.
 * Rather than move a working page (and its callback/leads/mapping siblings),
 * this bridges the catalogue link to it so the Zoho card stops 404-ing.
 */
export default function ZohoLeadSourceRedirect() {
  redirect("/dashboard/integrations/zoho");
}
