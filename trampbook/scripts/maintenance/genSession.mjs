import dotenv from 'dotenv';
dotenv.config();
import { SignJWT } from 'jose';

const secret = new TextEncoder().encode(process.env.JWT_SECRET);
const token = await new SignJWT({ userId: 1, email: 'eli01gq@gmail.com', role: 'admin' })
  .setProtectedHeader({ alg: 'HS256' })
  .setExpirationTime('24h')
  .setIssuedAt()
  .sign(secret);

console.log(token);
