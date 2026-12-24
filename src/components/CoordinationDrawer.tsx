import { useEffect, useState, useRef } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Send, Loader2, Flag, Star, ShieldCheck, CheckCircle2, Play, XCircle, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { getCategoryLabel, getStatusMeta, getUrgencyMeta } from "@/lib/community";
import ReportDialog from "@/components/ReportDialog";
import type { Database } from "@/integrations/supabase/types";

type PublicRequest = Database["public"]["Views"]["public_help_requests"]["Row"];
type MessageRow = Database["public"]["Tables"]["coordination_messages"]["Row"];

interface CoordinationDrawerProps {
  request: PublicRequest | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}

const CoordinationDrawer = ({ request, open, onOpenChange, onUpdated }: CoordinationDrawerProps) => {
  const { user, isAdmin } = useAuth();
  const { toast } = useToast();
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draftMsg, setDraftMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: "help_request" | "message";
    id: string;
    label: string;
  } | null>(null);

  // Rating state
  const [alreadyRated, setAlreadyRated] = useState(false);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  const isRequester = Boolean(user && request && user.id === request.user_id);
  const isHelper = Boolean(user && request && user.id === request.matched_volunteer_id);
  const isParticipant = isRequester || isHelper || isAdmin;
  const normalizedStatus = request?.status === "pending" ? "open" : request?.status ?? "open";
  const otherUserId =
    request && user
      ? user.id === request.user_id
        ? request.matched_volunteer_id
        : request.user_id
      : null;

  useEffect(() => {
    if (!open || !request || !user || !isParticipant) {
      setMessages([]);
      return;
    }

    let isActive = true;
    const load = async () => {
      setLoadingMessages(true);
      try {
        const [{ data: msgData }, { data: ratingData }] = await Promise.all([
          supabase
            .from("coordination_messages")
            .select("*")
            .eq("request_id", request.id)
            .order("created_at", { ascending: true }),
          supabase
            .from("ratings")
            .select("id")
            .eq("request_id", request.id)
            .eq("rater_id", user.id)
            .maybeSingle(),
        ]);
        if (isActive) {
          setMessages(msgData ?? []);
          setAlreadyRated(Boolean(ratingData));
        }
      } finally {
        if (isActive) setLoadingMessages(false);
      }
    };
    void load();

    const suffix =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const channel = supabase
      .channel(`coord-${request.id}-${suffix}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "coordination_messages",
          filter: `request_id=eq.${request.id}`,
        },
        (payload) => {
          if (!isActive) return;
          const incoming = payload.new as MessageRow;
          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        }
      )
      .subscribe();

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [open, request, user, isParticipant]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request || !user || !draftMsg.trim() || sending) return;

    setSending(true);
    try {
      const { error } = await supabase.from("coordination_messages").insert({
        request_id: request.id,
        sender_id: user.id,
        body: draftMsg.trim(),
      });
      if (error) throw error;
      setDraftMsg("");
    } catch (err: unknown) {
      toast({
        title: "Message Failed",
        description: err instanceof Error ? err.message : "Could not send message.",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const transitionStatus = async (newStatus: string) => {
    if (!request || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      const { error } = await supabase.rpc("update_request_status", {
        _request_id: request.id,
        _new_status: newStatus,
      });
      if (error) throw error;

      toast({
        title: "Status Updated",
        description: `Request moved to ${getStatusMeta(newStatus).label}.`,
      });
      onUpdated?.();
    } catch (err: unknown) {
      toast({
        title: "Status Update Failed",
        description: err instanceof Error ? err.message : "Transition not permitted.",
        variant: "destructive",
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request || !user || !otherUserId || submittingRating) return;
    setSubmittingRating(true);
    try {
      const { error } = await supabase.from("ratings").insert({
        request_id: request.id,
        rater_id: user.id,
        ratee_id: otherUserId,
        score,
        comment: comment.trim() || null,
      });
      if (error) throw error;
      setAlreadyRated(true);
      toast({
        title: "Thank You for Your Feedback!",
        description: "Your rating helps build trust across the community.",
      });
      onUpdated?.();
    } catch (err: unknown) {
      toast({
        title: "Could Not Save Rating",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmittingRating(false);
    }
  };

  if (!request) return null;

  const statusMeta = getStatusMeta(normalizedStatus);
  const urgencyMeta = getUrgencyMeta(request.urgency);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full sm:max-w-lg flex flex-col gap-0 p-0">
          <SheetHeader className="p-5 pb-3 border-b space-y-2 text-left">
            <div className="flex flex-wrap items-center gap-2 pr-6">
              <Badge className={statusMeta.badgeClass}>{statusMeta.label}</Badge>
              <Badge className={urgencyMeta.badgeClass}>{urgencyMeta.label}</Badge>
              <Badge variant="outline">{getCategoryLabel(request.category)}</Badge>
            </div>
            <SheetTitle className="text-lg leading-snug">{request.title}</SheetTitle>
            <SheetDescription className="text-xs">
              {request.location}
              {request.pincode ? ` (${request.pincode})` : ""} • Posted by {request.requester_display_name}
            </SheetDescription>

            {/* Lifecycle Controls */}
            {isParticipant && (
              <div className="flex flex-wrap gap-2 pt-2">
                {normalizedStatus === "matched" && (
                  <Button
                    size="sm"
                    variant="hero"
                    className="h-8 text-xs gap-1.5"
                    disabled={updatingStatus}
                    onClick={() => transitionStatus("in_progress")}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Helping
                  </Button>
                )}
                {normalizedStatus === "in_progress" && (
                  <Button
                    size="sm"
                    variant="hero"
                    className="h-8 text-xs gap-1.5"
                    disabled={updatingStatus}
                    onClick={() => transitionStatus("completed")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Completed
                  </Button>
                )}
                {(normalizedStatus === "open" || normalizedStatus === "matched" || normalizedStatus === "in_progress") &&
                  (isRequester || isAdmin) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs gap-1.5"
                      disabled={updatingStatus}
                      onClick={() => transitionStatus("cancelled")}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </Button>
                  )}
                {normalizedStatus === "matched" && isHelper && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1.5"
                    disabled={updatingStatus}
                    onClick={() => transitionStatus("open")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Release Request
                  </Button>
                )}
                {normalizedStatus === "cancelled" && (isRequester || isAdmin) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs gap-1.5"
                    disabled={updatingStatus}
                    onClick={() => transitionStatus("open")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs gap-1 text-muted-foreground hover:text-destructive ml-auto"
                  onClick={() =>
                    setReportTarget({
                      type: "help_request",
                      id: request.id,
                      label: request.title,
                    })
                  }
                >
                  <Flag className="h-3.5 w-3.5" />
                  Report
                </Button>
              </div>
            )}
          </SheetHeader>

          <div className="px-5 py-3 bg-muted/40 border-b flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
            <span>Coordinate handoff safely inside this thread before sharing personal phone numbers.</span>
          </div>

          {/* Messages area */}
          <ScrollArea className="flex-1 p-5">
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted/50 text-xs text-foreground/90 leading-relaxed">
                <p className="font-semibold mb-1">Request Details</p>
                <p>{request.details}</p>
              </div>

              <Separator />

              {loadingMessages ? (
                <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading messages...
                </div>
              ) : messages.length === 0 ? (
                <p className="text-center text-xs text-muted-foreground py-8">
                  No messages yet. Say hello and coordinate a safe time &amp; place to help!
                </p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.sender_id === user?.id;
                  return (
                    <div key={msg.id} className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                      <div
                        className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-sm ${
                          isMine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.body}</p>
                      </div>
                      <div className="flex items-center gap-2 mt-1 px-1">
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {!isMine && (
                          <button
                            type="button"
                            className="text-[10px] text-muted-foreground hover:text-destructive inline-flex items-center gap-0.5"
                            onClick={() =>
                              setReportTarget({
                                type: "message",
                                id: msg.id,
                                label: "Coordination message",
                              })
                            }
                          >
                            <Flag className="h-2.5 w-2.5" />
                            Flag
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Post-completion rating prompt */}
              {normalizedStatus === "completed" && otherUserId && !alreadyRated && (isRequester || isHelper) && (
                <form onSubmit={handleRate} className="p-4 rounded-xl border border-primary/30 bg-primary/5 space-y-3 mt-4">
                  <div className="space-y-0.5">
                    <h4 className="font-semibold text-sm">Rate Your Experience</h4>
                    <p className="text-xs text-muted-foreground">
                      Help build trust by leaving a quick rating for your {isRequester ? "helper" : "neighbor"}.
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setScore(value)}
                        aria-label={`Rate ${value} out of 5 stars`}
                        className="p-1"
                      >
                        <Star
                          className={`h-6 w-6 transition-colors ${
                            value <= score ? "text-amber-500 fill-amber-500" : "text-muted-foreground/40"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <Textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Short thank-you or feedback note (optional)..."
                    className="min-h-[70px] text-xs"
                  />
                  <Button type="submit" size="sm" variant="hero" disabled={submittingRating} className="w-full gap-1.5">
                    {submittingRating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Submit Rating
                  </Button>
                </form>
              )}

              {normalizedStatus === "completed" && alreadyRated && (
                <p className="text-center text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg py-2 px-3">
                  You&apos;ve already rated this completed request. Thank you!
                </p>
              )}

              <div ref={bottomRef} />
            </div>
          </ScrollArea>

          {/* Message composer */}
          {isParticipant && normalizedStatus !== "cancelled" && (
            <form onSubmit={handleSend} className="p-4 border-t bg-background flex gap-2">
              <Input
                value={draftMsg}
                onChange={(e) => setDraftMsg(e.target.value)}
                placeholder="Write a coordination message..."
                disabled={sending}
                aria-label="Coordination message"
                className="flex-1"
              />
              <Button type="submit" variant="hero" size="icon" disabled={sending || !draftMsg.trim()} aria-label="Send message">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {reportTarget && (
        <ReportDialog
          open={Boolean(reportTarget)}
          onOpenChange={(openState) => {
            if (!openState) setReportTarget(null);
          }}
          targetType={reportTarget.type}
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
        />
      )}
    </>
  );
};

export default CoordinationDrawer;
