import { FormEvent, useState } from "react";
import { loginUser, registerUser } from "../api/authApi";

type AuthMode = "login" | "register";

export default function AuthPanel({
  onAuthenticated,
}: {
  onAuthenticated: (accessToken: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const accessToken =
        mode === "register"
          ? await registerUser(username, { email, password })
          : await loginUser({ email, password });
      onAuthenticated(accessToken);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not authenticate. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = () => {
    setMode((current) => (current === "login" ? "register" : "login"));
    setError(null);
  };

  return (
    <main className="join-page">
      <form className="join-card auth-card" onSubmit={handleSubmit}>
        <a className="brand" href="/" aria-label="Beebo home">
          <span className="brand-mark">b</span>
          <span>beebo.</span>
        </a>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p>Sign in before creating or joining a whiteboard.</p>
        {mode === "register" && (
          <label>
            Username
            <input
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={64}
              required
            />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="primary-button" disabled={submitting}>
          {submitting
            ? "Please wait…"
            : mode === "login"
              ? "Sign in"
              : "Sign up"}
        </button>
        <p className="auth-switch">
          {mode === "login" ? "New to Beebo?" : "Already have an account?"}
          <button type="button" onClick={switchMode}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </form>
    </main>
  );
}
