import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "../../components/ui/Input.js";
import { Button } from "../../components/ui/Button.js";
import { useAuth } from "../../context/AuthContext.js";
import { ROLE_HOME_PATH } from "../../navigation/navConfig.js";
import type { ApiResponse } from "../../types/index.js";
import { HirevoraLogo } from "../../components/brand/HireVoraLogo.js";

const DEMO_ACCESS_ENABLED = import.meta.env.VITE_ENABLE_DEMO_ACCESS === "true";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function isApiResponse(value: unknown): value is ApiResponse {
  return typeof value === "object" && value !== null && "message" in value;
}

export function Login(): JSX.Element {
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState<"CANDIDATE" | "RECRUITER" | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { rememberMe: true },
  });

  const onSubmit = async (values: LoginFormValues): Promise<void> => {
    setServerError(null);
    try {
      const user = await login({ email: values.email, password: values.password });
      const from = (location.state as { from?: Location } | null)?.from?.pathname;
      navigate(from ?? ROLE_HOME_PATH[user.role], { replace: true });
    } catch (err) {
      setServerError(isApiResponse(err) ? err.message : "Unable to sign in. Please try again.");
    }
  };

  const onDemoLogin = async (role: "CANDIDATE" | "RECRUITER"): Promise<void> => {
    setServerError(null);
    setDemoLoading(role);
    try {
      const user = await demoLogin(role);
      navigate(ROLE_HOME_PATH[user.role], { replace: true });
    } catch (err) {
      setServerError(isApiResponse(err) ? err.message : "Demo access is not available right now.");
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-1.5 text-center">
          <HirevoraLogo variant="full" />
          <p className="text-xs font-medium text-navy-500">
            Recruitment Intelligence &amp; Applicant Tracking
          </p>
        </div>

        <div className="rounded-lg border border-surface-border bg-surface-card p-6 shadow-card">
          <h1 className="text-xl font-semibold text-navy-900">Sign in</h1>
          <p className="mt-1 text-sm text-navy-500">Welcome back. Enter your details below.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex flex-col gap-4" noValidate>
            {serverError && (
              <p role="alert" className="rounded-md bg-danger-50 px-3 py-2 text-sm text-danger-700">
                {serverError}
              </p>
            )}

            <Input
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register("email")}
            />

            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              error={errors.password?.message}
              trailingAdornment={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="focus-ring rounded text-navy-400 hover:text-navy-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
              {...register("password")}
            />

            <label className="flex items-center gap-2 text-sm text-navy-600">
              <input
                type="checkbox"
                className="focus-ring h-4 w-4 rounded border-surface-border text-accent-600"
                {...register("rememberMe")}
              />
              Remember me
            </label>

            <Button type="submit" isLoading={isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>
          {DEMO_ACCESS_ENABLED && (
            <div className="mt-5 border-t border-surface-border pt-4">
              <p className="text-center text-sm font-semibold text-navy-800">Explore the demo</p>
              <p className="mt-1 text-center text-xs text-navy-500">
                Demo sessions use fictional records and are read-only.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  isLoading={demoLoading === "CANDIDATE"}
                  disabled={Boolean(demoLoading)}
                  onClick={() => void onDemoLogin("CANDIDATE")}
                >
                  Candidate demo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  isLoading={demoLoading === "RECRUITER"}
                  disabled={Boolean(demoLoading)}
                  onClick={() => void onDemoLogin("RECRUITER")}
                >
                  Recruiter demo
                </Button>
              </div>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-navy-500">
          Don&apos;t have an account?{" "}
          <Link to="/register" className="focus-ring rounded font-medium text-accent-600 hover:text-accent-700">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}
