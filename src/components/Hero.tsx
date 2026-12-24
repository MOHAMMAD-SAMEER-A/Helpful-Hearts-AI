import { Button } from "@/components/ui/button";
import { Heart, Users, Sparkles, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import heroImage from "@/assets/hero-community.jpg";

const Hero = () => {
  return (
    <section className="relative min-h-[580px] flex items-center overflow-hidden bg-gradient-hero">
      <div className="absolute inset-0 z-0">
        <img
          src={heroImage}
          alt="Neighbors supporting one another in the community"
          className="w-full h-full object-cover opacity-20"
        />
      </div>
      <div className="container relative z-10 py-20">
        <div className="max-w-3xl mx-auto text-center space-y-8 animate-fade-in">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary/50 backdrop-blur-sm">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">AI-Powered Community Care</span>
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold leading-tight">
            Help When You Need It,{" "}
            <span className="bg-gradient-warm bg-clip-text text-transparent">
              Kindness When You Give It
            </span>
          </h1>
          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto">
            Connect with caring neighbors and smart Gemini AI assistance. Post urgent needs, discover explainable
            volunteer matches, and coordinate safely in real time.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button variant="hero" size="lg" className="gap-2" asChild>
              <a href="#get-help">
                <Heart className="h-5 w-5" />
                Request Help
              </a>
            </Button>
            <Button variant="secondary" size="lg" className="gap-2" asChild>
              <a href="#volunteer">
                <Users className="h-5 w-5" />
                Volunteer Today
              </a>
            </Button>
            <Button variant="outline" size="lg" className="gap-2" asChild>
              <Link to="/dashboard">
                Explore Hub
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6 pt-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span>Privacy-First Coordination</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-accent animate-pulse" />
              <span>Live Gemini AI Assistant 24/7</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
