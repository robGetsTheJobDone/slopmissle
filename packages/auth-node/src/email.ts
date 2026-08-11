import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport/index.js";
import type { AuthenticationNotificationService } from "@slopmissle/runtime";

export interface SmtpAuthenticationNotificationOptions {
  transport?: Transporter;
  smtp?: SMTPTransport.Options;
  from: string;
  publicBaseUrl: string;
  verificationPath?: string;
  passwordResetPath?: string;
  applicationName?: string;
}

function actionUrl(
  base: string,
  path: string,
  provider: string,
  token: string,
): string {
  const url = new URL(path, base);
  url.searchParams.set("provider", provider);
  url.searchParams.set("token", token);
  return url.href;
}

function sameOriginActionPath(base: string, path: string, label: string): string {
  const baseUrl = new URL(base);
  const action = new URL(path, baseUrl);
  if (action.origin !== baseUrl.origin) {
    throw new RangeError(`${label} must resolve on the authentication public origin`);
  }
  return action.href;
}

export function createSmtpAuthenticationNotifications(
  options: SmtpAuthenticationNotificationOptions,
): AuthenticationNotificationService {
  if (!options.transport && !options.smtp) {
    throw new Error("SMTP configuration or an existing Nodemailer transport is required");
  }
  const verificationPath = sameOriginActionPath(
    options.publicBaseUrl, options.verificationPath ?? "/verify-email", "Verification path",
  );
  const passwordResetPath = sameOriginActionPath(
    options.publicBaseUrl, options.passwordResetPath ?? "/reset-password", "Password reset path",
  );
  const transport = options.transport ?? nodemailer.createTransport(options.smtp!);
  const application = options.applicationName ?? "Application";
  const send = async (message: Parameters<typeof transport.sendMail>[0]): Promise<void> => {
    try {
      await transport.sendMail(message);
    } catch {
      // Transport failures can include an SMTP transcript or serialized message.
      // Do not let one-time credentials escape through a caller-visible error.
      throw new Error("Authentication notification delivery failed");
    }
  };
  return {
    async sendIdentifierVerification({ provider, identifier, token }) {
      const url = actionUrl(
        options.publicBaseUrl,
        verificationPath,
        provider.name,
        token,
      );
      await send({
        from: options.from,
        to: identifier,
        subject: `Verify your ${application} account`,
        text: `Verify your account by opening this link:\n\n${url}\n\nIf you did not create this account, ignore this message.`,
      });
    },
    async sendPasswordReset({ provider, identifier, token }) {
      const url = actionUrl(
        options.publicBaseUrl,
        passwordResetPath,
        provider.name,
        token,
      );
      await send({
        from: options.from,
        to: identifier,
        subject: `Reset your ${application} password`,
        text: `Reset your password by opening this link:\n\n${url}\n\nIf you did not request this change, ignore this message.`,
      });
    },
  };
}
