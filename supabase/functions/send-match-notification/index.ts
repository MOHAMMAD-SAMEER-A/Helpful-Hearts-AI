import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@4.0.0";
import { handleCorsPreflight, jsonResponse, errorResponse } from "../_shared/cors.ts";
import { createServiceClient, getAuthenticatedUser } from "../_shared/auth.ts";

interface NotificationRequest {
  helpRequest: {
    id: string;
    title?: string;
    name: string;
    email: string;
    category: string;
    location: string;
    pincode?: string;
    details: string;
  };
  volunteer: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    location: string;
    pincode?: string;
  };
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return errorResponse(req, "Method not allowed", 405, "METHOD_NOT_ALLOWED");
  }

  try {
    const supabase = createServiceClient();
    const { user, error: authError } = await getAuthenticatedUser(req, supabase);
    if (authError || !user) {
      return errorResponse(req, authError ?? "Unauthorized", 401, "UNAUTHORIZED");
    }

    const payload = (await req.json()) as Partial<NotificationRequest>;
    if (!payload.helpRequest?.email || !payload.volunteer?.email) {
      return errorResponse(req, "Both helpRequest and volunteer email addresses are required", 400, "INVALID_PAYLOAD");
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL")?.trim() || "Community Help <onboarding@resend.dev>";

    if (!resendApiKey) {
      console.log(
        "[send-match-notification] RESEND_API_KEY not configured — skipping email send gracefully.",
        { helpRequestId: payload.helpRequest.id, volunteerId: payload.volunteer.id }
      );
      return jsonResponse(
        req,
        {
          success: true,
          skipped: true,
          reason: "RESEND_API_KEY is not configured yet. In-app notification remains active.",
        },
        200
      );
    }

    const resend = new Resend(resendApiKey);
    const { helpRequest, volunteer } = payload as NotificationRequest;

    const reqName = escapeHtml(helpRequest.name || "Neighbor");
    const reqCategory = escapeHtml(helpRequest.category || "community help");
    const reqLocation = escapeHtml(helpRequest.location || "");
    const reqPincode = helpRequest.pincode ? ` (${escapeHtml(helpRequest.pincode)})` : "";
    const reqDetails = escapeHtml(helpRequest.details || "");
    const reqEmail = escapeHtml(helpRequest.email);

    const volName = escapeHtml(volunteer.name || "Volunteer");
    const volLocation = escapeHtml(volunteer.location || "");
    const volPincode = volunteer.pincode ? ` (${escapeHtml(volunteer.pincode)})` : "";
    const siteUrl = Deno.env.get("SITE_URL")?.trim() || "";
    const dashboardLink = siteUrl ? `${siteUrl.replace(/\/+$/, "")}/dashboard` : "";

    const helpSeekerEmailResponse = await resend.emails.send({
      from: fromEmail,
      to: [helpRequest.email],
      subject: "Great News! A Helper Matched With Your Request",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
          <h1 style="color: #e86f4a;">Good News, ${reqName}!</h1>
          <p style="font-size: 16px; line-height: 1.6;">
            A caring neighbor is ready to help you with <strong>${reqCategory}</strong> in your area.
          </p>
          <div style="background-color: #f9fafb; padding: 18px; border-radius: 10px; margin: 20px 0;">
            <h2 style="margin-top: 0; font-size: 18px;">Helper Overview</h2>
            <p><strong>Name:</strong> ${volName}</p>
            <p><strong>Area:</strong> ${volLocation}${volPincode}</p>
          </div>
          <p style="font-size: 14px; color: #4b5563;">
            For your safety, please coordinate handoff details inside the Helpful-Hearts in-app chat thread before sharing personal phone numbers.
            ${dashboardLink ? `<br/><br/><a href="${escapeHtml(dashboardLink)}" style="color: #e86f4a; font-weight: 600;">Open Coordination Thread &rarr;</a>` : ""}
          </p>
        </div>
      `,
    });

    const volunteerEmailResponse = await resend.emails.send({
      from: fromEmail,
      to: [volunteer.email],
      subject: "New Community Help Match",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
          <h1 style="color: #e86f4a;">Thank You for Stepping Up, ${volName}!</h1>
          <p style="font-size: 16px; line-height: 1.6;">
            You've been matched with a <strong>${reqCategory}</strong> request in ${reqLocation}${reqPincode}.
          </p>
          <div style="background-color: #fef3c7; padding: 18px; border-radius: 10px; margin: 20px 0;">
            <h2 style="margin-top: 0; font-size: 18px; color: #92400e;">Request Details</h2>
            <p><strong>Requester:</strong> ${reqName}</p>
            <p><strong>Area:</strong> ${reqLocation}${reqPincode}</p>
            <p><strong>Details:</strong> ${reqDetails}</p>
            <p><strong>Contact:</strong> ${reqEmail}</p>
          </div>
          <p style="font-size: 14px; color: #4b5563;">
            Use the Helpful-Hearts coordination thread to confirm availability and arrange a safe handoff.
            ${dashboardLink ? `<br/><br/><a href="${escapeHtml(dashboardLink)}" style="color: #e86f4a; font-weight: 600;">Open Coordination Thread &rarr;</a>` : ""}
          </p>
        </div>
      `,
    });

    return jsonResponse(req, {
      success: true,
      skipped: false,
      helpSeekerEmailId: helpSeekerEmailResponse.data?.id ?? null,
      volunteerEmailId: volunteerEmailResponse.data?.id ?? null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to send match notifications";
    console.error("Error in send-match-notification function:", message);
    return errorResponse(req, message, 500, "INTERNAL_ERROR");
  }
});
