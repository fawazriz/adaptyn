import express from 'express'
import cors from 'cors'
import morgan from 'morgan'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'
import authRouter from './routes/auth'
import { requireAuth } from './middleware/auth'
import applicationRouter from './routes/applications'
import profilesRouter from './routes/profiles'
import resumesRouter from './routes/resumes'
import careerProfilesRouter from './routes/careerProfiles'

// Load environment variables from .env.
dotenv.config()

// Create the Express app and read the allowed frontend URL.
const app = express()
const frontendOrigin = process.env.FRONT_END_URL

// Log requests and parse JSON bodies and cookies.
app.use(morgan('dev'))
app.use(express.json())
app.use(cookieParser())

// Allow the frontend to make cross-origin requests with cookies.
app.use(
  cors({
    origin: frontendOrigin ?? false,

    // Allow cookies to be sent with cross-origin requests.
    credentials: true,
  })
);

app.use('/api', (req, res, next) => {
  // Tell browsers and proxies to avoid caching API responses.
  res.set('Cache-Control', 'private, no-store')

  // Check where the request came from before allowing changes.
  const origin = req.get('Origin')

  // Check the Sec-Fetch-Site header to see if the request is same-origin.
  const fetchSite = req.get('Sec-Fetch-Site')

  // Allow safe methods (GET, HEAD, OPTIONS) from any origin, but require same-origin for unsafe methods (POST, PUT, DELETE).
  const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method)

  // If the request is not safe and the origin is not allowed, return a 403 error.
  if (!safeMethod && (origin ? origin !== frontendOrigin : fetchSite && fetchSite !== 'same-origin')) {
    return res.status(403).json({ error: 'Request origin is not allowed' })
  }
  next()
})

// Register the auth routes, including login and signup.
app.use('/api/auth', authRouter)

// Require login for application, profile, and resume routes.
app.use('/api/applications', requireAuth, applicationRouter)
app.use('/api/profiles', requireAuth, profilesRouter)
app.use('/api/resumes', requireAuth, resumesRouter)
app.use('/api/career-profile', requireAuth, careerProfilesRouter)

// Return a simple greeting at the root URL.
app.get('/', (req, res) => {
  res.send('Hello, world!')
})

// Export the app so it can be started or tested elsewhere.
export default app;
