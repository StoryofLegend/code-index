// Any setup scripts you might need go here

// Load .env files — dotenv/config loads .env; we also load .env.local
// so that PAYLOAD_SECRET and DATABASE_URL are available for integration tests.
import 'dotenv/config'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local', override: false })
