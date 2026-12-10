import { Injectable } from "@nestjs/common";
import nodemailer from "nodemailer";
import { config } from "../../config/app.config";

@Injectable()
export class RegistrationMailer {
  private readonly transport = nodemailer.createTransport({
    host: config.registration.smtpHost,
    port: config.registration.smtpPort,
    secure: true,
    auth: {
      user: config.registration.smtpUser,
      pass: config.registration.smtpPassword,
    },
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
  });

  async sendCode(email: string, code: string): Promise<void> {
    await this.send(
      email,
      "Код подтверждения Opros",
      `Код подтверждения Opros: ${code}`,
    );
  }

  async sendRecoveryCode(email: string, code: string): Promise<void> {
    await this.send(
      email,
      "Восстановление пароля Opros",
      `Код восстановления пароля Opros: ${code}`,
    );
  }

  private async send(email: string, subject: string, message: string) {
    if (config.registration.mode === "fixture") return;
    await this.transport.sendMail({
      from: config.registration.smtpFrom,
      to: email,
      subject,
      text: `${message}\n\nКод действует 15 минут. Если вы не запрашивали код, просто удалите письмо.`,
    });
  }
}
