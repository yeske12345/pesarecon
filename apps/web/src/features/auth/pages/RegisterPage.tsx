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

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(255),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters.").max(128),
  invitationToken: z.string().trim().optional().default(""),
});
type FormInput = z.input<typeof schema>;
type FormValues = z.output<typeof schema>;

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedReturn = searchParams.get("returnTo");
  const returnTo = requestedReturn?.startsWith("/") && !requestedReturn.startsWith("//") ? requestedReturn : "/workspace/setup";
  const invitationTokenFromReturn = React.useMemo(() => {
    try {
      const target = new URL(returnTo, window.location.origin);
      return target.pathname === "/workspace/add" ? target.searchParams.get("token") ?? "" : "";
    } catch {
      return "";
    }
  }, [returnTo]);
  const { register: createAccount } = useAuth();
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { invitationToken: invitationTokenFromReturn },
  });

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      await createAccount({ ...values, invitationToken: values.invitationToken.trim() || undefined });
      navigate(returnTo, { replace: true });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Unable to create your account.");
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
            <CardTitle className="text-lg">Create your account</CardTitle>
            <CardDescription>For the controlled pilot, use the invitation code shared by your practice owner or Ujumu administrator. It must match your email address.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="register-name">Full name</Label>
                <Input id="register-name" autoComplete="name" {...register("fullName")} />
                {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="register-email">Email</Label>
                <Input id="register-email" type="email" autoComplete="email" {...register("email")} />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="register-invitation">Invitation code</Label>
                <Input id="register-invitation" autoComplete="off" spellCheck={false} {...register("invitationToken")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="register-password">Password</Label>
                <Input id="register-password" type="password" autoComplete="new-password" {...register("password")} />
                {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
              </div>
              {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? "Creating account..." : "Create account"}
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account? <Link className="font-medium text-primary hover:underline" to={`/login${requestedReturn ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`}>Sign in</Link>
        </p>
      </div>
    </main>
  );
}
