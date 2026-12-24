import { useState } from "react";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Flag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";

const reportSchema = z.object({
  reason: z.string().min(2, "Please choose a reason").max(120),
  details: z.string().max(1500, "Keep details under 1500 characters").optional(),
});

const REPORT_REASONS = [
  "Spam or misleading post",
  "Harassment or unsafe behavior",
  "Scam or suspicious payment request",
  "Inappropriate content",
  "Other safety concern",
] as const;

interface ReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: "help_request" | "message" | "user";
  targetId: string;
  targetLabel?: string;
}

const ReportDialog = ({ open, onOpenChange, targetType, targetId, targetLabel }: ReportDialogProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please sign in to submit a safety report.",
        variant: "destructive",
      });
      return;
    }

    const parsed = reportSchema.safeParse({ reason, details });
    if (!parsed.success) {
      toast({
        title: "Validation Error",
        description: parsed.error.issues[0]?.message ?? "Please review your report.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from("safety_reports").insert({
        reporter_id: user.id,
        target_type: targetType,
        target_id: targetId,
        reason: parsed.data.reason,
        details: parsed.data.details?.trim() || null,
      });

      if (error) throw error;

      toast({
        title: "Report Submitted",
        description: "Thank you for helping keep our community safe. Moderators will review this promptly.",
      });
      setDetails("");
      onOpenChange(false);
    } catch (err: unknown) {
      toast({
        title: "Could Not Submit Report",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-destructive" />
            Report Safety Concern
          </DialogTitle>
          <DialogDescription>
            {targetLabel
              ? `Flagging: ${targetLabel}. Our moderation team reviews all reports confidentially.`
              : "Our moderation team reviews all safety reports confidentially."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="report-reason">Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="report-reason">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {REPORT_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-details">Additional details (optional)</Label>
            <Textarea
              id="report-details"
              placeholder="Share any context that helps moderators review this quickly..."
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="min-h-[90px]"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting} className="gap-2">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ReportDialog;
