import * as React from "react";
import { Link } from "react-router-dom";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api-client";

const schema = z.object({
  password: z.string().min(8, "Use at least 8 characters.").max(128, "Use no more than 128 characters."),
  confirmPassword: z.string(),
}).refine((values) => values.password === values.confirmPassword, {
  path: ["confirmPassword"],
  message: "The passwords do not match.",
});
type FormValues = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await apiRequest<{ reset: boolean }>("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password: values.password }),
      });
      // Reload so the revoked session is checked again before the public login page renders.
      window.location.assign("/login?passwordReset=success");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "This reset link is invalid or expired.");
    }
  };

  return (
    <main className="ujumu-auth flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="space-y-1 text-center">
          <img src="/ujumu-logo.svg" alt="Ujumu" className="mx-auto h-36 w-auto" />
          <p className="text-xs text-muted-foreground">M-Pesa reconciliation for accountants</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Choose a new password</CardTitle>
            <CardDescription>Your reset link is valid for 30 minutes and can only be used once.</CardDescription>
          </CardHeader>
          <CardContent>
            {!token ? (
              <div className="space-y-4">
                <p role="alert" className="text-sm text-destructive">This reset link is missing its token. Request a new one.</p>
                <Button asChild className="w-full"><Link to="/forgot-password">Request a new link</Link></Button>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">New password</Label>
                  <Input id="new-password" type="password" autoComplete="new-password" {...register("password")} />
                  {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password">Confirm new password</Label>
                  <Input id="confirm-password" type="password" autoComplete="new-password" {...register("confirmPassword")} />
                  {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>}
                </div>
                {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? "Updating password…" : "Update password"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">
          <Link className="font-medium text-primary hover:underline" to="/login">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}

export default ResetPasswordPage;
