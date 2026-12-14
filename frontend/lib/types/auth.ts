export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  nic?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshRequest {
  refreshToken: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface ForgotPasswordOtpRequest {
  email: string;
}

export interface VerifyPasswordOtpRequest {
  email: string;
  otp: string;
}

export interface ResetPasswordWithOtpRequest {
  email: string;
  otp: string;
  newPassword: string;
}

export interface VerifyEmailRequest {
  token: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
  user: UserResponse;
}

export interface UserResponse {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  nic: string | null;
  role: Role;
  enabled: boolean;
  emailVerified: boolean;
  initials: string;
  lastLoginAt: string | null;
  permissions?: string[];
}

export interface UpdateProfileRequest {
  fullName?: string;
  phone?: string;
  nic?: string;
}

export type Role = 'CUSTOMER' | 'AGENT' | 'INSURER_ADMIN' | 'ADMIN' | 'OFFICER' | 'MANAGER';

export function isStaffRole(role: Role): boolean {
  return role !== 'CUSTOMER';
}
