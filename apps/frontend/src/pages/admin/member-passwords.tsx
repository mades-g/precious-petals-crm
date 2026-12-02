import { useRef, useState, type FormEvent } from "react";
import { ArrowLeftIcon, ChevronDownIcon, EyeClosedIcon, EyeOpenIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import {
  getAdminMemberUsers,
  updateMemberPassword,
  type AdminMemberUser,
} from "@/api/admin-users";

import styles from "./member-passwords.module.css";

const MIN_PASSWORD_LENGTH = 8;

const memberLabel = (user: AdminMemberUser) =>
  user.name ? `${user.name} (${user.email})` : user.email;

export default function MemberPasswords() {
  const [memberId, setMemberId] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [success, setSuccess] = useState("");
  const passwordField = useRef<HTMLInputElement>(null);
  const confirmField = useRef<HTMLInputElement>(null);
  const saving = useRef(false);

  const members = useQuery({
    queryKey: ["admin-member-users"],
    queryFn: getAdminMemberUsers,
  });
  const users = members.data ?? [];
  const member = users.find((user) => user.id === memberId);

  const resetFields = () => {
    setPassword("");
    setPasswordConfirm("");
    setShowPassword(false);
    setSubmitted(false);
  };

  const update = useMutation({
    mutationFn: updateMemberPassword,
    gcTime: 0,
    onSuccess: ({ user }) => {
      setSuccess(`${user.name || user.email}’s password was updated.`);
      resetFields();
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const passwordError = [...password].length < MIN_PASSWORD_LENGTH
    ? `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    : "";
  const confirmError = !passwordConfirm
    ? "Confirm the new password."
    : password !== passwordConfirm ? "Passwords do not match." : "";

  const clearFeedback = () => {
    setSuccess("");
    if (!update.isIdle) update.reset();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!member || saving.current) return;

    clearFeedback();
    setSubmitted(true);
    if (passwordError) {
      passwordField.current?.focus();
      return;
    }
    if (confirmError) {
      confirmField.current?.focus();
      return;
    }

    saving.current = true;
    setShowPassword(false);
    update.mutate({ userId: member.id, password, passwordConfirm });
  };

  return (
    <main className={styles.page} tabIndex={-1} aria-labelledby="member-passwords-heading">
      <Link to="/" className={styles.back}>
        <ArrowLeftIcon aria-hidden="true" /> Orders
      </Link>
      <header className={styles.hero}>
        <h1 id="member-passwords-heading">Member passwords</h1>
        <p>Update the sign-in password for a team member.</p>
      </header>

      <section className={styles.panel} aria-labelledby="password-form-heading">
        <header className={styles.panelHeading}>
          <h2 id="password-form-heading">Update a password</h2>
        </header>

        {members.isPending ? (
          <p className={styles.state} role="status">Loading members…</p>
        ) : members.isLoadingError ? (
          <div className={styles.state}>
            <p role="alert">Couldn’t load member accounts.</p>
            <button className={styles.secondaryButton} type="button" onClick={() => void members.refetch()}>
              Try again
            </button>
          </div>
        ) : users.length === 0 ? (
          <p className={styles.state} role="status">No member accounts found.</p>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.field}>
              <label htmlFor="member-account">Member</label>
              <div className={styles.select}>
                <select
                  id="member-account"
                  value={member?.id ?? ""}
                  required
                  disabled={update.isPending}
                  onChange={(event) => {
                    setMemberId(event.currentTarget.value);
                    resetFields();
                    clearFeedback();
                  }}
                >
                  <option value="" disabled>Choose a member</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>{memberLabel(user)}</option>
                  ))}
                </select>
                <ChevronDownIcon aria-hidden="true" />
              </div>
            </div>
            <div className={styles.passwordFields}>
              <div className={styles.field}>
                <label htmlFor="member-new-password">New password</label>
                <div className={styles.secret}>
                  <input
                    ref={passwordField}
                    id="member-new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    required
                    disabled={!member}
                    readOnly={update.isPending}
                    aria-describedby={submitted && passwordError ? "member-password-error" : "member-password-hint"}
                    aria-invalid={Boolean(submitted && passwordError)}
                    onChange={(event) => {
                      setPassword(event.currentTarget.value);
                      clearFeedback();
                    }}
                  />
                  <button
                    type="button"
                    disabled={!member || update.isPending}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-controls="member-new-password"
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? <EyeClosedIcon aria-hidden="true" /> : <EyeOpenIcon aria-hidden="true" />}
                  </button>
                </div>
                {submitted && passwordError ? (
                  <p id="member-password-error" className={styles.fieldError} role="alert">{passwordError}</p>
                ) : (
                  <p id="member-password-hint" className={styles.hint}>Use at least {MIN_PASSWORD_LENGTH} characters.</p>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="member-confirm-password">Confirm password</label>
                <input
                  ref={confirmField}
                  id="member-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwordConfirm}
                  required
                  disabled={!member}
                  readOnly={update.isPending}
                  aria-invalid={Boolean(submitted && !passwordError && confirmError)}
                  aria-describedby={submitted && !passwordError && confirmError ? "member-confirm-error" : undefined}
                  onChange={(event) => {
                    setPasswordConfirm(event.currentTarget.value);
                    clearFeedback();
                  }}
                />
                {submitted && !passwordError && confirmError && (
                  <p id="member-confirm-error" className={styles.fieldError} role="alert">{confirmError}</p>
                )}
              </div>
            </div>

            <div className={styles.footer}>
              {update.isError && <p className={styles.fieldError} role="alert">Couldn’t update the password. Try again.</p>}
              {success && <p className={styles.success} role="status">{success}</p>}
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={!member}
                aria-disabled={update.isPending}
              >
                {update.isPending ? "Updating password…" : "Update password"}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
