import dotenv from 'dotenv';

dotenv.config();

const rawOrigins =
  process.env.CLIENT_ORIGIN ||
  'http://localhost:5173,https://dineflow-rho-smoky.vercel.app,https://dineflow-glitch21.vercel.app';

export const env = {
  PORT: Number(process.env.PORT || 4000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || 'file:./dineflow.db',
  SUPABASE_URL: process.env.SUPABASE_URL || 'https://jxfbcdgtzahdpgizwzrk.supabase.co',
  SUPABASE_PUBLISHABLE_KEY:
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_joRx09RSgb_O1ZGryr8nJQ_ahUplHHx',
  JWT_SECRET: process.env.JWT_SECRET || 'dineflow-dev-jwt-secret',
  QR_HMAC_SECRET: process.env.QR_HMAC_SECRET || 'dineflow-dev-qr-secret',
  CLIENT_ORIGIN: rawOrigins.split(',')[0].trim(),
  ALLOWED_ORIGINS: rawOrigins.split(',').map((o) => o.trim()).filter(Boolean),
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || 'dineflow-dev-webhook-secret',
};
