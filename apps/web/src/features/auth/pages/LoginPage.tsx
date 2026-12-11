import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "../auth-context";
import { AuthLoadingScreen } from "../components/AuthLoadingScreen";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedReturn = searchParams.get("returnTo");
  const passwordReset = searchParams.get("passwordReset") === "success";
  const returnTo = requestedReturn?.startsWith("/") && !requestedReturn.startsWith("//") ? requestedReturn : "/workspace/setup";
  const { login } = useAuth();
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await login(values);
      navigate(returnTo, { replace: true });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to sign in.");
    }
  };

  if (isSubmitting) return <AuthLoadingScreen label="Signing you in" />;

  return (
    <main className="ujumu-auth flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="space-y-1 text-center">
          <img src="/ujumu-logo.svg" alt="Ujumu" className="mx-auto h-36 w-auto" />
          <p className="text-xs text-muted-foreground">M-Pesa reconciliation for accountants</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Sign in to Ujumu</CardTitle>
            <CardDescription>Use your account to access your workspace.</CardDescription>
          </CardHeader>
          <CardContent>
            {passwordReset && <p role="status" className="mb-4 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-foreground">Your password has been changed. Sign in with your new password.</p>}
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Email</Label>
                <Input id="login-email" type="email" autoComplete="email" {...register("email")} />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="login-password">Password</Label>
                  <Link className="text-xs font-medium text-primary hover:underline" to="/forgot-password">Forgot password?</Link>
                </div>
                <Input id="login-password" type="password" autoComplete="current-password" {...register("password")} />
                {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
              </div>
              {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                Sign in
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">
          Have an invitation? <Link className="font-medium text-primary hover:underline" to={`/register${requestedReturn ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`}>Create your account</Link>
        </p>
      </div>
    </main>
  );
}
