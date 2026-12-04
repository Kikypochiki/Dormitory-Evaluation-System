import { NextResponse } from 'next/server';
import nodemailer, { Transporter } from 'nodemailer';
import { createClient } from '@/lib/supabase/server';
import { isAdminUser } from '@/lib/auth';

// Specify Node.js runtime for environment where Nodemailer is used
export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 100;

// Initialize the Transporter outside the POST handler for performance (memoization)
let transporter: Transporter | null = null;

const getTransporter = (): Transporter => {
  // If transporter is already initialized, return it
  if (transporter) {
    return transporter;
  }

  // Check for required SMTP environment variables
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const portString = process.env.SMTP_PORT || '587';
  const port = parseInt(portString, 10);

  if (!host || !user || !pass) {
    throw new Error('Missing one or more required SMTP environment variables (HOST, USER, PASS)');
  }

  // Initialize and store the transporter
  transporter = nodemailer.createTransport({
    host: host,
    port: port,
    secure: port === 465, // Use SSL/TLS if port is 465
    auth: {
      user: user,
      pass: pass,
    },
  });

  return transporter;
};

// Define the API route handler function
export async function POST(req: Request) {
  try {
    // 1. Authenticate and authorize the caller
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isAdminUser(user)) {
      return NextResponse.json({ error: 'Forbidden: administrator privileges required' }, { status: 403 });
    }

    // 2. Parse and validate the request body
    const { to, subject, html } = await req.json();

    if (!to) {
      return NextResponse.json({ error: 'Missing "to" field' }, { status: 400 });
    }

    const recipients = (Array.isArray(to) ? to : [to]).filter(
      (addr): addr is string => typeof addr === 'string' && EMAIL_REGEX.test(addr.trim())
    );

    if (recipients.length === 0) {
      return NextResponse.json({ error: 'No valid recipient email addresses provided' }, { status: 400 });
    }

    if (recipients.length > MAX_RECIPIENTS) {
      return NextResponse.json(
        { error: `Too many recipients (maximum ${MAX_RECIPIENTS} per request)` },
        { status: 400 }
      );
    }

    const safeSubject =
      typeof subject === 'string' && subject.trim().length > 0
        ? subject.trim().slice(0, 200)
        : 'No Subject';

    const safeHtml = typeof html === 'string' ? html : '';

    // 3. Initialize the SMTP transporter
    const mailTransporter = getTransporter();

    // 4. Define the email options (sender is always locked to the configured SMTP account)
    const mailOptions = {
      from: `"Mabolo Evaluation System" <${process.env.SMTP_USER}>`,
      to: recipients.join(', '),
      subject: safeSubject,
      html: safeHtml,
      text: safeHtml ? safeHtml.replace(/<[^>]+>/g, '') : 'Email content is in HTML format.',
    };

    // 5. Send the email
    const result = await mailTransporter.sendMail(mailOptions);

    return NextResponse.json({ ok: true, messageId: result.messageId });
  } catch (err) {
    console.error('Error in /api/send-email:', err);
    const message = err instanceof Error ? err.message : String(err);

    return NextResponse.json(
      { error: 'Failed to send email', details: message },
      { status: 500 }
    );
  }
}