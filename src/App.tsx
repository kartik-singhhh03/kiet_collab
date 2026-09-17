import { useState, Component, ReactNode } from "react";
import LandingPage from "./pages/LandingPage";
import { LoginPage, SignupPage } from "./pages/AuthPages";
import StudentDashboard from "./pages/StudentDashboard";
import OnboardingPage from "./pages/OnboardingPage";
import { AuthProvider, useAuth } from "./context/AuthContext";
import type { AuthUser } from "./lib/authUser";
import "./landing.css";

type Page = "landing" | "login" | "signup";

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "60vh",
            gap: "1rem",
            fontFamily: "'Inter', sans-serif",
            color: "#28292C",
          }}
        >
          <div style={{ fontSize: "2rem" }}>⚠️</div>
          <p style={{ fontWeight: 700 }}>
            Something went wrong loading this page.
          </p>
          <p
            style={{
              color: "#96979A",
              fontSize: "0.85rem",
              maxWidth: 360,
              textAlign: "center",
            }}
          >
            {this.state.error.message}
          </p>
          <button
            onClick={() => this.setState({ error: null })}
            style={{
              padding: "0.5rem 1.25rem",
              borderRadius: "999px",
              border: "1.5px solid #28292C",
              background: "transparent",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: "0.85rem",
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AuthenticatedApp({ user }: { user: AuthUser }) {
  const { logout, setUser, needsOnboarding } = useAuth();

  if (needsOnboarding) {
    return (
      <OnboardingPage
        user={user}
        onComplete={setUser}
        onLogout={() => {
          void logout();
        }}
      />
    );
  }

  return (
    <ErrorBoundary>
      <StudentDashboard
        user={user}
        onLogout={() => {
          void logout();
        }}
        onUserUpdate={setUser}
      />
    </ErrorBoundary>
  );
}

function AppShell() {
  const { user, loading } = useAuth();
  const [page, setPage] = useState<Page>("landing");

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F3F3F3",
          fontFamily: "Inter, sans-serif",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: 38,
              height: 38,
              margin: "0 auto 1rem",
              border: "2.5px solid rgba(40,41,44,0.12)",
              borderTop: "2.5px solid #28292C",
              borderRadius: "50%",
              animation: "spin 0.9s linear infinite",
            }}
          />
          <p style={{ color: "#96979A", fontSize: "0.85rem" }}>
            Loading KIET Collab…
          </p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (user) {
    return <AuthenticatedApp user={user} />;
  }

  if (page === "login") {
    return (
      <LoginPage
        onSuccess={() => setPage("landing")}
        onGoSignup={() => setPage("signup")}
        onGoLanding={() => setPage("landing")}
      />
    );
  }

  if (page === "signup") {
    return (
      <SignupPage
        onSuccess={() => setPage("landing")}
        onGoLogin={() => setPage("login")}
        onGoLanding={() => setPage("landing")}
      />
    );
  }

  return (
    <LandingPage
      setShowAuth={(show) => {
        if (show) setPage("login");
      }}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
