import { useState, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { X, Send, Sparkles, Loader2, RotateCcw, ArrowRight, AlertCircle } from "lucide-react";
import chatbotIcon from "@/assets/chatbot-icon.png";
import { supabase } from "@/integrations/supabase/client";
import { useHelpDraft } from "@/hooks/useHelpDraft";
import { useToast } from "@/hooks/use-toast";
import { getCategoryLabel, getUrgencyMeta, type HelpRequestDraft } from "@/lib/community";

const messageSchema = z.string().trim().min(1).max(1500);

type ChatMode = "chat" | "draft";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  draft?: HelpRequestDraft;
  error?: boolean;
  retryPrompt?: string;
}

const STARTER_CHIPS: Record<ChatMode, string[]> = {
  chat: [
    "What help is needed right now?",
    "How do I become a volunteer?",
    "Safety tips for meeting helpers",
  ],
  draft: [
    "Need urgent grocery pickup in Bengaluru tomorrow",
    "Looking for a ride to clinic Friday morning",
    "Need help carrying water cans upstairs",
  ],
};

const INITIAL_MESSAGE: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm your Helpful-Hearts AI Care Assistant powered by Gemini. Ask about active community needs, safety tips, or switch to Draft Request to turn a plain message into a ready-to-submit help request.",
};

const AIChatbot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { setPendingDraft } = useHelpDraft();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const sendMessage = async (rawText: string, overrideMode?: ChatMode) => {
    const parsed = messageSchema.safeParse(rawText);
    if (!parsed.success || isLoading) return;

    const activeMode = overrideMode ?? mode;
    const text = parsed.data;
    const userMsg: ChatMessage = { role: "user", content: text };
    const nextHistory = [...messages, userMsg];

    setMessages(nextHistory);
    setInput("");
    setIsLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke("ai-assistant", {
        body: {
          mode: activeMode,
          message: text,
          history: nextHistory
            .filter((m) => !m.error)
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content })),
        },
      });

      if (error) {
        throw new Error(error.message || "Could not reach AI assistant");
      }

      const replyText =
        typeof data?.reply === "string" && data.reply.trim()
          ? data.reply.trim()
          : "I'm here to help — could you share a little more detail?";

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: replyText,
          draft: data?.draft as HelpRequestDraft | undefined,
        },
      ]);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Something went wrong while contacting the assistant.";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: message,
          error: true,
          retryPrompt: text,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplyDraft = (draft: HelpRequestDraft) => {
    setPendingDraft(draft);
    setIsOpen(false);
    toast({
      title: "Draft Applied",
      description: `"${draft.title}" has been loaded into the Request Help form.`,
    });

    if (location.pathname !== "/") {
      navigate("/");
      setTimeout(() => {
        document.getElementById("get-help")?.scrollIntoView({ behavior: "smooth" });
      }, 200);
    } else {
      document.getElementById("get-help")?.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <>
      <Button
        onClick={() => setIsOpen((prev) => !prev)}
        variant="hero"
        size="icon"
        aria-label={isOpen ? "Close AI Care Assistant" : "Open AI Care Assistant"}
        className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg z-40 hover:scale-110 transition-transform"
      >
        {isOpen ? (
          <X className="h-6 w-6" />
        ) : (
          <img src={chatbotIcon} alt="AI Assistant" className="h-8 w-8" />
        )}
      </Button>

      {isOpen && (
        <Card
          role="dialog"
          aria-label="Helpful-Hearts AI Care Assistant"
          className="fixed bottom-24 right-4 sm:right-6 w-[calc(100vw-2rem)] sm:w-[400px] h-[540px] max-h-[calc(100vh-8rem)] shadow-2xl z-40 flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="p-4 border-b bg-gradient-warm text-primary-foreground">
            <div className="flex items-center gap-3 mb-3">
              <img src={chatbotIcon} alt="" className="h-9 w-9 rounded-full bg-white/20 p-0.5" />
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-sm">AI Care Assistant</h3>
                <p className="text-xs text-primary-foreground/85 flex items-center gap-1">
                  <Sparkles className="h-3 w-3" />
                  Live Gemini guidance & request drafting
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-white/20"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <Tabs value={mode} onValueChange={(v) => setMode(v as ChatMode)} className="w-full">
              <TabsList className="grid w-full grid-cols-2 h-8 bg-black/15 text-primary-foreground">
                <TabsTrigger
                  value="chat"
                  className="text-xs data-[state=active]:bg-background data-[state=active]:text-foreground"
                >
                  Community Q&amp;A
                </TabsTrigger>
                <TabsTrigger
                  value="draft"
                  className="text-xs data-[state=active]:bg-background data-[state=active]:text-foreground"
                >
                  Draft Request
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-background">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex flex-col ${message.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] p-3 rounded-xl text-sm whitespace-pre-wrap leading-relaxed ${
                    message.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : message.error
                      ? "bg-destructive/10 text-destructive border border-destructive/20"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {message.error && (
                    <div className="flex items-center gap-1.5 font-medium mb-1">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Connection issue
                    </div>
                  )}
                  {message.content}
                  {message.error && message.retryPrompt && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2 h-7 text-xs gap-1"
                      onClick={() => sendMessage(message.retryPrompt!)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </Button>
                  )}
                </div>

                {message.draft && (
                  <Card className="mt-2 w-full max-w-[95%] p-3 border-primary/30 bg-primary/5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-foreground truncate">
                        {message.draft.title}
                      </span>
                      <Badge className={`text-[10px] shrink-0 ${getUrgencyMeta(message.draft.urgency).badgeClass}`}>
                        {getUrgencyMeta(message.draft.urgency).label}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-3">
                      {message.draft.description}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {getCategoryLabel(message.draft.category)}
                      </Badge>
                      {message.draft.location && (
                        <Badge variant="outline" className="text-[10px]">
                          {message.draft.location}
                        </Badge>
                      )}
                      {message.draft.skills_needed?.map((skill) => (
                        <Badge key={skill} variant="secondary" className="text-[10px]">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                    <Button
                      size="sm"
                      variant="hero"
                      className="w-full h-8 text-xs gap-1.5"
                      onClick={() => handleApplyDraft(message.draft!)}
                    >
                      Use This Draft
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Card>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                {mode === "draft" ? "Drafting structured request..." : "Thinking..."}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick-prompt starter chips */}
          <div className="px-3 pt-2 pb-1 border-t bg-muted/30 flex gap-1.5 overflow-x-auto no-scrollbar">
            {STARTER_CHIPS[mode].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => sendMessage(chip, mode)}
                disabled={isLoading}
                className="text-[11px] whitespace-nowrap px-2.5 py-1 rounded-full bg-background border border-border hover:border-primary hover:text-primary transition-colors shrink-0 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 bg-background flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === "draft"
                  ? "Describe the help you need..."
                  : "Ask a question about the community..."
              }
              disabled={isLoading}
              aria-label="Message input"
              className="flex-1 text-sm"
            />
            <Button
              type="submit"
              variant="hero"
              size="icon"
              disabled={isLoading || !input.trim()}
              aria-label="Send message"
            >
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        </Card>
      )}
    </>
  );
};

export default AIChatbot;
