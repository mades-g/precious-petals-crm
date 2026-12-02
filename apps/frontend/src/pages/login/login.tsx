import { useState, type FormEvent } from "react";
import { EyeClosedIcon, EyeOpenIcon } from "@radix-ui/react-icons";
import { useMutation } from "@tanstack/react-query";

import { login } from "@/services/pb/client";

import styles from "./login.module.css";

const normalizeEmail = (value: string) => value.trim().toLowerCase();

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const { mutate, isPending, isError } = useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      login(email, password),
    gcTime: 0,
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;

    setShowPassword(false);
    mutate({ email: normalizeEmail(email), password });
  };

  return (
    <main className={styles.page} aria-labelledby="sign-in-heading">
      <div className={styles.card}>
        <div className={styles.photo} aria-hidden="true" />
        <div className={styles.content}>
          <div className={styles.wordmark}>
            <span className={styles.brandMark} aria-hidden="true">✿</span>
            Precious Petals
          </div>
          <div className={styles.intro}>
            <h1 id="sign-in-heading">Sign in</h1>
            <p>Use your studio account to manage orders.</p>
          </div>
          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={() => setEmail((current) => normalizeEmail(current))}
                disabled={isPending}
                required
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="password">Password</label>
              <div className={styles.passwordControl}>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isPending}
                  required
                />
                <button
                  className={styles.passwordToggle}
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  disabled={isPending}
                >
                  {showPassword ? <EyeClosedIcon aria-hidden="true" /> : <EyeOpenIcon aria-hidden="true" />}
                </button>
              </div>
            </div>
            {isError && (
              <p className={styles.error} role="alert">
                Couldn’t sign in. Check your email and password and try again.
              </p>
            )}
            <button type="submit" className={styles.submit} disabled={isPending}>
              {isPending ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
};

export default Login;
