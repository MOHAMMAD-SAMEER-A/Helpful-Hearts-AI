import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useHelpDraft } from "@/hooks/useHelpDraft";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { Heart, MapPin, Loader2, Sparkles } from "lucide-react";
import { HELP_CATEGORIES, URGENCY_LEVELS, parseSkillTags } from "@/lib/community";

const helpFormSchema = z.object({
  title: z.string().trim().min(4, "Please add a short title (4+ characters)").max(120, "Title must be less than 120 characters"),
  name: z.string().trim().min(1, "Name is required").max(100, "Name must be less than 100 characters"),
  email: z.string().trim().email("Invalid email address").max(255, "Email must be less than 255 characters"),
  phone: z
    .string()
    .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, "Enter 10 digits starting with 6-9")
    .optional()
    .or(z.literal("")),
  location: z.string().trim().min(1, "District/city is required").max(200, "Location must be less than 200 characters"),
  pincode: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit pincode").optional().or(z.literal("")),
  category: z.enum(["food", "transportation", "housing", "healthcare", "childcare", "emotional", "other"], {
    required_error: "Please select a category",
  }),
  urgency: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  skills_needed: z.string().max(250, "Keep skill tags concise").optional().or(z.literal("")),
  details: z.string().trim().min(10, "Please provide at least 10 characters").max(2000, "Details must be less than 2000 characters"),
});

type HelpFormValues = z.infer<typeof helpFormSchema>;

const HelpForm = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const { pendingDraft, clearDraft } = useHelpDraft();
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<HelpFormValues>({
    resolver: zodResolver(helpFormSchema),
    defaultValues: {
      title: "",
      name: "",
      email: "",
      phone: "",
      location: "",
      pincode: "",
      category: undefined,
      urgency: "medium",
      skills_needed: "",
      details: "",
    },
  });

  // Pre-fill profile info when logged in
  useEffect(() => {
    if (!user) return;
    const fetchProfile = async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, email, phone, service_area, pincode")
        .eq("id", user.id)
        .maybeSingle();

      if (profile) {
        if (profile.display_name && !form.getValues("name")) form.setValue("name", profile.display_name);
        if (profile.email && !form.getValues("email")) form.setValue("email", profile.email);
        if (profile.phone && !form.getValues("phone")) form.setValue("phone", profile.phone);
        if (profile.service_area && !form.getValues("location")) form.setValue("location", profile.service_area);
        if (profile.pincode && !form.getValues("pincode")) form.setValue("pincode", profile.pincode);
      }
    };
    fetchProfile();
  }, [user, form]);

  // Apply AI-generated draft cleanly
  useEffect(() => {
    if (!pendingDraft) return;
    form.setValue("title", pendingDraft.title);
    form.setValue("details", pendingDraft.description);
    form.setValue("category", pendingDraft.category);
    form.setValue("urgency", pendingDraft.urgency);
    if (pendingDraft.location) form.setValue("location", pendingDraft.location);
    if (pendingDraft.skills_needed?.length) {
      form.setValue("skills_needed", pendingDraft.skills_needed.join(", "));
    }
    clearDraft();
  }, [pendingDraft, form, clearDraft]);

  const handleSubmit = async (data: HelpFormValues) => {
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please login to submit a help request.",
        variant: "destructive",
      });
      navigate("/auth");
      return;
    }

    setIsSubmitting(true);

    try {
      const { data: inserted, error } = await supabase
        .from("help_requests")
        .insert({
          user_id: user.id,
          title: data.title,
          name: data.name,
          email: data.email,
          phone: data.phone || "",
          location: data.location,
          pincode: data.pincode || null,
          category: data.category,
          urgency: data.urgency,
          skills_needed: parseSkillTags(data.skills_needed || ""),
          details: data.details,
          status: "open",
        })
        .select("id")
        .single();

      if (error) throw error;

      // Best-effort smart matching in the background (non-blocking)
      if (inserted?.id) {
        supabase.functions
          .invoke("find-matches", {
            body: { helpRequestId: inserted.id, persist: true, limit: 5 },
          })
          .catch((matchErr) => {
            console.warn("Background smart match check skipped:", matchErr);
          });
      }

      toast({
        title: "Request Posted",
        description: "Your request is live in the community feed and we're checking for smart matches.",
      });

      form.reset({
        title: "",
        name: data.name,
        email: data.email,
        phone: data.phone,
        location: data.location,
        pincode: data.pincode,
        category: undefined,
        urgency: "medium",
        skills_needed: "",
        details: "",
      });
    } catch (error: unknown) {
      toast({
        title: "Submission Failed",
        description: error instanceof Error ? error.message : "Could not submit your request.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="get-help" className="py-20">
      <div className="container">
        <div className="max-w-2xl mx-auto">
          <Card className="p-6 sm:p-8 shadow-[var(--shadow-card)]">
            <div className="text-center mb-8 space-y-2">
              <Heart className="h-12 w-12 mx-auto text-primary fill-primary" />
              <h2 className="text-3xl font-bold">Request Help</h2>
              <p className="text-muted-foreground">
                Share what you need — or ask the AI assistant in the bottom corner to draft this form for you.
              </p>
              <div className="inline-flex items-center gap-1.5 text-xs text-primary bg-primary/10 px-3 py-1 rounded-full">
                <Sparkles className="h-3.5 w-3.5" />
                Private email &amp; phone are never shown on the public community feed
              </div>
            </div>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-5">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Request Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., Grocery pickup for recovering senior" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Category</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select a category" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {HELP_CATEGORIES.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="urgency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Urgency</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select urgency" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {URGENCY_LEVELS.map((u) => (
                              <SelectItem key={u.id} value={u.id}>
                                {u.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Your Name</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter your name" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input type="email" placeholder="your@email.com" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="location"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          <MapPin className="h-3.5 w-3.5 inline mr-1" />
                          City / District
                        </FormLabel>
                        <FormControl>
                          <Input placeholder="e.g., Bengaluru" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="pincode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Pincode (Optional)</FormLabel>
                        <FormControl>
                          <Input type="text" placeholder="6-digit pincode" maxLength={6} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Phone Number (Optional — Private)</FormLabel>
                      <FormControl>
                        <Input type="tel" placeholder="9876543210" {...field} />
                      </FormControl>
                      <FormDescription>
                        Kept private; coordinate safely via our in-app chat thread first.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="skills_needed"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Helpful Skills (Optional, comma-separated)</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., driving, groceries, first-aid" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="details"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tell Us More</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Describe your situation, preferred timing, and how a neighbor can help..."
                          className="min-h-[120px]"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button type="submit" variant="hero" className="w-full gap-2" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isSubmitting ? "Submitting..." : "Submit Request"}
                </Button>

                {!user && (
                  <p className="text-xs text-center text-muted-foreground">
                    You&apos;ll need to login to submit a help request.
                  </p>
                )}
              </form>
            </Form>
          </Card>
        </div>
      </div>
    </section>
  );
};

export default HelpForm;
