import { useState } from "react";
import { Heart, LogOut, LogIn, Menu, ShieldCheck, LayoutDashboard } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import NotificationCenter from "@/components/NotificationCenter";
import { useAuth } from "@/hooks/useAuth";

const Header = () => {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleAuthClick = () => {
    setMobileOpen(false);
    if (user) {
      signOut();
    } else {
      navigate("/auth");
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2 shrink-0">
          <Heart className="h-6 w-6 text-primary fill-primary" />
          <span className="text-lg sm:text-xl font-bold bg-gradient-warm bg-clip-text text-transparent">
            Helpful-Hearts
          </span>
        </Link>

        {/* Desktop nav */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-5">
          <a href="/#how-it-works" className="text-sm font-medium text-foreground hover:text-primary transition-colors">
            How It Works
          </a>
          <a href="/#get-help" className="text-sm font-medium text-foreground hover:text-primary transition-colors">
            Get Help
          </a>
          <a href="/#volunteer" className="text-sm font-medium text-foreground hover:text-primary transition-colors">
            Volunteer
          </a>
          <Link
            to="/dashboard"
            className="text-sm font-medium text-foreground hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <LayoutDashboard className="h-4 w-4" />
            Hub
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="text-sm font-medium text-primary hover:text-primary/80 transition-colors inline-flex items-center gap-1"
            >
              <ShieldCheck className="h-4 w-4" />
              Admin
            </Link>
          )}
          <NotificationCenter />
          <Button variant="hero" size="sm" onClick={handleAuthClick} className="gap-2">
            {user ? (
              <>
                <LogOut className="h-4 w-4" />
                Logout
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                Login
              </>
            )}
          </Button>
        </nav>

        {/* Mobile actions */}
        <div className="flex md:hidden items-center gap-1">
          <NotificationCenter />
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <SheetHeader className="text-left pb-4 border-b">
                <SheetTitle className="flex items-center gap-2">
                  <Heart className="h-5 w-5 text-primary fill-primary" />
                  Helpful-Hearts
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="Mobile navigation" className="flex flex-col gap-3 pt-6">
                <a
                  href="/#how-it-works"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium py-2 hover:text-primary"
                >
                  How It Works
                </a>
                <a
                  href="/#get-help"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium py-2 hover:text-primary"
                >
                  Get Help
                </a>
                <a
                  href="/#volunteer"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium py-2 hover:text-primary"
                >
                  Volunteer
                </a>
                <Link
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium py-2 hover:text-primary inline-flex items-center gap-2"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Community Hub
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-medium py-2 text-primary inline-flex items-center gap-2"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Admin Console
                  </Link>
                )}
                {user && (
                  <p className="text-xs text-muted-foreground pt-2 border-t truncate">{user.email}</p>
                )}
                <Button variant="hero" onClick={handleAuthClick} className="gap-2 mt-2">
                  {user ? (
                    <>
                      <LogOut className="h-4 w-4" />
                      Logout
                    </>
                  ) : (
                    <>
                      <LogIn className="h-4 w-4" />
                      Login
                    </>
                  )}
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
};

export default Header;
