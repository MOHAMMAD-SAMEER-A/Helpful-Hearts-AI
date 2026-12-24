import { useEffect, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Star, HeartHandshake, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { parseSkillTags } from "@/lib/community";

const profileSchema = z.object({
  display_name: z.string().trim().min(2, "Display name must be at least 2 characters").max(100),
  service_area: z.string().trim().max(150).optional().or(z.literal("")),
  pincode: z.string().regex(/^\d{6}$/, "Enter a valid 6-digit pincode").optional().or(z.literal("")),
  skills: z.string().max(300).optional().or(z.literal("")),
  bio: z.string().max(500).optional().or(z.literal("")),
  is_available: z.boolean(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const ProfileSettingsCard = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState({ completed: 0, rating: 0, count: 0 });

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      display_name: "",
      service_area: "",
      pincode: "",
      skills: "",
      bio: "",
      is_available: true,
    },
  });

  useEffect(() => {
    if (!user) return;
    const loadProfile = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle();
        if (!error && data) {
          form.reset({
            display_name: data.display_name ?? "",
            service_area: data.service_area ?? "",
            pincode: data.pincode ?? "",
            skills: (data.skills ?? []).join(", "),
            bio: data.bio ?? "",
            is_available: data.is_available !== false,
          });
          setStats({
            completed: data.completed_helps_count ?? 0,
            rating: Number(data.average_rating ?? 0),
            count: data.ratings_count ?? 0,
          });
        }
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, [user, form]);

  const handleSave = async (values: ProfileFormValues) => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          display_name: values.display_name,
          service_area: values.service_area || null,
          pincode: values.pincode || null,
          skills: parseSkillTags(values.skills || ""),
          bio: values.bio || null,
          is_available: values.is_available,
        })
        .eq("id", user.id);

      if (error) throw error;

      toast({
        title: "Profile Saved",
        description: "Your skills, availability, and trust profile are up to date.",
      });
    } catch (err: unknown) {
      toast({
        title: "Save Failed",
        description: err instanceof Error ? err.message : "Could not update profile.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card className="p-6 space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
      </Card>
    );
  }

  return (
    <Card className="p-6 max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b">
        <div>
          <h3 className="text-xl font-semibold">Trust &amp; Helper Profile</h3>
          <p className="text-sm text-muted-foreground">
            Your email and phone stay private. Only your skills, area, and reputation appear publicly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="gap-1.5 py-1">
            <HeartHandshake className="h-3.5 w-3.5 text-primary" />
            {stats.completed} Completed Helps
          </Badge>
          <Badge variant="outline" className="gap-1.5 py-1">
            <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
            {stats.count > 0 ? `${stats.rating.toFixed(1)} (${stats.count})` : "New Helper"}
          </Badge>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSave)} className="space-y-5">
          <FormField
            control={form.control}
            name="is_available"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-lg border p-4 bg-muted/30">
                <div className="space-y-0.5">
                  <FormLabel className="text-sm font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Available to Help
                  </FormLabel>
                  <FormDescription className="text-xs">
                    Boosts your ranking for urgent nearby community requests.
                  </FormDescription>
                </div>
                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="display_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Display Name</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="service_area"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Service Area / City</FormLabel>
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
                  <FormLabel>Pincode</FormLabel>
                  <FormControl>
                    <Input placeholder="6-digit pincode" maxLength={6} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="skills"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Skills &amp; Tags (comma-separated)</FormLabel>
                <FormControl>
                  <Input placeholder="driving, groceries, first-aid, tutoring" {...field} />
                </FormControl>
                <FormDescription className="text-xs">
                  Used directly in our explainable weighted smart-matching score.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="bio"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Short Bio</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Share a quick note about how you love helping your neighborhood..."
                    className="min-h-[90px]"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button type="submit" variant="hero" disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Profile
          </Button>
        </form>
      </Form>
    </Card>
  );
};

export default ProfileSettingsCard;
