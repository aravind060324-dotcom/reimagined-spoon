export type SendEmailRequest = {
  to: string[];
  subject: string;
  body: string;
  cc?: string[];
  from: string;
};

export type SendEmailResponse = {
  messageId: string;
  status: "sent";
  provider: string;
};

export interface EmailAdapter {
  readonly name: string;
  send(request: SendEmailRequest): Promise<SendEmailResponse>;
}
