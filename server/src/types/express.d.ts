import { User } from '@supabase/supabase-js'

// Let Express requests carry a Supabase user.
declare global {
  namespace Express {
    interface Request {
      user?: User
    }
  }
}