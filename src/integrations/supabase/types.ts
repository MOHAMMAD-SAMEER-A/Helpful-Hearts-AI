export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      coordination_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          request_id: string
          sender_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          request_id: string
          sender_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          request_id?: string
          sender_id?: string
        }
        Relationships: []
      }
      help_requests: {
        Row: {
          cancelled_at: string | null
          category: string
          completed_at: string | null
          created_at: string
          details: string
          email: string
          id: string
          in_progress_at: string | null
          location: string
          matched_at: string | null
          matched_volunteer_id: string | null
          name: string
          phone: string
          pincode: string | null
          skills_needed: string[]
          status: string
          title: string | null
          updated_at: string
          urgency: string
          user_id: string
        }
        Insert: {
          cancelled_at?: string | null
          category: string
          completed_at?: string | null
          created_at?: string
          details: string
          email: string
          id?: string
          in_progress_at?: string | null
          location: string
          matched_at?: string | null
          matched_volunteer_id?: string | null
          name: string
          phone: string
          pincode?: string | null
          skills_needed?: string[]
          status?: string
          title?: string | null
          updated_at?: string
          urgency?: string
          user_id: string
        }
        Update: {
          cancelled_at?: string | null
          category?: string
          completed_at?: string | null
          created_at?: string
          details?: string
          email?: string
          id?: string
          in_progress_at?: string | null
          location?: string
          matched_at?: string | null
          matched_volunteer_id?: string | null
          name?: string
          phone?: string
          pincode?: string | null
          skills_needed?: string[]
          status?: string
          title?: string | null
          updated_at?: string
          urgency?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          metadata: Json
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          metadata?: Json
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          metadata?: Json
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          average_rating: number
          bio: string | null
          completed_helps_count: number
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          is_available: boolean
          phone: string | null
          pincode: string | null
          ratings_count: number
          service_area: string | null
          skills: string[]
          updated_at: string
        }
        Insert: {
          average_rating?: number
          bio?: string | null
          completed_helps_count?: number
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          is_available?: boolean
          phone?: string | null
          pincode?: string | null
          ratings_count?: number
          service_area?: string | null
          skills?: string[]
          updated_at?: string
        }
        Update: {
          average_rating?: number
          bio?: string | null
          completed_helps_count?: number
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          is_available?: boolean
          phone?: string | null
          pincode?: string | null
          ratings_count?: number
          service_area?: string | null
          skills?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      ratings: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          ratee_id: string
          rater_id: string
          request_id: string
          score: number
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          ratee_id: string
          rater_id: string
          request_id: string
          score: number
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          ratee_id?: string
          rater_id?: string
          request_id?: string
          score?: number
        }
        Relationships: []
      }
      request_matches: {
        Row: {
          created_at: string
          id: string
          match_reasons: string[]
          match_score: number
          request_id: string
          status: string
          updated_at: string
          volunteer_user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          match_reasons?: string[]
          match_score?: number
          request_id: string
          status?: string
          updated_at?: string
          volunteer_user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_reasons?: string[]
          match_score?: number
          request_id?: string
          status?: string
          updated_at?: string
          volunteer_user_id?: string
        }
        Relationships: []
      }
      safety_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: string
          reporter_id: string
          resolution_note: string | null
          reviewed_by: string | null
          status: string
          target_id: string
          target_type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reporter_id: string
          resolution_note?: string | null
          reviewed_by?: string | null
          status?: string
          target_id: string
          target_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          resolution_note?: string | null
          reviewed_by?: string | null
          status?: string
          target_id?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      volunteer_applications: {
        Row: {
          availability: string
          categories: string[]
          created_at: string
          email: string
          id: string
          location: string
          name: string
          phone: string
          pincode: string | null
          skills: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          availability: string
          categories: string[]
          created_at?: string
          email: string
          id?: string
          location: string
          name: string
          phone: string
          pincode?: string | null
          skills: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          availability?: string
          categories?: string[]
          created_at?: string
          email?: string
          id?: string
          location?: string
          name?: string
          phone?: string
          pincode?: string | null
          skills?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_help_requests: {
        Row: {
          category: string
          completed_at: string | null
          created_at: string
          details: string
          id: string
          in_progress_at: string | null
          location: string
          matched_at: string | null
          matched_volunteer_id: string | null
          pincode: string | null
          requester_display_name: string
          requester_rating: number
          skills_needed: string[]
          status: string
          title: string
          updated_at: string
          urgency: string
          user_id: string
        }
        Relationships: []
      }
      public_profiles: {
        Row: {
          average_rating: number
          bio: string | null
          completed_helps_count: number
          created_at: string
          display_name: string
          id: string
          is_available: boolean
          pincode: string | null
          ratings_count: number
          service_area: string | null
          skills: string[]
        }
        Relationships: []
      }
    }
    Functions: {
      claim_help_request: {
        Args: {
          _request_id: string
        }
        Returns: Database["public"]["Tables"]["help_requests"]["Row"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_mod: {
        Args: {
          _user_id: string
        }
        Returns: boolean
      }
      update_request_status: {
        Args: {
          _new_status: string
          _request_id: string
        }
        Returns: Database["public"]["Tables"]["help_requests"]["Row"]
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "volunteer" | "help_seeker"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
