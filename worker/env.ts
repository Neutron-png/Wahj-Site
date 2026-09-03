/// <reference types="@cloudflare/workers-types" />

export type Env = {
  DEPLOYMENT_ROLE?: string;
  SITE_URL?: string;
  APP_URL: string;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
  GOOGLE_REDIRECT_URI: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  TOKEN_ENCRYPTION_KEY: string;
  COOKIE_SECRET: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  ASSETS: Fetcher;
};

export type AuthContext = {
  userId: string;
  email: string;
  fullName: string;
  isActive: boolean;
  employeeId: string | null;
  roles: string[];
  permissions: Set<string>;
  ip: string | null;
  userAgent: string | null;
};

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };
